import { DEFAULT_APPS_SCRIPT_URL } from '../config';
import seedData from '../data/seedCatalog.json';
import type {
  KpiItem,
  MasterCatalog,
  SessionRecord,
  TrackingPayload,
} from '../types';

export interface BootstrapResult {
  catalog: MasterCatalog;
  sessions: SessionRecord[];
  mode: 'live' | 'demo';
  error?: string;
}

export function resolveApiUrl(overrideUrl?: string): string {
  if (overrideUrl !== undefined) {
    return overrideUrl.trim();
  }
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('api') || params.get('sheetUrl');
    if (fromQuery) return fromQuery.trim();
  }
  return DEFAULT_APPS_SCRIPT_URL.trim();
}

export function getSeedCatalog(): MasterCatalog {
  const currentKpis: KpiItem[] = seedData.currentKpis.map((item) => ({
    ...item,
    source: 'current' as const,
    subCategory: 'Current KPIs' as const,
    type: normalizeType(item.type),
  }));
  const suggestedKpis: KpiItem[] = seedData.suggestedKpis.map((item) => ({
    ...item,
    source: 'suggested' as const,
    subCategory: normalizeSubCategory(item.subCategory),
    type: normalizeType(item.type),
  }));
  return {
    dataItems: seedData.dataItems,
    currentKpis,
    suggestedKpis,
  };
}

function normalizeType(val: string): KpiItem['type'] {
  const lower = (val || '').trim().toLowerCase();
  if (lower === 'chart') return 'chart';
  if (lower.includes('early')) return 'early warning';
  return 'card';
}

function normalizeSubCategory(val: string): KpiItem['subCategory'] {
  if (val === 'P1' || val === 'P2' || val === 'Eng. Zain') return val;
  return 'P1';
}

export async function bootstrapFromSheet(apiUrl: string): Promise<BootstrapResult> {
  if (!apiUrl) {
    return {
      catalog: getSeedCatalog(),
      sessions: [],
      mode: 'demo',
    };
  }

  try {
    const sep = apiUrl.includes('?') ? '&' : '?';
    const res = await fetch(`${apiUrl}${sep}action=bootstrap&t=${Date.now()}`, {
      method: 'GET',
      redirect: 'follow',
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const json = await res.json();
    if (!json.ok) {
      throw new Error(json.error || 'Apps Script returned an error');
    }

    const rawCatalog = json.catalog || {};
    const catalog: MasterCatalog = {
      dataItems: Array.isArray(rawCatalog.dataItems) ? rawCatalog.dataItems : [],
      currentKpis: (rawCatalog.currentKpis || []).map((k: KpiItem) => ({
        ...k,
        source: 'current' as const,
        subCategory: 'Current KPIs' as const,
        type: normalizeType(k.type),
      })),
      suggestedKpis: (rawCatalog.suggestedKpis || []).map((k: KpiItem) => ({
        ...k,
        source: 'suggested' as const,
        subCategory: normalizeSubCategory(k.subCategory),
        type: normalizeType(k.type),
      })),
    };

    const seed = getSeedCatalog();
    // Auto-populate Sheet1 if the user connected a blank Google Sheet
    if (catalog.dataItems.length === 0) {
      void fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'seedSheet1', catalog: seed }),
        redirect: 'follow',
      }).catch(() => undefined);
    }

    return {
      catalog: catalog.dataItems.length > 0 ? catalog : seed,
      sessions: Array.isArray(json.sessions) ? json.sessions : [],
      mode: 'live',
    };
  } catch (err) {
    return {
      catalog: getSeedCatalog(),
      sessions: [],
      mode: 'demo',
      error: err instanceof Error ? err.message : 'Failed to connect to Google Sheet',
    };
  }
}

export async function saveSessionToSheet(
  apiUrl: string,
  session: SessionRecord
): Promise<{ ok: boolean; error?: string }> {
  if (!apiUrl) {
    return { ok: true };
  }
  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'saveSession',
        session,
      }),
      redirect: 'follow',
    });
    const json = await res.json();
    if (!json.ok) {
      return { ok: false, error: json.error || 'Failed to save session' };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export function sendTrackingHeartbeat(
  apiUrl: string,
  tracking: TrackingPayload,
  useKeepalive = false
): Promise<void> {
  if (!apiUrl) return Promise.resolve();
  const payload = JSON.stringify({
    action: 'trackHeartbeat',
    tracking,
  });

  if (useKeepalive && typeof navigator !== 'undefined' && navigator.sendBeacon) {
    const blob = new Blob([payload], { type: 'text/plain;charset=utf-8' });
    navigator.sendBeacon(apiUrl, blob);
    return Promise.resolve();
  }

  return fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: payload,
    keepalive: useKeepalive,
    redirect: 'follow',
  })
    .then(() => undefined)
    .catch(() => undefined);
}
