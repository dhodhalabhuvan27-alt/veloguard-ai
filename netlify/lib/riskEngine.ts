export type CurveSeverity = 'straight' | 'moderate' | 'blind';
export type WeatherCondition = 'clear' | 'rain' | 'fog';
export type LightingCondition = 'day' | 'dusk' | 'unlit_night';
export type ZoneType = 'open_highway' | 'village_crossing' | 'school_zone' | 'blackspot';
export type RiskLevel = 'SAFE' | 'CAUTION' | 'HIGH' | 'CRITICAL';

export interface EvaluationRequest {
  current_speed_kmh: number;
  posted_limit_kmh?: number;
  curve_severity?: CurveSeverity;
  weather?: WeatherCondition;
  lighting?: LightingCondition;
  zone_type?: ZoneType;
  hazard_distance_m?: number | null;
  segment_id?: string | null;
  hazard_label?: string | null;
  record_event?: boolean;
}

export interface FactorDetail {
  key: string;
  label: string;
  selection: string;
  selection_label: string;
  multiplier: number;
  reduction_pct: number;
  rationale: string;
}

export interface EvaluationResponse {
  current_speed_kmh: number;
  posted_limit_kmh: number;
  raw_safe_speed_kmh: number;
  recommended_safe_speed_kmh: number;
  speed_excess_kmh: number;
  speed_reduction_from_posted_pct: number;
  risk_score: number;
  risk_level: RiskLevel;
  estimated_braking_distance_m: number;
  safe_braking_distance_m: number;
  braking_distance_saved_m: number;
  reaction_distance_m: number;
  braking_only_distance_m: number;
  safe_reaction_distance_m: number;
  safe_braking_only_distance_m: number;
  surface_mu: number;
  reaction_time_s: number;
  combined_multiplier: number;
  condition_score: number;
  speed_excess_score: number;
  proximity_bonus: number;
  advisory_message: string;
  voice_prompt: string;
  factor_breakdown: FactorDetail[];
}

const GRAVITY = 9.81;
const MIN_SAFE_SPEED_KMH = 20;

const CURVE_MULTIPLIERS: Record<CurveSeverity, [number, string]> = {
  straight: [1.0, 'Full sightline and nominal lateral stability'],
  moderate: [0.84, 'Reduced lateral grip margin on curved geometry'],
  blind: [0.68, 'Severely restricted sight distance around curve apex'],
};

const WEATHER_MULTIPLIERS: Record<WeatherCondition, [number, string]> = {
  clear: [1.0, 'Dry asphalt with clear atmospheric visibility'],
  rain: [0.84, 'Wet pavement lowers tire-road friction significantly'],
  fog: [0.72, 'Dense fog cuts visibility envelope and dampens asphalt'],
};

const LIGHTING_MULTIPLIERS: Record<LightingCondition, [number, string]> = {
  day: [1.0, 'Ambient daylight maximizes peripheral hazard detection'],
  dusk: [0.9, 'Low-contrast twilight delays obstacle recognition'],
  unlit_night: [0.82, 'Unlit roadway restricts vision to headlight beam range'],
};

const ZONE_MULTIPLIERS: Record<ZoneType, [number, string]> = {
  open_highway: [1.0, 'Access-controlled rural highway segment'],
  village_crossing: [0.72, 'High pedestrian, livestock, and cross-traffic conflict'],
  blackspot: [0.66, 'Documented high-fatality rural crash cluster'],
  school_zone: [0.6, 'Active vulnerable road-user crossing corridor'],
};

const WEATHER_FRICTION_MU: Record<WeatherCondition, number> = {
  clear: 0.75,
  rain: 0.45,
  fog: 0.55,
};

const WEATHER_REACTION_PENALTY_S: Record<WeatherCondition, number> = {
  clear: 0.0,
  rain: 0.05,
  fog: 0.15,
};

const LIGHTING_REACTION_S: Record<LightingCondition, number> = {
  day: 1.0,
  dusk: 1.2,
  unlit_night: 1.4,
};

const MIN_COMBINED_MULTIPLIER = 0.68 * 0.72 * 0.82 * 0.6;

const ZONE_LABELS: Record<ZoneType, string> = {
  open_highway: 'Open Highway',
  village_crossing: 'Village Crossing',
  school_zone: 'School Zone',
  blackspot: 'Crash Blackspot',
};

const CURVE_LABELS: Record<CurveSeverity, string> = {
  straight: 'Straight Road',
  moderate: 'Moderate Curve',
  blind: 'Blind Curve',
};

const WEATHER_LABELS: Record<WeatherCondition, string> = {
  clear: 'Clear',
  rain: 'Heavy Rain',
  fog: 'Dense Fog',
};

const LIGHTING_LABELS: Record<LightingCondition, string> = {
  day: 'Daylight',
  dusk: 'Dusk',
  unlit_night: 'Unlit Night',
};

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;
const round4 = (n: number) => Math.round(n * 10000) / 10000;

export function computeStoppingDistance(
  speedKmh: number,
  mu: number,
  reactionTimeS: number
): [number, number, number] {
  if (speedKmh <= 0) return [0, 0, 0];
  const v = speedKmh / 3.6;
  const reactionM = v * reactionTimeS;
  const brakingM = (v * v) / (2 * GRAVITY * mu);
  return [reactionM, brakingM, reactionM + brakingM];
}

function classifyRisk(score: number): RiskLevel {
  if (score >= 75) return 'CRITICAL';
  if (score >= 50) return 'HIGH';
  if (score >= 25) return 'CAUTION';
  return 'SAFE';
}

function buildHazardPhrase(req: Required<Pick<EvaluationRequest, 'curve_severity' | 'weather' | 'lighting' | 'zone_type'>> & EvaluationRequest): string {
  if (req.hazard_label) return req.hazard_label;
  if (req.zone_type === 'village_crossing') return 'Village crossing';
  if (req.zone_type === 'school_zone') return 'School zone';
  if (req.zone_type === 'blackspot') return 'High-risk blackspot';
  if (req.curve_severity === 'blind') return 'Blind curve';
  if (req.curve_severity === 'moderate') return 'Curve';
  if (req.weather === 'fog') return 'Dense fog zone';
  if (req.weather === 'rain') return 'Wet roadway stretch';
  if (req.lighting === 'unlit_night') return 'Unlit night stretch';
  return 'Open highway segment';
}

export interface MultiplierOverrides {
  curve?: Partial<Record<CurveSeverity, number>>;
  weather?: Partial<Record<WeatherCondition, number>>;
  lighting?: Partial<Record<LightingCondition, number>>;
  zone?: Partial<Record<ZoneType, number>>;
}

export function getDefaultMultipliers() {
  return {
    curve: {
      straight: CURVE_MULTIPLIERS.straight[0],
      moderate: CURVE_MULTIPLIERS.moderate[0],
      blind: CURVE_MULTIPLIERS.blind[0],
    },
    weather: {
      clear: WEATHER_MULTIPLIERS.clear[0],
      rain: WEATHER_MULTIPLIERS.rain[0],
      fog: WEATHER_MULTIPLIERS.fog[0],
    },
    lighting: {
      day: LIGHTING_MULTIPLIERS.day[0],
      dusk: LIGHTING_MULTIPLIERS.dusk[0],
      unlit_night: LIGHTING_MULTIPLIERS.unlit_night[0],
    },
    zone: {
      open_highway: ZONE_MULTIPLIERS.open_highway[0],
      village_crossing: ZONE_MULTIPLIERS.village_crossing[0],
      blackspot: ZONE_MULTIPLIERS.blackspot[0],
      school_zone: ZONE_MULTIPLIERS.school_zone[0],
    },
  };
}

export function evaluateRisk(
  raw: EvaluationRequest,
  overrides?: MultiplierOverrides
): EvaluationResponse {
  const currentSpeed = Math.max(0, Math.min(180, Number(raw.current_speed_kmh || 0)));
  const postedLimit = Math.max(30, Math.min(130, Number(raw.posted_limit_kmh ?? 80)));
  const curve: CurveSeverity = raw.curve_severity && raw.curve_severity in CURVE_MULTIPLIERS ? raw.curve_severity : 'straight';
  const weather: WeatherCondition = raw.weather && raw.weather in WEATHER_MULTIPLIERS ? raw.weather : 'clear';
  const lighting: LightingCondition = raw.lighting && raw.lighting in LIGHTING_MULTIPLIERS ? raw.lighting : 'day';
  const zone: ZoneType = raw.zone_type && raw.zone_type in ZONE_MULTIPLIERS ? raw.zone_type : 'open_highway';
  const hazardDist = raw.hazard_distance_m !== undefined && raw.hazard_distance_m !== null ? Math.max(0, Math.min(2000, Number(raw.hazard_distance_m))) : null;

  const clampMult = (val: number | undefined, fallback: number) =>
    typeof val === 'number' && Number.isFinite(val) ? Math.max(0.3, Math.min(1.0, val)) : fallback;

  const cMult = clampMult(overrides?.curve?.[curve], CURVE_MULTIPLIERS[curve][0]);
  const cRat = CURVE_MULTIPLIERS[curve][1];
  const wMult = clampMult(overrides?.weather?.[weather], WEATHER_MULTIPLIERS[weather][0]);
  const wRat = WEATHER_MULTIPLIERS[weather][1];
  const lMult = clampMult(overrides?.lighting?.[lighting], LIGHTING_MULTIPLIERS[lighting][0]);
  const lRat = LIGHTING_MULTIPLIERS[lighting][1];
  const zMult = clampMult(overrides?.zone?.[zone], ZONE_MULTIPLIERS[zone][0]);
  const zRat = ZONE_MULTIPLIERS[zone][1];

  const combined = cMult * wMult * lMult * zMult;
  const rawSafe = postedLimit * combined;
  const floored5 = Math.floor(rawSafe / 5) * 5;
  const recommended = Math.max(MIN_SAFE_SPEED_KMH, Math.min(Math.round(postedLimit), floored5));

  const excess = round1(currentSpeed - recommended);
  const reductionPct = Math.round(Math.max(0, (postedLimit - recommended) / postedLimit) * 100);

  const mu = WEATHER_FRICTION_MU[weather];
  const reactionS = round2(LIGHTING_REACTION_S[lighting] + WEATHER_REACTION_PENALTY_S[weather]);

  const [currReact, currBrake, currTotal] = computeStoppingDistance(currentSpeed, mu, reactionS);
  const [safeReact, safeBrake, safeTotal] = computeStoppingDistance(recommended, mu, reactionS);
  const savedM = Math.max(0, currTotal - safeTotal);

  const span = 1 - MIN_COMBINED_MULTIPLIER;
  const conditionScore = Math.min(38, Math.max(0, ((1 - combined) / span) * 38));

  let speedExcessScore = 0;
  let proximityBonus = 0;
  let rawRisk = 0;

  if (excess > 0) {
    const ratio = excess / Math.max(recommended, MIN_SAFE_SPEED_KMH);
    speedExcessScore = Math.min(52, ratio * 28 + excess * 0.45);
    proximityBonus = hazardDist !== null && hazardDist < 450 ? Math.max(0, ((450 - hazardDist) / 450) * 10) : 0;
    rawRisk = conditionScore + speedExcessScore + proximityBonus;
  } else if (currentSpeed > 0) {
    const speedShare = Math.min(4, (currentSpeed / Math.max(postedLimit, 1)) * 4);
    rawRisk = Math.min(34, conditionScore * 0.88 + speedShare);
  }

  const riskScore = Math.round(Math.max(0, Math.min(100, rawRisk)));
  const riskLevel = classifyRisk(riskScore);

  const phrase = buildHazardPhrase({ ...raw, curve_severity: curve, weather, lighting, zone_type: zone });
  const distClause = hazardDist !== null && hazardDist > 0 && hazardDist <= 600 ? ` in ${Math.round(hazardDist)} meters` : ' ahead';
  const condParts: string[] = [];
  if (weather === 'rain') condParts.push('wet road');
  else if (weather === 'fog') condParts.push('low visibility');
  if (lighting === 'unlit_night') condParts.push('unlit night');
  const condSuffix = condParts.length > 0 ? ` (${condParts.join(', ')})` : '';

  let advisory = '';
  let voice = '';

  if (riskLevel === 'CRITICAL') {
    advisory = `Slow immediately to ${recommended} km/h${condSuffix} to save ${savedM.toFixed(0)} m of stopping distance`;
    voice = `Critical alert. ${phrase}${distClause}. Brake smoothly and reduce speed to ${recommended} kilometers per hour immediately.`;
  } else if (riskLevel === 'HIGH') {
    advisory = `Reduce speed by ${Math.max(0, Math.round(excess))} km/h to ${recommended} km/h${condSuffix}`;
    voice = `Caution. ${phrase}${distClause}. Reduce speed to ${recommended} kilometers per hour.`;
  } else if (riskLevel === 'CAUTION') {
    if (excess > 0) {
      advisory = `Ease off to ${recommended} km/h${condSuffix}`;
      voice = `Advisory. ${phrase}${distClause}. Ease speed to ${recommended} kilometers per hour.`;
    } else {
      advisory = `Speed compliant for ${phrase.toLowerCase()}${condSuffix}; hold at or below ${recommended} km/h`;
      voice = `Speed compliant. Maintain ${recommended} kilometers per hour through ${phrase}.`;
    }
  } else {
    advisory = `Road conditions are clear; dynamic safe speed is ${recommended} km/h`;
    voice = `Corridor clear. Safe speed is ${recommended} kilometers per hour.`;
  }

  return {
    current_speed_kmh: round1(currentSpeed),
    posted_limit_kmh: round1(postedLimit),
    raw_safe_speed_kmh: round1(rawSafe),
    recommended_safe_speed_kmh: recommended,
    speed_excess_kmh: excess,
    speed_reduction_from_posted_pct: reductionPct,
    risk_score: riskScore,
    risk_level: riskLevel,
    estimated_braking_distance_m: round1(currTotal),
    safe_braking_distance_m: round1(safeTotal),
    braking_distance_saved_m: round1(savedM),
    reaction_distance_m: round1(currReact),
    braking_only_distance_m: round1(currBrake),
    safe_reaction_distance_m: round1(safeReact),
    safe_braking_only_distance_m: round1(safeBrake),
    surface_mu: mu,
    reaction_time_s: reactionS,
    combined_multiplier: round4(combined),
    condition_score: round1(conditionScore),
    speed_excess_score: round1(speedExcessScore),
    proximity_bonus: round1(proximityBonus),
    advisory_message: advisory,
    voice_prompt: voice,
    factor_breakdown: [
      { key: 'curve', label: 'Curve Severity', selection: curve, selection_label: CURVE_LABELS[curve], multiplier: cMult, reduction_pct: Math.round((1 - cMult) * 100), rationale: cRat },
      { key: 'weather', label: 'Weather & Surface', selection: weather, selection_label: WEATHER_LABELS[weather], multiplier: wMult, reduction_pct: Math.round((1 - wMult) * 100), rationale: wRat },
      { key: 'lighting', label: 'Lighting', selection: lighting, selection_label: LIGHTING_LABELS[lighting], multiplier: lMult, reduction_pct: Math.round((1 - lMult) * 100), rationale: lRat },
      { key: 'zone', label: 'Zone Type', selection: zone, selection_label: ZONE_LABELS[zone], multiplier: zMult, reduction_pct: Math.round((1 - zMult) * 100), rationale: zRat },
    ],
  };
}
