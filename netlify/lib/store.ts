import { getStore } from '@netlify/blobs';
import type { MultiplierOverrides } from './riskEngine';
import type { RawSegment } from './scenarios';

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
}

export interface PersistedAdminConfig {
  segment_overrides: Record<string, Partial<RawSegment>>;
  multiplier_overrides: MultiplierOverrides;
  allow_public_google_maps: boolean;
  audit_log: AuditEntry[];
}

const EMPTY_CONFIG: PersistedAdminConfig = {
  segment_overrides: {},
  multiplier_overrides: {},
  allow_public_google_maps: false,
  audit_log: [],
};

// Local fallback only when running outside Netlify Blobs runtime (e.g., local unit tests)
let memoryConfig: PersistedAdminConfig = structuredClone(EMPTY_CONFIG);
const STORE_NAME = 'veloguard-admin-config';
const CONFIG_KEY = 'active-config';

export async function loadAdminConfig(): Promise<PersistedAdminConfig> {
  try {
    const store = getStore({ name: STORE_NAME, consistency: 'strong' });
    const data = (await store.get(CONFIG_KEY, { type: 'json' })) as PersistedAdminConfig | null;
    if (data && typeof data === 'object') {
      return {
        segment_overrides: data.segment_overrides || {},
        multiplier_overrides: data.multiplier_overrides || {},
        allow_public_google_maps: Boolean(data.allow_public_google_maps),
        audit_log: Array.isArray(data.audit_log) ? data.audit_log : [],
      };
    }
    return structuredClone(EMPTY_CONFIG);
  } catch {
    return structuredClone(memoryConfig);
  }
}

export async function saveAdminConfig(next: PersistedAdminConfig): Promise<void> {
  const capped: PersistedAdminConfig = {
    segment_overrides: next.segment_overrides || {},
    multiplier_overrides: next.multiplier_overrides || {},
    allow_public_google_maps: Boolean(next.allow_public_google_maps),
    audit_log: (next.audit_log || []).slice(0, 50),
  };
  memoryConfig = structuredClone(capped);
  try {
    const store = getStore({ name: STORE_NAME, consistency: 'strong' });
    await store.setJSON(CONFIG_KEY, capped);
  } catch {
    // Running outside Netlify Blobs runtime; memory copy stays updated
  }
}

export function appendAudit(
  cfg: PersistedAdminConfig,
  actor: string,
  action: string,
  detail: string
): PersistedAdminConfig {
  const entry: AuditEntry = {
    id: `AUD-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    actor,
    action,
    detail,
  };
  return {
    ...cfg,
    audit_log: [entry, ...(cfg.audit_log || [])].slice(0, 50),
  };
}

export function emptyAdminConfig(): PersistedAdminConfig {
  return structuredClone(EMPTY_CONFIG);
}
