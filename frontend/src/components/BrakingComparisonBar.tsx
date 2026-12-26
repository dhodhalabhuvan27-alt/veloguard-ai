import React from 'react';
import { computeRunwayOutcome } from '../lib/storyMath';
import type { WeatherCondition } from '../types/veloguard';

interface BrakingComparisonBarProps {
  currentSpeed: number;
  safeSpeed: number;
  currentTotalM: number;
  currentReactionM: number;
  currentBrakingM: number;
  safeTotalM: number;
  safeReactionM: number;
  safeBrakingM: number;
  savedM: number;
  surfaceMu: number;
  reactionTimeS: number;
  weather: WeatherCondition;
}

export const BrakingComparisonBar: React.FC<BrakingComparisonBarProps> = ({
  currentSpeed,
  safeSpeed,
  currentTotalM,
  currentReactionM,
  currentBrakingM,
  safeTotalM,
  safeReactionM,
  safeBrakingM,
  savedM,
  surfaceMu,
  reactionTimeS,
  weather,
}) => {
  const maxM = Math.max(currentTotalM, safeTotalM, 42) * 1.12;
  const hazardPct = Math.min(92, (Math.max(safeTotalM, 10) / maxM) * 100);
  const surface =
    weather === 'rain' ? 'Wet asphalt' : weather === 'fog' ? 'Damp asphalt' : 'Dry asphalt';

  const outcome = computeRunwayOutcome(currentSpeed, safeTotalM, surfaceMu, reactionTimeS);

  const currReactPct = (currentReactionM / maxM) * 100;
  const currBrakePct = (currentBrakingM / maxM) * 100;
  const currEndPct = Math.min(100, currReactPct + currBrakePct);

  const safeReactPct = (safeReactionM / maxM) * 100;
  const safeBrakePct = (safeBrakingM / maxM) * 100;
  const safeEndPct = Math.min(100, safeReactPct + safeBrakePct);

  return (
    <section className="flex flex-col justify-between py-2">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-[#f3f5f8]">Stopping runway</h2>
          <p className="mt-0.5 text-sm text-[#9ba4b5]">Where each car stops before a hazard</p>
        </div>
        <span
          className="font-mono text-sm font-semibold tabular-nums"
          style={{ color: outcome.stopsInTime ? '#1fb47f' : '#e54d58' }}
        >
          {outcome.stopsInTime ? 'Stops safely' : `+${outcome.overshootM.toFixed(0)} m past`}
        </span>
      </div>

      {/* Overhead dual-lane stopping runway with clean shared hazard marker */}
      <div className="my-5 space-y-4">
        <div className="space-y-4">
          {/* Lane: Current speed */}
          <div>
            <div className="mb-1.5 flex items-baseline justify-between text-xs tabular-nums">
              <span className="text-[#f3f5f8]">Your speed ({Math.round(currentSpeed)} km/h)</span>
              <span
                className="font-mono font-semibold"
                style={{ color: outcome.stopsInTime ? '#38bdf8' : '#e54d58' }}
              >
                {currentTotalM.toFixed(1)} m
              </span>
            </div>
            <div className="relative h-7 w-full bg-[#121722]">
              <div
                className="absolute inset-y-0 left-0 bg-[#e5a93b] transition-all duration-200"
                style={{ width: `${currReactPct}%` }}
                title={`Reaction distance: ${currentReactionM.toFixed(1)} m`}
              />
              <div
                className="absolute inset-y-0 transition-all duration-200"
                style={{
                  left: `${currReactPct}%`,
                  width: `${currBrakePct}%`,
                  backgroundColor: outcome.stopsInTime ? '#38bdf8' : '#e54d58',
                }}
                title={`Braking distance: ${currentBrakingM.toFixed(1)} m`}
              />
              <div
                className="absolute inset-y-0 z-10 w-0.5 bg-[#f3f5f8]"
                style={{ left: `${hazardPct}%` }}
              />
              <div
                className="absolute top-1.5 z-20 h-4 w-2 bg-[#f3f5f8] transition-all duration-200"
                style={{ left: `calc(${currEndPct}% - 4px)` }}
              />
            </div>
          </div>

          {/* Lane: Safe speed */}
          <div>
            <div className="mb-1.5 flex items-baseline justify-between text-xs tabular-nums">
              <span className="text-[#f3f5f8]">Safe speed ({Math.round(safeSpeed)} km/h)</span>
              <span className="font-mono font-semibold text-[#1fb47f]">
                {safeTotalM.toFixed(1)} m
              </span>
            </div>
            <div className="relative h-7 w-full bg-[#121722]">
              <div
                className="absolute inset-y-0 left-0 bg-[#5b667a] transition-all duration-200"
                style={{ width: `${safeReactPct}%` }}
                title={`Safe reaction distance: ${safeReactionM.toFixed(1)} m`}
              />
              <div
                className="absolute inset-y-0 bg-[#1fb47f] transition-all duration-200"
                style={{ left: `${safeReactPct}%`, width: `${safeBrakePct}%` }}
                title={`Safe braking distance: ${safeBrakingM.toFixed(1)} m`}
              />
              <div
                className="absolute inset-y-0 z-10 w-0.5 bg-[#f3f5f8]"
                style={{ left: `${hazardPct}%` }}
              />
              <div
                className="absolute top-1.5 z-20 h-4 w-2 bg-[#f3f5f8] transition-all duration-200"
                style={{ left: `calc(${safeEndPct}% - 4px)` }}
              />
            </div>
          </div>
        </div>

        {/* Quiet inline color key */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6c7689]">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 bg-[#e5a93b]" /> Reaction
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 bg-[#e54d58]" /> Braking
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 bg-[#1fb47f]" /> Safe stop
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3 w-0.5 bg-[#f3f5f8]" /> Hazard line
            </span>
          </div>
          <span className="font-mono text-[#9ba4b5] tabular-nums">
            {savedM >= 1 ? `${savedM.toFixed(0)} m saved` : surface}
          </span>
        </div>
      </div>

      {/* Plain-English impact consequence */}
      <p
        className="text-sm font-medium"
        style={{ color: outcome.stopsInTime ? '#1fb47f' : '#e54d58' }}
      >
        {outcome.stopsInTime
          ? `Stops safely on ${surface.toLowerCase()} (friction ${surfaceMu.toFixed(2)}, reaction ${reactionTimeS.toFixed(2)} s)`
          : outcome.summaryText}
      </p>
    </section>
  );
};
