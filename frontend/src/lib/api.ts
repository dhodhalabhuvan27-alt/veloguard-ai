import type {
  AnalyticsSnapshot,
  CurveSeverity,
  EvaluationRequest,
  EvaluationResponse,
  LightingCondition,
  RiskLevel,
  ScenariosPayload,
  WeatherCondition,
  ZoneType,
} from '../types/veloguard';

// Uses relative /api (proxied by Vite in dev), with override via VITE_API_BASE_URL if set
const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  if (!response.ok) {
    let message = `API ${response.status}: ${path}`;
    try {
      const errBody = (await response.json()) as { detail?: string };
      if (errBody?.detail) message = errBody.detail;
    } catch {
      // keep default message
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

export async function checkHealth(): Promise<{ status: string; version: string }> {
  return requestJson('/api/health');
}

export async function fetchScenarios(): Promise<ScenariosPayload> {
  return requestJson('/api/scenarios');
}

export async function evaluateRisk(payload: EvaluationRequest): Promise<EvaluationResponse> {
  return requestJson('/api/evaluate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchAnalytics(): Promise<AnalyticsSnapshot> {
  return requestJson('/api/analytics');
}

export interface RecordEventPayload {
  segment_id?: string | null;
  current_speed_kmh: number;
  posted_limit_kmh: number;
  recommended_safe_speed_kmh: number;
  braking_distance_saved_m: number;
  risk_score: number;
  risk_level: RiskLevel;
  weather: WeatherCondition;
  lighting: LightingCondition;
  curve_severity: CurveSeverity;
  zone_type: ZoneType;
  action_taken: string;
  prevented: boolean;
  source?: string;
  dedupe_key?: string;
}

export async function recordAnalyticsEvent(
  payload: RecordEventPayload
): Promise<{ recorded: boolean }> {
  return requestJson('/api/analytics/record', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function resetAnalytics(): Promise<{ status: string; analytics: AnalyticsSnapshot }> {
  return requestJson('/api/analytics/reset', {
    method: 'POST',
  });
}

export function buildTelemetryStreamUrl(params: {
  mode: 'demo' | 'preset';
  scenarioId?: string;
  startS?: number;
  intervalMs?: number;
}): string {
  const qs = new URLSearchParams({
    mode: params.mode,
    scenario_id: params.scenarioId || 'clear_highway',
    start_s: String(params.startS ?? 0),
    interval_ms: String(params.intervalMs ?? 250),
    max_ticks: '400',
  });
  return `${API_BASE}/api/telemetry/stream?${qs.toString()}`;
}

export interface PlaceCandidate {
  label: string;
  short_name: string;
  lat: number;
  lng: number;
}

export interface PlannedRouteResponse {
  corridor: ScenariosPayload['corridor'] & { duration_min?: number };
  segments: ScenariosPayload['segments'];
  summary: {
    distance_km: number;
    duration_min: number;
    go_fast_zones: number;
    reduce_zones: number;
    stop_zones: number;
  };
}

export async function geocodePlace(query: string): Promise<PlaceCandidate[]> {
  const data = await requestJson<{ results: PlaceCandidate[] }>(
    `/api/route/geocode?q=${encodeURIComponent(query)}`
  );
  return data.results;
}

export async function reverseGeocode(lat: number, lng: number): Promise<PlaceCandidate> {
  return requestJson(`/api/route/reverse?lat=${lat}&lng=${lng}`);
}

export async function planCustomRoute(params: {
  from: PlaceCandidate;
  to: PlaceCandidate;
  weather: WeatherCondition;
  lighting: LightingCondition;
}): Promise<PlannedRouteResponse> {
  const qs = new URLSearchParams({
    from_lat: String(params.from.lat),
    from_lng: String(params.from.lng),
    to_lat: String(params.to.lat),
    to_lng: String(params.to.lng),
    from_label: params.from.short_name,
    to_label: params.to.short_name,
    weather: params.weather,
    lighting: params.lighting,
  });
  return requestJson(`/api/route/plan?${qs.toString()}`);
}

export interface AuthMeResponse {
  authenticated: boolean;
  email: string | null;
  role: 'admin' | null;
  auth_configured: boolean;
  admin_email_configured: boolean;
  password_configured: boolean;
  session_secret_configured: boolean;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
}

export interface MultiplierTable {
  curve: Record<CurveSeverity, number>;
  weather: Record<WeatherCondition, number>;
  lighting: Record<LightingCondition, number>;
  zone: Record<ZoneType, number>;
}

export interface AdminStateResponse {
  admin: { email: string; role: 'admin' };
  segments: ScenariosPayload['segments'];
  multipliers: MultiplierTable;
  default_multipliers: MultiplierTable;
  allow_public_google_maps: boolean;
  audit_log: AuditEntry[];
  api_keys: {
    google_maps_configured: boolean;
    google_maps_preview: string | null;
    admin_email: string;
    admin_password_mode: 'scrypt_hash' | 'env_secret' | 'missing';
    admin_session_secret_configured: boolean;
  };
}

export async function fetchAuthMe(): Promise<AuthMeResponse> {
  return requestJson('/api/auth/me');
}

export async function adminLogin(email: string, password: string): Promise<{ authenticated: boolean; email: string }> {
  return requestJson('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export async function adminLogout(): Promise<{ authenticated: boolean }> {
  return requestJson('/api/auth/logout', { method: 'POST' });
}

export async function fetchAdminState(): Promise<AdminStateResponse> {
  return requestJson('/api/admin/state');
}

export async function saveAdminSegment(
  segmentId: string,
  patch: Record<string, unknown>
): Promise<{ saved: boolean; segments: ScenariosPayload['segments']; audit_log: AuditEntry[] }> {
  return requestJson(`/api/admin/segments/${encodeURIComponent(segmentId)}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export async function saveAdminMultipliers(
  payload: MultiplierTable & { allow_public_google_maps: boolean }
): Promise<{ saved: boolean; multipliers: MultiplierTable; allow_public_google_maps: boolean; audit_log: AuditEntry[] }> {
  return requestJson('/api/admin/multipliers', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function resetAdminConfig(): Promise<{
  reset: boolean;
  segments: ScenariosPayload['segments'];
  multipliers: MultiplierTable;
  audit_log: AuditEntry[];
}> {
  return requestJson('/api/admin/reset-config', { method: 'POST' });
}

export async function fetchMapsConfig(): Promise<{
  configured: boolean;
  public_enabled: boolean;
  browser_key: string | null;
}> {
  return requestJson('/api/maps/config');
}
