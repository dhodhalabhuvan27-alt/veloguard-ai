import React, { useRef, useState } from 'react';
import { RISK_STYLES, type RiskLevel } from '../types/veloguard';

interface SpeedometerGaugeProps {
  currentSpeed: number;
  safeSpeed: number;
  postedLimit: number;
  speedExcess: number;
  riskLevel: RiskLevel;
  gpsActive?: boolean;
  onSpeedChange?: (speedKmh: number) => void;
  onToggleGps?: () => void;
}

const MAX_SPEED = 130;
const CX = 140;
const CY = 130;
const R = 96;
const START_ANGLE = -210;
const END_ANGLE = 30;
const SWEEP = END_ANGLE - START_ANGLE;

function polar(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function arc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const clamped = Math.max(startAngle + 0.5, endAngle);
  const start = polar(cx, cy, r, clamped);
  const end = polar(cx, cy, r, startAngle);
  const large = clamped - startAngle <= 180 ? '0' : '1';
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${large} 0 ${end.x} ${end.y}`;
}

function toAngle(speed: number): number {
  const clamped = Math.max(0, Math.min(MAX_SPEED, speed));
  return START_ANGLE + (clamped / MAX_SPEED) * SWEEP;
}

function pointToSpeed(svg: SVGSVGElement, clientX: number, clientY: number): number {
  const rect = svg.getBoundingClientRect();
  const x = ((clientX - rect.left) / rect.width) * 280;
  const y = ((clientY - rect.top) / rect.height) * 180;
  let deg = (Math.atan2(y - CY, x - CX) * 180) / Math.PI;
  // Normalize into gauge arc coordinate frame (-210 .. +30, with wrap below +30)
  if (deg > 90) deg -= 360;
  const clamped = Math.max(START_ANGLE, Math.min(END_ANGLE, deg));
  const frac = (clamped - START_ANGLE) / SWEEP;
  return Math.round(frac * MAX_SPEED);
}

export const SpeedometerGauge: React.FC<SpeedometerGaugeProps> = ({
  currentSpeed,
  safeSpeed,
  postedLimit,
  speedExcess,
  riskLevel,
  gpsActive = false,
  onSpeedChange,
  onToggleGps,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const style = RISK_STYLES[riskLevel];
  const safeAngle = toAngle(safeSpeed);
  const currentAngle = toAngle(currentSpeed);
  const postedAngle = toAngle(postedLimit);
  const isExcess = speedExcess > 0;

  const pIn = polar(CX, CY, R - 11, postedAngle);
  const pOut = polar(CX, CY, R + 11, postedAngle);
  const handle = polar(CX, CY, R, currentAngle);
  const needle = polar(CX, CY, R - 20, currentAngle);

  const updateFromPointer = (clientX: number, clientY: number) => {
    if (!svgRef.current || !onSpeedChange) return;
    onSpeedChange(pointToSpeed(svgRef.current, clientX, clientY));
  };

  return (
    <section className="flex flex-col justify-between py-2">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-[#f3f5f8]">
            {gpsActive ? 'Real-time GPS speedometer' : 'Speedometer'}
          </h2>
          <p className="mt-0.5 text-sm text-[#9ba4b5]">
            {gpsActive ? 'Reading live device speed' : 'Drag dial or start GPS for live speed'}
          </p>
        </div>
        {onToggleGps ? (
          <button
            type="button"
            onClick={onToggleGps}
            className="text-xs font-medium hover:underline"
            style={{ color: gpsActive ? '#1fb47f' : '#38bdf8' }}
          >
            {gpsActive ? 'Stop GPS' : 'Use GPS'}
          </button>
        ) : (
          <span className="font-mono text-sm font-semibold tabular-nums" style={{ color: style.color }}>
            {speedExcess > 0 ? `+${Math.round(speedExcess)} over` : 'Safe'}
          </span>
        )}
      </div>

      <div className="mx-auto my-2 w-full max-w-[280px]">
        <svg
          ref={svgRef}
          viewBox="0 0 280 180"
          className={`w-full touch-none select-none ${onSpeedChange ? 'cursor-pointer' : ''}`}
          role="slider"
          aria-label="Current vehicle speed"
          aria-valuemin={0}
          aria-valuemax={MAX_SPEED}
          aria-valuenow={Math.round(currentSpeed)}
          tabIndex={0}
          onKeyDown={(e) => {
            if (!onSpeedChange) return;
            if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
              e.preventDefault();
              onSpeedChange(Math.min(MAX_SPEED, Math.round(currentSpeed) + 2));
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
              e.preventDefault();
              onSpeedChange(Math.max(0, Math.round(currentSpeed) - 2));
            }
          }}
          onPointerDown={(e) => {
            if (!onSpeedChange) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragging(true);
            updateFromPointer(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!dragging) return;
            updateFromPointer(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (dragging) {
              e.currentTarget.releasePointerCapture(e.pointerId);
              setDragging(false);
            }
          }}
        >
          <path
            d={arc(CX, CY, R, START_ANGLE, END_ANGLE)}
            fill="none"
            stroke="#1a2130"
            strokeWidth="12"
          />

          <path
            d={arc(CX, CY, R, START_ANGLE, safeAngle)}
            fill="none"
            stroke="#1fb47f"
            strokeWidth="12"
          />

          {isExcess && (
            <path
              d={arc(CX, CY, R, safeAngle, currentAngle)}
              fill="none"
              stroke={style.color}
              strokeWidth="12"
            />
          )}

          {/* Posted static limit tick */}
          <line x1={pIn.x} y1={pIn.y} x2={pOut.x} y2={pOut.y} stroke="#f3f5f8" strokeWidth="2" />

          {/* Needle */}
          <line
            x1={CX}
            y1={CY}
            x2={needle.x}
            y2={needle.y}
            stroke={style.color}
            strokeWidth="3"
            style={{ transition: dragging ? 'none' : 'all 180ms ease-out' }}
          />
          <circle cx={CX} cy={CY} r="5.5" fill={style.color} />

          {/* Draggable thumb directly on arc */}
          {onSpeedChange && (
            <circle
              cx={handle.x}
              cy={handle.y}
              r={dragging ? 9 : 7}
              fill="#f3f5f8"
              stroke="#0b0e14"
              strokeWidth="2.5"
              style={{ transition: dragging ? 'none' : 'all 180ms ease-out' }}
            />
          )}

          <text
            x={CX}
            y={CY + 30}
            fill="#f3f5f8"
            fontSize="36"
            fontWeight="600"
            fontFamily="JetBrains Mono, monospace"
            textAnchor="middle"
          >
            {Math.round(currentSpeed)}
          </text>
          <text x={CX} y={CY + 46} fill="#9ba4b5" fontSize="12" textAnchor="middle">
            km/h
          </text>
        </svg>
      </div>

      {/* Inline speed slider for effortless trackpad scrubbing + numeric summary */}
      <div className="space-y-3">
        {onSpeedChange && (
          <input
            type="range"
            min={0}
            max={MAX_SPEED}
            step={1}
            value={Math.round(currentSpeed)}
            onChange={(e) => onSpeedChange(Number(e.target.value))}
            aria-label="Adjust current speed"
            className="range-slider w-full"
          />
        )}

        <div className="flex items-baseline justify-between gap-4 text-sm tabular-nums">
          <span className="text-[#9ba4b5]">
            Posted <strong className="font-mono text-[#f3f5f8]">{Math.round(postedLimit)}</strong>
          </span>
          <span className="text-[#9ba4b5]">
            Safe <strong className="font-mono text-[#1fb47f]">{Math.round(safeSpeed)}</strong>
          </span>
          <span className="font-mono text-xs text-[#6c7689]">White tick marks posted limit</span>
        </div>
      </div>
    </section>
  );
};
