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
const { fetchAllCatalogForProviders, fetchTitleById } = await import('../services/tmdb/details.ts');
const { request } = await import('../services/tmdb/client.ts');
const { extractProvidersFromDetails } = await import('../services/tmdb/providers.ts');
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
  const releaseTvSearch = Promise.withResolvers<void>();
  const releaseMovies = Promise.withResolvers<void>();
  const movieEnriched = Promise.withResolvers<void>();
  const firstResults = Promise.withResolvers<MediaTitle[]>();
  const allBasicResults = Promise.withResolvers<MediaTitle[]>();
  const controller = new AbortController();
  const providerSignals: AbortSignal[] = [];
  const batches: MediaTitle[][] = [];
  t.mock.method(globalThis, 'fetch', async (_url, init: RequestInit) => {
    const { endpoint } = readProxyCall(init);
    if (endpoint === '/search/movie') return Response.json({ results: [{ id: 1, title: 'Teste' }] });
    if (endpoint === '/search/tv') {
      await releaseTvSearch.promise;
      return Response.json({ results: [{ id: 2, name: 'Teste TV' }] });
    }
    const signal = init.signal!;
    providerSignals.push(signal);
    assert.equal(batches.length, 2);
    if (endpoint === '/movie/1/watch/providers') {
      await releaseMovies.promise;
      return Response.json({ results: { BR: { flatrate: [{ provider_name: 'Max' }] } } });
    }
    assert.equal(endpoint, '/tv/2/watch/providers');
    return rejectOnAbort(signal);
  });

  const search = searchCatalogTitles('teste', controller.signal, (batch) => {
    batches.push(batch);
    if (batches.length === 1) firstResults.resolve(batch);
    if (batches.length === 2) allBasicResults.resolve(batch);
    if (batch[0]?.service === 'Max') movieEnriched.resolve();
  });
  assert.deepEqual((await firstResults.promise).map(({ id }) => id), ['tmdb-movie-1']);
  assert.equal(providerSignals.length, 0);
  releaseTvSearch.resolve();
  const basic = await allBasicResults.promise;
  assert.deepEqual(basic.map(({ id, service }) => [id, service]), [
    ['tmdb-movie-1', undefined],
    ['tmdb-tv-2', undefined],
  ]);
  releaseMovies.resolve();
  await movieEnriched.promise;
  assert.equal(batches[2][1]?.id, 'tmdb-tv-2');
  assert.equal(batches[2][1], basic[1]);
  assert.equal(basic[0].service, undefined);
  assert.equal(batches[2][0].providerRegion, 'BR');

  controller.abort();
  await assert.rejects(search, { name: 'AbortError' });
  assert.equal(providerSignals.length, 2);
  assert.equal(providerSignals[1].aborted, true);
  assert.equal(batches.length, 3);
});

test('search keeps movie results if TV fails and limits provider enrichment', { timeout: 2000 }, async (t) => {
  const releaseProviders = Promise.withResolvers<void>();
  const firstSixStarted = Promise.withResolvers<void>();
  let providerCalls = 0;
  let activeProviders = 0;
  let peakProviders = 0;
  t.mock.method(globalThis, 'fetch', async (_url, init: RequestInit) => {
    const { endpoint } = readProxyCall(init);
    if (endpoint === '/search/tv') return new Response(null, { status: 400 });
    if (endpoint === '/search/movie') {
      const results = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, title: `Teste ${i + 1}` }));
      return Response.json({ results });
    }
    providerCalls += 1;
    activeProviders += 1;
    peakProviders = Math.max(peakProviders, activeProviders);
    if (providerCalls === 6) firstSixStarted.resolve();
    await releaseProviders.promise;
    activeProviders -= 1;
    return Response.json({ results: {} });
  });

  const onBatch = t.mock.fn();
  const search = searchCatalogTitles('teste', undefined, onBatch);
  await firstSixStarted.promise;
  assert.equal(onBatch.mock.calls[0].arguments[0].length, 20);
  assert.equal(providerCalls, 6);
  releaseProviders.resolve();
  const result = await search;
  assert.equal(result.coverage, 'partial');
  assert.equal(result.titles.length, 20);
  assert.equal(result.titles.filter((title) => title.providerRegion === 'BR').length, 16);
  assert.ok(result.titles.every((title) => title.service === undefined));
  assert.equal(peakProviders, 6);
  assert.equal(providerCalls, 16);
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
  const nextPageStarted = Promise.withResolvers<void>();
  const pagesByStream = new Map<string, number[]>();
  t.mock.method(globalThis, 'fetch', async (_url, init: RequestInit) => {
    const { endpoint, params } = readProxyCall(init);
    if (endpoint.startsWith('/watch/providers/')) {
      return Response.json({ results: providers.map((provider_name, i) => ({ provider_id: i + 1, provider_name })) });
    }
    const providerId = Number(params.with_watch_providers);
    const page = Number(params.page);
    if (page > 1) {
      assert.equal(pagesByStream.size, 6);
      nextPageStarted.resolve();
    }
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
  await nextPageStarted.promise;
  assert.deepEqual(pagesByStream.get('/discover/movie/1'), [1, 2]);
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
    const { endpoint, params } = readProxyCall(init);
    if (endpoint.startsWith('/watch/providers/')) {
      return Response.json({ results: [{ provider_id: 1, provider_name: 'Netflix' }] });
    }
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

test('catalog keeps successful pages and retries only the failed page', async (t) => {
  let failPage = true;
  const requests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (_url, init: RequestInit) => {
    const { endpoint, params } = readProxyCall(init);
    if (endpoint.startsWith('/watch/providers/')) {
      return Response.json({ results: [{ provider_id: 1, provider_name: 'Netflix' }] });
    }
    requests.push(`${endpoint}/${params.page}`);
    if (endpoint === '/discover/movie' && params.page === '2' && failPage) {
      return new Response(null, { status: 503, headers: { 'Retry-After': '30' } });
    }
    const id = Number(params.page);
    return Response.json({ total_pages: 3, results: [{ id, title: `Título ${id}` }] });
  });

  const partial = await fetchAllCatalogForProviders(['Netflix']);
  assert.equal(partial.coverage, 'partial');
  assert.equal(partial.titles.length, 5);
  assert.deepEqual(partial.failedPages?.map(({ endpoint, page }) => [endpoint, page]), [['movie', 2]]);

  failPage = false;
  requests.length = 0;
  const recovered = await fetchAllCatalogForProviders(['Netflix'], undefined, undefined, partial);
  assert.equal(recovered.coverage, 'complete');
  assert.equal(recovered.titles.length, 6);
  assert.deepEqual(requests, ['/discover/movie/2']);
});

test('a detail 404 is cached as missing while a 503 can recover on retry', async (t) => {
  const { queryClient } = await import('../services/queryClient.ts');
  t.after(() => queryClient.clear());
  let temporaryFailure = true;
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, init: RequestInit) => {
    const { endpoint } = readProxyCall(init);
    if (endpoint === '/movie/5001') {
      return new Response(null, { status: 404, headers: { 'X-Cache': 'BYPASS' } });
    }
    if (endpoint === '/movie/5003') return new Response(null, { status: 404 });
    assert.equal(endpoint, '/tv/5002');
    if (temporaryFailure) {
      return new Response(null, { status: 503, headers: { 'Retry-After': '30' } });
    }
    return Response.json({ id: 5002, name: 'Série', 'watch/providers': { results: {} } });
  });

  assert.equal(await fetchTitleById('tmdb-movie-5001'), null);
  assert.equal(await fetchTitleById('tmdb-movie-5001'), null);
  assert.equal(fetch.mock.callCount(), 1);
  await assert.rejects(fetchTitleById('tmdb-tv-5002'), { status: 503 });
  temporaryFailure = false;
  const recovered = await fetchTitleById('tmdb-tv-5002');
  assert.equal(recovered?.duration, '');
  assert.equal(recovered?.providerRegion, 'BR');
  assert.deepEqual(recovered?.services, []);
  assert.equal(fetch.mock.callCount(), 3);
  await assert.rejects(fetchTitleById('tmdb-movie-5003'), { status: 404, fromUpstream: false });
});

test('a failed provider lookup keeps availability unknown', async (t) => {
  t.mock.method(globalThis, 'fetch', async (_url, init: RequestInit) => {
    const { endpoint } = readProxyCall(init);
    if (endpoint === '/search/movie') return Response.json({ results: [{ id: 1, title: 'Teste' }] });
    if (endpoint === '/search/tv') return Response.json({ results: [] });
    return new Response(null, { status: 503, headers: { 'Retry-After': '30' } });
  });

  const { titles } = await searchCatalogTitles('teste');
  assert.equal(titles.length, 1);
  assert.equal(titles[0].providerRegion, undefined);
  assert.equal(titles[0].services, undefined);
});

test('regional availability keeps a third-party channel separate from a standalone subscription', () => {
  assert.deepEqual(extractProvidersFromDetails({
    'watch/providers': { results: { BR: { flatrate: [
      { provider_id: 1, provider_name: 'Crunchyroll Amazon Channel' },
    ] } } },
  }), ['Crunchyroll Amazon Channel']);
});

test('request distinguishes timeouts from consumer aborts and respects long Retry-After values', async (t) => {
  const controller = new AbortController();
  controller.abort();
  const task = t.mock.fn(async () => undefined);
  await assert.rejects(withRequestTimeout(task, controller.signal), { name: 'AbortError' });
  assert.equal(task.mock.callCount(), 0);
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
      if (init?.method === 'POST' || init?.method === 'DELETE') {
        return new Response(null, { status: 201 });
      }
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

  const proxy = (body: BodyInit, headers: Record<string, string> = {}) => handler(new Request('https://proxy.test', {
    method: 'POST',
    headers: { apikey: 'test-key', 'Content-Type': 'application/json', ...headers },
    body,
    duplex: 'half',
  }));
  const search = (params: Record<string, string>) => proxy(JSON.stringify({ endpoint: '/search/movie', params }));
  const first = search({ query: 'Teste', page: '1' });
  const second = search({ page: '01', query: ' teste ', include_adult: 'false' });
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
  assert.equal((await search({ query: 'TESTE', language: 'en-us' })).headers.get('X-Cache'), 'HIT-L1');
  assert.equal(l2Reads, 2);
  assert.equal(upstreamCalls, 2);

  await t.test('validates JSON media type, byte limit and route parameters before cache lookup', async () => {
    const largeBody = new ReadableStream<Uint8Array>({
      start(stream) {
        for (let i = 0; i < 3; i++) stream.enqueue(new TextEncoder().encode('é'.repeat(700)));
        stream.close();
      },
    });
    assert.equal((await proxy(largeBody)).status, 413);
    assert.equal((await proxy('{}', { 'Content-Length': '4097' })).status, 413);
    assert.equal((await proxy('{}', { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await proxy('{')).status, 400);

    for (const invalid of [
      null,
      [],
      { endpoint: 1 },
      { endpoint: '/unknown', params: {} },
      { endpoint: '/search/movie', params: null },
      { endpoint: '/search/movie', params: { page: '1' } },
      { endpoint: '/search/movie', params: { query: 'Teste', page: 1 } },
      { endpoint: '/search/movie', params: { query: 'a'.repeat(101) } },
      { endpoint: '/search/tv', params: { query: 'Teste', region: 'BR' } },
      { endpoint: '/search/movie', params: { query: 'Teste', constructor: 'ignore' } },
      { endpoint: '/discover/movie', params: { page: '61' } },
      { endpoint: '/discover/tv', params: { sort_by: 'revenue.desc' } },
      { endpoint: '/discover/tv', params: { with_watch_monetization_types: 'other' } },
      { endpoint: '/movie/1/watch/providers', params: { language: 'pt-BR' } },
      { endpoint: '/tv/1', params: { append_to_response: 'credits,release_dates' } },
    ]) {
      assert.equal((await proxy(JSON.stringify(invalid))).status, 400, JSON.stringify(invalid));
    }
    assert.equal(l2Reads, 2);
    assert.equal(upstreamCalls, 2);
  });

  const page60 = await proxy(JSON.stringify({
    endpoint: '/discover/movie',
    params: {
      language: 'pt-BR', region: 'BR', watch_region: 'BR', page: '60', include_adult: 'false',
      with_watch_providers: '8|1796', with_watch_monetization_types: 'flatrate|free|ads',
      sort_by: 'popularity.desc',
    },
  }), { 'Content-Type': 'application/json; charset=utf-8' });
  assert.equal(page60.status, 200);
  assert.equal(upstreamCalls, 3);
});
