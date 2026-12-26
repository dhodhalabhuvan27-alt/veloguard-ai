import React from 'react';
import { Volume2 } from 'lucide-react';
import { RISK_STYLES, type RiskLevel } from '../types/veloguard';

interface HazardBannerProps {
  hazardLabel: string;
  hazardDistanceM: number;
  riskLevel: RiskLevel;
  recommendedSafeSpeed: number;
  speedExcess: number;
  zoneAction?: 'GO_FAST' | 'REDUCE_SPEED' | 'PREPARE_TO_STOP';
  plainExplanation: string;
  voicePrompt: string;
  voiceSpeaking: boolean;
  brakingActive?: boolean;
  onSpeakAlert: () => void;
  onApplySafeSpeed?: () => void;
}

function getLiveCommand(
  riskLevel: RiskLevel,
  speedExcess: number,
  recommendedSafeSpeed: number,
  zoneAction?: 'GO_FAST' | 'REDUCE_SPEED' | 'PREPARE_TO_STOP'
): { headline: string; detail: string; color: string } {
  if (riskLevel === 'CRITICAL') {
    return {
      headline: 'Stop now or crawl',
      detail: `Brake hard and drop to ${recommendedSafeSpeed} km/h`,
      color: '#e54d58',
    };
  }
  if (speedExcess > 2) {
    return {
      headline: 'Reduce speed',
      detail: `Slow by ${Math.round(speedExcess)} km/h to ${recommendedSafeSpeed} km/h`,
      color: riskLevel === 'HIGH' ? '#ea7832' : '#e5a93b',
    };
  }
  if (zoneAction === 'PREPARE_TO_STOP') {
    return {
      headline: 'Cover the brake',
      detail: `Ready to stop at ${recommendedSafeSpeed} km/h`,
      color: '#e5a93b',
    };
  }
  if (zoneAction === 'REDUCE_SPEED') {
    return {
      headline: 'Hold safe speed',
      detail: `Stay at or below ${recommendedSafeSpeed} km/h`,
      color: '#e5a93b',
    };
  }
  return {
    headline: 'Clear to go fast',
    detail: `Safe to cruise up to ${recommendedSafeSpeed} km/h`,
    color: '#1fb47f',
  };
}

export const HazardBanner: React.FC<HazardBannerProps> = ({
  hazardLabel,
  hazardDistanceM,
  riskLevel,
  recommendedSafeSpeed,
  speedExcess,
  zoneAction,
  plainExplanation,
  voicePrompt,
  voiceSpeaking,
  brakingActive = false,
  onSpeakAlert,
  onApplySafeSpeed,
}) => {
  const style = RISK_STYLES[riskLevel];
  const canSlowDown = speedExcess > 0.5 && Boolean(onApplySafeSpeed);
  const cmd = getLiveCommand(riskLevel, speedExcess, recommendedSafeSpeed, zoneAction);

  return (
    <section
      className="flat-surface flex flex-col gap-5 px-6 py-5 md:flex-row md:items-center md:justify-between"
      style={{ borderLeft: `4px solid ${cmd.color}` }}
      role="status"
      aria-live={riskLevel === 'CRITICAL' ? 'assertive' : 'polite'}
    >
      <div className="min-w-0 max-w-3xl">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-2xl font-semibold" style={{ color: cmd.color }}>
            {cmd.headline}
          </h1>
          <span className="text-base font-medium text-[#f3f5f8]">{hazardLabel}</span>
          {hazardDistanceM > 0 && hazardDistanceM <= 900 && (
            <span className="font-mono text-sm text-[#9ba4b5] tabular-nums">
              {Math.round(hazardDistanceM)} m ahead
            </span>
          )}
        </div>
        <p className="mt-1 text-sm font-medium text-[#f3f5f8]">{cmd.detail}</p>
        <p className="mt-1 text-sm leading-relaxed text-[#9ba4b5]">{plainExplanation}</p>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-3">
        {canSlowDown && (
          <button
            type="button"
            disabled={brakingActive}
            onClick={onApplySafeSpeed}
            className="rounded px-4 py-2 text-sm font-semibold text-[#0b0e14] transition-opacity hover:opacity-90 disabled:opacity-70"
            style={{ backgroundColor: cmd.color }}
          >
            {brakingActive
              ? `Slowing to ${recommendedSafeSpeed} km/h`
              : `Slow to ${recommendedSafeSpeed} km/h`}
          </button>
        )}

        <button
          type="button"
          onClick={onSpeakAlert}
          title={voicePrompt}
          className="flex items-center gap-2 rounded bg-[#1a2130] px-3.5 py-2 text-sm font-medium text-[#f3f5f8] transition-colors hover:bg-[#242e42]"
        >
          <Volume2
            className="h-4 w-4"
            style={{ color: voiceSpeaking ? '#38bdf8' : style.color }}
          />
          <span>{voiceSpeaking ? 'Speaking' : 'Speak alert'}</span>
        </button>
      </div>
    </section>
  );
};
