import React from 'react';
import { buildPlainExplanation } from '../lib/storyMath';
import { BrakingComparisonBar } from './BrakingComparisonBar';
import { CorridorMap } from './CorridorMap';
import { FactorBreakdown } from './FactorBreakdown';
import { HazardBanner } from './HazardBanner';
import { RiskScoreRing } from './RiskScoreRing';
import { RoutePlannerBar } from './RoutePlannerBar';
import { SpeedometerGauge } from './SpeedometerGauge';
import { ZoneActionGuide } from './ZoneActionGuide';
import type { PlannedRouteResponse } from '../lib/api';
import type { JudgeDemoController } from '../hooks/useJudgeDemo';
import type { ActiveAlertItem, NotificationStatus } from '../hooks/useAlertCenter';
import type { LiveGpsState } from '../hooks/useLiveGps';
import { RISK_STYLES, type CorridorSegment, type CurveSeverity, type EvaluationRequest, type EvaluationResponse, type LightingCondition, type RiskLevel, type ScenariosPayload, type WeatherCondition, type ZoneType } from '../types/veloguard';

interface DriverHudViewProps {
  scenarios: ScenariosPayload;
  input: EvaluationRequest;
  evaluation: EvaluationResponse;
  distanceKm: number;
  activeSegmentId: string;
  hazardDistanceM: number;
  hazardLabel: string;
  voiceSpeaking: boolean;
  brakingActive: boolean;
  gps: LiveGpsState;
  alerts: ActiveAlertItem[];
  notificationStatus: NotificationStatus;
  onRequestNotifications: () => void;
  onClearAlerts: () => void;
  onSpeakAlert: () => void;
  onApplySafeSpeed: () => void;
  onSelectSegment: (segment: CorridorSegment) => void;
  onScrubDistance: (distanceKm: number) => void;
  onUpdateInput: (patch: Partial<EvaluationRequest>) => void;
  isCustomRoute: boolean;
  customRouteDurationMin?: number;
  onRoutePlanned: (route: PlannedRouteResponse) => void;
  onResetToDemoCorridor: () => void;
  demo: JudgeDemoController;
  onOpenTester: () => void;
}

const WEATHER_CHOICES: { value: WeatherCondition; label: string }[] = [
  { value: 'clear', label: 'Clear' },
  { value: 'rain', label: 'Rain' },
  { value: 'fog', label: 'Fog' },
];

const LIGHTING_CHOICES: { value: LightingCondition; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'dusk', label: 'Dusk' },
  { value: 'unlit_night', label: 'Unlit night' },
];

const CURVE_CHOICES: { value: CurveSeverity; label: string }[] = [
  { value: 'straight', label: 'Straight' },
  { value: 'moderate', label: 'Moderate curve' },
  { value: 'blind', label: 'Blind curve' },
];

const ZONE_CHOICES: { value: ZoneType; label: string }[] = [
  { value: 'open_highway', label: 'Open highway' },
  { value: 'village_crossing', label: 'Village crossing' },
  { value: 'school_zone', label: 'School zone' },
  { value: 'blackspot', label: 'Blackspot' },
];

export const DriverHudView: React.FC<DriverHudViewProps> = ({
  scenarios,
  input,
  evaluation,
  distanceKm,
  activeSegmentId,
  hazardDistanceM,
  hazardLabel,
  voiceSpeaking,
  brakingActive,
  gps,
  alerts,
  notificationStatus,
  onRequestNotifications,
  onClearAlerts,
  onSpeakAlert,
  onApplySafeSpeed,
  onSelectSegment,
  onScrubDistance,
  onUpdateInput,
  isCustomRoute,
  customRouteDurationMin,
  onRoutePlanned,
  onResetToDemoCorridor,
  demo,
  onOpenTester,
}) => {
  const plainExplanation = buildPlainExplanation(input, evaluation);
  const currentSegment =
    scenarios.segments.find((s) => s.id === activeSegmentId) || scenarios.segments[0];

  return (
    <div className="space-y-10">
      {/* Quiet demo playback bar */}
      {(demo.isRunning || demo.isComplete) && (
        <div className="flex flex-wrap items-baseline justify-between gap-4 text-sm">
          <div className="flex flex-wrap items-baseline gap-3">
            <span className="font-mono font-semibold text-[#38bdf8] tabular-nums">
              {Math.round(demo.elapsedS)}s of {Math.round(demo.durationS)}s
            </span>
            <span className="text-[#f3f5f8]">{demo.narrative}</span>
          </div>

          <div className="flex items-center gap-4">
            {scenarios.demo.stages.map((st) => {
              const active = demo.stage === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => demo.scrubTo(st.start_s + 0.5)}
                  className={`pb-0.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-b border-[#38bdf8] text-[#f3f5f8]'
                      : 'text-[#6c7689] hover:text-[#f3f5f8]'
                  }`}
                >
                  {st.title}
                </button>
              );
            })}
            <button
              type="button"
              onClick={onOpenTester}
              className="text-xs font-medium text-[#38bdf8] hover:underline"
            >
              Open controls
            </button>
          </div>
        </div>
      )}

      {/* Proactive advisory with human explanation and one-click slow-down */}
      <HazardBanner
        hazardLabel={hazardLabel}
        hazardDistanceM={hazardDistanceM}
        riskLevel={evaluation.risk_level}
        recommendedSafeSpeed={evaluation.recommended_safe_speed_kmh}
        speedExcess={evaluation.speed_excess_kmh}
        zoneAction={currentSegment?.driver_action}
        plainExplanation={plainExplanation}
        voicePrompt={evaluation.voice_prompt}
        voiceSpeaking={voiceSpeaking}
        brakingActive={brakingActive}
        onSpeakAlert={onSpeakAlert}
        onApplySafeSpeed={onApplySafeSpeed}
      />

      {/* Interactive gauges and overhead stopping runway */}
      <div className="grid gap-10 lg:grid-cols-3">
        <SpeedometerGauge
          currentSpeed={evaluation.current_speed_kmh}
          safeSpeed={evaluation.recommended_safe_speed_kmh}
          postedLimit={evaluation.posted_limit_kmh}
          speedExcess={evaluation.speed_excess_kmh}
          riskLevel={evaluation.risk_level}
          gpsActive={gps.active}
          onToggleGps={gps.toggle}
          onSpeedChange={(spd) => onUpdateInput({ current_speed_kmh: spd })}
        />

        <RiskScoreRing
          riskScore={evaluation.risk_score}
          riskLevel={evaluation.risk_level}
          conditionScore={evaluation.condition_score}
          speedExcessScore={evaluation.speed_excess_score}
          proximityBonus={evaluation.proximity_bonus}
          combinedMultiplier={evaluation.combined_multiplier}
        />

        <BrakingComparisonBar
          currentSpeed={evaluation.current_speed_kmh}
          safeSpeed={evaluation.recommended_safe_speed_kmh}
          currentTotalM={evaluation.estimated_braking_distance_m}
          currentReactionM={evaluation.reaction_distance_m}
          currentBrakingM={evaluation.braking_only_distance_m}
          safeTotalM={evaluation.safe_braking_distance_m}
          safeReactionM={evaluation.safe_reaction_distance_m}
          safeBrakingM={evaluation.safe_braking_only_distance_m}
          savedM={evaluation.braking_distance_saved_m}
          surfaceMu={evaluation.surface_mu}
          reactionTimeS={evaluation.reaction_time_s}
          weather={input.weather}
        />
      </div>

      {/* Quick live condition switcher directly on the HUD */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-[#f3f5f8]">Try changing road conditions</h2>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
          <InlineSelector
            label="Weather"
            options={WEATHER_CHOICES}
            value={input.weather}
            onChange={(val) => onUpdateInput({ weather: val as WeatherCondition })}
          />
          <InlineSelector
            label="Light"
            options={LIGHTING_CHOICES}
            value={input.lighting}
            onChange={(val) => onUpdateInput({ lighting: val as LightingCondition })}
          />
          <InlineSelector
            label="Road shape"
            options={CURVE_CHOICES}
            value={input.curve_severity}
            onChange={(val) => onUpdateInput({ curve_severity: val as CurveSeverity })}
          />
          <InlineSelector
            label="Zone"
            options={ZONE_CHOICES}
            value={input.zone_type}
            onChange={(val) => onUpdateInput({ zone_type: val as ZoneType })}
          />
        </div>
      </section>

      {/* Live GPS status line when active or errored */}
      {(gps.active || gps.error) && (
        <div
          className="flat-surface flex flex-wrap items-baseline justify-between gap-4 px-5 py-3 text-sm"
          style={{ borderLeft: `3px solid ${gps.error ? '#e54d58' : '#1fb47f'}` }}
        >
          <span className={gps.error ? 'text-[#e54d58]' : 'text-[#f3f5f8]'}>
            {gps.error || gps.statusText}
          </span>
          {gps.fix && (
            <span className="font-mono text-xs text-[#9ba4b5] tabular-nums">
              {gps.fix.lat.toFixed(5)}, {gps.fix.lng.toFixed(5)} · {Math.round(gps.fix.speedKmh)} km/h
              {gps.fix.accuracyM !== null ? ` · accuracy ±${gps.fix.accuracyM} m` : ''}
            </span>
          )}
        </div>
      )}

      {/* From / To real-world route planner */}
      <RoutePlannerBar
        weather={input.weather}
        lighting={input.lighting}
        isCustomRoute={isCustomRoute}
        activeRouteSummary={{
          name: scenarios.corridor.name,
          distanceKm: scenarios.corridor.total_length_km,
          durationMin: customRouteDurationMin,
          goFast: scenarios.segments.filter((s) => s.driver_action === 'GO_FAST').length,
          reduce: scenarios.segments.filter((s) => s.driver_action === 'REDUCE_SPEED').length,
          stop: scenarios.segments.filter((s) => s.driver_action === 'PREPARE_TO_STOP').length,
          origin: scenarios.corridor.geo.origin,
          destination: scenarios.corridor.geo.destination,
        }}
        onRoutePlanned={onRoutePlanned}
        onResetToDemoCorridor={onResetToDemoCorridor}
      />

      {/* Interactive corridor map with Google Maps switcher and drive slider */}
      <CorridorMap
        corridorName={scenarios.corridor.name}
        corridorSubtitle={scenarios.corridor.subtitle}
        totalLengthKm={scenarios.corridor.total_length_km}
        geo={scenarios.corridor.geo}
        landmarks={scenarios.corridor.landmarks}
        segments={scenarios.segments}
        distanceKm={distanceKm}
        activeSegmentId={activeSegmentId}
        currentRiskLevel={evaluation.risk_level}
        currentSpeed={evaluation.current_speed_kmh}
        weather={input.weather}
        lighting={input.lighting}
        gpsFix={gps.fix}
        onSelectSegment={onSelectSegment}
        onScrubDistance={onScrubDistance}
      />

      {/* Real-time alerts center */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="text-base font-semibold text-[#f3f5f8]">Recent alerts</h2>
            <span className="text-xs text-[#6c7689]">
              Triggers voice, chime, and optional browser popups when speed exceeds the safe limit
            </span>
          </div>
          <div className="flex items-center gap-4 text-xs">
            {notificationStatus === 'default' && (
              <button
                type="button"
                onClick={onRequestNotifications}
                className="font-medium text-[#38bdf8] hover:underline"
              >
                Enable popup alerts
              </button>
            )}
            {notificationStatus === 'granted' && (
              <span className="text-[#1fb47f]">Popup alerts on</span>
            )}
            {alerts.length > 0 && (
              <button
                type="button"
                onClick={onClearAlerts}
                className="text-[#9ba4b5] hover:text-[#f3f5f8]"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {alerts.length === 0 ? (
          <p className="text-sm text-[#6c7689]">
            No active speed alerts yet — raise speed, change conditions, start Judge demo, or enable Live GPS
          </p>
        ) : (
          <div className="space-y-1.5">
            {alerts.slice(0, 5).map((item) => {
              const st = RISK_STYLES[item.riskLevel as RiskLevel];
              const time = new Date(item.timestamp).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              });
              return (
                <div
                  key={item.id}
                  className="flat-surface flex flex-wrap items-baseline justify-between gap-4 px-4 py-2.5 text-sm"
                  style={{ borderLeft: `3px solid ${st.color}` }}
                >
                  <div className="flex flex-wrap items-baseline gap-3">
                    <span className="font-mono text-xs text-[#6c7689] tabular-nums">{time}</span>
                    <span className="font-medium text-[#f3f5f8]">{item.hazardLabel}</span>
                    <span className="text-xs font-medium" style={{ color: st.color }}>
                      {st.label} {item.riskScore}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-4 font-mono text-xs tabular-nums">
                    <span className="text-[#f3f5f8]">
                      {Math.round(item.currentSpeedKmh)} km/h vs {item.safeSpeedKmh} km/h safe
                    </span>
                    <span className="text-[#9ba4b5]">
                      {item.source === 'gps' ? 'Live GPS' : item.source === 'demo' ? 'Judge demo' : 'Manual'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Zone-by-zone action guide: where to go fast, reduce speed, or stop */}
      <ZoneActionGuide
        segments={scenarios.segments}
        activeSegmentId={activeSegmentId}
        distanceKm={distanceKm}
        gpsFix={gps.fix}
        onSelectSegment={onSelectSegment}
      />

      {/* Transparent multipliers explaining why safe speed changed */}
      <FactorBreakdown
        factors={evaluation.factor_breakdown}
        postedLimit={evaluation.posted_limit_kmh}
        rawSafeSpeed={evaluation.raw_safe_speed_kmh}
        recommendedSafeSpeed={evaluation.recommended_safe_speed_kmh}
        combinedMultiplier={evaluation.combined_multiplier}
      />
    </div>
  );
};

interface InlineSelectorProps {
  label: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}

const InlineSelector: React.FC<InlineSelectorProps> = ({ label, options, value, onChange }) => (
  <div className="flex flex-wrap items-center gap-2">
    <span className="mr-1 text-xs text-[#6c7689]">{label}</span>
    {options.map((opt) => {
      const active = opt.value === value;
      return (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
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
);
