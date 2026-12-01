import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';

const ALLOWED_ENDPOINT_REGEX =
  /^\/(watch\/providers\/(movie|tv)|discover\/(movie|tv)|search\/(movie|tv)|(movie|tv)\/\d+(\/(watch\/providers|videos))?|tv\/\d+\/season\/\d+|tv\/\d+\/(episode_groups|external_ids)|tv\/episode_group\/[a-zA-Z0-9]+)$/;

const ALLOWED_APPEND_TOKENS = new Set([
  'videos',
  'credits',
  'recommendations',
  'similar',
  'release_dates',
  'content_ratings',
  'watch/providers',
  'episode_groups',
  'external_ids',
]);

const LANGUAGE_PARAMS = { language: /^[a-z]{2}(?:-[a-z]{2})?$/i };
const REGION = /^[a-z]{2}$/i;
const PAGE_PARAMS = { ...LANGUAGE_PARAMS, page: /^\d{1,2}$/, include_adult: /^(?:true|false)$/ };
const SEARCH_PARAMS = { ...PAGE_PARAMS, query: /^.{1,100}$/su };
const DISCOVER_PARAMS = {
  ...PAGE_PARAMS,
  watch_region: REGION,
  with_watch_providers: /^(?:[1-9]\d{0,9})(?:[|,][1-9]\d{0,9})*$/,
  with_watch_monetization_types: /^(?:flatrate|free|ads|rent|buy)(?:[|,](?:flatrate|free|ads|rent|buy))*$/,
};
const MOVIE_SORT = /^(?:original_title|popularity|revenue|primary_release_date|title|vote_average|vote_count)\.(?:asc|desc)$/;
const TV_SORT = /^(?:first_air_date|name|original_name|popularity|vote_average|vote_count)\.(?:asc|desc)$/;
const DETAIL_PARAMS = { ...LANGUAGE_PARAMS, append_to_response: /^.{1,256}$/ };

const MAX_DISCOVER_PAGES = 60;
const MAX_BODY_BYTES = 4096;
const MAX_L1_ENTRIES = 250;
const MAX_IN_FLIGHT_REQUESTS = 64;
const MAX_CACHE_KEY_LENGTH = 512;
const SEARCH_OR_DISCOVER_TTL_SECONDS = 12 * 60 * 60;
const DETAIL_TTL_SECONDS = 24 * 60 * 60;
const PUBLISHABLE_KEY_CACHE_TTL_MS = 15 * 60 * 1000;
const L2_CIRCUIT_BREAKER_MS = 5 * 60 * 1000;
const L2_READ_TIMEOUT_MS = 2000;

type L1CacheEntry = {
  payloadText: string;
  statusCode: number;
  expiresAtMs: number;
};

type ProxyResult = {
  payloadText: string;
  statusCode: number;
  cacheState: 'HIT-L1' | 'HIT-L2' | 'MISS' | 'BYPASS';
  expiresAtMs?: number;
  retryAfter?: string | null;
};

const l1Cache = new Map<string, L1CacheEntry>();
const inFlightRequests = new Map<string, Promise<ProxyResult>>();
const validatedPublishableKeys = new Map<string, number>();
const pendingPublishableKeyChecks = new Map<string, Promise<boolean>>();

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

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Expose-Headers': 'X-Cache, Cache-Control, Retry-After',
};

function jsonResponse(
  body: unknown,
  status: number,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
  });
}

function cachedPayloadResponse(result: ProxyResult): Response {
  const { payloadText, statusCode, cacheState, expiresAtMs, retryAfter } = result;
  const maxAgeSeconds = Math.max(1, Math.floor(((expiresAtMs ?? 0) - Date.now()) / 1000));
  const cacheControl =
    cacheState === 'BYPASS'
      ? 'no-store'
      : `public, max-age=${maxAgeSeconds}, stale-while-revalidate=3600`;
  const body = [204, 205, 304].includes(statusCode) ? null : payloadText;
  return new Response(body, {
    status: statusCode,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'X-Cache': cacheState,
      'Cache-Control': cacheControl,
      ...(retryAfter ? { 'Retry-After': retryAfter } : {}),
    },
  });
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function collectConfiguredPublicKeys(): string[] {
  const keys = new Set<string>();
  const singleEnvKeys = [
    Deno.env.get('SUPABASE_ANON_KEY'),
    Deno.env.get('SUPABASE_PUBLISHABLE_KEY'),
  ];
  for (const raw of singleEnvKeys) {
    const trimmed = raw?.trim();
    if (trimmed) keys.add(trimmed);
  }

  const rawJsonKeys = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')?.trim();
  if (rawJsonKeys) {
    try {
      const parsed: unknown = JSON.parse(rawJsonKeys);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const value of Object.values(parsed as Record<string, unknown>)) {
          if (typeof value === 'string' && value.trim()) {
            keys.add(value.trim());
          }
        }
      }
    } catch {
      // Ignora JSON inválido de SUPABASE_PUBLISHABLE_KEYS
    }
  }
  return Array.from(keys);
}

function resolveSecretKey(): string {
  const direct =
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim() ??
    Deno.env.get('SUPABASE_SECRET_KEY')?.trim();
  if (direct) return direct;

  const rawJson = Deno.env.get('SUPABASE_SECRET_KEYS')?.trim();
  if (rawJson) {
    try {
      const parsed: unknown = JSON.parse(rawJson);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>;
        if (typeof record.default === 'string' && record.default.trim()) {
          return record.default.trim();
        }
        for (const value of Object.values(record)) {
          if (typeof value === 'string' && value.trim()) {
            return value.trim();
          }
        }
      }
    } catch {
      // Ignora JSON inválido de SUPABASE_SECRET_KEYS
    }
  }
  return '';
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')?.trim() ?? '';
const CONFIGURED_PUBLIC_KEYS = collectConfiguredPublicKeys();
const SECRET_KEY = resolveSecretKey();
const TMDB_TOKEN = (Deno.env.get('TMDB_API_TOKEN') ?? Deno.env.get('TMDB_API_KEY') ?? '').trim();

const adminClient: SupabaseClient | null =
  SUPABASE_URL && SECRET_KEY
    ? createClient(SUPABASE_URL, SECRET_KEY, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      })
    : null;

async function verifyApiKey(apiKey: string): Promise<boolean> {
  if (!apiKey) return false;
  if (CONFIGURED_PUBLIC_KEYS.some((key) => constantTimeEqual(apiKey, key))) {
    return true;
  }

  // Fallback para chaves publishable (`sb_publishable_*`) quando SUPABASE_PUBLISHABLE_KEYS ainda não estiver exposta no runtime
  if (!apiKey.startsWith('sb_publishable_') || !SUPABASE_URL) {
    return false;
  }

  const cachedUntil = validatedPublishableKeys.get(apiKey);
  if (cachedUntil && cachedUntil > Date.now()) {
    return true;
  }

  const pendingCheck = pendingPublishableKeyChecks.get(apiKey);
  if (pendingCheck) {
    return pendingCheck;
  }

  const checkPromise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
        method: 'GET',
        headers: { apikey: apiKey },
        signal: controller.signal,
      });
      if (res.ok) {
        validatedPublishableKeys.set(apiKey, Date.now() + PUBLISHABLE_KEY_CACHE_TTL_MS);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
      pendingPublishableKeyChecks.delete(apiKey);
    }
  })();

  pendingPublishableKeyChecks.set(apiKey, checkPromise);
  return checkPromise;
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readJsonBody(req: Request): Promise<{ value: unknown } | { status: 400 | 413 }> {
  const reader = req.body?.getReader();
  if (!reader) return { status: 400 };

  const buffer = new Uint8Array(MAX_BODY_BYTES);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > MAX_BODY_BYTES - size) {
        void reader.cancel().catch(() => {});
        return { status: 413 };
      }
      buffer.set(value, size);
      size += value.byteLength;
    }
    const json = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size));
    return { value: JSON.parse(json) };
  } catch {
    return { status: 400 };
  } finally {
    reader.releaseLock();
  }
}

function getParamRules(endpoint: string): Readonly<Record<string, RegExp>> {
  switch (endpoint) {
    case '/search/movie': return { ...SEARCH_PARAMS, region: REGION };
    case '/search/tv': return SEARCH_PARAMS;
    case '/discover/movie': return { ...DISCOVER_PARAMS, region: REGION, sort_by: MOVIE_SORT };
    case '/discover/tv': return { ...DISCOVER_PARAMS, sort_by: TV_SORT };
    case '/watch/providers/movie':
    case '/watch/providers/tv': return { ...LANGUAGE_PARAMS, watch_region: REGION };
  }
  if (/^\/(?:movie|tv)\/\d+$/.test(endpoint)) return DETAIL_PARAMS;
  if (/\/(?:videos|season\/\d+)$/.test(endpoint)) return LANGUAGE_PARAMS;
  return {};
}

function parseParams(endpoint: string, input: unknown): URLSearchParams | null {
  if (input !== undefined && !isJsonObject(input)) return null;

  const rules = getParamRules(endpoint);
  const params = new URLSearchParams();
  for (const [key, rawValue] of Object.entries(input ?? {})) {
    if (!Object.hasOwn(rules, key) || typeof rawValue !== 'string') return null;
    const value = rawValue.trim();
    if (value.length > 256 || !rules[key].test(value)) return null;

    switch (key) {
      case 'page': {
        const page = Number(value);
        if (page < 1 || page > MAX_DISCOVER_PAGES) return null;
        params.set(key, String(page));
        break;
      }
      case 'append_to_response': {
        const tokens = value.split(',').map((token) => token.trim());
        if (tokens.some((token) => !ALLOWED_APPEND_TOKENS.has(token))) return null;
        if (endpoint.startsWith('/movie/')) {
          if (tokens.some((token) => ['content_ratings', 'episode_groups'].includes(token))) return null;
        } else if (tokens.includes('release_dates')) {
          return null;
        }
        params.set(key, [...new Set(tokens)].sort().join(','));
        break;
      }
      case 'language':
        params.set(key, value.toLowerCase().replace(/-[a-z]{2}$/, (region) => region.toUpperCase()));
        break;
      case 'region':
      case 'watch_region':
        params.set(key, value.toUpperCase());
        break;
      default:
        if (value.length > 100) return null;
        params.set(key, value);
    }
  }

  if (rules.language && !params.has('language')) params.set('language', 'en-US');
  if (rules.page && !params.has('page')) params.set('page', '1');
  if (rules.include_adult) params.set('include_adult', 'false');
  if (rules.sort_by && !params.has('sort_by')) params.set('sort_by', 'popularity.desc');
  if (rules.query && !params.has('query')) return null;
  return params;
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

async function readFromL2(cacheKey: string): Promise<L1CacheEntry | null> {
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

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  if (!SUPABASE_URL) {
    return jsonResponse({ error: 'Server auth configuration missing' }, 500);
  }

  const apiKeyHeader = req.headers.get('apikey')?.trim() ?? '';
  if (!apiKeyHeader) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }
  if (CONFIGURED_PUBLIC_KEYS.length === 0 && !apiKeyHeader.startsWith('sb_publishable_')) {
    return jsonResponse({ error: 'Server auth configuration missing' }, 500);
  }
  const isValidApiKey = await verifyApiKey(apiKeyHeader);
  if (!isValidApiKey) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  if (!TMDB_TOKEN) {
    return jsonResponse({ error: 'Catalog upstream token not configured' }, 503);
  }

  const contentType = req.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    return jsonResponse({ error: 'Content-Type must be application/json' }, 415);
  }
  if (Number(req.headers.get('content-length')) > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'JSON payload too large' }, 413);
  }
  const decoded = await readJsonBody(req);
  if ('status' in decoded) {
    return decoded.status === 413
      ? jsonResponse({ error: 'JSON payload too large' }, 413)
      : jsonResponse({ error: 'Invalid JSON payload' }, 400);
  }
  const body = decoded.value;
  if (!isJsonObject(body) || Object.keys(body).some((key) => key !== 'endpoint' && key !== 'params')) {
    return jsonResponse({ error: 'Invalid JSON payload' }, 400);
  }

  const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
  if (endpoint.length > 100 || !ALLOWED_ENDPOINT_REGEX.test(endpoint)) {
    return jsonResponse({ error: 'Endpoint not allowed' }, 400);
  }

  const params = parseParams(endpoint, body.params);
  if (!params) {
    return jsonResponse({ error: 'Invalid endpoint parameters' }, 400);
  }
  const upstreamUrl = new URL(`${TMDB_BASE_URL}${endpoint}`);
  upstreamUrl.search = params.toString();

  // Gera chave canônica ANTES de anexar api_key do TMDB para nunca persistir segredo no cache
  const cacheKey = await buildCanonicalCacheKey(endpoint, upstreamUrl.searchParams);
  const ttlSeconds =
    endpoint.startsWith('/search/') || endpoint.startsWith('/discover/')
      ? SEARCH_OR_DISCOVER_TTL_SECONDS
      : DETAIL_TTL_SECONDS;

  const l1Hit = getFromL1(cacheKey);
  if (l1Hit) {
    return cachedPayloadResponse({ ...l1Hit, cacheState: 'HIT-L1' });
  }

  let pending = inFlightRequests.get(cacheKey);
  if (!pending) {
    if (inFlightRequests.size >= MAX_IN_FLIGHT_REQUESTS) {
      return jsonResponse(
        { error: 'Too many catalog requests' },
        429,
        { 'Retry-After': '1', 'Cache-Control': 'no-store', 'X-Cache': 'BYPASS' },
      );
    }
    pending = loadCatalogPayload(cacheKey, upstreamUrl, ttlSeconds).finally(() => {
      inFlightRequests.delete(cacheKey);
    });
    inFlightRequests.set(cacheKey, pending);
  }

  return cachedPayloadResponse(await pending);
});

async function loadCatalogPayload(
  cacheKey: string,
  upstreamUrl: URL,
  ttlSeconds: number,
): Promise<ProxyResult> {
  const l2Hit = await readFromL2(cacheKey);
  if (l2Hit) {
    return { ...l2Hit, cacheState: 'HIT-L2' };
  }

  const isBearer = TMDB_TOKEN.startsWith('eyJ');
  if (!isBearer) {
    upstreamUrl.searchParams.set('api_key', TMDB_TOKEN);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const upstreamRes = await fetch(upstreamUrl, {
      headers: {
        Accept: 'application/json',
        ...(isBearer ? { Authorization: `Bearer ${TMDB_TOKEN}` } : {}),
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
      writeToL2(cacheKey, parsedPayload, upstreamRes.status, new Date(expiresAtMs).toISOString()),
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
