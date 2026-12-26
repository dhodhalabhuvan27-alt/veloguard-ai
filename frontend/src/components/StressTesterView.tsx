import React, { useState } from 'react';
import { Pause, Play, RotateCcw, Square, Volume2 } from 'lucide-react';
import { computeRunwayOutcome } from '../lib/storyMath';
import type { JudgeDemoController } from '../hooks/useJudgeDemo';
import {
  RISK_STYLES,
  type CurveSeverity,
  type EvaluationRequest,
  type EvaluationResponse,
  type LightingCondition,
  type PresetScenario,
  type RiskLevel,
  type ScenariosPayload,
  type WeatherCondition,
  type ZoneType,
} from '../types/veloguard';

interface StressTesterViewProps {
  scenarios: ScenariosPayload;
  input: EvaluationRequest;
  evaluation: EvaluationResponse;
  hazardDistanceM: number;
  activePresetId: string | null;
  demo: JudgeDemoController;
  voiceSpeaking: boolean;
  onApplyPreset: (preset: PresetScenario) => void;
  onUpdateInput: (patch: Partial<EvaluationRequest>) => void;
  onHazardDistanceChange: (distanceM: number) => void;
  onSpeakAlert: () => void;
  onLogCurrentEvent: () => Promise<void>;
  onJumpToHud: () => void;
}

const CURVE_OPTIONS: { value: CurveSeverity; label: string }[] = [
  { value: 'straight', label: 'Straight' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'blind', label: 'Blind curve' },
];

const WEATHER_OPTIONS: { value: WeatherCondition; label: string }[] = [
  { value: 'clear', label: 'Clear' },
  { value: 'rain', label: 'Rain' },
  { value: 'fog', label: 'Fog' },
];

const LIGHTING_OPTIONS: { value: LightingCondition; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'dusk', label: 'Dusk' },
  { value: 'unlit_night', label: 'Unlit night' },
];

const ZONE_OPTIONS: { value: ZoneType; label: string }[] = [
  { value: 'open_highway', label: 'Open highway' },
  { value: 'village_crossing', label: 'Village crossing' },
  { value: 'blackspot', label: 'Blackspot' },
  { value: 'school_zone', label: 'School zone' },
];

const LEVEL_NAMES: Record<RiskLevel, string> = {
  SAFE: 'Safe',
  CAUTION: 'Caution',
  HIGH: 'High risk',
  CRITICAL: 'Critical',
};

export const StressTesterView: React.FC<StressTesterViewProps> = ({
  scenarios,
  input,
  evaluation,
  hazardDistanceM,
  activePresetId,
  demo,
  voiceSpeaking,
  onApplyPreset,
  onUpdateInput,
  onHazardDistanceChange,
  onSpeakAlert,
  onLogCurrentEvent,
  onJumpToHud,
}) => {
  const [logging, setLogging] = useState(false);
  const [loggedToast, setLoggedToast] = useState(false);
  const style = RISK_STYLES[evaluation.risk_level];

  const staticOutcome = computeRunwayOutcome(
    evaluation.posted_limit_kmh,
    evaluation.safe_braking_distance_m,
    evaluation.surface_mu,
    evaluation.reaction_time_s
  );
  const currentOutcome = computeRunwayOutcome(
    evaluation.current_speed_kmh,
    evaluation.safe_braking_distance_m,
    evaluation.surface_mu,
    evaluation.reaction_time_s
  );

  const handleLogClick = async () => {
    setLogging(true);
    try {
      await onLogCurrentEvent();
      setLoggedToast(true);
      window.setTimeout(() => setLoggedToast(false), 2600);
    } finally {
      setLogging(false);
    }
  };

  return (
    <div className="space-y-12">
      {/* Automated 75-second judge demo controls */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <h1 className="text-xl font-semibold text-[#f3f5f8]">Automated judge demo</h1>
            <p className="mt-1 text-sm text-[#9ba4b5]">{demo.narrative}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-sm text-[#9ba4b5] tabular-nums">
              {demo.elapsedS.toFixed(0)}s of {demo.durationS.toFixed(0)}s
            </span>

            {!demo.isRunning ? (
              <button
                type="button"
                onClick={demo.start}
                className="flex items-center gap-2 rounded bg-[#38bdf8] px-4 py-2 text-sm font-semibold text-[#0b0e14] transition-colors hover:bg-[#5ecbff]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>{demo.isComplete ? 'Replay demo' : 'Start demo'}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={demo.isPaused ? demo.resume : demo.pause}
                  className="flex items-center gap-1.5 rounded bg-[#1a2130] px-3.5 py-2 text-sm font-medium text-[#f3f5f8] hover:bg-[#242e42]"
                >
                  {demo.isPaused ? (
                    <Play className="h-3.5 w-3.5 fill-current" />
                  ) : (
                    <Pause className="h-3.5 w-3.5" />
                  )}
                  <span>{demo.isPaused ? 'Resume' : 'Pause'}</span>
                </button>
                <button
                  type="button"
                  onClick={demo.start}
                  className="flex items-center gap-1.5 rounded bg-[#1a2130] px-3 py-2 text-sm text-[#9ba4b5] hover:text-[#f3f5f8]"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Restart
                </button>
                <button
                  type="button"
                  onClick={demo.stop}
                  className="flex items-center gap-1.5 rounded bg-[#1a2130] px-3 py-2 text-sm text-[#9ba4b5] hover:text-[#e54d58]"
                >
                  <Square className="h-3 w-3 fill-current" /> Stop
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onJumpToHud}
              className="text-sm font-medium text-[#38bdf8] hover:underline"
            >
              Watch on HUD
            </button>
          </div>
        </div>

        <input
          type="range"
          min={0}
          max={demo.durationS}
          step={0.5}
          value={demo.elapsedS}
          onChange={(e) => demo.scrubTo(Number(e.target.value))}
          aria-label="Judge demo timeline scrubber"
          className="range-slider w-full"
        />

        <div className="grid gap-6 md:grid-cols-3">
          {scenarios.demo.stages.map((st) => {
            const active = demo.stage === st.id && (demo.isRunning || demo.elapsedS > 0);
            const targetStyle = RISK_STYLES[st.target_level];
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => demo.scrubTo(st.start_s + (st.id === 1 ? 4 : 5.2))}
                className="text-left transition-colors"
                style={{
                  borderBottom: `2px solid ${active ? targetStyle.color : '#1a2130'}`,
                  paddingBottom: '12px',
                }}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-[#f3f5f8]">{st.title}</span>
                  <span className="font-mono text-xs text-[#9ba4b5] tabular-nums">
                    {st.start_s}s to {st.end_s}s
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#6c7689]">{st.subtitle}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Preset scenarios */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-[#f3f5f8]">Preset scenarios</h2>
        <div className="grid gap-5 md:grid-cols-3">
          {scenarios.presets.map((preset) => {
            const selected = activePresetId === preset.id;
            const toneColor =
              preset.id === 'clear_highway'
                ? RISK_STYLES.SAFE.color
                : preset.id === 'rainy_blind_curve'
                  ? RISK_STYLES.HIGH.color
                  : RISK_STYLES.CRITICAL.color;

            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyPreset(preset)}
                className="flat-surface p-5 text-left transition-colors hover:bg-[#161c2a]"
                style={{
                  borderBottom: `2px solid ${selected ? toneColor : 'transparent'}`,
                }}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-[#f3f5f8]">{preset.name}</span>
                  <span className="font-mono text-xs text-[#9ba4b5] tabular-nums">
                    {preset.current_speed_kmh} km/h
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#9ba4b5]">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Creative side-by-side consequence comparison */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-[#f3f5f8]">
          What happens if a driver trusts the static sign instead of VeloGuard
        </h2>
        <div className="grid gap-5 md:grid-cols-2">
          <div className="flat-surface p-5" style={{ borderLeft: '4px solid #e54d58' }}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-semibold text-[#f3f5f8]">
                Following the static {Math.round(evaluation.posted_limit_kmh)} km/h sign
              </span>
              <span className="font-mono text-sm font-semibold text-[#e54d58] tabular-nums">
                {staticOutcome.stopsInTime
                  ? 'Stops safely'
                  : `${Math.round(staticOutcome.impactSpeedKmh)} km/h at hazard`}
              </span>
            </div>
            <p className="mt-2 text-sm text-[#c6cedc]">
              {staticOutcome.stopsInTime
                ? 'On this road right now, the posted limit still leaves enough stopping room'
                : staticOutcome.summaryText}
            </p>
          </div>

          <div className="flat-surface p-5" style={{ borderLeft: '4px solid #1fb47f' }}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-semibold text-[#f3f5f8]">
                Following VeloGuard at {evaluation.recommended_safe_speed_kmh} km/h
              </span>
              <span className="font-mono text-sm font-semibold text-[#1fb47f] tabular-nums">
                0 km/h at hazard
              </span>
            </div>
            <p className="mt-2 text-sm text-[#c6cedc]">
              Stops in {evaluation.safe_braking_distance_m.toFixed(1)} m instead of{' '}
              {evaluation.estimated_braking_distance_m.toFixed(1)} m at your current speed
              {evaluation.braking_distance_saved_m >= 1
                ? `, freeing ${evaluation.braking_distance_saved_m.toFixed(0)} m of safety margin`
                : ''}
            </p>
          </div>
        </div>
      </section>

      {/* Manual controls and live readout */}
      <section className="grid gap-12 lg:grid-cols-12">
        <div className="space-y-7 lg:col-span-7">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-base font-semibold text-[#f3f5f8]">Manual condition controls</h2>
            <button
              type="button"
              onClick={onSpeakAlert}
              className="flex items-center gap-1.5 text-sm font-medium text-[#38bdf8] hover:underline"
            >
              <Volume2 className="h-4 w-4" />
              <span>{voiceSpeaking ? 'Speaking' : 'Test voice'}</span>
            </button>
          </div>

          <div className="grid gap-6 sm:grid-cols-3">
            <label className="block space-y-2.5">
              <div className="flex justify-between text-sm tabular-nums">
                <span className="text-[#9ba4b5]">Current speed</span>
                <span className="font-mono font-semibold text-[#f3f5f8]">
                  {Math.round(input.current_speed_kmh)} km/h
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={130}
                step={1}
                value={input.current_speed_kmh}
                onChange={(e) => onUpdateInput({ current_speed_kmh: Number(e.target.value) })}
                className="range-slider w-full"
              />
            </label>

            <label className="block space-y-2.5">
              <div className="flex justify-between text-sm tabular-nums">
                <span className="text-[#9ba4b5]">Posted limit</span>
                <span className="font-mono font-semibold text-[#f3f5f8]">
                  {Math.round(input.posted_limit_kmh)} km/h
                </span>
              </div>
              <input
                type="range"
                min={30}
                max={120}
                step={5}
                value={input.posted_limit_kmh}
                onChange={(e) => onUpdateInput({ posted_limit_kmh: Number(e.target.value) })}
                className="range-slider w-full"
              />
            </label>

            <label className="block space-y-2.5">
              <div className="flex justify-between text-sm tabular-nums">
                <span className="text-[#9ba4b5]">Hazard distance</span>
                <span className="font-mono font-semibold text-[#f3f5f8]">
                  {Math.round(hazardDistanceM)} m
                </span>
              </div>
              <input
                type="range"
                min={20}
                max={1000}
                step={10}
                value={hazardDistanceM}
                onChange={(e) => onHazardDistanceChange(Number(e.target.value))}
                className="range-slider w-full"
              />
            </label>
          </div>

          <div className="grid gap-7 sm:grid-cols-2">
            <OptionGroup
              label="Curve severity"
              options={CURVE_OPTIONS}
              value={input.curve_severity}
              onChange={(val) => onUpdateInput({ curve_severity: val as CurveSeverity })}
            />
            <OptionGroup
              label="Weather"
              options={WEATHER_OPTIONS}
              value={input.weather}
              onChange={(val) => onUpdateInput({ weather: val as WeatherCondition })}
            />
            <OptionGroup
              label="Lighting"
              options={LIGHTING_OPTIONS}
              value={input.lighting}
              onChange={(val) => onUpdateInput({ lighting: val as LightingCondition })}
            />
            <OptionGroup
              label="Zone type"
              options={ZONE_OPTIONS}
              value={input.zone_type}
              onChange={(val) => onUpdateInput({ zone_type: val as ZoneType })}
            />
          </div>
        </div>

        {/* Live output panel */}
        <div className="flat-surface flex flex-col justify-between space-y-6 p-6 lg:col-span-5">
          <div className="space-y-6">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-base font-semibold text-[#f3f5f8]">Model output</h2>
              <span className="font-mono text-sm font-semibold tabular-nums" style={{ color: style.color }}>
                {LEVEL_NAMES[evaluation.risk_level]} {evaluation.risk_score}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-6">
              <div>
                <div className="text-xs text-[#9ba4b5]">Static posted sign</div>
                <div className="mt-1 font-mono text-3xl font-semibold text-[#9ba4b5] tabular-nums">
                  {Math.round(evaluation.posted_limit_kmh)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#9ba4b5]">Dynamic safe speed</div>
                <div className="mt-1 font-mono text-3xl font-semibold text-[#f3f5f8] tabular-nums">
                  {evaluation.recommended_safe_speed_kmh}
                </div>
              </div>
            </div>

            <div className="space-y-3 text-sm">
              <div>
                <div className="text-xs text-[#9ba4b5]">Safe speed calculation</div>
                <div className="mt-0.5 font-mono text-[#f3f5f8] tabular-nums">
                  {Math.round(evaluation.posted_limit_kmh)} ×{' '}
                  {evaluation.factor_breakdown.map((f) => f.multiplier.toFixed(2)).join(' × ')} ={' '}
                  {evaluation.raw_safe_speed_kmh.toFixed(1)}, rounded down to{' '}
                  {evaluation.recommended_safe_speed_kmh} km/h
                </div>
              </div>

              <div>
                <div className="text-xs text-[#9ba4b5]">Current speed outcome</div>
                <div className="mt-0.5 font-medium" style={{ color: currentOutcome.stopsInTime ? '#1fb47f' : '#e54d58' }}>
                  {currentOutcome.summaryText}
                </div>
              </div>

              <div>
                <div className="text-xs text-[#9ba4b5]">Voice advisory</div>
                <p className="mt-0.5 text-[#f3f5f8]">{evaluation.voice_prompt}</p>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={logging}
            onClick={() => void handleLogClick()}
            className="w-full rounded bg-[#1fb47f] px-4 py-2.5 text-sm font-semibold text-[#0b0e14] transition-colors hover:bg-[#31c992] disabled:opacity-60"
          >
            {loggedToast
              ? 'Logged to analytics'
              : logging
                ? 'Logging event'
                : 'Log event to analytics'}
          </button>
        </div>
      </section>
    </div>
  );
};

interface OptionGroupProps {
  label: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}

const OptionGroup: React.FC<OptionGroupProps> = ({ label, options, value, onChange }) => (
  <div>
    <div className="mb-2 text-sm text-[#9ba4b5]">{label}</div>
    <div className="flex flex-wrap gap-2">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`rounded px-3 py-1.5 text-sm font-medium transition-colors ${
              active
                ? 'bg-[#38bdf8] text-[#0b0e14]'
                : 'bg-[#121722] text-[#9ba4b5] hover:bg-[#1a2130] hover:text-[#f3f5f8]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  </div>
);
