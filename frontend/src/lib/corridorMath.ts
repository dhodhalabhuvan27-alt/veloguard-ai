import type { CorridorSegment } from '../types/veloguard';

export interface VehiclePose {
  x: number;
  y: number;
  angleDeg: number;
  segment: CorridorSegment;
}

/** Build a smooth polyline SVG path string through waypoints. */
export function buildPolylinePath(points: [number, number][]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0][0]} ${points[0][1]}`;

  // Use Catmull-Rom-inspired quadratic smoothing between midpoints for organic rural highway curves
  let d = `M ${points[0][0]} ${points[0][1]}`;
  if (points.length === 2) {
    d += ` L ${points[1][0]} ${points[1][1]}`;
    return d;
  }
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i][0] + points[i + 1][0]) / 2;
    const midY = (points[i][1] + points[i + 1][1]) / 2;
    d += ` Q ${points[i][0]} ${points[i][1]}, ${midX} ${midY}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last[0]} ${last[1]}`;
  return d;
}

/** Interpolate marker (x, y) and heading angle along corridor segments for a given km mark. */
export function getVehiclePose(
  segments: CorridorSegment[],
  distanceKm: number
): VehiclePose | null {
  if (segments.length === 0) return null;
  const maxKm = segments[segments.length - 1].end_km;
  const clamped = Math.max(0, Math.min(maxKm, distanceKm));

  const segment =
    segments.find((s) => clamped >= s.start_km && clamped <= s.end_km) ||
    segments[segments.length - 1];

  const pts = segment.waypoints;
  if (pts.length === 1) {
    return { x: pts[0][0], y: pts[0][1], angleDeg: 0, segment };
  }

  const lengths: number[] = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    lengths.push(len);
    total += len;
  }

  const frac = (clamped - segment.start_km) / Math.max(segment.end_km - segment.start_km, 1e-6);
  const target = frac * total;

  let acc = 0;
  for (let i = 0; i < lengths.length; i++) {
    const len = lengths[i];
    if (acc + len >= target || i === lengths.length - 1) {
      const local = len > 0 ? Math.max(0, Math.min(1, (target - acc) / len)) : 0;
      const dx = pts[i + 1][0] - pts[i][0];
      const dy = pts[i + 1][1] - pts[i][1];
      return {
        x: pts[i][0] + dx * local,
        y: pts[i][1] + dy * local,
        angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
        segment,
      };
    }
    acc += len;
  }

  const last = pts[pts.length - 1];
  return { x: last[0], y: last[1], angleDeg: 0, segment };
}

export function getSegmentMidpoint(segment: CorridorSegment): [number, number] {
  const pts = segment.waypoints;
  const idx = Math.floor(pts.length / 2);
  if (pts.length % 2 === 0 && idx > 0) {
    return [(pts[idx - 1][0] + pts[idx][0]) / 2, (pts[idx - 1][1] + pts[idx][1]) / 2];
  }
  return pts[idx] || [0, 0];
}
