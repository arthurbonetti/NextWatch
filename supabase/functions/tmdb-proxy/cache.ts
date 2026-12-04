import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { consumeUpstreamQuota } from './quota.ts';

const MAX_L1_ENTRIES = 250;
const MAX_IN_FLIGHT_REQUESTS = 64;
const MAX_CACHE_KEY_LENGTH = 512;
const SEARCH_OR_DISCOVER_TTL_SECONDS = 12 * 60 * 60;
const DETAIL_TTL_SECONDS = 24 * 60 * 60;
const L2_CIRCUIT_BREAKER_MS = 5 * 60 * 1000;
const L2_READ_TIMEOUT_MS = 2000;

type L1CacheEntry = {
  payloadText: string;
  statusCode: number;
  expiresAtMs: number;
};

export type ProxyResult = {
  payloadText: string;
  statusCode: number;
  cacheState: 'HIT-L1' | 'HIT-L2' | 'MISS' | 'BYPASS';
  expiresAtMs?: number;
  retryAfter?: string | null;
};

const l1Cache = new Map<string, L1CacheEntry>();
const inFlightRequests = new Map<string, Promise<ProxyResult>>();

let l2DisabledUntilMs = 0;

function isL2CircuitOpen(): boolean {
  return Date.now() < l2DisabledUntilMs;
}

function tripL2CircuitBreaker(reason: string): void {
  const alreadyOpen = isL2CircuitOpen();
  l2DisabledUntilMs = Date.now() + L2_CIRCUIT_BREAKER_MS;
  if (!alreadyOpen) {
    console.warn(`[tmdb-proxy] L2 cache temporarily disabled for 5m: ${reason}`);
  }
}

async function buildCanonicalCacheKey(endpoint: string, searchParams: URLSearchParams): Promise<string> {
  const canonical = new URLSearchParams(searchParams);
  const query = canonical.get('query');
  if (query !== null) canonical.set('query', query.toLowerCase());
  canonical.sort();

  const rawKey = `${endpoint}?${canonical.toString()}`;
  if (rawKey.length <= MAX_CACHE_KEY_LENGTH) {
    return rawKey;
  }

  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawKey));
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `sha256:${hex}`;
}

function getFromL1(cacheKey: string): L1CacheEntry | null {
  const entry = l1Cache.get(cacheKey);
  if (!entry) return null;
  if (entry.expiresAtMs <= Date.now()) {
    l1Cache.delete(cacheKey);
    return null;
  }
  l1Cache.delete(cacheKey);
  l1Cache.set(cacheKey, entry);
  return entry;
}

function setInL1(cacheKey: string, entry: L1CacheEntry): void {
  if (!l1Cache.has(cacheKey) && l1Cache.size >= MAX_L1_ENTRIES) {
    const oldestKey = l1Cache.keys().next().value;
    if (oldestKey !== undefined) {
      l1Cache.delete(oldestKey);
    }
  }
  l1Cache.delete(cacheKey);
  l1Cache.set(cacheKey, entry);
}

async function readFromL2(
  adminClient: SupabaseClient | null,
  cacheKey: string,
): Promise<L1CacheEntry | null> {
  if (!adminClient || isL2CircuitOpen()) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), L2_READ_TIMEOUT_MS);
  try {
    const nowIso = new Date().toISOString();
    const { data, error } = await adminClient
      .from('tmdb_cache')
      .select('payload, status_code, expires_at')
      .eq('cache_key', cacheKey)
      .gt('expires_at', nowIso)
      .abortSignal(controller.signal)
      .maybeSingle();

    if (error) {
      tripL2CircuitBreaker(error.message || 'select error');
      return null;
    }
    if (!data || data.payload === undefined || data.payload === null) {
      return null;
    }

    const expiresAtMs = Date.parse(String(data.expires_at ?? ''));
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now()) {
      return null;
    }

    const statusCode =
      typeof data.status_code === 'number' && data.status_code >= 200 && data.status_code < 300
        ? data.status_code
        : 200;
    const entry: L1CacheEntry = {
      payloadText: JSON.stringify(data.payload),
      statusCode,
      expiresAtMs,
    };
    setInL1(cacheKey, entry);
    return entry;
  } catch (error) {
    tripL2CircuitBreaker(error instanceof Error ? error.message : 'read exception');
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function writeToL2(
  adminClient: SupabaseClient | null,
  cacheKey: string,
  parsedPayload: unknown,
  statusCode: number,
  expiresAtIso: string,
): Promise<void> {
  if (!adminClient || isL2CircuitOpen()) return;

  try {
    const nowIso = new Date().toISOString();
    const { error } = await adminClient.from('tmdb_cache').upsert(
      {
        cache_key: cacheKey,
        payload: parsedPayload,
        status_code: statusCode,
        expires_at: expiresAtIso,
        updated_at: nowIso,
      },
      { onConflict: 'cache_key' },
    );

    if (error) {
      tripL2CircuitBreaker(error.message || 'upsert error');
      return;
    }

    if (Math.random() < 0.01) {
      await adminClient.from('tmdb_cache').delete().lt('expires_at', nowIso);
    }
  } catch (error) {
    tripL2CircuitBreaker(error instanceof Error ? error.message : 'write exception');
  }
}

function runInBackground(task: Promise<unknown>): void {
  const safeTask = task.catch(() => {});
  const edgeRuntime = (
    globalThis as { EdgeRuntime?: { waitUntil?: (promise: Promise<unknown>) => void } }
  ).EdgeRuntime;
  if (typeof edgeRuntime?.waitUntil === 'function') {
    edgeRuntime.waitUntil(safeTask);
  } else {
    void safeTask;
  }
}

async function loadCatalogPayload(
  adminClient: SupabaseClient | null,
  cacheKey: string,
  upstreamUrl: URL,
  ttlSeconds: number,
  tmdbToken: string,
): Promise<ProxyResult> {
  const l2Hit = await readFromL2(adminClient, cacheKey);
  if (l2Hit) {
    return { ...l2Hit, cacheState: 'HIT-L2' };
  }

  const upstreamQuota = await consumeUpstreamQuota(adminClient);
  if (!upstreamQuota.allowed) {
    return {
      payloadText: JSON.stringify({ error: 'Upstream catalog budget exceeded' }),
      statusCode: 429,
      cacheState: 'BYPASS',
      retryAfter: String(upstreamQuota.retryAfterSeconds),
    };
  }

  const isBearer = tmdbToken.startsWith('eyJ');
  if (!isBearer) {
    upstreamUrl.searchParams.set('api_key', tmdbToken);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const upstreamRes = await fetch(upstreamUrl, {
      headers: {
        Accept: 'application/json',
        ...(isBearer ? { Authorization: `Bearer ${tmdbToken}` } : {}),
      },
      signal: controller.signal,
    });

    const payloadText = await upstreamRes.text();
    if (!upstreamRes.ok) {
      return {
        payloadText,
        statusCode: upstreamRes.status,
        cacheState: 'BYPASS',
        retryAfter: upstreamRes.headers.get('Retry-After'),
      };
    }

    let parsedPayload: unknown;
    try {
      parsedPayload = JSON.parse(payloadText);
    } catch {
      return { payloadText, statusCode: upstreamRes.status, cacheState: 'BYPASS' };
    }

    const expiresAtMs = Date.now() + ttlSeconds * 1000;
    const entry = { payloadText, statusCode: upstreamRes.status, expiresAtMs };
    setInL1(cacheKey, entry);
    runInBackground(
      writeToL2(adminClient, cacheKey, parsedPayload, upstreamRes.status, new Date(expiresAtMs).toISOString()),
    );

    return { ...entry, cacheState: 'MISS' };
  } catch {
    return {
      payloadText: JSON.stringify({ error: 'Upstream catalog request failed' }),
      statusCode: 502,
      cacheState: 'BYPASS',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function getCatalogPayload(
  adminClient: SupabaseClient | null,
  endpoint: string,
  upstreamUrl: URL,
  tmdbToken: string,
): Promise<ProxyResult | null> {
  // Gera chave canônica ANTES de anexar api_key do TMDB para nunca persistir segredo no cache
  const cacheKey = await buildCanonicalCacheKey(endpoint, upstreamUrl.searchParams);
  const ttlSeconds =
    endpoint.startsWith('/search/') || endpoint.startsWith('/discover/')
      ? SEARCH_OR_DISCOVER_TTL_SECONDS
      : DETAIL_TTL_SECONDS;

  const l1Hit = getFromL1(cacheKey);
  if (l1Hit) {
    return { ...l1Hit, cacheState: 'HIT-L1' };
  }

  let pending = inFlightRequests.get(cacheKey);
  if (!pending) {
    if (inFlightRequests.size >= MAX_IN_FLIGHT_REQUESTS) return null;
    pending = loadCatalogPayload(adminClient, cacheKey, upstreamUrl, ttlSeconds, tmdbToken).finally(() => {
      inFlightRequests.delete(cacheKey);
    });
    inFlightRequests.set(cacheKey, pending);
  }

  return pending;
}
