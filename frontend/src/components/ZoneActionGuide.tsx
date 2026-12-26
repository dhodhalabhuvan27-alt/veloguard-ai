import React from 'react';
import { ExternalLink } from 'lucide-react';
import type { LiveGpsFix } from '../hooks/useLiveGps';
import type { CorridorSegment } from '../types/veloguard';

interface ZoneActionGuideProps {
  segments: CorridorSegment[];
  activeSegmentId: string;
  distanceKm: number;
  gpsFix: LiveGpsFix | null;
  onSelectSegment: (segment: CorridorSegment) => void;
}

const ACTION_META: Record<
  CorridorSegment['driver_action'],
  { label: string; color: string }
> = {
  GO_FAST: { label: 'Go fast', color: '#1fb47f' },
  REDUCE_SPEED: { label: 'Reduce speed', color: '#ea7832' },
  PREPARE_TO_STOP: { label: 'Prepare to stop', color: '#e54d58' },
};

export const ZoneActionGuide: React.FC<ZoneActionGuideProps> = ({
  segments,
  activeSegmentId,
  distanceKm,
  gpsFix,
  onSelectSegment,
}) => {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#f3f5f8]">
            Where to speed up, slow down, and stop
          </h2>
          <p className="mt-0.5 text-sm text-[#9ba4b5]">
            Click any zone to jump there or launch turn-by-turn directions in Apple Maps or Google Maps
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-[#9ba4b5]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#1fb47f]" /> Go fast
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#ea7832]" /> Reduce speed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#e54d58]" /> Prepare to stop
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="text-xs font-medium text-[#6c7689]">
            <tr>
              <th className="py-2.5 pr-4">Zone</th>
              <th className="px-4 py-2.5">Distance</th>
              <th className="px-4 py-2.5">Action</th>
              <th className="px-4 py-2.5">Speed</th>
              <th className="px-4 py-2.5">Reason</th>
              <th className="py-2.5 pl-4 text-right">Maps</th>
            </tr>
          </thead>
          <tbody>
            {segments.map((seg, idx) => {
              const meta = ACTION_META[seg.driver_action];
              const isCurrent = seg.id === activeSegmentId;
              const mid = seg.geo_waypoints[Math.floor(seg.geo_waypoints.length / 2)] || [13.176, 78.169];
              const orig = gpsFix ? `${gpsFix.lat},${gpsFix.lng}` : '';
              const appleHref = `https://maps.apple.com/?${orig ? `saddr=${orig}&` : ''}daddr=${mid[0]},${mid[1]}&dirflg=d`;
              const googleHref = `https://www.google.com/maps/dir/?api=1&${orig ? `origin=${orig}&` : ''}destination=${mid[0]},${mid[1]}&travelmode=driving`;

              const deltaKm = seg.start_km - distanceKm;
              const distanceStatus = isCurrent
                ? 'Here now'
                : deltaKm > 0
                  ? `${deltaKm.toFixed(1)} km ahead`
                  : 'Passed';

              return (
                <tr
                  key={seg.id}
                  onClick={() => onSelectSegment(seg)}
                  className="cursor-pointer transition-colors hover:bg-[#1a2130]"
                  style={{
                    backgroundColor: isCurrent ? '#1a2130' : idx % 2 === 0 ? '#121722' : '#0b0e14',
                    borderLeft: `3px solid ${isCurrent ? meta.color : 'transparent'}`,
                  }}
                >
                  <td className="py-3 pl-3 pr-4">
                    <div className="font-medium text-[#f3f5f8]">{seg.name}</div>
                    <div className="font-mono text-xs text-[#6c7689] tabular-nums">
                      km {seg.start_km.toFixed(1)} to {seg.end_km.toFixed(1)}
                    </div>
                  </td>

                  <td
                    className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums"
                    style={{ color: isCurrent ? '#f3f5f8' : deltaKm > 0 ? '#9ba4b5' : '#6c7689' }}
                  >
                    {distanceStatus}
                  </td>

                  <td className="whitespace-nowrap px-4 py-3">
                    <div className="font-semibold" style={{ color: meta.color }}>
                      {meta.label}
                    </div>
                    <div className="text-xs text-[#c6cedc]">{seg.action_label}</div>
                  </td>

                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[#f3f5f8] tabular-nums">
                    {seg.posted_limit_kmh} to{' '}
                    <span style={{ color: meta.color }}>
                      {seg.baseline_evaluation.recommended_safe_speed_kmh}
                    </span>{' '}
                    km/h
                  </td>

                  <td className="max-w-xs px-4 py-3 text-xs leading-relaxed text-[#9ba4b5]">
                    {seg.action_note}
                  </td>

                  <td
                    className="whitespace-nowrap py-3 pl-4 pr-3 text-right text-xs"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-3">
                      <a
                        href={appleHref}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#f3f5f8] hover:text-[#38bdf8]"
                      >
                        Apple <ExternalLink className="h-3 w-3" />
                      </a>
                      <a
                        href={googleHref}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#38bdf8] hover:underline"
                      >
                        Google <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
