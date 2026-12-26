import {
  clearFailedAttempts,
  clearSessionCookie,
  createSessionCookie,
  getAdminConfigStatus,
  getAdminSession,
  getGoogleMapsServerKey,
  isRateLimited,
  recordFailedAttempt,
  unauthorizedResponse,
  verifyAdminCredentials,
  verifyRequestOrigin,
} from '../lib/auth';
import {
  evaluateRisk,
  getDefaultMultipliers,
  type CurveSeverity,
  type EvaluationRequest,
  type LightingCondition,
  type MultiplierOverrides,
  type WeatherCondition,
  type ZoneType,
} from '../lib/riskEngine';
import { geocodePlace, planRoute, reverseGeocode } from '../lib/routing';
import {
  CORRIDOR_SEGMENTS,
  DEMO_DURATION_S,
  PRESET_SCENARIOS,
  getAnalyticsSnapshot,
  getEffectiveSegments,
  getScenariosPayload,
  interpolateDemoFrame,
  recordAnalyticsStore,
  resetAnalyticsStore,
  type RawSegment,
} from '../lib/scenarios';
import {
  appendAudit,
  emptyAdminConfig,
  loadAdminConfig,
  saveAdminConfig,
} from '../lib/store';

function mergeMultipliers(overrides: MultiplierOverrides) {
  const base = getDefaultMultipliers();
  return {
    curve: { ...base.curve, ...(overrides.curve || {}) },
    weather: { ...base.weather, ...(overrides.weather || {}) },
    lighting: { ...base.lighting, ...(overrides.lighting || {}) },
    zone: { ...base.zone, ...(overrides.zone || {}) },
  };
}

function getClientKey(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for') || '';
  return fwd.split(',')[0].trim() || 'unknown';
}

const VALID_CURVES = new Set<CurveSeverity>(['straight', 'moderate', 'blind']);
const VALID_WEATHERS = new Set<WeatherCondition>(['clear', 'rain', 'fog']);
const VALID_LIGHTINGS = new Set<LightingCondition>(['day', 'dusk', 'unlit_night']);
const VALID_ZONES = new Set<ZoneType>(['open_highway', 'village_crossing', 'school_zone', 'blackspot']);
const VALID_ACTIONS = new Set(['GO_FAST', 'REDUCE_SPEED', 'PREPARE_TO_STOP']);

export default async (req: Request) => {
  const url = new URL(req.url);
  const path = url.pathname;

  try {
    // CSRF Origin guard for all state-changing routes
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !verifyRequestOrigin(req)) {
      return Response.json({ detail: 'Invalid request origin' }, { status: 403 });
    }

    // ---------- Auth Portal Endpoints ----------
    if (path === '/api/auth/me' && req.method === 'GET') {
      const cfg = getAdminConfigStatus();
      const session = getAdminSession(req);
      return Response.json({
        authenticated: Boolean(session),
        email: session?.email ?? null,
        role: session?.role ?? null,
        auth_configured: cfg.authReady,
        admin_email_configured: cfg.adminEmailConfigured,
        password_configured: cfg.passwordConfigured,
        session_secret_configured: cfg.sessionSecretConfigured,
      });
    }

    if (path === '/api/auth/login' && req.method === 'POST') {
      const clientKey = getClientKey(req);
      if (isRateLimited(clientKey)) {
        return Response.json(
          { detail: 'Too many failed sign-in attempts — wait 10 minutes before retrying' },
          { status: 429 }
        );
      }

      const cfg = getAdminConfigStatus();
      if (!cfg.authReady) {
        return Response.json(
          {
            detail:
              'Admin password is not set yet. Add ADMIN_PASSWORD (or ADMIN_PASSWORD_HASH) in Netlify Environment Variables and redeploy.',
          },
          { status: 503 }
        );
      }

      const body = (await req.json()) as { email?: string; password?: string };
      const email = String(body.email || '').trim();
      const password = String(body.password || '');

      if (!verifyAdminCredentials(email, password)) {
        recordFailedAttempt(clientKey);
        await new Promise((r) => setTimeout(r, 400));
        return Response.json({ detail: 'Invalid email or password' }, { status: 401 });
      }

      clearFailedAttempts(clientKey);
      const cookie = createSessionCookie(req, email);
      return Response.json(
        { authenticated: true, email: email.toLowerCase(), role: 'admin' },
        { headers: { 'Set-Cookie': cookie } }
      );
    }

    if (path === '/api/auth/logout' && req.method === 'POST') {
      return Response.json(
        { authenticated: false },
        { headers: { 'Set-Cookie': clearSessionCookie(req) } }
      );
    }

    // ---------- Admin-Only Endpoints (Strictly Gated) ----------
    if (path === '/api/admin/state' && req.method === 'GET') {
      const session = getAdminSession(req);
      if (!session) return unauthorizedResponse();

      const cfgStatus = getAdminConfigStatus();
      const adminCfg = await loadAdminConfig();
      return Response.json({
        admin: { email: session.email, role: session.role },
        segments: getEffectiveSegments(adminCfg.segment_overrides),
        multipliers: mergeMultipliers(adminCfg.multiplier_overrides),
        default_multipliers: getDefaultMultipliers(),
        allow_public_google_maps: adminCfg.allow_public_google_maps,
        audit_log: adminCfg.audit_log,
        api_keys: {
          google_maps_configured: cfgStatus.googleMapsKeyConfigured,
          google_maps_preview: cfgStatus.googleMapsKeyPreview,
          admin_email: cfgStatus.adminEmail,
          admin_password_mode: cfgStatus.passwordMode,
          admin_session_secret_configured: cfgStatus.sessionSecretConfigured,
        },
      });
    }

    const segMatch = path.match(/^\/api\/admin\/segments\/([A-Za-z0-9-]+)$/);
    if (segMatch && req.method === 'PUT') {
      const session = getAdminSession(req);
      if (!session) return unauthorizedResponse();

      const segmentId = segMatch[1];
      const baseSeg = CORRIDOR_SEGMENTS.find((s) => s.id === segmentId);
      if (!baseSeg) {
        return Response.json({ detail: `Unknown segment: ${segmentId}` }, { status: 404 });
      }

      const body = (await req.json()) as Partial<RawSegment>;
      const patch: Partial<RawSegment> = {};

      if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim().slice(0, 80);
      if (typeof body.short_name === 'string' && body.short_name.trim()) patch.short_name = body.short_name.trim().slice(0, 24);
      if (typeof body.posted_limit_kmh === 'number' && Number.isFinite(body.posted_limit_kmh)) {
        patch.posted_limit_kmh = Math.max(20, Math.min(130, Math.round(body.posted_limit_kmh)));
      }
      if (typeof body.typical_speed_kmh === 'number' && Number.isFinite(body.typical_speed_kmh)) {
        patch.typical_speed_kmh = Math.max(10, Math.min(150, Math.round(body.typical_speed_kmh)));
      }
      if (body.curve_severity && VALID_CURVES.has(body.curve_severity)) patch.curve_severity = body.curve_severity;
      if (body.weather && VALID_WEATHERS.has(body.weather)) patch.weather = body.weather;
      if (body.lighting && VALID_LIGHTINGS.has(body.lighting)) patch.lighting = body.lighting;
      if (body.zone_type && VALID_ZONES.has(body.zone_type)) patch.zone_type = body.zone_type;
      if (body.driver_action && VALID_ACTIONS.has(body.driver_action)) patch.driver_action = body.driver_action;
      if (typeof body.action_label === 'string' && body.action_label.trim()) patch.action_label = body.action_label.trim().slice(0, 80);
      if (typeof body.action_note === 'string' && body.action_note.trim()) patch.action_note = body.action_note.trim().slice(0, 180);
      if (typeof body.is_blackspot === 'boolean') patch.is_blackspot = body.is_blackspot;
      if (typeof body.historical_incidents === 'number' && Number.isFinite(body.historical_incidents)) {
        patch.historical_incidents = Math.max(0, Math.min(500, Math.round(body.historical_incidents)));
      }
      if (typeof body.hazard_label === 'string' && body.hazard_label.trim()) {
        patch.hazard_label = body.hazard_label.trim().slice(0, 80);
      }

      const current = await loadAdminConfig();
      const updated = appendAudit(
        {
          ...current,
          segment_overrides: {
            ...current.segment_overrides,
            [segmentId]: { ...(current.segment_overrides[segmentId] || {}), ...patch },
          },
        },
        session.email,
        'Updated corridor zone',
        `${patch.name || baseSeg.name} (${segmentId})`
      );
      await saveAdminConfig(updated);

      return Response.json({
        saved: true,
        segment_id: segmentId,
        segments: getEffectiveSegments(updated.segment_overrides),
        audit_log: updated.audit_log,
      });
    }

    if (path === '/api/admin/multipliers' && req.method === 'PUT') {
      const session = getAdminSession(req);
      if (!session) return unauthorizedResponse();

      const body = (await req.json()) as MultiplierOverrides & { allow_public_google_maps?: boolean };
      const cleanMult = (val: unknown) => {
        const n = Number(val);
        if (!Number.isFinite(n)) return undefined;
        return Math.round(Math.max(0.3, Math.min(1.0, n)) * 100) / 100;
      };

      const nextMults: MultiplierOverrides = {
        curve: {
          ...(body.curve?.straight !== undefined ? { straight: cleanMult(body.curve.straight) } : {}),
          ...(body.curve?.moderate !== undefined ? { moderate: cleanMult(body.curve.moderate) } : {}),
          ...(body.curve?.blind !== undefined ? { blind: cleanMult(body.curve.blind) } : {}),
        },
        weather: {
          ...(body.weather?.clear !== undefined ? { clear: cleanMult(body.weather.clear) } : {}),
          ...(body.weather?.rain !== undefined ? { rain: cleanMult(body.weather.rain) } : {}),
          ...(body.weather?.fog !== undefined ? { fog: cleanMult(body.weather.fog) } : {}),
        },
        lighting: {
          ...(body.lighting?.day !== undefined ? { day: cleanMult(body.lighting.day) } : {}),
          ...(body.lighting?.dusk !== undefined ? { dusk: cleanMult(body.lighting.dusk) } : {}),
          ...(body.lighting?.unlit_night !== undefined ? { unlit_night: cleanMult(body.lighting.unlit_night) } : {}),
        },
        zone: {
          ...(body.zone?.open_highway !== undefined ? { open_highway: cleanMult(body.zone.open_highway) } : {}),
          ...(body.zone?.village_crossing !== undefined ? { village_crossing: cleanMult(body.zone.village_crossing) } : {}),
          ...(body.zone?.blackspot !== undefined ? { blackspot: cleanMult(body.zone.blackspot) } : {}),
          ...(body.zone?.school_zone !== undefined ? { school_zone: cleanMult(body.zone.school_zone) } : {}),
        },
      };

      const current = await loadAdminConfig();
      const updated = appendAudit(
        {
          ...current,
          multiplier_overrides: nextMults,
          ...(typeof body.allow_public_google_maps === 'boolean'
            ? { allow_public_google_maps: body.allow_public_google_maps }
            : {}),
        },
        session.email,
        'Updated risk engine multipliers',
        'Saved new safe-speed calculation weights'
      );
      await saveAdminConfig(updated);

      return Response.json({
        saved: true,
        multipliers: mergeMultipliers(updated.multiplier_overrides),
        allow_public_google_maps: updated.allow_public_google_maps,
        audit_log: updated.audit_log,
      });
    }

    if (path === '/api/admin/reset-config' && req.method === 'POST') {
      const session = getAdminSession(req);
      if (!session) return unauthorizedResponse();

      const fresh = appendAudit(
        emptyAdminConfig(),
        session.email,
        'Restored default corridor config',
        'Reset all segments and multipliers back to defaults'
      );
      await saveAdminConfig(fresh);
      return Response.json({
        reset: true,
        segments: getEffectiveSegments(fresh.segment_overrides),
        multipliers: getDefaultMultipliers(),
        audit_log: fresh.audit_log,
      });
    }

    // Google Maps browser config (only returns key when signed-in admin OR explicitly allowed by admin with referrer-restricted key)
    if (path === '/api/maps/config' && req.method === 'GET') {
      const session = getAdminSession(req);
      const adminCfg = await loadAdminConfig();
      const serverKey = getGoogleMapsServerKey();
      const canExposeKey = Boolean(serverKey) && (Boolean(session) || adminCfg.allow_public_google_maps);
      return Response.json({
        configured: Boolean(serverKey),
        public_enabled: adminCfg.allow_public_google_maps,
        browser_key: canExposeKey ? serverKey : null,
      });
    }

    // ---------- Public Read & Telemetry Endpoints ----------
    if (path === '/api/health' && req.method === 'GET') {
      return Response.json({ status: 'ok', service: 'veloguard-ai', version: '1.1.0' });
    }

    if (path === '/api/scenarios' && req.method === 'GET') {
      const adminCfg = await loadAdminConfig();
      return Response.json(getScenariosPayload(adminCfg.segment_overrides, adminCfg.multiplier_overrides));
    }

    if (path === '/api/evaluate' && req.method === 'POST') {
      const body = (await req.json()) as EvaluationRequest;
      const adminCfg = await loadAdminConfig();
      const result = evaluateRisk(body, adminCfg.multiplier_overrides);
      if (body.record_event && result.risk_level !== 'SAFE') {
        recordAnalyticsStore({
          segment_id: body.segment_id || 'SEG-4',
          current_speed_kmh: result.current_speed_kmh,
          posted_limit_kmh: result.posted_limit_kmh,
          recommended_safe_speed_kmh: result.recommended_safe_speed_kmh,
          braking_distance_saved_m: result.braking_distance_saved_m,
          risk_score: result.risk_score,
          risk_level: result.risk_level,
          weather: body.weather,
          lighting: body.lighting,
          curve_severity: body.curve_severity,
          zone_type: body.zone_type,
          action_taken: result.risk_level === 'HIGH' || result.risk_level === 'CRITICAL' ? 'Manual Stress-Test Alert' : 'Manual Advisory Check',
          prevented: result.risk_level === 'HIGH' || result.risk_level === 'CRITICAL',
          source: 'stress_test',
        });
      }
      return Response.json(result);
    }

    if (path === '/api/analytics' && req.method === 'GET') {
      const adminCfg = await loadAdminConfig();
      return Response.json(getAnalyticsSnapshot(adminCfg.segment_overrides, adminCfg.multiplier_overrides));
    }

    if (path === '/api/analytics/record' && req.method === 'POST') {
      const body = await req.json();
      const entry = recordAnalyticsStore(body);
      return Response.json({ recorded: entry !== null, event: entry });
    }

    // Reset analytics is now ADMIN-ONLY (401 when unauthenticated)
    if (path === '/api/analytics/reset' && req.method === 'POST') {
      const session = getAdminSession(req);
      if (!session) return unauthorizedResponse();

      resetAnalyticsStore();
      const adminCfg = await loadAdminConfig();
      await saveAdminConfig(appendAudit(adminCfg, session.email, 'Reset analytics log', 'Cleared live session events back to baseline'));
      return Response.json({
        status: 'reset',
        analytics: getAnalyticsSnapshot(adminCfg.segment_overrides, adminCfg.multiplier_overrides),
      });
    }

    if (path === '/api/route/geocode' && req.method === 'GET') {
      const q = url.searchParams.get('q') || '';
      if (q.trim().length < 2) {
        return Response.json({ detail: 'Query too short' }, { status: 400 });
      }
      const results = await geocodePlace(q);
      return Response.json({ results });
    }

    if (path === '/api/route/reverse' && req.method === 'GET') {
      const lat = Number(url.searchParams.get('lat'));
      const lng = Number(url.searchParams.get('lng'));
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return Response.json({ detail: 'Invalid coordinates' }, { status: 400 });
      }
      return Response.json(await reverseGeocode(lat, lng));
    }

    if (path === '/api/route/plan' && req.method === 'GET') {
      const fromLat = Number(url.searchParams.get('from_lat'));
      const fromLng = Number(url.searchParams.get('from_lng'));
      const toLat = Number(url.searchParams.get('to_lat'));
      const toLng = Number(url.searchParams.get('to_lng'));
      if (![fromLat, fromLng, toLat, toLng].every(Number.isFinite)) {
        return Response.json({ detail: 'Invalid coordinates' }, { status: 400 });
      }
      const weather = (url.searchParams.get('weather') || 'clear') as WeatherCondition;
      const lighting = (url.searchParams.get('lighting') || 'day') as LightingCondition;
      const data = await planRoute({
        fromLat,
        fromLng,
        toLat,
        toLng,
        fromLabel: url.searchParams.get('from_label'),
        toLabel: url.searchParams.get('to_label'),
        weather,
        lighting,
      });
      return Response.json(data);
    }

    if (path === '/api/telemetry/stream' && req.method === 'GET') {
      const mode = url.searchParams.get('mode') === 'preset' ? 'preset' : 'demo';
      const scenarioId = url.searchParams.get('scenario_id') || 'clear_highway';
      const startS = Math.max(0, Math.min(DEMO_DURATION_S, Number(url.searchParams.get('start_s') || 0)));
      const intervalMs = Math.max(150, Math.min(2000, Number(url.searchParams.get('interval_ms') || 250)));
      const requestedTicks = Math.max(1, Math.min(400, Number(url.searchParams.get('max_ticks') || 200)));
      const maxTicks = Math.min(requestedTicks, Math.floor(45000 / intervalMs));

      const preset = PRESET_SCENARIOS.find((p) => p.id === scenarioId) || PRESET_SCENARIOS[0];
      const encoder = new TextEncoder();

      const stream = new ReadableStream({
        async start(controller) {
          for (let tick = 0; tick < maxTicks; tick++) {
            try {
              if (mode === 'demo') {
                const elapsed = Math.min(DEMO_DURATION_S, startS + tick * (intervalMs / 1000));
                const frame = interpolateDemoFrame(elapsed);
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`));
                if (elapsed >= DEMO_DURATION_S) {
                  controller.enqueue(encoder.encode(`event: complete\ndata: ${JSON.stringify({ elapsed_s: DEMO_DURATION_S })}\n\n`));
                  break;
                }
              } else {
                const wave = ((tick % 8) - 4) * 0.4;
                const input: EvaluationRequest = {
                  current_speed_kmh: Math.max(0, Math.round((preset.current_speed_kmh + wave) * 10) / 10),
                  posted_limit_kmh: preset.posted_limit_kmh,
                  curve_severity: preset.curve_severity,
                  weather: preset.weather,
                  lighting: preset.lighting,
                  zone_type: preset.zone_type,
                  hazard_distance_m: preset.hazard_distance_m,
                  segment_id: preset.segment_id,
                  hazard_label: preset.hazard_label,
                };
                const frame = {
                  mode: 'preset',
                  scenario_id: preset.id,
                  distance_km: preset.distance_km,
                  segment_id: preset.segment_id,
                  hazard_distance_m: preset.hazard_distance_m,
                  hazard_label: preset.hazard_label,
                  input,
                  evaluation: evaluateRisk(input),
                };
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`));
              }
              if (tick < maxTicks - 1) {
                await new Promise((r) => setTimeout(r, intervalMs));
              }
            } catch {
              break;
            }
          }
          controller.close();
        },
      });

      return new Response(stream, {
        headers: {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache',
        },
      });
    }

    return Response.json({ detail: `Not found: ${path}` }, { status: 404 });
  } catch (err) {
    return Response.json(
      { detail: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
};

export const config = {
  path: '/api/*',
};
