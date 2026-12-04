import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { resolveSecretKey } from '../_shared/env.ts';
import { corsHeaders, isJsonObject, jsonResponse as sharedJsonResponse, readJsonBody } from '../_shared/http.ts';
import { verifySessionJwt } from './auth.ts';
import { getCatalogPayload, type ProxyResult } from './cache.ts';
import { ALLOWED_ENDPOINT_REGEX, parseParams } from './params.ts';
import { checkIngressQuota } from './quota.ts';

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const MAX_BODY_BYTES = 4096;

const SUPABASE_URL = (Deno.env.get('SUPABASE_URL')?.trim() ?? '').replace(/\/+$/, '');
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

function jsonResponse(
  body: unknown,
  status: number,
  extraHeaders: Record<string, string> = {},
): Response {
  return sharedJsonResponse(body, status, { ...corsHeaders, ...extraHeaders });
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

  const auth = await verifySessionJwt(req, SUPABASE_URL, adminClient);
  if (!auth) {
    return jsonResponse({ error: 'Unauthorized' }, 401, { 'Cache-Control': 'no-store' });
  }

  if (!TMDB_TOKEN) {
    return jsonResponse({ error: 'Catalog upstream token not configured' }, 503);
  }

  const rejectedQuota = await checkIngressQuota(adminClient, auth.userId);
  if (rejectedQuota) {
    return jsonResponse(
      { error: rejectedQuota.error },
      429,
      {
        'Retry-After': String(rejectedQuota.retryAfterSeconds),
        'Cache-Control': 'no-store',
        'X-Cache': 'BYPASS',
      },
    );
  }

  const contentType = req.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    return jsonResponse({ error: 'Content-Type must be application/json' }, 415);
  }
  const decoded = await readJsonBody(req, MAX_BODY_BYTES);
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

  const result = await getCatalogPayload(adminClient, endpoint, upstreamUrl, TMDB_TOKEN);
  if (!result) {
    return jsonResponse(
      { error: 'Too many catalog requests' },
      429,
      { 'Retry-After': '1', 'Cache-Control': 'no-store', 'X-Cache': 'BYPASS' },
    );
  }

  return cachedPayloadResponse(result);
});
