import {
  evaluateRisk,
  type CurveSeverity,
  type LightingCondition,
  type MultiplierOverrides,
  type WeatherCondition,
  type ZoneType,
} from './riskEngine';

export const DEMO_DURATION_S = 75;

export const CORRIDOR_METADATA = {
  id: 'nh44-rural-connector',
  name: 'NH-44 Rural Connector',
  subtitle: 'Kolar Bypass to Kaveri Valley Junction',
  total_length_km: 12.0,
  viewbox: { width: 1000, height: 380 },
  geo: {
    center: { lat: 13.176, lng: 78.169 },
    origin: { lat: 13.1365, lng: 78.1292 },
    destination: { lat: 13.2145, lng: 78.208 },
  },
  landmarks: [
    { id: 'lm-town', label: 'Kolar Bypass', x: 64, y: 286, kind: 'town' },
    { id: 'lm-ridge', label: 'Pine Ridge', x: 380, y: 90, kind: 'forest' },
    { id: 'lm-river', label: 'Kaveri Creek', x: 790, y: 250, kind: 'river' },
    { id: 'lm-school', label: 'Govt. High School', x: 584, y: 292, kind: 'school' },
    { id: 'lm-village', label: 'Kaveri Village', x: 698, y: 120, kind: 'village' },
    { id: 'lm-jct', label: 'Valley Junction', x: 930, y: 136, kind: 'town' },
  ],
};

export interface RawSegment {
  id: string;
  name: string;
  short_name: string;
  start_km: number;
  end_km: number;
  posted_limit_kmh: number;
  typical_speed_kmh: number;
  curve_severity: CurveSeverity;
  weather: WeatherCondition;
  lighting: LightingCondition;
  zone_type: ZoneType;
  hazard_type: string | null;
  hazard_label: string;
  is_blackspot: boolean;
  historical_incidents: number;
  base_near_misses: number;
  base_events_prevented: number;
  base_avg_reduction_kmh: number;
  base_distance_saved_m: number;
  waypoints: [number, number][];
  geo_waypoints: [number, number][];
  driver_action: 'GO_FAST' | 'REDUCE_SPEED' | 'PREPARE_TO_STOP';
  action_label: string;
  action_note: string;
}

export const CORRIDOR_SEGMENTS: RawSegment[] = [
  {
    id: 'SEG-1',
    name: 'Clear Open Highway',
    short_name: 'Open Hwy',
    start_km: 0.0,
    end_km: 2.0,
    posted_limit_kmh: 90,
    typical_speed_kmh: 84,
    curve_severity: 'straight',
    weather: 'clear',
    lighting: 'day',
    zone_type: 'open_highway',
    hazard_type: null,
    hazard_label: 'Clear Highway Sector',
    is_blackspot: false,
    historical_incidents: 1,
    base_near_misses: 2,
    base_events_prevented: 4,
    base_avg_reduction_kmh: 5.0,
    base_distance_saved_m: 42.0,
    waypoints: [[65, 240], [140, 232], [205, 212]],
    geo_waypoints: [[13.1365, 78.1292], [13.1445, 78.1355], [13.1515, 78.1415]],
    driver_action: 'GO_FAST',
    action_label: 'Go up to 90 km/h',
    action_note: 'Clear straight road with full sightline; safe to cruise at posted limit',
  },
  {
    id: 'SEG-2',
    name: 'Gentle Valley Curve',
    short_name: 'Valley Curve',
    start_km: 2.0,
    end_km: 3.5,
    posted_limit_kmh: 80,
    typical_speed_kmh: 74,
    curve_severity: 'moderate',
    weather: 'clear',
    lighting: 'dusk',
    zone_type: 'open_highway',
    hazard_type: 'curve',
    hazard_label: 'Moderate Curve',
    is_blackspot: false,
    historical_incidents: 3,
    base_near_misses: 6,
    base_events_prevented: 8,
    base_avg_reduction_kmh: 14.2,
    base_distance_saved_m: 168.0,
    waypoints: [[205, 212], [260, 188], [312, 152]],
    geo_waypoints: [[13.1515, 78.1415], [13.1578, 78.1476], [13.1642, 78.1512]],
    driver_action: 'REDUCE_SPEED',
    action_label: 'Reduce to 60 km/h',
    action_note: 'Ease off before dusk curve to preserve lateral grip margin',
  },
  {
    id: 'SEG-3',
    name: 'Unlit Pine Stretch',
    short_name: 'Unlit Stretch',
    start_km: 3.5,
    end_km: 5.2,
    posted_limit_kmh: 80,
    typical_speed_kmh: 76,
    curve_severity: 'moderate',
    weather: 'clear',
    lighting: 'unlit_night',
    zone_type: 'open_highway',
    hazard_type: 'unlit',
    hazard_label: 'Unlit Night Stretch',
    is_blackspot: false,
    historical_incidents: 5,
    base_near_misses: 9,
    base_events_prevented: 12,
    base_avg_reduction_kmh: 19.6,
    base_distance_saved_m: 294.0,
    waypoints: [[312, 152], [362, 128], [418, 134]],
    geo_waypoints: [[13.1642, 78.1512], [13.1704, 78.157], [13.1752, 78.1636]],
    driver_action: 'REDUCE_SPEED',
    action_label: 'Reduce to 55 km/h',
    action_note: 'No street lighting ahead; stay inside headlight stopping range',
  },
  {
    id: 'SEG-4',
    name: 'Rainy Blind Curve',
    short_name: 'Blind Curve',
    start_km: 5.2,
    end_km: 6.8,
    posted_limit_kmh: 80,
    typical_speed_kmh: 68,
    curve_severity: 'blind',
    weather: 'rain',
    lighting: 'unlit_night',
    zone_type: 'open_highway',
    hazard_type: 'blind_curve',
    hazard_label: 'Blind Curve (Rain)',
    is_blackspot: true,
    historical_incidents: 14,
    base_near_misses: 18,
    base_events_prevented: 23,
    base_avg_reduction_kmh: 28.4,
    base_distance_saved_m: 742.0,
    waypoints: [[418, 134], [472, 148], [488, 212], [520, 246]],
    geo_waypoints: [[13.1752, 78.1636], [13.1795, 78.1682], [13.1778, 78.1745], [13.1822, 78.1788]],
    driver_action: 'REDUCE_SPEED',
    action_label: 'Brake to 35 km/h',
    action_note: 'Wet blind curve at night; brake 280 m before entry',
  },
  {
    id: 'SEG-5',
    name: 'Rural School Approach',
    short_name: 'School Zone',
    start_km: 6.8,
    end_km: 8.1,
    posted_limit_kmh: 60,
    typical_speed_kmh: 54,
    curve_severity: 'straight',
    weather: 'rain',
    lighting: 'dusk',
    zone_type: 'school_zone',
    hazard_type: 'school_zone',
    hazard_label: 'Rural School Zone',
    is_blackspot: false,
    historical_incidents: 7,
    base_near_misses: 11,
    base_events_prevented: 17,
    base_avg_reduction_kmh: 24.8,
    base_distance_saved_m: 428.0,
    waypoints: [[520, 246], [575, 250], [634, 242]],
    geo_waypoints: [[13.1822, 78.1788], [13.188, 78.1815], [13.1932, 78.1852]],
    driver_action: 'PREPARE_TO_STOP',
    action_label: 'Slow to 25 km/h, ready to stop',
    action_note: 'School crossing corridor in rain; cover the brake for pedestrians',
  },
  {
    id: 'SEG-6',
    name: 'Kaveri Village Crossing',
    short_name: 'Village X-ing',
    start_km: 8.1,
    end_km: 9.5,
    posted_limit_kmh: 70,
    typical_speed_kmh: 74,
    curve_severity: 'moderate',
    weather: 'rain',
    lighting: 'unlit_night',
    zone_type: 'village_crossing',
    hazard_type: 'village_crossing',
    hazard_label: 'Village Crossing Blackspot',
    is_blackspot: true,
    historical_incidents: 19,
    base_near_misses: 24,
    base_events_prevented: 31,
    base_avg_reduction_kmh: 36.2,
    base_distance_saved_m: 1185.0,
    waypoints: [[634, 242], [678, 210], [704, 168], [734, 150]],
    geo_waypoints: [[13.1932, 78.1852], [13.1972, 78.189], [13.2015, 78.1904], [13.204, 78.1945]],
    driver_action: 'PREPARE_TO_STOP',
    action_label: 'Prepare to stop, max 25 km/h',
    action_note: 'Unguarded village crossing blackspot; expect people and livestock',
  },
  {
    id: 'SEG-7',
    name: 'Foggy Bridge Hairpin',
    short_name: 'Bridge Hairpin',
    start_km: 9.5,
    end_km: 10.8,
    posted_limit_kmh: 70,
    typical_speed_kmh: 62,
    curve_severity: 'blind',
    weather: 'fog',
    lighting: 'unlit_night',
    zone_type: 'blackspot',
    hazard_type: 'blackspot',
    hazard_label: 'Foggy Bridge Blackspot',
    is_blackspot: true,
    historical_incidents: 16,
    base_near_misses: 19,
    base_events_prevented: 22,
    base_avg_reduction_kmh: 34.0,
    base_distance_saved_m: 884.0,
    waypoints: [[734, 150], [786, 158], [810, 206], [856, 208]],
    geo_waypoints: [[13.204, 78.1945], [13.2062, 78.1995], [13.2038, 78.2032], [13.2082, 78.2046]],
    driver_action: 'PREPARE_TO_STOP',
    action_label: 'Stop or crawl at 20 km/h',
    action_note: 'Foggy blind hairpin blackspot with near-zero sight distance',
  },
  {
    id: 'SEG-8',
    name: 'Recovery Bypass',
    short_name: 'Bypass Exit',
    start_km: 10.8,
    end_km: 12.0,
    posted_limit_kmh: 90,
    typical_speed_kmh: 78,
    curve_severity: 'straight',
    weather: 'clear',
    lighting: 'day',
    zone_type: 'open_highway',
    hazard_type: null,
    hazard_label: 'Recovery Highway',
    is_blackspot: false,
    historical_incidents: 1,
    base_near_misses: 3,
    base_events_prevented: 3,
    base_avg_reduction_kmh: 8.0,
    base_distance_saved_m: 38.0,
    waypoints: [[856, 208], [900, 184], [935, 166]],
    geo_waypoints: [[13.2082, 78.2046], [13.2118, 78.2062], [13.2145, 78.208]],
    driver_action: 'GO_FAST',
    action_label: 'Accelerate up to 90 km/h',
    action_note: 'Clear bypass exit with daylight visibility and dry asphalt',
  },
];

export const PRESET_SCENARIOS = [
  {
    id: 'clear_highway',
    name: 'Clear Open Highway',
    badge: 'SAFE BASELINE',
    description: 'Dry daylight cruising along straight rural highway inside dynamic speed envelope.',
    segment_id: 'SEG-1',
    distance_km: 0.9,
    hazard_distance_m: 850,
    current_speed_kmh: 84,
    posted_limit_kmh: 90,
    curve_severity: 'straight' as CurveSeverity,
    weather: 'clear' as WeatherCondition,
    lighting: 'day' as LightingCondition,
    zone_type: 'open_highway' as ZoneType,
    hazard_label: 'Clear Highway Sector',
  },
  {
    id: 'rainy_blind_curve',
    name: 'Unlit Rainy Blind Curve',
    badge: 'HIGH RISK',
    description: 'Approaching a wet blind curve at night without street lighting; static 80 sign is dangerously misleading.',
    segment_id: 'SEG-4',
    distance_km: 5.05,
    hazard_distance_m: 260,
    current_speed_kmh: 68,
    posted_limit_kmh: 80,
    curve_severity: 'blind' as CurveSeverity,
    weather: 'rain' as WeatherCondition,
    lighting: 'unlit_night' as LightingCondition,
    zone_type: 'open_highway' as ZoneType,
    hazard_label: 'Blind Curve (Rain)',
  },
  {
    id: 'village_blackspot',
    name: 'Village Crossing Blackspot',
    badge: 'CRITICAL',
    description: 'High-speed approach to unguarded Kaveri Village crossing on wet unlit asphalt.',
    segment_id: 'SEG-6',
    distance_km: 7.98,
    hazard_distance_m: 180,
    current_speed_kmh: 76,
    posted_limit_kmh: 70,
    curve_severity: 'moderate' as CurveSeverity,
    weather: 'rain' as WeatherCondition,
    lighting: 'unlit_night' as LightingCondition,
    zone_type: 'village_crossing' as ZoneType,
    hazard_label: 'Village Crossing Blackspot',
  },
];

export const DEMO_STAGES = [
  { id: 1, title: 'Clear Open Highway', subtitle: 'Nominal daylight cruising — dynamic limit matches posted 90 km/h sign', start_s: 0, end_s: 25, target_level: 'SAFE' },
  { id: 2, title: 'Unlit Rainy Blind Curve', subtitle: 'High-risk warning fires 300m prior → voice alert triggers → smooth deceleration', start_s: 25, end_s: 50, target_level: 'HIGH' },
  { id: 3, title: 'Village Crossing Blackspot', subtitle: 'Critical blackspot alert → emergency braking → stopping distance saved & logged', start_s: 50, end_s: 75, target_level: 'CRITICAL' },
];

export interface DemoKeyframe {
  t: number;
  stage: number;
  distance_km: number;
  speed: number;
  posted: number;
  curve: CurveSeverity;
  weather: WeatherCondition;
  lighting: LightingCondition;
  zone: ZoneType;
  segment_id: string;
  hazard_distance_m: number;
  hazard_label: string;
  phase_label: string;
  narrative: string;
  event_key?: string;
  event_action?: string;
  event_prevented?: boolean;
  event_from_speed?: number;
}

export const DEMO_KEYFRAMES: DemoKeyframe[] = [
  { t: 0, stage: 1, distance_km: 0.2, speed: 82, posted: 90, curve: 'straight', weather: 'clear', lighting: 'day', zone: 'open_highway', segment_id: 'SEG-1', hazard_distance_m: 1200, hazard_label: 'Gentle Valley Curve', phase_label: 'Nominal daylight cruising', narrative: 'Dry straight highway where posted limit and dynamic safe speed align' },
  { t: 14, stage: 1, distance_km: 1.6, speed: 86, posted: 90, curve: 'straight', weather: 'clear', lighting: 'day', zone: 'open_highway', segment_id: 'SEG-1', hazard_distance_m: 780, hazard_label: 'Gentle Valley Curve', phase_label: 'Safe envelope verified', narrative: 'Monitoring traction, sightline, and zone risk continuously with zero false alarms' },
  { t: 22, stage: 1, distance_km: 2.9, speed: 70, posted: 80, curve: 'moderate', weather: 'clear', lighting: 'dusk', zone: 'open_highway', segment_id: 'SEG-2', hazard_distance_m: 520, hazard_label: 'Unlit Night Stretch', phase_label: 'Twilight transition', narrative: 'Light drops to dusk on valley curve and recommended speed eases to 60 km/h' },
  { t: 25, stage: 2, distance_km: 4.2, speed: 68, posted: 80, curve: 'moderate', weather: 'clear', lighting: 'unlit_night', zone: 'open_highway', segment_id: 'SEG-3', hazard_distance_m: 380, hazard_label: 'Blind Curve (Rain)', phase_label: 'Entering unlit night sector', narrative: 'Street lighting ends and rain cells approach ahead while dynamic safe speed drops below the posted sign' },
  { t: 30, stage: 2, distance_km: 4.92, speed: 68, posted: 80, curve: 'blind', weather: 'rain', lighting: 'unlit_night', zone: 'open_highway', segment_id: 'SEG-4', hazard_distance_m: 280, hazard_label: 'Blind Curve (Rain)', phase_label: 'Proactive voice warning fired', narrative: 'Blind curve, rain, and unlit night cut safe speed from 80 to 35 km/h with driver warned 280 m early', event_key: 'stage2-high-warning', event_action: 'Voice Warning + Visual Banner', event_prevented: false },
  { t: 37, stage: 2, distance_km: 5.32, speed: 64, posted: 80, curve: 'blind', weather: 'rain', lighting: 'unlit_night', zone: 'open_highway', segment_id: 'SEG-4', hazard_distance_m: 160, hazard_label: 'Blind Curve (Rain)', phase_label: 'Driver reacting and decelerating', narrative: 'Wet asphalt raises braking distance steeply while the audio countdown prompts smooth deceleration' },
  { t: 44, stage: 2, distance_km: 5.95, speed: 35, posted: 80, curve: 'blind', weather: 'rain', lighting: 'unlit_night', zone: 'open_highway', segment_id: 'SEG-4', hazard_distance_m: 80, hazard_label: 'Blind Curve (Rain)', phase_label: 'Speed adjusted, risk stabilized', narrative: 'Driver matches 35 km/h safe speed inside the apex and risk drops from high to caution', event_key: 'stage2-speed-adjusted', event_action: 'Speed Adjusted to Safe Limit', event_prevented: true, event_from_speed: 68 },
  { t: 50, stage: 3, distance_km: 7.55, speed: 58, posted: 60, curve: 'straight', weather: 'rain', lighting: 'dusk', zone: 'school_zone', segment_id: 'SEG-5', hazard_distance_m: 320, hazard_label: 'Village Crossing Blackspot', phase_label: 'Approaching village crossing', narrative: 'Driver accelerates past school exit toward Kaveri Village unguarded crossing in rain' },
  { t: 55, stage: 3, distance_km: 7.96, speed: 76, posted: 70, curve: 'moderate', weather: 'rain', lighting: 'unlit_night', zone: 'village_crossing', segment_id: 'SEG-6', hazard_distance_m: 180, hazard_label: 'Village Crossing Blackspot', phase_label: 'Critical alert at unguarded crossing', narrative: '76 km/h against a 25 km/h dynamic safe speed triggers an immediate critical voice alert', event_key: 'stage3-critical-alert', event_action: 'Critical Chime + Voice Warning', event_prevented: false },
  { t: 62, stage: 3, distance_km: 8.28, speed: 72, posted: 70, curve: 'moderate', weather: 'rain', lighting: 'unlit_night', zone: 'village_crossing', segment_id: 'SEG-6', hazard_distance_m: 75, hazard_label: 'Village Crossing Blackspot', phase_label: 'Active braking intervention', narrative: 'Emergency deceleration engaged before crosswalk as stopping distance shrinks rapidly' },
  { t: 69, stage: 3, distance_km: 8.85, speed: 25, posted: 70, curve: 'moderate', weather: 'rain', lighting: 'unlit_night', zone: 'village_crossing', segment_id: 'SEG-6', hazard_distance_m: 25, hazard_label: 'Village Crossing Blackspot', phase_label: 'Braking distance saved and logged', narrative: 'Vehicle clears Kaveri Village crossing at 25 km/h, saving 64 m of stopping distance', event_key: 'stage3-prevented', event_action: 'Emergency Braking — Event Prevented', event_prevented: true, event_from_speed: 76 },
  { t: 75, stage: 3, distance_km: 9.35, speed: 25, posted: 70, curve: 'moderate', weather: 'rain', lighting: 'unlit_night', zone: 'village_crossing', segment_id: 'SEG-6', hazard_distance_m: 0, hazard_label: 'Village Crossing Blackspot', phase_label: 'Demo complete', narrative: 'Automated drive complete — open Analytics to inspect the newly logged corridor events' },
];

export function interpolateDemoFrame(elapsedS: number) {
  const t = Math.max(0, Math.min(DEMO_DURATION_S, elapsedS));
  let prev = DEMO_KEYFRAMES[0];
  let next = DEMO_KEYFRAMES[DEMO_KEYFRAMES.length - 1];
  for (let i = 0; i < DEMO_KEYFRAMES.length - 1; i++) {
    const a = DEMO_KEYFRAMES[i];
    const b = DEMO_KEYFRAMES[i + 1];
    if (t >= a.t && t <= b.t) {
      prev = a;
      next = b;
      break;
    }
  }
  const span = Math.max(next.t - prev.t, 1e-6);
  const alpha = Math.max(0, Math.min(1, (t - prev.t) / span));
  const smooth = alpha * alpha * (3 - 2 * alpha);

  const distanceKm = prev.distance_km + (next.distance_km - prev.distance_km) * smooth;
  const speedKmh = prev.speed + (next.speed - prev.speed) * smooth;
  const hazardDistM = prev.hazard_distance_m + (next.hazard_distance_m - prev.hazard_distance_m) * alpha;
  const active = t < next.t ? prev : next;

  const input = {
    current_speed_kmh: Math.round(speedKmh * 10) / 10,
    posted_limit_kmh: active.posted,
    curve_severity: active.curve,
    weather: active.weather,
    lighting: active.lighting,
    zone_type: active.zone,
    hazard_distance_m: Math.round(hazardDistM),
    segment_id: active.segment_id,
    hazard_label: active.hazard_label,
  };
  const evaluation = evaluateRisk(input);

  return {
    mode: 'demo',
    elapsed_s: Math.round(t * 100) / 100,
    duration_s: DEMO_DURATION_S,
    progress_pct: Math.round((t / DEMO_DURATION_S) * 1000) / 10,
    stage: active.stage,
    phase_label: active.phase_label,
    narrative: active.narrative,
    distance_km: Math.round(distanceKm * 1000) / 1000,
    segment_id: active.segment_id,
    hazard_distance_m: Math.round(hazardDistM),
    hazard_label: active.hazard_label,
    input,
    evaluation,
  };
}

export function getEffectiveSegments(
  segmentOverrides?: Record<string, Partial<RawSegment>>
): RawSegment[] {
  if (!segmentOverrides) return CORRIDOR_SEGMENTS;
  return CORRIDOR_SEGMENTS.map((seg) => {
    const patch = segmentOverrides[seg.id];
    if (!patch) return seg;
    return {
      ...seg,
      ...patch,
      id: seg.id,
      waypoints: seg.waypoints,
      geo_waypoints: seg.geo_waypoints,
      start_km: seg.start_km,
      end_km: seg.end_km,
    };
  });
}

export function getScenariosPayload(
  segmentOverrides?: Record<string, Partial<RawSegment>>,
  multiplierOverrides?: MultiplierOverrides
) {
  const effective = getEffectiveSegments(segmentOverrides);
  const segments = effective.map((seg) => ({
    ...seg,
    baseline_evaluation: evaluateRisk(
      {
        current_speed_kmh: seg.typical_speed_kmh,
        posted_limit_kmh: seg.posted_limit_kmh,
        curve_severity: seg.curve_severity,
        weather: seg.weather,
        lighting: seg.lighting,
        zone_type: seg.zone_type,
        hazard_distance_m: seg.hazard_type ? 220 : null,
        segment_id: seg.id,
        hazard_label: seg.hazard_label,
      },
      multiplierOverrides
    ),
  }));

  return {
    corridor: CORRIDOR_METADATA,
    segments,
    presets: PRESET_SCENARIOS,
    demo: {
      duration_s: DEMO_DURATION_S,
      stages: DEMO_STAGES,
      keyframes: DEMO_KEYFRAMES,
    },
  };
}

interface LoggedEvent {
  id: string;
  timestamp: string;
  segment_id: string;
  segment_name: string;
  current_speed_kmh: number;
  posted_limit_kmh: number;
  recommended_safe_speed_kmh: number;
  speed_reduction_kmh: number;
  braking_distance_saved_m: number;
  risk_score: number;
  risk_level: string;
  weather: string;
  lighting: string;
  curve_severity: string;
  zone_type: string;
  action_taken: string;
  prevented: boolean;
  source: string;
}

function segmentById(id: string | null | undefined): RawSegment {
  return CORRIDOR_SEGMENTS.find((s) => s.id === id) || CORRIDOR_SEGMENTS[0];
}

function buildSeedEvents(): LoggedEvent[] {
  const now = Date.now();
  const seeds = [
    { offsetMin: 58, segment_id: 'SEG-6', current_speed_kmh: 76, posted_limit_kmh: 70, recommended_safe_speed_kmh: 25, braking_distance_saved_m: 65.4, risk_score: 89, risk_level: 'CRITICAL', weather: 'rain', lighting: 'unlit_night', curve_severity: 'moderate', zone_type: 'village_crossing', action_taken: 'Critical Voice Alert + Braking', prevented: true },
    { offsetMin: 44, segment_id: 'SEG-4', current_speed_kmh: 72, posted_limit_kmh: 80, recommended_safe_speed_kmh: 35, braking_distance_saved_m: 49.8, risk_score: 73, risk_level: 'HIGH', weather: 'rain', lighting: 'unlit_night', curve_severity: 'blind', zone_type: 'open_highway', action_taken: 'Proactive Voice Warning', prevented: true },
    { offsetMin: 36, segment_id: 'SEG-7', current_speed_kmh: 64, posted_limit_kmh: 70, recommended_safe_speed_kmh: 20, braking_distance_saved_m: 45.2, risk_score: 91, risk_level: 'CRITICAL', weather: 'fog', lighting: 'unlit_night', curve_severity: 'blind', zone_type: 'blackspot', action_taken: 'Emergency Audio + HUD Flash', prevented: true },
    { offsetMin: 29, segment_id: 'SEG-5', current_speed_kmh: 58, posted_limit_kmh: 60, recommended_safe_speed_kmh: 25, braking_distance_saved_m: 34.7, risk_score: 72, risk_level: 'HIGH', weather: 'rain', lighting: 'dusk', curve_severity: 'straight', zone_type: 'school_zone', action_taken: 'Zone Countdown Advisory', prevented: true },
    { offsetMin: 21, segment_id: 'SEG-3', current_speed_kmh: 78, posted_limit_kmh: 80, recommended_safe_speed_kmh: 55, braking_distance_saved_m: 24.6, risk_score: 44, risk_level: 'CAUTION', weather: 'clear', lighting: 'unlit_night', curve_severity: 'moderate', zone_type: 'open_highway', action_taken: 'Unlit Stretch Advisory', prevented: true },
    { offsetMin: 14, segment_id: 'SEG-6', current_speed_kmh: 69, posted_limit_kmh: 70, recommended_safe_speed_kmh: 25, braking_distance_saved_m: 54.1, risk_score: 86, risk_level: 'CRITICAL', weather: 'rain', lighting: 'unlit_night', curve_severity: 'moderate', zone_type: 'village_crossing', action_taken: 'Critical Voice Alert + Braking', prevented: true },
    { offsetMin: 9, segment_id: 'SEG-4', current_speed_kmh: 66, posted_limit_kmh: 80, recommended_safe_speed_kmh: 35, braking_distance_saved_m: 39.2, risk_score: 69, risk_level: 'HIGH', weather: 'rain', lighting: 'unlit_night', curve_severity: 'blind', zone_type: 'open_highway', action_taken: 'Proactive Voice Warning', prevented: true },
    { offsetMin: 4, segment_id: 'SEG-2', current_speed_kmh: 74, posted_limit_kmh: 80, recommended_safe_speed_kmh: 60, braking_distance_saved_m: 12.8, risk_score: 31, risk_level: 'CAUTION', weather: 'clear', lighting: 'dusk', curve_severity: 'moderate', zone_type: 'open_highway', action_taken: 'Visual Curve Prompt', prevented: false },
  ];

  return seeds.map((item, i) => {
    const seg = segmentById(item.segment_id);
    return {
      id: `EVT-BASE-${String(i + 1).padStart(3, '0')}`,
      timestamp: new Date(now - item.offsetMin * 60000).toISOString(),
      segment_id: item.segment_id,
      segment_name: seg.name,
      current_speed_kmh: item.current_speed_kmh,
      posted_limit_kmh: item.posted_limit_kmh,
      recommended_safe_speed_kmh: item.recommended_safe_speed_kmh,
      speed_reduction_kmh: Math.max(0, item.current_speed_kmh - item.recommended_safe_speed_kmh),
      braking_distance_saved_m: item.braking_distance_saved_m,
      risk_score: item.risk_score,
      risk_level: item.risk_level,
      weather: item.weather,
      lighting: item.lighting,
      curve_severity: item.curve_severity,
      zone_type: item.zone_type,
      action_taken: item.action_taken,
      prevented: item.prevented,
      source: 'baseline',
    };
  });
}

let events: LoggedEvent[] = buildSeedEvents();
let liveCounter = 0;
const seenKeys = new Set<string>();

export function resetAnalyticsStore() {
  events = buildSeedEvents();
  liveCounter = 0;
  seenKeys.clear();
}

export function recordAnalyticsStore(payload: {
  segment_id?: string | null;
  current_speed_kmh: number;
  posted_limit_kmh?: number;
  recommended_safe_speed_kmh: number;
  braking_distance_saved_m?: number;
  risk_score: number;
  risk_level: string;
  weather?: string;
  lighting?: string;
  curve_severity?: string;
  zone_type?: string;
  action_taken?: string;
  prevented?: boolean;
  source?: string;
  dedupe_key?: string | null;
}) {
  if (payload.dedupe_key && seenKeys.has(payload.dedupe_key)) return null;
  if (payload.dedupe_key) seenKeys.add(payload.dedupe_key);

  liveCounter += 1;
  const seg = segmentById(payload.segment_id);
  const entry: LoggedEvent = {
    id: `EVT-LIVE-${String(liveCounter).padStart(3, '0')}`,
    timestamp: new Date().toISOString(),
    segment_id: seg.id,
    segment_name: seg.name,
    current_speed_kmh: Math.round(payload.current_speed_kmh * 10) / 10,
    posted_limit_kmh: Math.round((payload.posted_limit_kmh ?? 80) * 10) / 10,
    recommended_safe_speed_kmh: Math.round(payload.recommended_safe_speed_kmh),
    speed_reduction_kmh: Math.round(Math.max(0, payload.current_speed_kmh - payload.recommended_safe_speed_kmh) * 10) / 10,
    braking_distance_saved_m: Math.round(Math.max(0, payload.braking_distance_saved_m ?? 0) * 10) / 10,
    risk_score: Math.round(payload.risk_score),
    risk_level: payload.risk_level,
    weather: payload.weather ?? 'clear',
    lighting: payload.lighting ?? 'day',
    curve_severity: payload.curve_severity ?? 'straight',
    zone_type: payload.zone_type ?? 'open_highway',
    action_taken: payload.action_taken ?? 'Proactive Advisory',
    prevented: payload.prevented ?? true,
    source: payload.source ?? 'live',
  };
  events = [entry, ...events].slice(0, 100);
  return entry;
}

export function getAnalyticsSnapshot(
  segmentOverrides?: Record<string, Partial<RawSegment>>,
  multiplierOverrides?: MultiplierOverrides
) {
  const effective = getEffectiveSegments(segmentOverrides);
  const liveEvents = events.filter((e) => e.source !== 'baseline');
  const liveBySeg = new Map<string, LoggedEvent[]>();
  for (const ev of liveEvents) {
    const arr = liveBySeg.get(ev.segment_id) || [];
    arr.push(ev);
    liveBySeg.set(ev.segment_id, arr);
  }

  let totalPrevented = 0;
  let totalSavedM = 0;
  let weightedRedSum = 0;
  let redWeight = 0;
  let activeBlackspots = 0;

  const segments = effective.map((seg) => {
    const typical = evaluateRisk(
      {
        current_speed_kmh: seg.typical_speed_kmh,
        posted_limit_kmh: seg.posted_limit_kmh,
        curve_severity: seg.curve_severity,
        weather: seg.weather,
        lighting: seg.lighting,
        zone_type: seg.zone_type,
        hazard_distance_m: seg.hazard_type ? 220 : null,
        segment_id: seg.id,
        hazard_label: seg.hazard_label,
      },
      multiplierOverrides
    );

    const segLive = liveBySeg.get(seg.id) || [];
    const livePrev = segLive.filter((e) => e.prevented).length;
    const liveSaved = segLive.filter((e) => e.prevented).reduce((s, e) => s + e.braking_distance_saved_m, 0);
    const liveReds = segLive.map((e) => e.speed_reduction_kmh).filter((v) => v > 0);

    const eventsPrevented = seg.base_events_prevented + livePrev;
    const nearMisses = seg.base_near_misses + segLive.length;
    const distanceSaved = seg.base_distance_saved_m + liveSaved;
    const avgRed = liveReds.length
      ? (seg.base_avg_reduction_kmh * seg.base_events_prevented + liveReds.reduce((a, b) => a + b, 0)) /
        Math.max(1, seg.base_events_prevented + liveReds.length)
      : seg.base_avg_reduction_kmh;
    const peakRisk = Math.max(typical.risk_score, ...segLive.map((e) => e.risk_score));

    totalPrevented += eventsPrevented;
    totalSavedM += distanceSaved;
    if (seg.hazard_type) {
      weightedRedSum += avgRed * eventsPrevented;
      redWeight += eventsPrevented;
    }
    if (seg.is_blackspot) activeBlackspots += 1;

    return {
      segment_id: seg.id,
      name: seg.name,
      short_name: seg.short_name,
      start_km: seg.start_km,
      end_km: seg.end_km,
      posted_limit_kmh: seg.posted_limit_kmh,
      recommended_safe_speed_kmh: typical.recommended_safe_speed_kmh,
      avg_observed_speed_kmh: seg.typical_speed_kmh,
      risk_score: peakRisk,
      risk_level: typical.risk_level,
      is_blackspot: seg.is_blackspot,
      historical_incidents: seg.historical_incidents,
      near_misses: nearMisses,
      events_prevented: eventsPrevented,
      avg_speed_reduction_kmh: Math.round(avgRed * 10) / 10,
      braking_distance_saved_m: Math.round(distanceSaved * 10) / 10,
      hazard_type: seg.hazard_type,
    };
  });

  const riskDist: Record<string, number> = { SAFE: 0, CAUTION: 0, HIGH: 0, CRITICAL: 0 };
  for (const s of segments) riskDist[s.risk_level] = (riskDist[s.risk_level] || 0) + 1;

  const eventDist: Record<string, number> = { SAFE: 0, CAUTION: 0, HIGH: 0, CRITICAL: 0 };
  for (const e of events) {
    if (e.risk_level in eventDist) eventDist[e.risk_level] += 1;
  }

  return {
    kpis: {
      high_risk_events_prevented: totalPrevented,
      avg_speed_reduction_kmh: redWeight ? Math.round((weightedRedSum / redWeight) * 10) / 10 : 0,
      total_braking_distance_saved_m: Math.round(totalSavedM),
      active_blackspots: activeBlackspots,
      live_session_events: liveEvents.length,
      total_logged_events: events.length,
    },
    segments,
    risk_distribution: riskDist,
    event_distribution: eventDist,
    events,
  };
}
