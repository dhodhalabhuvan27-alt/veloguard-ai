import React, { useCallback, useEffect, useState } from 'react';
import { Lock, LogOut, ShieldCheck } from 'lucide-react';
import {
  adminLogin,
  adminLogout,
  fetchAdminState,
  resetAdminConfig,
  resetAnalytics,
  saveAdminMultipliers,
  saveAdminSegment,
  type AdminStateResponse,
  type AuthMeResponse,
  type MultiplierTable,
} from '../lib/api';
import type {
  CorridorSegment,
  CurveSeverity,
  LightingCondition,
  WeatherCondition,
  ZoneType,
} from '../types/veloguard';

interface AdminPortalViewProps {
  auth: AuthMeResponse;
  onAuthChanged: () => Promise<void>;
  onConfigUpdated: () => Promise<void>;
}

export const AdminPortalView: React.FC<AdminPortalViewProps> = ({
  auth,
  onAuthChanged,
  onConfigUpdated,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [adminState, setAdminState] = useState<AdminStateResponse | null>(null);
  const [selectedSegId, setSelectedSegId] = useState<string>('SEG-1');
  const [draftSeg, setDraftSeg] = useState<Partial<CorridorSegment>>({});
  const [draftMults, setDraftMults] = useState<MultiplierTable | null>(null);
  const [allowPublicMaps, setAllowPublicMaps] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadState = useCallback(async () => {
    try {
      const data = await fetchAdminState();
      setAdminState(data);
      setDraftMults(data.multipliers);
      setAllowPublicMaps(data.allow_public_google_maps);
      const found = data.segments.find((s) => s.id === selectedSegId) || data.segments[0];
      if (found) {
        setSelectedSegId(found.id);
        setDraftSeg({ ...found });
      }
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load admin state');
    }
  }, [selectedSegId]);

  useEffect(() => {
    if (auth.authenticated) {
      void loadState();
    } else {
      setAdminState(null);
    }
  }, [auth.authenticated, loadState]);

  const handleSelectSegment = (seg: CorridorSegment) => {
    setSelectedSegId(seg.id);
    setDraftSeg({ ...seg });
    setStatusMsg(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginBusy(true);
    setLoginError(null);
    try {
      await adminLogin(email, password);
      setPassword('');
      await onAuthChanged();
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = async () => {
    await adminLogout();
    setAdminState(null);
    setStatusMsg(null);
    await onAuthChanged();
  };

  const handleSaveSegment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await saveAdminSegment(selectedSegId, {
        name: draftSeg.name,
        short_name: draftSeg.short_name,
        posted_limit_kmh: Number(draftSeg.posted_limit_kmh),
        typical_speed_kmh: Number(draftSeg.typical_speed_kmh),
        curve_severity: draftSeg.curve_severity,
        weather: draftSeg.weather,
        lighting: draftSeg.lighting,
        zone_type: draftSeg.zone_type,
        driver_action: draftSeg.driver_action,
        action_label: draftSeg.action_label,
        action_note: draftSeg.action_note,
        is_blackspot: Boolean(draftSeg.is_blackspot),
        historical_incidents: Number(draftSeg.historical_incidents),
        hazard_label: draftSeg.name,
      });
      setAdminState((prev) =>
        prev ? { ...prev, segments: res.segments, audit_log: res.audit_log } : prev
      );
      setStatusMsg(`Saved ${draftSeg.name || selectedSegId}`);
      await onConfigUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save segment');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMultipliers = async () => {
    if (!draftMults) return;
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await saveAdminMultipliers({
        ...draftMults,
        allow_public_google_maps: allowPublicMaps,
      });
      setAdminState((prev) =>
        prev
          ? {
              ...prev,
              multipliers: res.multipliers,
              allow_public_google_maps: res.allow_public_google_maps,
              audit_log: res.audit_log,
            }
          : prev
      );
      setStatusMsg('Saved safe-speed multipliers and map access policy');
      await onConfigUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save multipliers');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreDefaults = async () => {
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await resetAdminConfig();
      setAdminState((prev) =>
        prev
          ? {
              ...prev,
              segments: res.segments,
              multipliers: res.multipliers,
              allow_public_google_maps: false,
              audit_log: res.audit_log,
            }
          : prev
      );
      setDraftMults(res.multipliers);
      setAllowPublicMaps(false);
      const found = res.segments.find((s) => s.id === selectedSegId) || res.segments[0];
      if (found) setDraftSeg({ ...found });
      setStatusMsg('Restored default corridor zones and multipliers');
      await onConfigUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to restore defaults');
    } finally {
      setSaving(false);
    }
  };

  const handleResetAnalytics = async () => {
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await resetAnalytics();
      await loadState();
      await onConfigUpdated();
      setStatusMsg('Analytics reset to baseline');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reset analytics');
    } finally {
      setSaving(false);
    }
  };

  // ---------- Login Portal (Unauthenticated) ----------
  if (!auth.authenticated) {
    return (
      <div className="mx-auto max-w-md py-12">
        <div className="flat-surface space-y-6 p-8">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-[#38bdf8]">
              <Lock className="h-4 w-4" />
              <span className="text-sm font-medium">Owner access only</span>
            </div>
            <h1 className="text-2xl font-semibold text-[#f3f5f8]">Admin login</h1>
            <p className="text-sm leading-relaxed text-[#9ba4b5]">
              Public visitors can view live maps, speeds, and alerts. Sign in with your owner credentials to edit corridor zones, speed rules, and analytics.
            </p>
          </div>

          {!auth.auth_configured && (
            <div
              className="bg-[#1a2130] p-4 text-xs leading-relaxed text-[#e5a93b]"
              style={{ borderLeft: '3px solid #e5a93b' }}
            >
              Finish one-time setup in Netlify Dashboard under Project configuration, Environment variables (scope: Functions): add{' '}
              <span className="font-mono text-[#f3f5f8]">ADMIN_PASSWORD</span> (or{' '}
              <span className="font-mono text-[#f3f5f8]">ADMIN_PASSWORD_HASH</span>) and redeploy.
              {!auth.admin_email_configured && ' Also add ADMIN_EMAIL.'}
              {!auth.session_secret_configured && ' Also add ADMIN_SESSION_SECRET.'}
            </div>
          )}

          <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-sm text-[#9ba4b5]">Admin email</span>
              <input
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded bg-[#1a2130] px-3 py-2.5 text-sm text-[#f3f5f8] placeholder-[#6c7689] outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm text-[#9ba4b5]">Password</span>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter admin password"
                className="w-full rounded bg-[#1a2130] px-3 py-2.5 text-sm text-[#f3f5f8] placeholder-[#6c7689] outline-none"
              />
            </label>

            {loginError && <p className="text-sm text-[#e54d58]">{loginError}</p>}

            <button
              type="submit"
              disabled={loginBusy}
              className="w-full rounded bg-[#38bdf8] px-4 py-2.5 text-sm font-semibold text-[#0b0e14] transition-colors hover:bg-[#5ecbff] disabled:opacity-60"
            >
              {loginBusy ? 'Signing in' : 'Sign in'}
            </button>
          </form>

          <p className="text-xs text-[#6c7689]">
            Protected by server-side signed HttpOnly cookies, CSRF origin validation, and brute-force rate limiting.
          </p>
        </div>
      </div>
    );
  }

  if (!adminState || !draftMults) {
    return <p className="py-10 text-sm text-[#9ba4b5]">Loading admin portal</p>;
  }

  // ---------- Authenticated Admin Portal ----------
  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm text-[#1fb47f]">
            <ShieldCheck className="h-4 w-4" />
            <span>Signed in as {adminState.admin.email}</span>
          </div>
          <h1 className="mt-1 text-xl font-semibold text-[#f3f5f8]">Admin portal</h1>
          <p className="mt-0.5 text-sm text-[#9ba4b5]">
            Edits persist server-side and immediately update the public map, safe-speed engine, and zone guide
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleLogout()}
          className="flex items-center gap-2 rounded bg-[#1a2130] px-3.5 py-2 text-sm font-medium text-[#f3f5f8] hover:bg-[#242e42]"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign out</span>
        </button>
      </div>

      {statusMsg && (
        <div
          className="flat-surface px-4 py-3 text-sm text-[#1fb47f]"
          style={{ borderLeft: '3px solid #1fb47f' }}
        >
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div
          className="flat-surface px-4 py-3 text-sm text-[#e54d58]"
          style={{ borderLeft: '3px solid #e54d58' }}
        >
          {errorMsg}
        </div>
      )}

      {/* Corridor Zone Editor */}
      <section className="grid gap-8 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-4">
          <h2 className="mb-3 text-base font-semibold text-[#f3f5f8]">Corridor zones</h2>
          {adminState.segments.map((seg) => {
            const active = seg.id === selectedSegId;
            return (
              <button
                key={seg.id}
                type="button"
                onClick={() => handleSelectSegment(seg)}
                className="block w-full px-4 py-3 text-left transition-colors"
                style={{
                  backgroundColor: active ? '#1a2130' : '#121722',
                  borderLeft: `3px solid ${active ? '#38bdf8' : 'transparent'}`,
                }}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-medium text-[#f3f5f8]">{seg.name}</span>
                  <span className="font-mono text-xs text-[#9ba4b5] tabular-nums">
                    {seg.posted_limit_kmh} km/h
                  </span>
                </div>
                <div className="mt-0.5 text-xs text-[#6c7689]">
                  {seg.driver_action === 'GO_FAST'
                    ? 'Go fast'
                    : seg.driver_action === 'PREPARE_TO_STOP'
                      ? 'Prepare to stop'
                      : 'Reduce speed'}{' '}
                  {seg.is_blackspot ? '· blackspot' : ''}
                </div>
              </button>
            );
          })}
        </div>

        <form onSubmit={(e) => void handleSaveSegment(e)} className="flat-surface space-y-5 p-6 lg:col-span-8">
          <h2 className="text-base font-semibold text-[#f3f5f8]">
            Edit {draftSeg.name || selectedSegId}
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs text-[#9ba4b5]">Zone name</span>
              <input
                type="text"
                value={draftSeg.name || ''}
                onChange={(e) => setDraftSeg((p) => ({ ...p, name: e.target.value }))}
                className="w-full rounded bg-[#1a2130] px-3 py-2 text-sm text-[#f3f5f8] outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs text-[#9ba4b5]">Short map label</span>
              <input
                type="text"
                value={draftSeg.short_name || ''}
                onChange={(e) => setDraftSeg((p) => ({ ...p, short_name: e.target.value }))}
                className="w-full rounded bg-[#1a2130] px-3 py-2 text-sm text-[#f3f5f8] outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs text-[#9ba4b5]">Posted speed limit (km/h)</span>
              <input
                type="number"
                min={20}
                max={130}
                value={draftSeg.posted_limit_kmh ?? 80}
                onChange={(e) => setDraftSeg((p) => ({ ...p, posted_limit_kmh: Number(e.target.value) }))}
                className="w-full rounded bg-[#1a2130] px-3 py-2 font-mono text-sm text-[#f3f5f8] outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs text-[#9ba4b5]">Typical observed speed (km/h)</span>
              <input
                type="number"
                min={10}
                max={150}
                value={draftSeg.typical_speed_kmh ?? 60}
                onChange={(e) => setDraftSeg((p) => ({ ...p, typical_speed_kmh: Number(e.target.value) }))}
                className="w-full rounded bg-[#1a2130] px-3 py-2 font-mono text-sm text-[#f3f5f8] outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs text-[#9ba4b5]">Curve severity</span>
              <select
                value={draftSeg.curve_severity || 'straight'}
                onChange={(e) => setDraftSeg((p) => ({ ...p, curve_severity: e.target.value as CurveSeverity }))}
                className="w-full rounded bg-[#1a2130] px-3 py-2 text-sm text-[#f3f5f8] outline-none"
              >
                <option value="straight">Straight</option>
                <option value="moderate">Moderate</option>
                <option value="blind">Blind curve</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs text-[#9ba4b5]">Weather</span>
              <select
                value={draftSeg.weather || 'clear'}
                onChange={(e) => setDraftSeg((p) => ({ ...p, weather: e.target.value as WeatherCondition }))}
                className="w-full rounded bg-[#1a2130] px-3 py-2 text-sm text-[#f3f5f8] outline-none"
              >
                <option value="clear">Clear</option>
                <option value="rain">Rain</option>
                <option value="fog">Fog</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs text-[#9ba4b5]">Lighting</span>
              <select
                value={draftSeg.lighting || 'day'}
                onChange={(e) => setDraftSeg((p) => ({ ...p, lighting: e.target.value as LightingCondition }))}
                className="w-full rounded bg-[#1a2130] px-3 py-2 text-sm text-[#f3f5f8] outline-none"
              >
                <option value="day">Day</option>
                <option value="dusk">Dusk</option>
                <option value="unlit_night">Unlit night</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs text-[#9ba4b5]">Zone type</span>
              <select
                value={draftSeg.zone_type || 'open_highway'}
                onChange={(e) => setDraftSeg((p) => ({ ...p, zone_type: e.target.value as ZoneType }))}
                className="w-full rounded bg-[#1a2130] px-3 py-2 text-sm text-[#f3f5f8] outline-none"
              >
                <option value="open_highway">Open highway</option>
                <option value="village_crossing">Village crossing</option>
                <option value="school_zone">School zone</option>
                <option value="blackspot">Blackspot</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs text-[#9ba4b5]">Driver action</span>
              <select
                value={draftSeg.driver_action || 'GO_FAST'}
                onChange={(e) =>
                  setDraftSeg((p) => ({
                    ...p,
                    driver_action: e.target.value as CorridorSegment['driver_action'],
                  }))
                }
                className="w-full rounded bg-[#1a2130] px-3 py-2 text-sm text-[#f3f5f8] outline-none"
              >
                <option value="GO_FAST">Go fast</option>
                <option value="REDUCE_SPEED">Reduce speed</option>
                <option value="PREPARE_TO_STOP">Prepare to stop</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs text-[#9ba4b5]">Historical crashes</span>
              <input
                type="number"
                min={0}
                max={500}
                value={draftSeg.historical_incidents ?? 0}
                onChange={(e) => setDraftSeg((p) => ({ ...p, historical_incidents: Number(e.target.value) }))}
                className="w-full rounded bg-[#1a2130] px-3 py-2 font-mono text-sm text-[#f3f5f8] outline-none"
              />
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs text-[#9ba4b5]">Action instruction</span>
            <input
              type="text"
              value={draftSeg.action_label || ''}
              onChange={(e) => setDraftSeg((p) => ({ ...p, action_label: e.target.value }))}
              className="w-full rounded bg-[#1a2130] px-3 py-2 text-sm text-[#f3f5f8] outline-none"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs text-[#9ba4b5]">Reason shown to drivers</span>
            <input
              type="text"
              value={draftSeg.action_note || ''}
              onChange={(e) => setDraftSeg((p) => ({ ...p, action_note: e.target.value }))}
              className="w-full rounded bg-[#1a2130] px-3 py-2 text-sm text-[#f3f5f8] outline-none"
            />
          </label>

          <label className="flex items-center gap-2.5 text-sm text-[#f3f5f8]">
            <input
              type="checkbox"
              checked={Boolean(draftSeg.is_blackspot)}
              onChange={(e) => setDraftSeg((p) => ({ ...p, is_blackspot: e.target.checked }))}
            />
            <span>Flag this stretch as an active blackspot</span>
          </label>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded bg-[#38bdf8] px-4 py-2 text-sm font-semibold text-[#0b0e14] hover:bg-[#5ecbff] disabled:opacity-60"
            >
              {saving ? 'Saving' : 'Save zone'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleRestoreDefaults()}
              className="rounded bg-[#1a2130] px-4 py-2 text-sm text-[#9ba4b5] hover:text-[#f3f5f8]"
            >
              Restore defaults
            </button>
          </div>
        </form>
      </section>

      {/* Safe-Speed Multipliers */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h2 className="text-base font-semibold text-[#f3f5f8]">Safe-speed multipliers</h2>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveMultipliers()}
            className="rounded bg-[#1fb47f] px-4 py-2 text-sm font-semibold text-[#0b0e14] hover:bg-[#31c992] disabled:opacity-60"
          >
            Save multipliers
          </button>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {(['curve', 'weather', 'lighting', 'zone'] as const).map((group) => (
            <div key={group} className="flat-surface space-y-3 p-4">
              <div className="text-sm font-semibold capitalize text-[#f3f5f8]">{group}</div>
              {Object.entries(draftMults[group]).map(([key, value]) => (
                <label key={key} className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-[#9ba4b5]">{key.replace('_', ' ')}</span>
                  <input
                    type="number"
                    step="0.02"
                    min="0.30"
                    max="1.00"
                    value={value}
                    onChange={(e) =>
                      setDraftMults((prev) =>
                        prev
                          ? {
                              ...prev,
                              [group]: { ...prev[group], [key]: Number(e.target.value) },
                            }
                          : prev
                      )
                    }
                    className="w-20 rounded bg-[#1a2130] px-2 py-1 text-right font-mono text-[#f3f5f8] outline-none"
                  />
                </label>
              ))}
            </div>
          ))}
        </div>

        <label className="flex items-center gap-2.5 text-sm text-[#f3f5f8]">
          <input
            type="checkbox"
            checked={allowPublicMaps}
            onChange={(e) => setAllowPublicMaps(e.target.checked)}
          />
          <span>
            Allow public visitors to load Google Maps JS API (enable only after setting HTTP referrer restriction to https://veloguard-ai.netlify.app/* in Google Cloud)
          </span>
        </label>
      </section>

      {/* API Key Security Status (Read-Only, Masked) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h2 className="text-base font-semibold text-[#f3f5f8]">Server API key vault</h2>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleResetAnalytics()}
            className="text-sm text-[#e54d58] hover:underline disabled:opacity-60"
          >
            Reset analytics log
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flat-surface p-4">
            <div className="text-xs text-[#9ba4b5]">Admin email</div>
            <div className="mt-1 truncate text-sm font-medium text-[#f3f5f8]">
              {adminState.api_keys.admin_email}
            </div>
          </div>
          <div className="flat-surface p-4">
            <div className="text-xs text-[#9ba4b5]">Password storage</div>
            <div className="mt-1 text-sm font-medium text-[#1fb47f]">
              {adminState.api_keys.admin_password_mode === 'scrypt_hash'
                ? 'Scrypt hash (server env)'
                : adminState.api_keys.admin_password_mode === 'env_secret'
                  ? 'Encrypted env secret'
                  : 'Missing'}
            </div>
          </div>
          <div className="flat-surface p-4">
            <div className="text-xs text-[#9ba4b5]">Session signing secret</div>
            <div className="mt-1 text-sm font-medium text-[#1fb47f]">
              {adminState.api_keys.admin_session_secret_configured ? 'Active (HMAC-SHA256)' : 'Missing'}
            </div>
          </div>
          <div className="flat-surface p-4">
            <div className="text-xs text-[#9ba4b5]">Google Maps key</div>
            <div className="mt-1 font-mono text-sm text-[#f3f5f8]">
              {adminState.api_keys.google_maps_configured
                ? adminState.api_keys.google_maps_preview
                : 'Not set'}
            </div>
          </div>
        </div>
      </section>

      {/* Admin Edit Audit Log */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-[#f3f5f8]">Admin edit history</h2>
        {adminState.audit_log.length === 0 ? (
          <p className="text-sm text-[#6c7689]">No admin edits recorded yet</p>
        ) : (
          <div className="space-y-1">
            {adminState.audit_log.slice(0, 12).map((entry, idx) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-baseline justify-between gap-4 px-4 py-2.5 text-sm"
                style={{ backgroundColor: idx % 2 === 0 ? '#121722' : '#0b0e14' }}
              >
                <div className="flex flex-wrap items-baseline gap-3">
                  <span className="font-mono text-xs text-[#6c7689] tabular-nums">
                    {new Date(entry.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                  <span className="font-medium text-[#f3f5f8]">{entry.action}</span>
                  <span className="text-[#9ba4b5]">{entry.detail}</span>
                </div>
                <span className="text-xs text-[#6c7689]">{entry.actor}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
