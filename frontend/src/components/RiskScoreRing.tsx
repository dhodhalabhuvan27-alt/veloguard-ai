import React from 'react';
import { RISK_STYLES, type RiskLevel } from '../types/veloguard';

interface RiskScoreRingProps {
  riskScore: number;
  riskLevel: RiskLevel;
  conditionScore: number;
  speedExcessScore: number;
  proximityBonus: number;
  combinedMultiplier: number;
}

const LEVEL_NAMES: Record<RiskLevel, string> = {
  SAFE: 'Safe',
  CAUTION: 'Caution',
  HIGH: 'High risk',
  CRITICAL: 'Critical',
};

export const RiskScoreRing: React.FC<RiskScoreRingProps> = ({
  riskScore,
  riskLevel,
  conditionScore,
  speedExcessScore,
  proximityBonus,
  combinedMultiplier,
}) => {
  const style = RISK_STYLES[riskLevel];
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.max(0, Math.min(100, riskScore)) / 100);

  return (
    <section className="flex flex-col justify-between py-2">
      <div>
        <h2 className="text-base font-semibold text-[#f3f5f8]">Risk score</h2>
        <p className="mt-0.5 text-sm text-[#9ba4b5]">Combined multiplier {combinedMultiplier.toFixed(2)}</p>
      </div>

      <div className="my-4 flex items-center gap-6">
        <div className="relative h-[132px] w-[132px] shrink-0">
          <svg viewBox="0 0 132 132" className="h-full w-full -rotate-90">
            <circle cx="66" cy="66" r={radius} fill="none" stroke="#1a2130" strokeWidth="10" />
            <circle
              cx="66"
              cy="66"
              r={radius}
              fill="none"
              stroke={style.color}
              strokeWidth="10"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              style={{ transition: 'stroke-dashoffset 240ms ease-out, stroke 200ms ease' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-3xl font-semibold text-[#f3f5f8] tabular-nums">
              {riskScore}
            </span>
            <span className="mt-0.5 text-xs font-medium" style={{ color: style.color }}>
              {LEVEL_NAMES[riskLevel]}
            </span>
          </div>
        </div>

        <div className="flex-1 space-y-3">
          <div>
            <div className="mb-1 flex justify-between text-xs tabular-nums">
              <span className="text-[#9ba4b5]">Conditions</span>
              <span className="font-mono text-[#f3f5f8]">{conditionScore.toFixed(1)}</span>
            </div>
            <div className="h-1.5 w-full bg-[#1a2130]">
              <div
                className="h-full bg-[#e5a93b] transition-all duration-200"
                style={{ width: `${Math.min(100, (conditionScore / 38) * 100)}%` }}
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs tabular-nums">
              <span className="text-[#9ba4b5]">Speed excess</span>
              <span className="font-mono text-[#f3f5f8]">{speedExcessScore.toFixed(1)}</span>
            </div>
            <div className="h-1.5 w-full bg-[#1a2130]">
              <div
                className="h-full bg-[#e54d58] transition-all duration-200"
                style={{ width: `${Math.min(100, (speedExcessScore / 52) * 100)}%` }}
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs tabular-nums">
              <span className="text-[#9ba4b5]">Proximity</span>
              <span className="font-mono text-[#f3f5f8]">{proximityBonus.toFixed(1)}</span>
            </div>
            <div className="h-1.5 w-full bg-[#1a2130]">
              <div
                className="h-full bg-[#38bdf8] transition-all duration-200"
                style={{ width: `${Math.min(100, (proximityBonus / 10) * 100)}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      <p className="text-sm text-[#9ba4b5]">
        Thresholds: Safe below 25, Caution 25 to 49, High 50 to 74, Critical 75+
      </p>
    </section>
  );
};
