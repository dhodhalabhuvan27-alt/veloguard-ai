import React, { useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import {
  buildPolylinePath,
  getSegmentMidpoint,
  getVehiclePose,
} from '../lib/corridorMath';
import { GoogleCorridorMap } from './GoogleCorridorMap';
import { LiveLeafletMap } from './LiveLeafletMap';
import type { LiveGpsFix } from '../hooks/useLiveGps';
import {
  RISK_STYLES,
  type CorridorSegment,
  type Landmark,
  type LightingCondition,
  type RiskLevel,
  type WeatherCondition,
} from '../types/veloguard';

const LABEL_OFFSETS: Record<string, { dx: number; dy: number; anchor?: 'start' | 'middle' | 'end' }> = {
  'SEG-1': { dx: 0, dy: 30, anchor: 'middle' },
  'SEG-2': { dx: -20, dy: -22, anchor: 'end' },
  'SEG-3': { dx: 0, dy: -26, anchor: 'middle' },
  'SEG-4': { dx: -18, dy: 6, anchor: 'end' },
  'SEG-5': { dx: 0, dy: 32, anchor: 'middle' },
  'SEG-6': { dx: -18, dy: -16, anchor: 'end' },
  'SEG-7': { dx: 18, dy: -24, anchor: 'start' },
  'SEG-8': { dx: 6, dy: 30, anchor: 'middle' },
};

interface CorridorMapProps {
  corridorName: string;
  corridorSubtitle: string;
  totalLengthKm: number;
  geo: {
    center: { lat: number; lng: number };
    origin: { lat: number; lng: number };
    destination: { lat: number; lng: number };
  };
  landmarks: Landmark[];
  segments: CorridorSegment[];
  distanceKm: number;
  activeSegmentId: string;
  currentRiskLevel: RiskLevel;
  currentSpeed: number;
  weather: WeatherCondition;
  lighting: LightingCondition;
  gpsFix?: LiveGpsFix | null;
  onSelectSegment?: (segment: CorridorSegment) => void;
  onScrubDistance?: (distanceKm: number) => void;
}

export const CorridorMap: React.FC<CorridorMapProps> = ({
  corridorName,
  totalLengthKm,
  geo,
  segments,
  distanceKm,
  activeSegmentId,
  currentRiskLevel,
  currentSpeed,
  gpsFix = null,
  onSelectSegment,
  onScrubDistance,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [mapMode, setMapMode] = useState<'live' | 'google' | 'schematic'>('live');

  const pose = useMemo(() => getVehiclePose(segments, distanceKm), [segments, distanceKm]);
  const fullPath = useMemo(() => {
    const all: [number, number][] = [];
    segments.forEach((seg, idx) => {
      seg.waypoints.forEach((pt, pIdx) => {
        if (idx > 0 && pIdx === 0) return;
        all.push(pt);
      });
    });
    return buildPolylinePath(all);
  }, [segments]);

  const inspected = useMemo(() => {
    const targetId = hoveredId || activeSegmentId;
    return segments.find((s) => s.id === targetId) || segments[0];
  }, [hoveredId, activeSegmentId, segments]);

  const directionsUrl = useMemo(() => {
    const orig = gpsFix
      ? `${gpsFix.lat},${gpsFix.lng}`
      : `${geo.origin.lat},${geo.origin.lng}`;
    return `https://www.google.com/maps/dir/?api=1&origin=${orig}&destination=${geo.destination.lat},${geo.destination.lng}&travelmode=driving`;
  }, [geo, gpsFix]);

  const appleUrl = useMemo(() => {
    const orig = gpsFix
      ? `${gpsFix.lat},${gpsFix.lng}`
      : `${geo.origin.lat},${geo.origin.lng}`;
    return `https://maps.apple.com/?saddr=${orig}&daddr=${geo.destination.lat},${geo.destination.lng}&dirflg=d`;
  }, [geo, gpsFix]);

  const activeStyle = RISK_STYLES[currentRiskLevel];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-5">
          <h2 className="text-base font-semibold text-[#f3f5f8]">{corridorName}</h2>

          <div className="flex flex-wrap items-center gap-4 text-sm">
            <button
              type="button"
              onClick={() => setMapMode('live')}
              className={`pb-0.5 font-medium transition-colors ${
                mapMode === 'live'
                  ? 'border-b border-[#38bdf8] text-[#f3f5f8]'
                  : 'text-[#6c7689] hover:text-[#f3f5f8]'
              }`}
            >
              Live map
            </button>
            <button
              type="button"
              onClick={() => setMapMode('google')}
              className={`pb-0.5 font-medium transition-colors ${
                mapMode === 'google'
                  ? 'border-b border-[#38bdf8] text-[#f3f5f8]'
                  : 'text-[#6c7689] hover:text-[#f3f5f8]'
              }`}
            >
              Google Maps
            </button>
            <button
              type="button"
              onClick={() => setMapMode('schematic')}
              className={`pb-0.5 font-medium transition-colors ${
                mapMode === 'schematic'
                  ? 'border-b border-[#38bdf8] text-[#f3f5f8]'
                  : 'text-[#6c7689] hover:text-[#f3f5f8]'
              }`}
            >
              Schematic
            </button>
            <a
              href={appleUrl}
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1 text-xs text-[#9ba4b5] hover:text-[#f3f5f8] sm:inline-flex"
            >
              <span>Apple Maps</span>
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href={directionsUrl}
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1 text-xs text-[#9ba4b5] hover:text-[#38bdf8] sm:inline-flex"
            >
              <span>Google Maps</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-[#9ba4b5]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#1fb47f]" /> Safe
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#e5a93b]" /> Caution
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#ea7832]" /> High
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#e54d58]" /> Critical
          </span>
        </div>
      </div>

      {mapMode === 'live' ? (
        <LiveLeafletMap
          geo={geo}
          segments={segments}
          distanceKm={distanceKm}
          currentRiskLevel={currentRiskLevel}
          currentSpeed={currentSpeed}
          activeSegmentId={activeSegmentId}
          gpsFix={gpsFix}
          onSelectSegment={onSelectSegment}
        />
      ) : mapMode === 'google' ? (
        <GoogleCorridorMap
          geo={geo}
          segments={segments}
          distanceKm={distanceKm}
          currentRiskLevel={currentRiskLevel}
          activeSegmentId={activeSegmentId}
          gpsFix={gpsFix}
          onSelectSegment={onSelectSegment}
          onSwitchToSchematic={() => setMapMode('live')}
        />
      ) : (
        <div className="flat-surface overflow-hidden">
          <svg
            viewBox="0 0 1000 315"
            className="h-[250px] w-full select-none sm:h-[290px]"
            role="img"
            aria-label="Interactive rural highway corridor with color-coded risk stretches and movable vehicle marker"
          >
            <path
              d={fullPath}
              fill="none"
              stroke="#1e2536"
              strokeWidth="16"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {segments.map((seg) => {
              const d = buildPolylinePath(seg.waypoints);
              const segStyle = RISK_STYLES[seg.baseline_evaluation.risk_level];
              const selected = seg.id === activeSegmentId || seg.id === hoveredId;

              return (
                <g
                  key={seg.id}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredId(seg.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => onSelectSegment?.(seg)}
                >
                  <path d={d} fill="none" stroke="transparent" strokeWidth="42" />
                  <path
                    d={d}
                    fill="none"
                    stroke={segStyle.color}
                    strokeWidth={selected ? 11 : 6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              );
            })}

            {segments.map((seg) => {
              const [mx, my] = getSegmentMidpoint(seg);
              const segStyle = RISK_STYLES[seg.baseline_evaluation.risk_level];
              const offset = LABEL_OFFSETS[seg.id] || { dx: 0, dy: -26, anchor: 'middle' as const };
              const selected = seg.id === activeSegmentId || seg.id === hoveredId;

              return (
                <g
                  key={`lbl-${seg.id}`}
                  transform={`translate(${mx}, ${my})`}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredId(seg.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => onSelectSegment?.(seg)}
                >
                  <circle r={selected ? 5 : 3.5} fill="#0b0e14" stroke={segStyle.color} strokeWidth="2" />
                  <text
                    x={offset.dx}
                    y={offset.dy}
                    fill={selected ? '#f3f5f8' : '#9ba4b5'}
                    fontSize="11.5"
                    fontWeight={selected ? '600' : '500'}
                    textAnchor={offset.anchor || 'middle'}
                  >
                    {seg.short_name}
                  </text>
                </g>
              );
            })}

            {pose && (
              <g
                transform={`translate(${pose.x}, ${pose.y}) rotate(${pose.angleDeg})`}
                style={{ transition: 'transform 180ms linear' }}
              >
                <circle r="11" fill={activeStyle.color} />
                <polygon points="7.5,0 -4,-4.5 -4,4.5" fill="#0b0e14" />
              </g>
            )}

            {pose && (
              <text
                x={pose.x}
                y={pose.y - 21}
                fill="#f3f5f8"
                fontSize="11.5"
                fontWeight="600"
                fontFamily="JetBrains Mono, monospace"
                textAnchor="middle"
              >
                {Math.round(currentSpeed)} km/h
              </text>
            )}
          </svg>
        </div>
      )}

      {/* Interactive drive scrubber along the 12 km highway */}
      <div className="space-y-2">
        {onScrubDistance && (
          <input
            type="range"
            min={0}
            max={totalLengthKm}
            step={0.1}
            value={distanceKm}
            onChange={(e) => onScrubDistance(Number(e.target.value))}
            aria-label="Drive position along rural highway corridor"
            className="range-slider w-full"
          />
        )}

        <div className="flex flex-wrap items-baseline justify-between gap-4 text-sm tabular-nums">
          <div className="flex flex-wrap items-baseline gap-3">
            <span className="font-mono text-[#38bdf8]">
              km {distanceKm.toFixed(1)} of {totalLengthKm.toFixed(1)}
            </span>
            {inspected && <span className="font-medium text-[#f3f5f8]">{inspected.name}</span>}
            {inspected && (
              <span className="text-[#9ba4b5]">
                posted {inspected.posted_limit_kmh} km/h, safe{' '}
                {inspected.baseline_evaluation.recommended_safe_speed_kmh} km/h
              </span>
            )}
          </div>
          {inspected && (
            <span className="text-xs text-[#6c7689]">
              {gpsFix
                ? `GPS speed active (accuracy ±${gpsFix.accuracyM ?? '?'} m)`
                : `${inspected.historical_incidents} historical crashes on this stretch`}
            </span>
          )}
        </div>
      </div>
    </section>
  );
};
