import React from 'react';
import type { FactorDetail } from '../types/veloguard';

interface FactorBreakdownProps {
  factors: FactorDetail[];
  postedLimit: number;
  rawSafeSpeed: number;
  recommendedSafeSpeed: number;
  combinedMultiplier: number;
}

export const FactorBreakdown: React.FC<FactorBreakdownProps> = ({
  factors,
  postedLimit,
  rawSafeSpeed,
  recommendedSafeSpeed,
  combinedMultiplier,
}) => {
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold text-[#f3f5f8]">Speed deduction factors</h2>
        <span className="font-mono text-sm text-[#9ba4b5] tabular-nums">
          {Math.round(postedLimit)} × {combinedMultiplier.toFixed(2)} = {rawSafeSpeed.toFixed(1)}, set to{' '}
          <strong className="text-[#f3f5f8]">{recommendedSafeSpeed} km/h</strong>
        </span>
      </div>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {factors.map((f) => {
          const reduced = f.reduction_pct > 0;
          return (
            <div key={f.key} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="text-[#9ba4b5]">{f.label}</span>
                <span
                  className="font-mono font-semibold tabular-nums"
                  style={{ color: reduced ? '#e5a93b' : '#1fb47f' }}
                >
                  ×{f.multiplier.toFixed(2)}
                </span>
              </div>
              <div className="text-sm font-medium text-[#f3f5f8]">{f.selection_label}</div>
              <p className="text-xs leading-relaxed text-[#6c7689]">{f.rationale}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
};
