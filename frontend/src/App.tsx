import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AdminPortalView } from './components/AdminPortalView';
import { AuthorityAnalyticsView } from './components/AuthorityAnalyticsView';
import { DriverHudView } from './components/DriverHudView';
import { StressTesterView } from './components/StressTesterView';
import { TopHeader, type TabId } from './components/TopHeader';
import { useAlertCenter } from './hooks/useAlertCenter';
import { useJudgeDemo } from './hooks/useJudgeDemo';
import { findNearestHazard, useLiveGps, type LiveGpsFix } from './hooks/useLiveGps';
import { useVoiceAlerts } from './hooks/useVoiceAlerts';
import {
  checkHealth,
  evaluateRisk,
  fetchAnalytics,
  fetchAuthMe,
  fetchScenarios,
  recordAnalyticsEvent,
  resetAnalytics,
  type AuthMeResponse,
  type PlannedRouteResponse,
} from './lib/api';
import type {
  AnalyticsSnapshot,
  CorridorSegment,
  EvaluationRequest,
  EvaluationResponse,
  PresetScenario,
  ScenariosPayload,
  TelemetryFrame,
} from './types/veloguard';

const DEFAULT_INPUT: EvaluationRequest = {
  current_speed_kmh: 84,
  posted_limit_kmh: 90,
  curve_severity: 'straight',
  weather: 'clear',
  lighting: 'day',
  zone_type: 'open_highway',
  hazard_distance_m: 850,
  segment_id: 'SEG-1',
  hazard_label: 'Clear Highway Sector',
};

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('hud');
  const [apiOnline, setApiOnline] = useState(false);
  const [scenarios, setScenarios] = useState<ScenariosPayload | null>(null);
  const [baseScenarios, setBaseScenarios] = useState<ScenariosPayload | null>(null);
  const [isCustomRoute, setIsCustomRoute] = useState(false);
  const [customRouteDurationMin, setCustomRouteDurationMin] = useState<number | undefined>(undefined);
  const [analytics, setAnalytics] = useState<AnalyticsSnapshot | null>(null);
  const [auth, setAuth] = useState<AuthMeResponse>({
    authenticated: false,
    email: null,
    role: null,
    auth_configured: false,
    admin_email_configured: false,
    password_configured: false,
    session_secret_configured: false,
  });
  const [loadError, setLoadError] = useState<string | null>(null);

  const [input, setInput] = useState<EvaluationRequest>(DEFAULT_INPUT);
  const [evaluation, setEvaluation] = useState<EvaluationResponse | null>(null);
  const [distanceKm, setDistanceKm] = useState(0.9);
  const [activeSegmentId, setActiveSegmentId] = useState('SEG-1');
  const [hazardDistanceM, setHazardDistanceM] = useState(850);
  const [hazardLabel, setHazardLabel] = useState('Clear Highway Sector');
  const [activePresetId, setActivePresetId] = useState<string | null>('clear_highway');
  const [brakingActive, setBrakingActive] = useState(false);

  const voice = useVoiceAlerts();
  const alertCenter = useAlertCenter();
  const evalSeqRef = useRef(0);
  const brakeTimerRef = useRef<number | null>(null);
  const inputRef = useRef<EvaluationRequest>(input);
  inputRef.current = input;
  const scenariosRef = useRef<ScenariosPayload | null>(scenarios);
  scenariosRef.current = scenarios;

  const cancelBrakingAnim = useCallback(() => {
    if (brakeTimerRef.current !== null) {
      window.clearInterval(brakeTimerRef.current);
      brakeTimerRef.current = null;
    }
    setBrakingActive(false);
  }, []);

  useEffect(() => {
    return () => cancelBrakingAnim();
  }, [cancelBrakingAnim]);

  const refreshAnalytics = useCallback(() => {
    void fetchAnalytics()
      .then((snap) => setAnalytics(snap))
      .catch(() => {
        // ignore transient errors
      });
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const me = await fetchAuthMe();
      setAuth(me);
    } catch {
      // ignore transient errors
    }
  }, []);

  const refreshConfigData = useCallback(async () => {
    try {
      const [sc, an, ev] = await Promise.all([
        fetchScenarios(),
        fetchAnalytics(),
        evaluateRisk(inputRef.current),
      ]);
      setBaseScenarios(sc);
      if (!isCustomRoute) {
        setScenarios(sc);
      }
      setAnalytics(an);
      setEvaluation(ev);
    } catch {
      // ignore transient errors
    }
  }, [isCustomRoute]);

  useEffect(() => {
    let mounted = true;
    async function bootstrap() {
      try {
        const [, sc, an, ev, me] = await Promise.all([
          checkHealth(),
          fetchScenarios(),
          fetchAnalytics(),
          evaluateRisk(DEFAULT_INPUT),
          fetchAuthMe(),
        ]);
        if (!mounted) return;
        setApiOnline(true);
        setScenarios(sc);
        setBaseScenarios(sc);
        setAnalytics(an);
        setEvaluation(ev);
        setAuth(me);
        setLoadError(null);
      } catch (err) {
        if (!mounted) return;
        setApiOnline(false);
        setLoadError(
          err instanceof Error
            ? `Backend unreachable: ${err.message}`
            : 'Unable to reach VeloGuard AI backend'
        );
      }
    }
    void bootstrap();
    return () => {
      mounted = false;
    };
  }, []);

  const handleDemoFrame = useCallback((frame: TelemetryFrame) => {
    setInput(frame.input);
    setEvaluation(frame.evaluation);
    setDistanceKm(frame.distance_km);
    setActiveSegmentId(frame.segment_id);
    setHazardDistanceM(frame.hazard_distance_m);
    setHazardLabel(frame.hazard_label);
    setActivePresetId(null);
    setApiOnline(true);
    if (frame.evaluation.risk_level === 'HIGH' || frame.evaluation.risk_level === 'CRITICAL') {
      alertCenter.pushAlert(
        {
          hazardLabel: frame.hazard_label,
          riskLevel: frame.evaluation.risk_level,
          riskScore: frame.evaluation.risk_score,
          currentSpeedKmh: frame.evaluation.current_speed_kmh,
          safeSpeedKmh: frame.evaluation.recommended_safe_speed_kmh,
          message: frame.evaluation.advisory_message,
          source: 'demo',
        },
        `demo-${frame.segment_id}-${frame.evaluation.risk_level}`
      );
    }
  }, [alertCenter]);

  const demo = useJudgeDemo({
    scenarios,
    onFrame: handleDemoFrame,
    onVoiceTrigger: (text, level, key) => {
      voice.triggerAlert(text, level, key);
    },
    onAnalyticsUpdated: refreshAnalytics,
  });

  const runEvaluation = useCallback(
    (
      nextInput: EvaluationRequest,
      triggerVoiceOnSevere = false,
      alertSource: 'gps' | 'demo' | 'manual' = 'manual'
    ) => {
      const seq = ++evalSeqRef.current;
      void evaluateRisk(nextInput)
        .then((res) => {
          if (seq !== evalSeqRef.current) return;
          setApiOnline(true);
          setEvaluation(res);
          if (res.risk_level === 'HIGH' || res.risk_level === 'CRITICAL') {
            alertCenter.pushAlert(
              {
                hazardLabel: nextInput.hazard_label || 'Active hazard zone',
                riskLevel: res.risk_level,
                riskScore: res.risk_score,
                currentSpeedKmh: res.current_speed_kmh,
                safeSpeedKmh: res.recommended_safe_speed_kmh,
                message: res.advisory_message,
                source: alertSource,
              },
              `${alertSource}-${nextInput.segment_id || nextInput.zone_type}-${res.risk_level}`
            );
            if (triggerVoiceOnSevere) {
              voice.triggerAlert(
                res.voice_prompt,
                res.risk_level,
                `${alertSource}-${nextInput.segment_id || nextInput.zone_type}-${res.risk_level}`
              );
            }
          }
        })
        .catch(() => {
          setApiOnline(false);
        });
    },
    [alertCenter, voice]
  );

  const handleGpsFix = useCallback(
    (fix: LiveGpsFix) => {
      if (demo.isRunning) demo.pause();
      const sc = scenariosRef.current;
      const current = inputRef.current;
      let nextInput: EvaluationRequest = {
        ...current,
        current_speed_kmh: fix.speedKmh,
      };

      if (sc) {
        const nearest = findNearestHazard(fix.lat, fix.lng, sc.segments);
        if (nearest && nearest.distanceM <= 2500) {
          const seg = nearest.segment;
          const midKm = (seg.start_km + seg.end_km) / 2;
          setDistanceKm(midKm);
          setActiveSegmentId(seg.id);
          setHazardDistanceM(Math.round(nearest.distanceM));
          setHazardLabel(seg.hazard_label);
          nextInput = {
            ...nextInput,
            posted_limit_kmh: seg.posted_limit_kmh,
            curve_severity: seg.curve_severity,
            zone_type: seg.zone_type,
            hazard_distance_m: Math.round(nearest.distanceM),
            segment_id: seg.id,
            hazard_label: seg.hazard_label,
          };
        }
      }

      setInput(nextInput);
      setActivePresetId(null);
      runEvaluation(nextInput, true, 'gps');
    },
    [demo, runEvaluation]
  );

  const gps = useLiveGps({ onFix: handleGpsFix });

  const handleApplyPreset = useCallback(
    (preset: PresetScenario) => {
      cancelBrakingAnim();
      if (demo.isRunning) demo.stop();
      const nextInput: EvaluationRequest = {
        current_speed_kmh: preset.current_speed_kmh,
        posted_limit_kmh: preset.posted_limit_kmh,
        curve_severity: preset.curve_severity,
        weather: preset.weather,
        lighting: preset.lighting,
        zone_type: preset.zone_type,
        hazard_distance_m: preset.hazard_distance_m,
        segment_id: preset.segment_id,
        hazard_label: preset.hazard_label,
      };
      setInput(nextInput);
      setDistanceKm(preset.distance_km);
      setActiveSegmentId(preset.segment_id);
      setHazardDistanceM(preset.hazard_distance_m);
      setHazardLabel(preset.hazard_label);
      setActivePresetId(preset.id);
      runEvaluation(nextInput, true);
    },
    [cancelBrakingAnim, demo, runEvaluation]
  );

  const handleUpdateInput = useCallback(
    (patch: Partial<EvaluationRequest>) => {
      cancelBrakingAnim();
      if (demo.isRunning) demo.pause();
      setActivePresetId(null);
      setInput((prev) => {
        const next: EvaluationRequest = {
          ...prev,
          ...patch,
          hazard_distance_m: hazardDistanceM,
        };
        runEvaluation(next, false);
        return next;
      });
    },
    [cancelBrakingAnim, demo, hazardDistanceM, runEvaluation]
  );

  const handleHazardDistanceChange = useCallback(
    (distM: number) => {
      cancelBrakingAnim();
      if (demo.isRunning) demo.pause();
      setHazardDistanceM(distM);
      setActivePresetId(null);
      setInput((prev) => {
        const next = { ...prev, hazard_distance_m: distM };
        runEvaluation(next, false);
        return next;
      });
    },
    [cancelBrakingAnim, demo, runEvaluation]
  );

  const handleSelectSegment = useCallback(
    (segment: CorridorSegment) => {
      cancelBrakingAnim();
      if (demo.isRunning) demo.pause();
      const midKm = (segment.start_km + segment.end_km) / 2;
      const dist = segment.hazard_type ? 220 : 800;
      const nextInput: EvaluationRequest = {
        current_speed_kmh: segment.typical_speed_kmh,
        posted_limit_kmh: segment.posted_limit_kmh,
        curve_severity: segment.curve_severity,
        weather: segment.weather,
        lighting: segment.lighting,
        zone_type: segment.zone_type,
        hazard_distance_m: dist,
        segment_id: segment.id,
        hazard_label: segment.hazard_label,
      };
      setInput(nextInput);
      setDistanceKm(midKm);
      setActiveSegmentId(segment.id);
      setHazardDistanceM(dist);
      setHazardLabel(segment.hazard_label);
      setActivePresetId(null);
      runEvaluation(nextInput, Boolean(segment.hazard_type));
    },
    [cancelBrakingAnim, demo, runEvaluation]
  );

  const handleScrubDistance = useCallback(
    (nextKm: number) => {
      if (!scenarios) return;
      cancelBrakingAnim();
      if (demo.isRunning) demo.pause();
      setDistanceKm(nextKm);
      const seg =
        scenarios.segments.find((s) => nextKm >= s.start_km && nextKm <= s.end_km) ||
        scenarios.segments[scenarios.segments.length - 1];

      if (seg.id !== activeSegmentId) {
        const dist = seg.hazard_type ? 240 : 800;
        const nextInput: EvaluationRequest = {
          current_speed_kmh: seg.typical_speed_kmh,
          posted_limit_kmh: seg.posted_limit_kmh,
          curve_severity: seg.curve_severity,
          weather: seg.weather,
          lighting: seg.lighting,
          zone_type: seg.zone_type,
          hazard_distance_m: dist,
          segment_id: seg.id,
          hazard_label: seg.hazard_label,
        };
        setActiveSegmentId(seg.id);
        setHazardDistanceM(dist);
        setHazardLabel(seg.hazard_label);
        setInput(nextInput);
        setActivePresetId(null);
        runEvaluation(nextInput, false);
      }
    },
    [scenarios, cancelBrakingAnim, demo, activeSegmentId, runEvaluation]
  );

  /** Smooth interactive deceleration when clicking "Slow to XX km/h" on the HUD. */
  const handleApplySafeSpeed = useCallback(() => {
    if (!evaluation) return;
    cancelBrakingAnim();
    if (demo.isRunning) demo.pause();

    const startSpeed = input.current_speed_kmh;
    const targetSpeed = evaluation.recommended_safe_speed_kmh;
    const savedAtStart = evaluation.braking_distance_saved_m;
    const startRisk = evaluation.risk_score;
    const startLevel = evaluation.risk_level;
    if (startSpeed <= targetSpeed) return;

    setBrakingActive(true);
    const steps = 16;
    let step = 0;

    brakeTimerRef.current = window.setInterval(() => {
      step += 1;
      const frac = Math.min(1, step / steps);
      // Smooth ease-out braking curve
      const eased = 1 - Math.pow(1 - frac, 2);
      const speed = Number((startSpeed + (targetSpeed - startSpeed) * eased).toFixed(1));
      const nextInput: EvaluationRequest = {
        ...input,
        current_speed_kmh: speed,
        hazard_distance_m: hazardDistanceM,
      };
      setInput(nextInput);
      runEvaluation(nextInput, false);

      if (step >= steps) {
        cancelBrakingAnim();
        void recordAnalyticsEvent({
          segment_id: activeSegmentId,
          current_speed_kmh: startSpeed,
          posted_limit_kmh: input.posted_limit_kmh,
          recommended_safe_speed_kmh: targetSpeed,
          braking_distance_saved_m: savedAtStart,
          risk_score: startRisk,
          risk_level: startLevel,
          weather: input.weather,
          lighting: input.lighting,
          curve_severity: input.curve_severity,
          zone_type: input.zone_type,
          action_taken: 'Driver slowed to safe speed',
          prevented: true,
          source: 'stress_test',
        }).then(() => refreshAnalytics());
      }
    }, 65);
  }, [
    evaluation,
    cancelBrakingAnim,
    demo,
    input,
    hazardDistanceM,
    runEvaluation,
    activeSegmentId,
    refreshAnalytics,
  ]);

  const handleSpeakNow = useCallback(() => {
    if (!evaluation) return;
    if (voice.muted) voice.setMuted(false);
    voice.triggerAlert(
      evaluation.voice_prompt,
      evaluation.risk_level,
      `manual-btn-${Date.now()}`,
      true
    );
  }, [evaluation, voice]);

  const handleLogCurrentEvent = useCallback(async () => {
    if (!evaluation) return;
    await recordAnalyticsEvent({
      segment_id: activeSegmentId,
      current_speed_kmh: evaluation.current_speed_kmh,
      posted_limit_kmh: evaluation.posted_limit_kmh,
      recommended_safe_speed_kmh: evaluation.recommended_safe_speed_kmh,
      braking_distance_saved_m: evaluation.braking_distance_saved_m,
      risk_score: evaluation.risk_score,
      risk_level: evaluation.risk_level,
      weather: input.weather,
      lighting: input.lighting,
      curve_severity: input.curve_severity,
      zone_type: input.zone_type,
      action_taken:
        evaluation.risk_level === 'CRITICAL'
          ? 'Manual critical intervention'
          : evaluation.risk_level === 'HIGH'
            ? 'Manual voice warning logged'
            : 'Manual stress-test snapshot',
      prevented: evaluation.risk_level !== 'SAFE',
      source: 'stress_test',
    });
    refreshAnalytics();
  }, [evaluation, activeSegmentId, input, refreshAnalytics]);

  const handleResetAnalytics = useCallback(async () => {
    const res = await resetAnalytics();
    setAnalytics(res.analytics);
  }, []);

  const handleStartDemoFromHeader = useCallback(() => {
    cancelBrakingAnim();
    if (baseScenarios && isCustomRoute) {
      setScenarios(baseScenarios);
      setIsCustomRoute(false);
      setCustomRouteDurationMin(undefined);
    }
    setActiveTab('hud');
    demo.start();
  }, [cancelBrakingAnim, baseScenarios, isCustomRoute, demo]);

  const handleRoutePlanned = useCallback(
    (route: PlannedRouteResponse) => {
      cancelBrakingAnim();
      if (demo.isRunning) demo.stop();
      setScenarios((prev) =>
        prev
          ? {
              ...prev,
              corridor: route.corridor,
              segments: route.segments,
            }
          : prev
      );
      setIsCustomRoute(true);
      setCustomRouteDurationMin(route.summary.duration_min);
      const firstSeg = route.segments[0];
      if (firstSeg) {
        const nextInput: EvaluationRequest = {
          current_speed_kmh: firstSeg.typical_speed_kmh,
          posted_limit_kmh: firstSeg.posted_limit_kmh,
          curve_severity: firstSeg.curve_severity,
          weather: firstSeg.weather,
          lighting: firstSeg.lighting,
          zone_type: firstSeg.zone_type,
          hazard_distance_m: firstSeg.hazard_type ? 240 : 800,
          segment_id: firstSeg.id,
          hazard_label: firstSeg.hazard_label,
        };
        setInput(nextInput);
        setDistanceKm(0.0);
        setActiveSegmentId(firstSeg.id);
        setHazardDistanceM(firstSeg.hazard_type ? 240 : 800);
        setHazardLabel(firstSeg.hazard_label);
        setActivePresetId(null);
        runEvaluation(nextInput, Boolean(firstSeg.hazard_type), 'manual');
      }
    },
    [cancelBrakingAnim, demo, runEvaluation]
  );

  const handleResetToDemoCorridor = useCallback(() => {
    if (!baseScenarios) return;
    cancelBrakingAnim();
    setScenarios(baseScenarios);
    setIsCustomRoute(false);
    setCustomRouteDurationMin(undefined);
    setInput(DEFAULT_INPUT);
    setDistanceKm(0.9);
    setActiveSegmentId('SEG-1');
    setHazardDistanceM(850);
    setHazardLabel('Clear Highway Sector');
    setActivePresetId('clear_highway');
    runEvaluation(DEFAULT_INPUT, false, 'manual');
  }, [baseScenarios, cancelBrakingAnim, runEvaluation]);

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0e14] p-6">
        <div className="flat-surface max-w-md p-6 text-center">
          <h1 className="text-lg font-semibold text-[#f3f5f8]">VeloGuard AI backend unavailable</h1>
          <p className="mt-2 text-sm text-[#e54d58]">{loadError}</p>
          <p className="mt-3 text-xs text-[#9ba4b5]">
            Start both servers with ./start.sh and reload this page
          </p>
        </div>
      </div>
    );
  }

  if (!scenarios || !evaluation || !analytics) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0e14] p-6">
        <p className="text-sm text-[#9ba4b5]">Loading VeloGuard AI</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b0e14] text-[#f3f5f8]">
      <TopHeader
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
          if (tab === 'analytics') refreshAnalytics();
        }}
        apiOnline={apiOnline}
        riskLevel={evaluation.risk_level}
        riskScore={evaluation.risk_score}
        demoRunning={demo.isRunning}
        demoPaused={demo.isPaused}
        demoProgressPct={demo.progressPct}
        onStartDemo={handleStartDemoFromHeader}
        onPauseDemo={demo.pause}
        onResumeDemo={demo.resume}
        onStopDemo={demo.stop}
        voiceMuted={voice.muted}
        voiceSpeaking={voice.isSpeaking}
        onToggleMute={voice.toggleMute}
        gpsActive={gps.active}
        onToggleGps={gps.toggle}
      />

      <main className="mx-auto max-w-[1360px] px-6 py-8">
        {activeTab === 'hud' && (
          <DriverHudView
            scenarios={scenarios}
            input={input}
            evaluation={evaluation}
            distanceKm={distanceKm}
            activeSegmentId={activeSegmentId}
            hazardDistanceM={hazardDistanceM}
            hazardLabel={hazardLabel}
            voiceSpeaking={voice.isSpeaking}
            brakingActive={brakingActive}
            gps={gps}
            alerts={alertCenter.alerts}
            notificationStatus={alertCenter.notificationStatus}
            onRequestNotifications={() => void alertCenter.requestNotifications()}
            onClearAlerts={alertCenter.clearAlerts}
            onSpeakAlert={handleSpeakNow}
            onApplySafeSpeed={handleApplySafeSpeed}
            onSelectSegment={handleSelectSegment}
            onScrubDistance={handleScrubDistance}
            onUpdateInput={handleUpdateInput}
            isCustomRoute={isCustomRoute}
            customRouteDurationMin={customRouteDurationMin}
            onRoutePlanned={handleRoutePlanned}
            onResetToDemoCorridor={handleResetToDemoCorridor}
            demo={demo}
            onOpenTester={() => setActiveTab('tester')}
          />
        )}

        {activeTab === 'tester' && (
          <StressTesterView
            scenarios={scenarios}
            input={input}
            evaluation={evaluation}
            hazardDistanceM={hazardDistanceM}
            activePresetId={activePresetId}
            demo={demo}
            voiceSpeaking={voice.isSpeaking}
            onApplyPreset={handleApplyPreset}
            onUpdateInput={handleUpdateInput}
            onHazardDistanceChange={handleHazardDistanceChange}
            onSpeakAlert={handleSpeakNow}
            onLogCurrentEvent={handleLogCurrentEvent}
            onJumpToHud={() => setActiveTab('hud')}
          />
        )}

        {activeTab === 'analytics' && (
          <AuthorityAnalyticsView
            analytics={analytics}
            isAdmin={auth.authenticated}
            onReset={handleResetAnalytics}
            onRefresh={refreshAnalytics}
            onOpenAdmin={() => setActiveTab('admin')}
          />
        )}

        {activeTab === 'admin' && (
          <AdminPortalView
            auth={auth}
            onAuthChanged={refreshAuth}
            onConfigUpdated={refreshConfigData}
          />
        )}
      </main>
    </div>
  );
}

export default App;
