import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = 'vg_admin_session';
const SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 hours

// Per-container failed-login throttle (mitigates casual brute-force attempts)
const failedAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 10 * 60 * 1000;

function readEnv(key: string): string {
  const netlifyEnv = (globalThis as unknown as { Netlify?: { env?: { get: (k: string) => string | undefined } } }).Netlify?.env;
  const val = netlifyEnv?.get(key) ?? process.env[key];
  return (val || '').trim();
}

export interface AdminConfigStatus {
  adminEmail: string;
  adminEmailConfigured: boolean;
  passwordConfigured: boolean;
  passwordMode: 'scrypt_hash' | 'env_secret' | 'missing';
  sessionSecretConfigured: boolean;
  googleMapsKeyConfigured: boolean;
  googleMapsKeyPreview: string | null;
  authReady: boolean;
}

export function getAdminConfigStatus(): AdminConfigStatus {
  const adminEmail = readEnv('ADMIN_EMAIL').toLowerCase();
  const pwHash = readEnv('ADMIN_PASSWORD_HASH');
  const pwPlain = readEnv('ADMIN_PASSWORD');
  const sessionSecret = readEnv('ADMIN_SESSION_SECRET');
  const mapsKey = readEnv('GOOGLE_MAPS_API_KEY');

  const passwordMode: AdminConfigStatus['passwordMode'] = pwHash
    ? 'scrypt_hash'
    : pwPlain
      ? 'env_secret'
      : 'missing';

  const mapsPreview =
    mapsKey.length >= 8
      ? `${mapsKey.slice(0, 4)}••••••${mapsKey.slice(-4)}`
      : mapsKey.length > 0
        ? '••••••••'
        : null;

  return {
    adminEmail,
    adminEmailConfigured: Boolean(adminEmail),
    passwordConfigured: passwordMode !== 'missing',
    passwordMode,
    sessionSecretConfigured: sessionSecret.length >= 24,
    googleMapsKeyConfigured: mapsKey.length > 0,
    googleMapsKeyPreview: mapsPreview,
    authReady: Boolean(adminEmail) && passwordMode !== 'missing' && sessionSecret.length >= 24,
  };
}

export function getGoogleMapsServerKey(): string {
  return readEnv('GOOGLE_MAPS_API_KEY');
}

function getSigningSecret(): string {
  const secret = readEnv('ADMIN_SESSION_SECRET');
  if (secret.length < 24) {
    throw new Error('ADMIN_SESSION_SECRET is not configured');
  }
  return secret;
}

export function verifyRequestOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true; // Non-browser CLI / same-origin fetch without Origin header
  try {
    const reqUrl = new URL(req.url);
    const origUrl = new URL(origin);
    if (origUrl.host === reqUrl.host) return true;
    const isLocalReq = reqUrl.hostname === '127.0.0.1' || reqUrl.hostname === 'localhost';
    const isLocalOrig = origUrl.hostname === '127.0.0.1' || origUrl.hostname === 'localhost';
    return isLocalReq && isLocalOrig;
  } catch {
    return false;
  }
}

export function isRateLimited(clientKey: string): boolean {
  const now = Date.now();
  const entry = failedAttempts.get(clientKey);
  if (!entry || now > entry.resetAt) return false;
  return entry.count >= MAX_ATTEMPTS;
}

export function recordFailedAttempt(clientKey: string): void {
  const now = Date.now();
  const entry = failedAttempts.get(clientKey);
  if (!entry || now > entry.resetAt) {
    failedAttempts.set(clientKey, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearFailedAttempts(clientKey: string): void {
  failedAttempts.delete(clientKey);
}

function safeEqualStrings(a: string, b: string): boolean {
  // Compare fixed-length SHA-256 HMAC digests so lengths never leak timing
  const key = Buffer.from('veloguard-const-cmp-v1');
  const da = crypto.createHmac('sha256', key).update(a).digest();
  const db = crypto.createHmac('sha256', key).update(b).digest();
  return crypto.timingSafeEqual(da, db);
}

export function verifyAdminCredentials(email: string, password: string): boolean {
  const cfg = getAdminConfigStatus();
  if (!cfg.authReady) return false;

  const emailOk = safeEqualStrings(email.trim().toLowerCase(), cfg.adminEmail);
  let passwordOk = false;

  const pwHash = readEnv('ADMIN_PASSWORD_HASH');
  if (pwHash) {
    const parts = pwHash.split(':');
    const [saltHex, hashHex] = parts[0] === 'scrypt' ? [parts[1], parts[2]] : [parts[0], parts[1]];
    if (saltHex && hashHex) {
      try {
        const expected = Buffer.from(hashHex, 'hex');
        const derived = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
        passwordOk = expected.length === derived.length && crypto.timingSafeEqual(expected, derived);
      } catch {
        passwordOk = false;
      }
    }
  } else {
    const pwPlain = readEnv('ADMIN_PASSWORD');
    passwordOk = pwPlain.length > 0 && safeEqualStrings(password, pwPlain);
  }

  return emailOk && passwordOk;
}

export interface AdminSession {
  email: string;
  role: 'admin';
  exp: number;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64').toString('utf8');
}

function signTokenPayload(payloadB64: string, secret: string): string {
  return base64UrlEncode(crypto.createHmac('sha256', secret).update(payloadB64).digest());
}

export function createSessionCookie(req: Request, email: string): string {
  const secret = getSigningSecret();
  const payload: AdminSession = {
    email: email.trim().toLowerCase(),
    role: 'admin',
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const sig = signTokenPayload(payloadB64, secret);
  const url = new URL(req.url);
  const isSecure = url.protocol === 'https:';
  return `${SESSION_COOKIE_NAME}=${payloadB64}.${sig}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}${isSecure ? '; Secure' : ''}`;
}

export function clearSessionCookie(req: Request): string {
  const url = new URL(req.url);
  const isSecure = url.protocol === 'https:';
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isSecure ? '; Secure' : ''}`;
}

function parseCookieHeader(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = val;
  }
  return out;
}

export function getAdminSession(req: Request): AdminSession | null {
  try {
    const cfg = getAdminConfigStatus();
    if (!cfg.authReady) return null;
    const secret = getSigningSecret();
    const cookies = parseCookieHeader(req.headers.get('cookie'));
    const raw = cookies[SESSION_COOKIE_NAME];
    if (!raw) return null;
    const dot = raw.indexOf('.');
    if (dot === -1) return null;
    const payloadB64 = raw.slice(0, dot);
    const sig = raw.slice(dot + 1);
    const expectedSig = signTokenPayload(payloadB64, secret);
    if (!safeEqualStrings(sig, expectedSig)) return null;

    const payload = JSON.parse(base64UrlDecode(payloadB64)) as AdminSession;
    if (!payload || payload.role !== 'admin') return null;
    if (typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null;
    if (!safeEqualStrings(payload.email.toLowerCase(), cfg.adminEmail)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function unauthorizedResponse(): Response {
  return Response.json({ detail: 'Admin authentication required' }, { status: 401 });
}
