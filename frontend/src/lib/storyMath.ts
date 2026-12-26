import type { EvaluationRequest, EvaluationResponse } from '../types/veloguard';

const GRAVITY = 9.81;

export interface RunwayOutcome {
  availableM: number;
  overshootM: number;
  impactSpeedKmh: number;
  stopsInTime: boolean;
  brakedBeforeImpact: boolean;
  summaryText: string;
}

/**
 * Compute Newtonian stopping outcome when a hazard appears at the dynamic safe stopping
 * distance ahead. If a driver follows the static posted limit or overspeeds instead of
 * slowing to VeloGuard's recommended speed, this calculates overshoot and impact speed.
 */
export function computeRunwayOutcome(
  speedKmh: number,
  safeStoppingM: number,
  mu: number,
  reactionTimeS: number
): RunwayOutcome {
  const availableM = Math.max(8, safeStoppingM);
  const v = Math.max(0, speedKmh) / 3.6;
  const reactionM = v * reactionTimeS;
  const brakingM = (v * v) / (2 * GRAVITY * mu);
  const totalM = reactionM + brakingM;

  if (totalM <= availableM + 0.4) {
    return {
      availableM,
      overshootM: 0,
      impactSpeedKmh: 0,
      stopsInTime: true,
      brakedBeforeImpact: true,
      summaryText: 'Stops cleanly before the hazard line',
    };
  }

  const remainingForBrakeM = availableM - reactionM;
  let impactSpeedKmh = speedKmh;
  let brakedBeforeImpact = false;

  if (remainingForBrakeM > 0) {
    const vImpactSq = Math.max(0, v * v - 2 * GRAVITY * mu * remainingForBrakeM);
    impactSpeedKmh = Math.sqrt(vImpactSq) * 3.6;
    brakedBeforeImpact = true;
  }

  const overshootM = Math.max(0, totalM - availableM);

  return {
    availableM,
    overshootM,
    impactSpeedKmh,
    stopsInTime: false,
    brakedBeforeImpact,
    summaryText: brakedBeforeImpact
      ? `Reaches the hazard at ${Math.round(impactSpeedKmh)} km/h and overshoots by ${Math.round(overshootM)} m`
      : `Still traveling at ${Math.round(impactSpeedKmh)} km/h before braking even starts`,
  };
}

/** Translate technical risk multipliers into one plain-English sentence any judge understands. */
export function buildPlainExplanation(
  input: EvaluationRequest,
  evaluation: EvaluationResponse
): string {
  const reasons: string[] = [];

  if (input.weather === 'rain') reasons.push('wet pavement lowers tire grip');
  else if (input.weather === 'fog') reasons.push('fog cuts forward visibility');

  if (input.lighting === 'unlit_night') reasons.push('there is no street lighting');
  else if (input.lighting === 'dusk') reasons.push('fading daylight delays reactions');

  if (input.curve_severity === 'blind') reasons.push('the curve hides oncoming hazards');
  else if (input.curve_severity === 'moderate') reasons.push('the curve tightens steering margin');

  if (input.zone_type === 'village_crossing') reasons.push('pedestrians cross without signals');
  else if (input.zone_type === 'school_zone') reasons.push('children may enter the road suddenly');
  else if (input.zone_type === 'blackspot') reasons.push('this stretch has repeated severe crashes');

  if (reasons.length === 0) {
    return 'Clear sightlines and dry asphalt let the full posted limit remain safe';
  }

  const joined =
    reasons.length === 1
      ? reasons[0]
      : reasons.length === 2
        ? `${reasons[0]} and ${reasons[1]}`
        : `${reasons.slice(0, -1).join(', ')}, and ${reasons[reasons.length - 1]}`;

  if (evaluation.speed_excess_kmh > 0) {
    return `Because ${joined}, safe speed drops to ${evaluation.recommended_safe_speed_kmh} km/h instead of the static ${Math.round(evaluation.posted_limit_kmh)} km/h sign`;
  }

  return `You are matching the ${evaluation.recommended_safe_speed_kmh} km/h safe limit adjusted because ${joined}`;
}
