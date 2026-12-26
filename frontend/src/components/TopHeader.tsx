import React from 'react';
import { LocateFixed, Pause, Play, Square, Volume2, VolumeX } from 'lucide-react';
import { RISK_STYLES, type RiskLevel } from '../types/veloguard';

export type TabId = 'hud' | 'tester' | 'analytics' | 'admin';

interface TopHeaderProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  apiOnline: boolean;
  riskLevel: RiskLevel;
  riskScore: number;
  demoRunning: boolean;
  demoPaused: boolean;
  demoProgressPct: number;
  onStartDemo: () => void;
  onPauseDemo: () => void;
  onResumeDemo: () => void;
  onStopDemo: () => void;
  voiceMuted: boolean;
  voiceSpeaking: boolean;
  onToggleMute: () => void;
  gpsActive: boolean;
  onToggleGps: () => void;
}

const TABS: { id: TabId; label: string }[] = [
  { id: 'hud', label: 'Driver HUD' },
  { id: 'tester', label: 'Stress-Tester' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'admin', label: 'Admin' },
];

const LEVEL_NAMES: Record<RiskLevel, string> = {
  SAFE: 'Safe',
  CAUTION: 'Caution',
  HIGH: 'High risk',
  CRITICAL: 'Critical',
};

export const TopHeader: React.FC<TopHeaderProps> = ({
  activeTab,
  onTabChange,
  apiOnline,
  riskLevel,
  riskScore,
  demoRunning,
  demoPaused,
  demoProgressPct,
  onStartDemo,
  onPauseDemo,
  onResumeDemo,
  onStopDemo,
  voiceMuted,
  voiceSpeaking,
  onToggleMute,
  gpsActive,
  onToggleGps,
}) => {
  const style = RISK_STYLES[riskLevel];

  return (
    <header className="sticky top-0 z-30 bg-[#0b0e14]">
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-6 px-6 py-4">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <span className="text-lg font-semibold text-[#f3f5f8]">VeloGuard AI</span>
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: apiOnline ? '#1fb47f' : '#e5a93b' }}
            title={apiOnline ? 'Connected to backend' : 'Backend offline'}
          />
          <span className="text-sm text-[#9ba4b5]">
            {apiOnline ? 'Live' : 'Offline'}
          </span>
        </div>

        {/* Clean underline navigation */}
        <nav aria-label="Primary views" className="flex items-center gap-7">
          {TABS.map(({ id, label }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onTabChange(id)}
                className={`relative pb-1 text-sm font-medium transition-colors ${
                  active ? 'text-[#f3f5f8]' : 'text-[#9ba4b5] hover:text-[#f3f5f8]'
                }`}
              >
                {label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-0.5 h-0.5 bg-[#38bdf8]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right controls — plain text and flat buttons, no pills */}
        <div className="flex items-center gap-5">
          <div className="hidden items-center gap-2 text-sm tabular-nums md:flex">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: style.color }}
            />
            <span className="font-medium text-[#f3f5f8]">{LEVEL_NAMES[riskLevel]}</span>
            <span className="font-mono text-[#9ba4b5]">{riskScore}</span>
          </div>

          {!demoRunning ? (
            <button
              type="button"
              onClick={onStartDemo}
              className="flex items-center gap-2 rounded bg-[#38bdf8] px-3.5 py-1.5 text-sm font-semibold text-[#0b0e14] transition-colors hover:bg-[#5ecbff]"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Judge demo</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={demoPaused ? onResumeDemo : onPauseDemo}
                className="flex items-center gap-1.5 rounded bg-[#1a2130] px-3 py-1.5 text-sm font-medium text-[#f3f5f8] hover:bg-[#232c3d]"
              >
                {demoPaused ? (
                  <Play className="h-3.5 w-3.5 fill-current" />
                ) : (
                  <Pause className="h-3.5 w-3.5" />
                )}
                <span className="font-mono tabular-nums">{Math.round(demoProgressPct)}%</span>
              </button>
              <button
                type="button"
                onClick={onStopDemo}
                className="rounded bg-[#1a2130] p-2 text-[#9ba4b5] hover:text-[#e54d58]"
                title="Stop demo"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleGps}
            className={`flex items-center gap-1.5 rounded px-2.5 py-1.5 text-sm font-medium transition-colors ${
              gpsActive
                ? 'bg-[#1fb47f] text-[#0b0e14]'
                : 'text-[#9ba4b5] hover:bg-[#1a2130] hover:text-[#f3f5f8]'
            }`}
            title={gpsActive ? 'Stop live GPS speed tracking' : 'Track real-time speed via device GPS'}
          >
            <LocateFixed className="h-4 w-4" />
            <span className="hidden sm:inline">{gpsActive ? 'GPS live' : 'Live GPS'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="flex items-center gap-1.5 text-sm text-[#9ba4b5] transition-colors hover:text-[#f3f5f8]"
            aria-label={voiceMuted ? 'Unmute voice alerts' : 'Mute voice alerts'}
          >
            {voiceMuted ? (
              <VolumeX className="h-4 w-4 text-[#6c7689]" />
            ) : (
              <Volume2
                className="h-4 w-4"
                style={{ color: voiceSpeaking ? '#38bdf8' : '#9ba4b5' }}
              />
            )}
            <span className="hidden sm:inline">
              {voiceMuted ? 'Muted' : voiceSpeaking ? 'Speaking' : 'Voice on'}
            </span>
          </button>
        </div>
      </div>

      {/* Flat single progress bar during demo or quiet baseline rule */}
      <div className="h-px w-full bg-[#1d2433]">
        {demoRunning && (
          <div
            className="h-0.5 bg-[#38bdf8] transition-[width] duration-200"
            style={{ width: `${Math.min(100, Math.max(0, demoProgressPct))}%` }}
          />
        )}
      </div>
    </header>
  );
};
