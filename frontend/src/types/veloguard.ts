export type CurveSeverity = 'straight' | 'moderate' | 'blind';
export type WeatherCondition = 'clear' | 'rain' | 'fog';
export type LightingCondition = 'day' | 'dusk' | 'unlit_night';
export type ZoneType = 'open_highway' | 'village_crossing' | 'school_zone' | 'blackspot';
export type RiskLevel = 'SAFE' | 'CAUTION' | 'HIGH' | 'CRITICAL';

export interface EvaluationRequest {
  current_speed_kmh: number;
  posted_limit_kmh: number;
  curve_severity: CurveSeverity;
  weather: WeatherCondition;
  lighting: LightingCondition;
  zone_type: ZoneType;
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

export interface Landmark {
  id: string;
  label: string;
  x: number;
  y: number;
  kind: 'town' | 'forest' | 'river' | 'school' | 'village';
}

export interface CorridorSegment {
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
  baseline_evaluation: EvaluationResponse;
}

export interface PresetScenario {
  id: string;
  name: string;
  badge: string;
  description: string;
  segment_id: string;
  distance_km: number;
  hazard_distance_m: number;
  current_speed_kmh: number;
  posted_limit_kmh: number;
  curve_severity: CurveSeverity;
  weather: WeatherCondition;
  lighting: LightingCondition;
  zone_type: ZoneType;
  hazard_label: string;
}

export interface DemoStage {
  id: number;
  title: string;
  subtitle: string;
  start_s: number;
  end_s: number;
  target_level: RiskLevel;
}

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

export interface ScenariosPayload {
  corridor: {
    id: string;
    name: string;
    subtitle: string;
    total_length_km: number;
    viewbox: { width: number; height: number };
    geo: {
      center: { lat: number; lng: number };
      origin: { lat: number; lng: number };
      destination: { lat: number; lng: number };
    };
    landmarks: Landmark[];
  };
  segments: CorridorSegment[];
  presets: PresetScenario[];
  demo: {
    duration_s: number;
    stages: DemoStage[];
    keyframes: DemoKeyframe[];
  };
}

export interface TelemetryFrame {
  mode: 'demo' | 'preset';
  elapsed_s?: number;
  duration_s?: number;
  progress_pct?: number;
  stage?: number;
  phase_label?: string;
  narrative?: string;
  distance_km: number;
  segment_id: string;
  hazard_distance_m: number;
  hazard_label: string;
  input: EvaluationRequest;
  evaluation: EvaluationResponse;
}

export interface AnalyticsKPIs {
  high_risk_events_prevented: number;
  avg_speed_reduction_kmh: number;
  total_braking_distance_saved_m: number;
  active_blackspots: number;
  live_session_events: number;
  total_logged_events: number;
}

export interface SegmentAnalytics {
  segment_id: string;
  name: string;
  short_name: string;
  start_km: number;
  end_km: number;
  posted_limit_kmh: number;
  recommended_safe_speed_kmh: number;
  avg_observed_speed_kmh: number;
  risk_score: number;
  risk_level: RiskLevel;
  is_blackspot: boolean;
  historical_incidents: number;
  near_misses: number;
  events_prevented: number;
  avg_speed_reduction_kmh: number;
  braking_distance_saved_m: number;
  hazard_type: string | null;
}

export interface LoggedEvent {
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
  risk_level: RiskLevel;
  weather: WeatherCondition;
  lighting: LightingCondition;
  curve_severity: CurveSeverity;
  zone_type: ZoneType;
  action_taken: string;
  prevented: boolean;
  source: string;
}

export interface AnalyticsSnapshot {
  kpis: AnalyticsKPIs;
  segments: SegmentAnalytics[];
  risk_distribution: Record<RiskLevel, number>;
  event_distribution: Record<RiskLevel, number>;
  events: LoggedEvent[];
}

export const RISK_STYLES: Record<
  RiskLevel,
  {
    color: string;
    softBg: string;
    border: string;
    text: string;
    badgeBg: string;
    label: string;
  }
> = {
  SAFE: {
    color: '#1FB47F',
    softBg: '#121722',
    border: '#1FB47F',
    text: 'text-[#1fb47f]',
    badgeBg: 'text-[#1fb47f]',
    label: 'Safe',
  },
  CAUTION: {
    color: '#E5A93B',
    softBg: '#121722',
    border: '#E5A93B',
    text: 'text-[#e5a93b]',
    badgeBg: 'text-[#e5a93b]',
    label: 'Caution',
  },
  HIGH: {
    color: '#EA7832',
    softBg: '#121722',
    border: '#EA7832',
    text: 'text-[#ea7832]',
    badgeBg: 'text-[#ea7832]',
    label: 'High risk',
  },
  CRITICAL: {
    color: '#E54D58',
    softBg: '#121722',
    border: '#E54D58',
    text: 'text-[#e54d58]',
    badgeBg: 'text-[#e54d58]',
    label: 'Critical',
  },
};
