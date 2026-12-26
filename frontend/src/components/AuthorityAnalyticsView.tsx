import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RISK_STYLES, type AnalyticsSnapshot, type RiskLevel } from '../types/veloguard';

interface AuthorityAnalyticsViewProps {
  analytics: AnalyticsSnapshot;
  isAdmin: boolean;
  onReset: () => Promise<void>;
  onRefresh: () => void;
  onOpenAdmin: () => void;
}

type LogFilter = 'ALL' | 'LIVE' | RiskLevel;

const FILTER_LABELS: { id: LogFilter; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'LIVE', label: 'Live session' },
  { id: 'CRITICAL', label: 'Critical' },
  { id: 'HIGH', label: 'High risk' },
  { id: 'CAUTION', label: 'Caution' },
];

const LEVEL_NAMES: Record<RiskLevel, string> = {
  SAFE: 'Safe',
  CAUTION: 'Caution',
  HIGH: 'High risk',
  CRITICAL: 'Critical',
};

export const AuthorityAnalyticsView: React.FC<AuthorityAnalyticsViewProps> = ({
  analytics,
  isAdmin,
  onReset,
  onRefresh,
  onOpenAdmin,
}) => {
  const [filter, setFilter] = useState<LogFilter>('ALL');
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const filteredEvents = useMemo(() => {
    let list = analytics.events;
    if (selectedSegmentId) {
      list = list.filter((e) => e.segment_id === selectedSegmentId);
    }
    if (filter === 'LIVE') return list.filter((e) => e.source !== 'baseline');
    if (filter !== 'ALL') return list.filter((e) => e.risk_level === filter);
    return list;
  }, [analytics.events, filter, selectedSegmentId]);

  const handleReset = async () => {
    setResetting(true);
    try {
      await onReset();
      setSelectedSegmentId(null);
    } finally {
      setResetting(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'timestamp',
      'segment',
      'speed_kmh',
      'safe_speed_kmh',
      'distance_saved_m',
      'risk_score',
      'risk_level',
      'weather',
      'lighting',
      'action_taken',
      'source',
    ];
    const rows = filteredEvents.map((e) =>
      [
        e.timestamp,
        `"${e.segment_name}"`,
        e.current_speed_kmh,
        e.recommended_safe_speed_kmh,
        e.braking_distance_saved_m,
        e.risk_score,
        e.risk_level,
        e.weather,
        e.lighting,
        `"${e.action_taken}"`,
        e.source,
      ].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'veloguard-corridor-events.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const kpis = analytics.kpis;
  const chartData = analytics.segments.map((s) => ({
    segmentId: s.segment_id,
    name: s.short_name,
    axisLabel: s.short_name.split(' ')[0],
    riskScore: s.risk_score,
    riskLevel: s.risk_level,
    nearMisses: s.near_misses,
    observed: s.avg_observed_speed_kmh,
    safe: s.recommended_safe_speed_kmh,
  }));

  const selectedSegmentName = selectedSegmentId
    ? analytics.segments.find((s) => s.segment_id === selectedSegmentId)?.name
    : null;

  const formatTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="space-y-12">
      {/* Header row */}
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#f3f5f8]">Corridor authority analytics</h1>
          <p className="mt-1 text-sm text-[#9ba4b5]">
            Near-miss speed violations and interventions across NH-44 Rural Connector
            {kpis.live_session_events > 0
              ? `, including ${kpis.live_session_events} live session event${kpis.live_session_events === 1 ? '' : 's'}`
              : ''}
          </p>
        </div>

        <div className="flex items-center gap-5 text-sm">
          <button
            type="button"
            onClick={onRefresh}
            className="text-[#9ba4b5] transition-colors hover:text-[#f3f5f8]"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="text-[#9ba4b5] transition-colors hover:text-[#f3f5f8]"
          >
            Export CSV
          </button>
          {isAdmin ? (
            <button
              type="button"
              disabled={resetting}
              onClick={() => void handleReset()}
              className="text-[#9ba4b5] transition-colors hover:text-[#e54d58] disabled:opacity-60"
            >
              Reset demo data
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="text-[#9ba4b5] transition-colors hover:text-[#38bdf8]"
            >
              Admin login to reset
            </button>
          )}
        </div>
      </div>

      {/* Four open KPI figures */}
      <section className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <div className="text-sm text-[#9ba4b5]">High-risk events prevented</div>
          <div className="mt-1 font-mono text-4xl font-semibold text-[#f3f5f8] tabular-nums">
            {kpis.high_risk_events_prevented}
          </div>
          <div className="mt-1 text-xs text-[#6c7689]">Resolved before hazard apex</div>
        </div>

        <div>
          <div className="text-sm text-[#9ba4b5]">Average speed reduction</div>
          <div className="mt-1 font-mono text-4xl font-semibold text-[#f3f5f8] tabular-nums">
            {kpis.avg_speed_reduction_kmh.toFixed(1)} km/h
          </div>
          <div className="mt-1 text-xs text-[#6c7689]">Measured inside hazard zones</div>
        </div>

        <div>
          <div className="text-sm text-[#9ba4b5]">Braking distance saved</div>
          <div className="mt-1 font-mono text-4xl font-semibold text-[#f3f5f8] tabular-nums">
            {kpis.total_braking_distance_saved_m.toLocaleString()} m
          </div>
          <div className="mt-1 text-xs text-[#6c7689]">Cumulative stopping margin gained</div>
        </div>

        <div>
          <div className="text-sm text-[#9ba4b5]">Active blackspots</div>
          <div className="mt-1 font-mono text-4xl font-semibold text-[#e54d58] tabular-nums">
            {kpis.active_blackspots}
          </div>
          <div className="mt-1 text-xs text-[#6c7689]">Flagged for corridor signage upgrade</div>
        </div>
      </section>

      {/* Two flat Recharts visualizations */}
      <section className="grid gap-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <h2 className="text-base font-semibold text-[#f3f5f8]">Segment risk score</h2>
          <p className="mt-0.5 text-sm text-[#9ba4b5]">Peak risk index across corridor stretches</p>
          <div className="flat-surface mt-4 h-[260px] w-full p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 4 }}>
                <CartesianGrid stroke="#1e2536" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="axisLabel"
                  interval={0}
                  tick={{ fill: '#9ba4b5', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fill: '#6c7689', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#1a2130' }}
                  contentStyle={{
                    backgroundColor: '#0b0e14',
                    border: 'none',
                    borderRadius: 4,
                    fontSize: 12,
                    color: '#f3f5f8',
                  }}
                  formatter={(value: number, _name: string, props: { payload?: { nearMisses?: number } }) => [
                    `${value} of 100, ${props.payload?.nearMisses ?? 0} near-misses`,
                    'Risk score',
                  ]}
                />
                <Bar dataKey="riskScore" isAnimationActive={false} radius={[2, 2, 0, 0]} maxBarSize={42}>
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.name}
                      fill={RISK_STYLES[entry.riskLevel].color}
                      fillOpacity={
                        !selectedSegmentId || selectedSegmentId === entry.segmentId ? 1 : 0.35
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5">
          <h2 className="text-base font-semibold text-[#f3f5f8]">Observed vs safe speed</h2>
          <p className="mt-0.5 text-sm text-[#9ba4b5]">Speed gap in km/h by segment</p>
          <div className="flat-surface mt-4 h-[260px] w-full p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 4 }}>
                <CartesianGrid stroke="#1e2536" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="axisLabel"
                  interval={0}
                  tick={{ fill: '#9ba4b5', fontSize: 10.5 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fill: '#6c7689', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#1a2130' }}
                  contentStyle={{
                    backgroundColor: '#0b0e14',
                    border: 'none',
                    borderRadius: 4,
                    fontSize: 12,
                    color: '#f3f5f8',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11, color: '#9ba4b5' }} />
                <Bar dataKey="observed" name="Observed" isAnimationActive={false} fill="#ea7832" radius={[2, 2, 0, 0]} />
                <Bar dataKey="safe" name="Dynamic safe" isAnimationActive={false} fill="#38bdf8" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Interactive clickable corridor heatmap */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="text-base font-semibold text-[#f3f5f8]">Linear corridor heatmap</h2>
            <span className="text-xs text-[#6c7689]">Click a stretch to filter the log below</span>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#9ba4b5] tabular-nums">
            <span>Safe {analytics.risk_distribution.SAFE}</span>
            <span>Caution {analytics.risk_distribution.CAUTION}</span>
            <span>High {analytics.risk_distribution.HIGH}</span>
            <span>Critical {analytics.risk_distribution.CRITICAL}</span>
          </div>
        </div>

        <div className="grid gap-1 sm:grid-cols-4 lg:grid-cols-8">
          {analytics.segments.map((seg) => {
            const st = RISK_STYLES[seg.risk_level];
            const selected = selectedSegmentId === seg.segment_id;
            return (
              <button
                key={seg.segment_id}
                type="button"
                onClick={() =>
                  setSelectedSegmentId((prev) =>
                    prev === seg.segment_id ? null : seg.segment_id
                  )
                }
                className="p-3 text-left transition-colors"
                style={{
                  backgroundColor: selected ? '#1a2130' : '#121722',
                  borderTop: `3px solid ${st.color}`,
                }}
              >
                <div className="text-xs font-medium text-[#f3f5f8]">{seg.short_name}</div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums" style={{ color: st.color }}>
                  {seg.risk_score}
                </div>
                <div className="mt-1 text-xs text-[#6c7689] tabular-nums">
                  {seg.near_misses} near-miss
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Clean borderless incident log */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="text-base font-semibold text-[#f3f5f8]">Event log</h2>
            <p className="text-sm text-[#9ba4b5]">
              Showing {filteredEvents.length} of {analytics.events.length} advisories
              {selectedSegmentName ? ` on ${selectedSegmentName}` : ''}
            </p>
            {selectedSegmentId && (
              <button
                type="button"
                onClick={() => setSelectedSegmentId(null)}
                className="text-xs font-medium text-[#38bdf8] hover:underline"
              >
                Clear stretch filter
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-5">
            {FILTER_LABELS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`pb-0.5 text-sm font-medium transition-colors ${
                    active
                      ? 'border-b border-[#38bdf8] text-[#f3f5f8]'
                      : 'text-[#6c7689] hover:text-[#f3f5f8]'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs font-medium text-[#6c7689]">
              <tr>
                <th className="py-2.5 pr-4">Time</th>
                <th className="px-4 py-2.5">Segment</th>
                <th className="px-4 py-2.5">Severity</th>
                <th className="px-4 py-2.5">Speed to safe</th>
                <th className="px-4 py-2.5">Saved</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="py-2.5 pl-4 text-right">Origin</th>
              </tr>
            </thead>
            <tbody>
              {filteredEvents.map((ev, idx) => {
                const st = RISK_STYLES[ev.risk_level];
                const isLive = ev.source !== 'baseline';
                return (
                  <tr
                    key={ev.id}
                    className={idx % 2 === 0 ? 'bg-[#121722]' : 'bg-[#0b0e14]'}
                  >
                    <td className="whitespace-nowrap py-3 pl-3 pr-4 font-mono text-xs text-[#9ba4b5] tabular-nums">
                      {formatTime(ev.timestamp)}
                    </td>
                    <td className="px-4 py-3 text-[#f3f5f8]">{ev.segment_name}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-medium tabular-nums">
                      <span style={{ color: st.color }}>
                        {LEVEL_NAMES[ev.risk_level]} {ev.risk_score}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[#f3f5f8] tabular-nums">
                      {Math.round(ev.current_speed_kmh)} to {ev.recommended_safe_speed_kmh} km/h
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[#1fb47f] tabular-nums">
                      {ev.braking_distance_saved_m.toFixed(1)} m
                    </td>
                    <td className="px-4 py-3 text-[#9ba4b5]">{ev.action_taken}</td>
                    <td className="whitespace-nowrap py-3 pl-4 pr-3 text-right text-xs text-[#9ba4b5]">
                      {isLive ? 'Live session' : 'Baseline'}
                    </td>
                  </tr>
                );
              })}
              {filteredEvents.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-[#6c7689]">
                    No events match this filter yet
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
