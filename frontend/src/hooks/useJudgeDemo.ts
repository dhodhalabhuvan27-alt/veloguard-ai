import { useCallback, useEffect, useRef, useState } from 'react';
import { buildTelemetryStreamUrl, recordAnalyticsEvent } from '../lib/api';
import type { DemoKeyframe, RiskLevel, ScenariosPayload, TelemetryFrame } from '../types/veloguard';

interface UseJudgeDemoOptions {
  scenarios: ScenariosPayload | null;
  onFrame: (frame: TelemetryFrame) => void;
  onVoiceTrigger: (text: string, level: RiskLevel, key: string) => void;
  onAnalyticsUpdated: () => void;
}

export interface JudgeDemoController {
  isRunning: boolean;
  isPaused: boolean;
  isComplete: boolean;
  elapsedS: number;
  durationS: number;
  progressPct: number;
  stage: number;
  phaseLabel: string;
  narrative: string;
  streamConnected: boolean;
  start: () => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  scrubTo: (targetS: number) => void;
}

export function useJudgeDemo({
  scenarios,
  onFrame,
  onVoiceTrigger,
  onAnalyticsUpdated,
}: UseJudgeDemoOptions): JudgeDemoController {
  const durationS = scenarios?.demo.duration_s ?? 75;
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [elapsedS, setElapsedS] = useState(0);
  const [stage, setStage] = useState(1);
  const [phaseLabel, setPhaseLabel] = useState('Ready · 75s Automated Drive');
  const [narrative, setNarrative] = useState(
    'Click Judge Demo Mode to simulate a rural highway drive transitioning from Safe → High Risk → Critical Warning.'
  );
  const [streamConnected, setStreamConnected] = useState(false);

  const eventSourceRef = useRef<EventSource | null>(null);
  const firedEventsRef = useRef<Set<string>>(new Set());
  const runIdRef = useRef<number>(0);
  const lastElapsedRef = useRef<number>(0);
  const manuallyStoppedRef = useRef<boolean>(false);
  const completedRef = useRef<boolean>(false);

  const closeStream = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    setStreamConnected(false);
  }, []);

  useEffect(() => {
    return () => closeStream();
  }, [closeStream]);

  const checkMilestones = useCallback(
    (frame: TelemetryFrame) => {
      if (!scenarios) return;
      const t = frame.elapsed_s ?? 0;
      const keyframes: DemoKeyframe[] = scenarios.demo.keyframes;

      for (const kf of keyframes) {
        if (!kf.event_key || firedEventsRef.current.has(kf.event_key)) continue;
        if (t >= kf.t) {
          firedEventsRef.current.add(kf.event_key);

          // Trigger proactive voice alerts on Stage 2 High Risk and Stage 3 Critical Warning
          if (kf.event_key === 'stage2-high-warning' || kf.event_key === 'stage3-critical-alert') {
            onVoiceTrigger(
              frame.evaluation.voice_prompt,
              frame.evaluation.risk_level,
              `${runIdRef.current}-${kf.event_key}`
            );
          }

          // Compute meaningful speed/distance deltas for prevention events
          const fromSpeed = kf.event_from_speed ?? frame.input.current_speed_kmh;
          const mu = frame.evaluation.surface_mu;
          const rt = frame.evaluation.reaction_time_s;
          const stopDist = (spd: number) => {
            const v = spd / 3.6;
            return v * rt + (v * v) / (2 * 9.81 * mu);
          };
          const savedM = Math.max(
            frame.evaluation.braking_distance_saved_m,
            Math.max(0, stopDist(fromSpeed) - stopDist(frame.evaluation.recommended_safe_speed_kmh))
          );

          void recordAnalyticsEvent({
            segment_id: kf.segment_id,
            current_speed_kmh: fromSpeed,
            posted_limit_kmh: kf.posted,
            recommended_safe_speed_kmh: frame.evaluation.recommended_safe_speed_kmh,
            braking_distance_saved_m: Number(savedM.toFixed(1)),
            risk_score:
              kf.event_prevented && kf.event_key === 'stage2-speed-adjusted'
                ? 68
                : kf.event_prevented && kf.event_key === 'stage3-prevented'
                  ? 89
                  : frame.evaluation.risk_score,
            risk_level:
              kf.event_prevented && kf.event_key === 'stage2-speed-adjusted'
                ? 'HIGH'
                : kf.event_prevented && kf.event_key === 'stage3-prevented'
                  ? 'CRITICAL'
                  : frame.evaluation.risk_level,
            weather: kf.weather,
            lighting: kf.lighting,
            curve_severity: kf.curve,
            zone_type: kf.zone,
            action_taken: kf.event_action || 'Proactive Advisory',
            prevented: Boolean(kf.event_prevented),
            source: 'judge_demo',
            dedupe_key: `demo-${runIdRef.current}-${kf.event_key}`,
          }).then(() => {
            onAnalyticsUpdated();
          });
        }
      }
    },
    [scenarios, onVoiceTrigger, onAnalyticsUpdated]
  );

  const connectStreamFrom = useCallback(
    (startOffsetS: number) => {
      closeStream();
      const url = buildTelemetryStreamUrl({
        mode: 'demo',
        startS: startOffsetS,
        intervalMs: 250,
      });

      const es = new EventSource(url);
      eventSourceRef.current = es;

      es.onopen = () => {
        setStreamConnected(true);
      };

      es.onmessage = (event) => {
        try {
          const frame = JSON.parse(event.data) as TelemetryFrame;
          const t = frame.elapsed_s ?? 0;
          lastElapsedRef.current = t;
          setElapsedS(t);
          setStage(frame.stage ?? 1);
          if (frame.phase_label) setPhaseLabel(frame.phase_label);
          if (frame.narrative) setNarrative(frame.narrative);
          onFrame(frame);
          checkMilestones(frame);
        } catch {
          // ignore malformed tick
        }
      };

      es.addEventListener('complete', () => {
        completedRef.current = true;
        closeStream();
        setElapsedS(durationS);
        lastElapsedRef.current = durationS;
        setIsRunning(false);
        setIsPaused(false);
        setIsComplete(true);
      });

      es.onerror = () => {
        setStreamConnected(false);
        // Seamlessly continue past serverless streaming duration limits
        if (!manuallyStoppedRef.current && !completedRef.current && lastElapsedRef.current < durationS - 0.5) {
          closeStream();
          window.setTimeout(() => {
            if (!manuallyStoppedRef.current && !completedRef.current) {
              connectStreamFrom(lastElapsedRef.current + 0.25);
            }
          }, 250);
        }
      };
    },
    [closeStream, onFrame, checkMilestones, durationS]
  );

  const start = useCallback(() => {
    runIdRef.current = Date.now();
    firedEventsRef.current.clear();
    manuallyStoppedRef.current = false;
    completedRef.current = false;
    lastElapsedRef.current = 0;
    setIsComplete(false);
    setIsPaused(false);
    setIsRunning(true);
    setElapsedS(0);
    setStage(1);
    connectStreamFrom(0);
  }, [connectStreamFrom]);

  const pause = useCallback(() => {
    manuallyStoppedRef.current = true;
    closeStream();
    setIsPaused(true);
  }, [closeStream]);

  const resume = useCallback(() => {
    if (!isRunning) {
      start();
      return;
    }
    manuallyStoppedRef.current = false;
    setIsPaused(false);
    connectStreamFrom(elapsedS);
  }, [isRunning, elapsedS, connectStreamFrom, start]);

  const stop = useCallback(() => {
    manuallyStoppedRef.current = true;
    completedRef.current = false;
    lastElapsedRef.current = 0;
    closeStream();
    setIsRunning(false);
    setIsPaused(false);
    setIsComplete(false);
    setElapsedS(0);
    setStage(1);
    setPhaseLabel('Ready · 75s Automated Drive');
    setNarrative(
      'Click Judge Demo Mode to simulate a rural highway drive transitioning from Safe → High Risk → Critical Warning.'
    );
  }, [closeStream]);

  const scrubTo = useCallback(
    (targetS: number) => {
      const clamped = Math.max(0, Math.min(durationS, targetS));
      setElapsedS(clamped);
      setIsComplete(clamped >= durationS);
      if (isRunning && !isPaused) {
        connectStreamFrom(clamped);
      } else {
        // Fetch a single SSE frame at the scrubbed timestamp
        const url = `${buildTelemetryStreamUrl({
          mode: 'demo',
          startS: clamped,
          intervalMs: 250,
        })}`.replace('max_ticks=400', 'max_ticks=1');
        const es = new EventSource(url);
        es.onmessage = (event) => {
          try {
            const frame = JSON.parse(event.data) as TelemetryFrame;
            setStage(frame.stage ?? 1);
            if (frame.phase_label) setPhaseLabel(frame.phase_label);
            if (frame.narrative) setNarrative(frame.narrative);
            onFrame(frame);
            checkMilestones(frame);
          } finally {
            es.close();
          }
        };
        es.onerror = () => es.close();
      }
    },
    [durationS, isRunning, isPaused, connectStreamFrom, onFrame, checkMilestones]
  );

  return {
    isRunning,
    isPaused,
    isComplete,
    elapsedS,
    durationS,
    progressPct: Math.min(100, (elapsedS / Math.max(durationS, 1)) * 100),
    stage,
    phaseLabel,
    narrative,
    streamConnected,
    start,
    pause,
    resume,
    stop,
    scrubTo,
  };
}
