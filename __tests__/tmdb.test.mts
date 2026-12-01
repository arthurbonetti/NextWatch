import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

import type { MediaTitle } from '../types/media.ts';

const root = new URL('../', import.meta.url);
const supabaseStub = `data:text/javascript,${encodeURIComponent(`
  export const getSupabaseUrl = () => 'https://proxy.test';
  export const getSupabaseAnonKey = () => 'test-key';
  export const hasSupabaseConfig = () => true;
`)}`;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/services/supabase') return nextResolve(supabaseStub, context);
    if (specifier === 'react-native') {
      return nextResolve('data:text/javascript,export const Platform = { OS: "web" }, AppState = {}', context);
    }
    if (specifier === 'npm:@supabase/supabase-js@2') {
      return nextResolve('@supabase/supabase-js', context);
    }
    if (specifier.startsWith('@/')) {
      return nextResolve(new URL(`${specifier.slice(2)}.ts`, root).href, context);
    }
    if (context.parentURL?.startsWith(root.href) &&
        !context.parentURL.includes('/node_modules/') &&
        specifier.startsWith('.') &&
        !/\.[a-z]+$/.test(specifier)) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});

const { searchCatalogTitles } = await import('../services/tmdb/search.ts');
const { fetchAllCatalogForProviders } = await import('../services/tmdb/details.ts');
const { request } = await import('../services/tmdb/client.ts');
const { withRequestTimeout } = await import('../utils/http.ts');

type ProxyCall = { endpoint: string; params: Record<string, string> };

function readProxyCall(init?: RequestInit): ProxyCall {
  return JSON.parse(String(init?.body)) as ProxyCall;
}

function rejectOnAbort(signal: AbortSignal) {
  return new Promise<never>((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
}

test('search publishes both media types before progressively enriching providers', { timeout: 2000 }, async (t) => {
  const releaseMovies = Promise.withResolvers<void>();
  const movieEnriched = Promise.withResolvers<void>();
  const basicResults = Promise.withResolvers<MediaTitle[]>();
  const controller = new AbortController();
  const providerSignals: AbortSignal[] = [];
  const batches: MediaTitle[][] = [];
  t.mock.method(globalThis, 'fetch', async (_url, init: RequestInit) => {
    const { endpoint } = readProxyCall(init);
    if (endpoint === '/search/movie') return Response.json({ results: [{ id: 1, title: 'Teste' }] });
    if (endpoint === '/search/tv') return Response.json({ results: [{ id: 2, name: 'Teste TV' }] });
    const signal = init.signal!;
    providerSignals.push(signal);
    assert.equal(batches.length, 1);
    if (endpoint === '/movie/1/watch/providers') {
      await releaseMovies.promise;
      return Response.json({ results: { BR: { flatrate: [{ provider_name: 'Max' }] } } });
    }
    assert.equal(endpoint, '/tv/2/watch/providers');
    return rejectOnAbort(signal);
  });

  const search = searchCatalogTitles('teste', ['Netflix'], controller.signal, (batch) => {
    batches.push(batch);
    if (batches.length === 1) basicResults.resolve(batch);
    if (batch[0]?.service === 'Max') movieEnriched.resolve();
  });
  const basic = await basicResults.promise;
  assert.deepEqual(basic.map(({ id, service }) => [id, service]), [
    ['tmdb-movie-1', 'Netflix'],
    ['tmdb-tv-2', 'Netflix'],
  ]);
  releaseMovies.resolve();
  await movieEnriched.promise;
  assert.equal(batches[1][1]?.id, 'tmdb-tv-2');
  assert.equal(basic[0].service, 'Netflix');

  controller.abort();
  await assert.rejects(search, { name: 'AbortError' });
  assert.equal(providerSignals.length, 2);
  assert.equal(providerSignals[1].aborted, true);
  assert.equal(batches.length, 2);
});

test('catalog cancels provider discovery and starts fresh for the new provider key', { timeout: 2000 }, async (t) => {
  const controller = new AbortController();
  const signals: AbortSignal[] = [];
  t.mock.method(globalThis, 'fetch', async (_url, init: RequestInit) => {
    assert.match(readProxyCall(init).endpoint, /^\/watch\/providers\//);
    signals.push(init.signal!);
    return rejectOnAbort(init.signal!);
  });
  const onBatch = t.mock.fn();
  const catalog = fetchAllCatalogForProviders(['Netflix'], onBatch, controller.signal);
  controller.abort();
  await assert.rejects(catalog, { name: 'AbortError' });
  assert.equal(signals.length, 2);
  assert.ok(signals.every((signal) => signal.aborted));
  assert.equal(onBatch.mock.callCount(), 0);
});

test('catalog publishes the first available page and still loads 60 pages per provider and media type', { timeout: 2000 }, async (t) => {
  const providers = ['Netflix', 'Max', 'Disney+'];
  const firstBatch = Promise.withResolvers<MediaTitle[]>();
  const releaseFirstPages = Promise.withResolvers<void>();
  const pagesByStream = new Map<string, number[]>();
  t.mock.method(globalThis, 'fetch', async (_url, init: RequestInit) => {
    const { endpoint, params } = readProxyCall(init);
    if (endpoint.startsWith('/watch/providers/')) {
      return Response.json({ results: providers.map((provider_name, i) => ({ provider_id: i + 1, provider_name })) });
    }
    const providerId = Number(params.with_watch_providers);
    const page = Number(params.page);
    const streamKey = `${endpoint}/${providerId}`;
    const pages = pagesByStream.get(streamKey) ?? [];
    pages.push(page);
    pagesByStream.set(streamKey, pages);
    if (endpoint !== '/discover/movie' || providerId !== 1) await releaseFirstPages.promise;
    const id = providerId * 100 + page;
    return Response.json({ total_pages: 61, results: [{ id, title: `Título ${id}` }] });
  });

  const catalog = fetchAllCatalogForProviders(providers, (batch) => firstBatch.resolve(batch));
  const initial = await firstBatch.promise;
  assert.deepEqual(initial.map(({ id }) => id), ['tmdb-movie-101']);
  assert.equal(pagesByStream.size, 6);
  assert.ok([...pagesByStream.values()].every((pages) => pages.length === 1 && pages[0] === 1));
  releaseFirstPages.resolve();

  const result = await catalog;
  assert.equal(result.source, 'tmdb');
  assert.equal(result.titles.length, 360);
  for (const pages of pagesByStream.values()) {
    assert.deepEqual(pages, Array.from({ length: 60 }, (_, index) => index + 1));
  }
});

test('catalog aborts active discover bodies and prevents the remaining pages from starting', { timeout: 2000 }, async (t) => {
  const controller = new AbortController();
  const bodyStarted = Promise.withResolvers<void>();
  const signals: AbortSignal[] = [];
  t.mock.method(globalThis, 'fetch', async (_url, init: RequestInit) => {
    const { params } = readProxyCall(init);
    if (params.page === '1') {
      return Response.json({ total_pages: 60, results: [{ id: 1, title: 'Primeira página' }] });
    }
    const signal = init.signal!;
    signals.push(signal);
    return {
      ok: true,
      json: () => {
        bodyStarted.resolve();
        return rejectOnAbort(signal);
      },
    };
  });

  const catalog = fetchAllCatalogForProviders(['Netflix'], undefined, controller.signal);
  await bodyStarted.promise;
  controller.abort();
  await assert.rejects(catalog, { name: 'AbortError' });
  assert.equal(signals.length, 6);
  assert.ok(signals.every((signal) => signal.aborted));
});

test('request distinguishes timeouts from consumer aborts and respects long Retry-After values', async (t) => {
  await assert.rejects(withRequestTimeout(rejectOnAbort, undefined, 1), { name: 'TimeoutError' });
  for (const retryAfter of ['30', new Date(Date.now() + 30_000).toUTCString()]) {
    const fakeFetch = t.mock.method(globalThis, 'fetch', async () =>
      new Response(null, { status: 429, headers: { 'Retry-After': retryAfter } }),
    );
    await assert.rejects(request('/search/movie', {}), /429/);
    assert.equal(fakeFetch.mock.callCount(), 1);
    fakeFetch.mock.restore();
  }
});

test('proxy coalesces a cold canonical key and retries after a shared failure', { timeout: 2000 }, async (t) => {
  const env = {
    SUPABASE_URL: 'https://supabase.test',
    SUPABASE_ANON_KEY: 'test-key',
    SUPABASE_SERVICE_ROLE_KEY: 'test-secret',
    TMDB_API_TOKEN: 'test-token',
  };
  let handler: (req: Request) => Promise<Response>;
  const originalDeno = Reflect.get(globalThis, 'Deno');
  Reflect.set(globalThis, 'Deno', {
    env: { get: (key: keyof typeof env) => env[key] },
    serve: (callback: typeof handler) => { handler = callback; },
  });
  t.after(() => Reflect.set(globalThis, 'Deno', originalDeno));

  const upstreamStarted = Promise.withResolvers<void>();
  const failUpstream = Promise.withResolvers<void>();
  let l2Reads = 0;
  let upstreamCalls = 0;
  t.mock.method(globalThis, 'fetch', async (input: URL | string, init?: RequestInit) => {
    if (new URL(input).hostname === 'supabase.test') {
      if (init?.method === 'POST') return new Response(null, { status: 201 });
      l2Reads += 1;
      return Response.json([]);
    }
    upstreamCalls += 1;
    if (upstreamCalls === 1) {
      upstreamStarted.resolve();
      await failUpstream.promise;
      return Response.json({ error: 'Rate limit' }, { status: 429, headers: { 'Retry-After': '30' } });
    }
    return Response.json({ results: [{ id: 1 }] });
  });
  await import('../supabase/functions/tmdb-proxy/index.ts');

  const search = (params: Record<string, string>) => handler(new Request('https://proxy.test', {
    method: 'POST',
    headers: { apikey: 'test-key' },
    body: JSON.stringify({ endpoint: '/search/movie', params }),
  }));
  const first = search({ query: 'Teste', page: '1' });
  const second = search({ page: '1', query: 'teste' });
  await upstreamStarted.promise;
  failUpstream.resolve();
  const failed = await Promise.all([first, second]);
  for (const response of failed) {
    assert.equal(response.status, 429);
    assert.equal(response.headers.get('Retry-After'), '30');
    assert.match(response.headers.get('Access-Control-Expose-Headers') ?? '', /Retry-After/);
    assert.deepEqual(await response.json(), { error: 'Rate limit' });
  }
  assert.equal(l2Reads, 1);
  assert.equal(upstreamCalls, 1);

  const retry = await search({ query: 'teste', page: '1' });
  assert.equal(retry.headers.get('X-Cache'), 'MISS');
  assert.deepEqual(await retry.json(), { results: [{ id: 1 }] });
  assert.equal((await search({ query: 'TESTE', page: '1' })).headers.get('X-Cache'), 'HIT-L1');
  assert.equal(l2Reads, 2);
  assert.equal(upstreamCalls, 2);
});
