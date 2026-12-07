import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

import type { MediaTitle } from '../types/media.ts';

const root = new URL('../', import.meta.url);
const supabaseStub = `data:text/javascript,${encodeURIComponent(`
  export const getSupabaseUrl = () => 'https://proxy.test';
  export const getSupabaseAnonKey = () => 'test-key';
  export const hasSupabaseConfig = () => true;
  export const getSupabaseAccessToken = async (opts) => {
    const fn = globalThis.__nextwatchTestGetAccessToken;
    return typeof fn === 'function' ? fn(opts) : 'test-access-token';
  };
`)}`;
const expoNetworkStub = `data:text/javascript,${encodeURIComponent(`
  export const getNetworkStateAsync = async () => ({ isConnected: true, isInternetReachable: true });
  export const addNetworkStateListener = () => ({ remove() {} });
`)}`;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/services/supabase') return nextResolve(supabaseStub, context);
    if (specifier === 'expo/fetch') {
      return nextResolve('data:text/javascript,export const fetch = (...args) => globalThis.fetch(...args)', context);
    }
    if (specifier === 'expo-network') return nextResolve(expoNetworkStub, context);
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

const {
  CatalogBackendNotConfiguredError,
  extractProvidersFromDetails,
  fetchAllCatalogForProviders,
  fetchTitleById,
  fetchTvSeasonEpisodes,
  getCachedTitleSeriesMetadata,
  getCachedTitleTotalEpisodes,
  getCachedTvSeasonEpisodes,
  isTvSeriesOngoing,
  loadRichTitleDetails,
  loadTitleById,
  loadTitleDuration,
  loadTitleSeriesMetadata,
  raceWithAbort,
  request,
  resolveTvDuration,
  searchCatalogTitles,
} = await import('../services/tmdb/index.ts');
const { fetchWithTimeout, withRequestTimeout } = await import('../utils/http.ts');

type ProxyCall = { endpoint: string; params: Record<string, string> };

function readProxyCall(init?: RequestInit): ProxyCall {
  return JSON.parse(String(init?.body)) as ProxyCall;
}

function rejectOnAbort(signal: AbortSignal) {
  return new Promise<never>((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
}

test('season requests share the query cache and one caller can abort independently', { timeout: 2000 }, async (t) => {
  const { queryClient } = await import('../services/queryClient.ts');
  const { queryKeys } = await import('../services/queryKeys.ts');
  const titleId = 'tmdb-tv-8001';
  const queryKey = queryKeys.seasonEpisodes(titleId, 1);
  t.after(() => queryClient.removeQueries({ queryKey }));
  const controller = new AbortController();
  const started = Promise.withResolvers<AbortSignal>();
  const response = Promise.withResolvers<Response>();
  const fetchMock = t.mock.method(globalThis, 'fetch', async (_url, init: RequestInit) => {
    assert.equal(readProxyCall(init).endpoint, '/tv/8001/season/1');
    started.resolve(init.signal!);
    return response.promise;
  });

  const cancelled = fetchTvSeasonEpisodes(titleId, 1, { signal: controller.signal });
  const active = fetchTvSeasonEpisodes(titleId, 1);
  const requestSignal = await started.promise;
  controller.abort();
  await assert.rejects(cancelled, { name: 'AbortError' });
  assert.equal(requestSignal.aborted, false);

  response.resolve(Response.json({ episodes: [{ episode_number: 1, name: 'Piloto' }] }));
  const episodes = await active;
  assert.equal(episodes[0]?.name, 'Piloto');
  assert.equal(queryClient.getQueryData(queryKey), episodes);
  assert.equal(getCachedTvSeasonEpisodes(titleId, 1), episodes);
  assert.equal(await fetchTvSeasonEpisodes(titleId, 1), episodes);
  assert.equal(fetchMock.mock.callCount(), 1);
});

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
  const bothProvidersStarted = Promise.withResolvers<void>();
  const signals: AbortSignal[] = [];
  t.mock.method(globalThis, 'fetch', async (_url, init: RequestInit) => {
    assert.match(readProxyCall(init).endpoint, /^\/watch\/providers\//);
    signals.push(init.signal!);
    if (signals.length === 2) bothProvidersStarted.resolve();
    return rejectOnAbort(init.signal!);
  });
  const onBatch = t.mock.fn();
  const catalog = fetchAllCatalogForProviders(['Netflix'], onBatch, controller.signal);
  await bothProvidersStarted.promise;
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

test('session change clears TMDB details and drops late cache writes', async (t) => {
  const { queryClient } = await import('../services/queryClient.ts');
  const { queryKeys } = await import('../services/queryKeys.ts');
  const { runSessionUserChangeHandlers } = await import('../services/sessionLifecycle.ts');
  const titleId = 'tmdb-movie-5001';
  const durationKey = queryKeys.titleDuration(titleId);
  queryClient.setQueryData(durationKey, '90 min');
  t.after(() => queryClient.clear());

  const started = Promise.withResolvers<void>();
  const response = Promise.withResolvers<Response>();
  t.mock.method(globalThis, 'fetch', () => {
    started.resolve();
    return response.promise;
  });
  const lookup = loadTitleById(titleId);
  await started.promise;

  await runSessionUserChangeHandlers('next-user');
  assert.equal(queryClient.getQueryData(durationKey), undefined);
  response.resolve(Response.json({ id: 5001, title: 'Filme', runtime: 120 }));
  await assert.rejects(lookup, { name: 'AbortError' });
  assert.equal(queryClient.getQueryData(durationKey), undefined);
  assert.equal(queryClient.getQueryData(queryKeys.relatedTitle(titleId)), undefined);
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

test('HTTP deadlines and cancellation settle even if the task ignores its signal', { timeout: 1000 }, async (t) => {
  const pending = Promise.withResolvers<Response>();
  const fetch = t.mock.method(globalThis, 'fetch', (_url: string, _init?: RequestInit) => pending.promise);
  await assert.rejects(fetchWithTimeout('https://proxy.test', {}, 1), { name: 'TimeoutError' });
  assert.equal(fetch.mock.calls[0].arguments[1]?.signal?.aborted, true);

  const controller = new AbortController();
  const request = fetchWithTimeout('https://proxy.test', { signal: controller.signal });
  controller.abort();
  await assert.rejects(request, { name: 'AbortError' });
  assert.equal(fetch.mock.calls[1].arguments[1]?.signal?.aborted, true);

  const abandoned = raceWithAbort(pending.promise, controller.signal);
  pending.reject(new Error('Late failure after cancellation'));
  await assert.rejects(abandoned, { name: 'AbortError' });
});

test('request requires an authenticated session token and refreshes once on 401', async (t) => {
  const calls: { auth: string | null; forceRefresh?: boolean }[] = [];
  let currentToken: string | null = null;

  Reflect.set(globalThis, '__nextwatchTestGetAccessToken', async (opts?: { forceRefresh?: boolean }) => {
    if (opts?.forceRefresh) {
      currentToken = 'refreshed-jwt-token';
    }
    calls.push({ auth: currentToken, forceRefresh: opts?.forceRefresh });
    return currentToken;
  });
  t.after(() => Reflect.deleteProperty(globalThis, '__nextwatchTestGetAccessToken'));

  const noSessionFetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true }));
  await assert.rejects(request('/search/movie', { query: 'test' }), { status: 401 });
  assert.equal(noSessionFetch.mock.callCount(), 0);
  noSessionFetch.mock.restore();

  currentToken = 'stale-jwt-token';
  calls.length = 0;
  let fetchCount = 0;
  const authFetch = t.mock.method(globalThis, 'fetch', async (url, init: RequestInit) => {
    fetchCount += 1;
    assert.equal(url, 'https://proxy.test/functions/v1/tmdb-proxy');
    assert.equal(init.redirect, 'error');
    assert.equal(init.credentials, 'omit');
    const headers = new Headers(init.headers);
    assert.equal(headers.get('apikey'), 'test-key');
    if (fetchCount === 1) {
      assert.equal(headers.get('Authorization'), 'Bearer stale-jwt-token');
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    }
    assert.equal(headers.get('Authorization'), 'Bearer refreshed-jwt-token');
    return Response.json({ results: [{ id: 99 }] });
  });

  const payload = await request<{ results: { id: number }[] }>('/search/movie', { query: 'test' });
  assert.deepEqual(payload, { results: [{ id: 99 }] });
  assert.equal(authFetch.mock.callCount(), 2);
  assert.deepEqual(
    calls.map((c) => c.forceRefresh ?? false),
    [false, true],
  );
});

test('request skips further retries when the proxy or upstream rejects authentication', async (t) => {
  const getToken = t.mock.fn(async (opts?: { forceRefresh?: boolean }) =>
    opts?.forceRefresh ? refreshedToken : 'session-token',
  );
  Reflect.set(globalThis, '__nextwatchTestGetAccessToken', getToken);
  t.after(() => Reflect.deleteProperty(globalThis, '__nextwatchTestGetAccessToken'));

  let refreshedToken: string | null;
  let cacheHeader: string | null = null;
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    new Response(null, { status: 401, headers: cacheHeader ? { 'X-Cache': cacheHeader } : {} }),
  );

  for (const token of [null, 'session-token', 'new-token']) {
    refreshedToken = token;
    getToken.mock.resetCalls();
    fetch.mock.resetCalls();
    await assert.rejects(request('/search/movie', {}), { status: 401, fromUpstream: false });
    assert.equal(getToken.mock.callCount(), 2);
    assert.equal(fetch.mock.callCount(), token === 'new-token' ? 2 : 1);
  }

  cacheHeader = 'BYPASS';
  getToken.mock.resetCalls();
  fetch.mock.resetCalls();
  await assert.rejects(request('/search/movie', {}), { status: 401, fromUpstream: true });
  assert.equal(getToken.mock.callCount(), 1);
  assert.equal(fetch.mock.callCount(), 1);
});

test('request aborts during Supabase token lookup and refresh', { timeout: 1000 }, async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }));
  t.after(() => Reflect.deleteProperty(globalThis, '__nextwatchTestGetAccessToken'));

  for (const duringRefresh of [false, true]) {
    const controller = new AbortController();
    const tokenStarted = Promise.withResolvers<void>();
    const token = Promise.withResolvers<string>();
    Reflect.set(globalThis, '__nextwatchTestGetAccessToken', (opts?: { forceRefresh?: boolean }) => {
      if (duringRefresh && !opts?.forceRefresh) return 'stale-token';
      tokenStarted.resolve();
      return token.promise;
    });

    const pending = request('/search/movie', {}, { signal: controller.signal });
    await tokenStarted.promise;
    controller.abort();
    await assert.rejects(pending, { name: 'AbortError' });
    token.resolve('late-token');
    assert.equal(fetch.mock.callCount(), duringRefresh ? 1 : 0);
  }
});

test('request classifies missing proxy configuration and retries transient HTTP failures', async (t) => {
  for (const [status, error] of [
    [500, 'Server auth configuration missing'],
    [503, 'Catalog upstream token not configured'],
  ] as const) {
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ error }, { status }));
    await assert.rejects(request('/search/movie', {}), CatalogBackendNotConfiguredError);
    assert.equal(fetch.mock.callCount(), 1);
    fetch.mock.restore();
  }

  let attempts = 0;
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    attempts += 1;
    return attempts === 1
      ? new Response('Service unavailable', { status: 503, headers: { 'Retry-After': '0' } })
      : Response.json({ results: [] });
  });
  assert.deepEqual(await request('/search/movie', {}, { retries: 1 }), { results: [] });
  assert.equal(fetch.mock.callCount(), 2);
});

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function signTestJwt(
  payload: Record<string, unknown>,
  privateKey: CryptoKey,
  kid = 'test-kid-1',
): Promise<string> {
  const headerSegment = toBase64Url(new TextEncoder().encode(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid })));
  const payloadSegment = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const signingInput = new TextEncoder().encode(`${headerSegment}.${payloadSegment}`);
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    signingInput,
  );
  return `${headerSegment}.${payloadSegment}.${toBase64Url(new Uint8Array(signature))}`;
}

test('proxy enforces authenticated JWT, coalesces cold cache, and applies user/global quotas', { timeout: 3000 }, async (t) => {
  let nowMs = 1_760_000_000_000;
  t.mock.method(Date, 'now', () => nowMs);

  const primaryPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const attackerPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const exportedPub = await crypto.subtle.exportKey('jwk', primaryPair.publicKey);
  const jwk = { ...exportedPub, kid: 'test-kid-1', use: 'sig', alg: 'ES256' };

  const env: Record<string, string | undefined> = {
    SUPABASE_URL: 'https://supabase.test',
    SUPABASE_ANON_KEY: 'test-key',
    SUPABASE_SERVICE_ROLE_KEY: 'test-secret',
    TMDB_API_TOKEN: 'test-token',
    TMDB_PROXY_USER_LIMIT: '10',
    TMDB_PROXY_WINDOW_SECONDS: '60',
    TMDB_PROXY_GLOBAL_INGRESS_LIMIT: '100',
    TMDB_PROXY_UPSTREAM_BUDGET: '20',
    TMDB_PROXY_UPSTREAM_WINDOW_SECONDS: '60',
  };
  let handler: (req: Request) => Promise<Response>;
  const originalDeno = Reflect.get(globalThis, 'Deno');
  Reflect.set(globalThis, 'Deno', {
    env: { get: (key: string) => env[key] },
    serve: (callback: typeof handler) => { handler = callback; },
  });
  t.after(() => Reflect.set(globalThis, 'Deno', originalDeno));

  const sharedQuotaState = new Map<string, { windowStartMs: number; count: number }>();
  let failQuotaRpc = false;
  let ingressQuotaChecks = 0;
  const bothCoalescedRequestsQueued = Promise.withResolvers<void>();
  const upstreamStarted = Promise.withResolvers<void>();
  const failUpstream = Promise.withResolvers<void>();
  let maximumContentRating = 18;
  const allowedCatalogIds = new Set<number>();
  let l2Reads = 0;
  let upstreamCalls = 0;
  const l2Store = new Map<string, { payload: unknown; status_code: number; expires_at: string }>();

  t.mock.method(globalThis, 'fetch', async (input: URL | string, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname === 'supabase.test') {
      if (url.pathname === '/auth/v1/.well-known/jwks.json') {
        return Response.json({ keys: [jwk] });
      }
      if (url.pathname === '/rest/v1/rpc/get_my_maximum_content_rating') {
        assert.match(new Headers(init?.headers).get('Authorization') ?? '', /^Bearer ey/);
        return Response.json(maximumContentRating);
      }
      if (url.pathname === '/rest/v1/catalog_titles') {
        const requestedIds = url.searchParams.get('id') ?? '';
        return Response.json([...allowedCatalogIds]
          .filter((id) => requestedIds.split(/[(),]/).includes(`tmdb-movie-${id}`))
          .map((tmdb_id) => ({ tmdb_id })));
      }
      if (url.pathname === '/rest/v1/rpc/consume_tmdb_proxy_quota') {
        if (failQuotaRpc) {
          return Response.json({ message: 'RPC unavailable' }, { status: 500 });
        }
        const rawBody = init?.body
          ? JSON.parse(String(init.body)) as { p_bucket_key: string; p_limit: number; p_window_seconds: number }
          : null;
        if (!rawBody) return Response.json({ message: 'Invalid RPC body' }, { status: 400 });
        if (rawBody.p_bucket_key === 'global:ingress') {
          ingressQuotaChecks += 1;
          if (ingressQuotaChecks === 2) {
            bothCoalescedRequestsQueued.resolve();
          }
        }
        const windowMs = rawBody.p_window_seconds * 1000;
        const windowStartMs = Math.floor(nowMs / windowMs) * windowMs;
        const retryAfterSeconds = Math.max(1, Math.ceil((windowStartMs + windowMs - nowMs) / 1000));
        const prev = sharedQuotaState.get(rawBody.p_bucket_key);
        const nextCount = prev && prev.windowStartMs === windowStartMs
          ? Math.min(prev.count + 1, rawBody.p_limit + 1)
          : 1;
        sharedQuotaState.set(rawBody.p_bucket_key, { windowStartMs, count: nextCount });
        return Response.json([{
          allowed: nextCount <= rawBody.p_limit,
          current_count: Math.min(nextCount, rawBody.p_limit),
          retry_after_seconds: retryAfterSeconds,
        }]);
      }
      if (init?.method === 'POST') {
        const payload = JSON.parse(String(init.body)) as {
          cache_key: string;
          payload: unknown;
          status_code: number;
          expires_at: string;
        };
        l2Store.set(payload.cache_key, payload);
        return new Response(null, { status: 201 });
      }
      if (init?.method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      l2Reads += 1;
      const eqParam = url.searchParams.get('cache_key');
      const key = eqParam?.startsWith('eq.') ? eqParam.slice(3) : '';
      const hit = l2Store.get(key);
      return Response.json(hit ? [hit] : []);
    }
    upstreamCalls += 1;
    if (upstreamCalls === 1) {
      upstreamStarted.resolve();
      await failUpstream.promise;
      return Response.json({ error: 'Rate limit' }, { status: 429, headers: { 'Retry-After': '30' } });
    }
    return Response.json({ results: [{ id: upstreamCalls }] });
  });
  await import('../supabase/functions/tmdb-proxy/index.ts');

  const preflight = await handler(new Request('https://proxy.test', { method: 'OPTIONS' }));
  assert.equal(preflight.status, 200);
  assert.equal(await preflight.text(), 'ok');
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal(preflight.headers.get('Access-Control-Allow-Methods'), 'POST, OPTIONS');
  assert.equal(preflight.headers.get('Access-Control-Allow-Headers'), 'authorization, x-client-info, apikey, content-type');
  assert.equal(preflight.headers.get('Access-Control-Expose-Headers'), 'X-Cache, Cache-Control, Retry-After');

  const badMethod = await handler(new Request('https://proxy.test'));
  assert.equal(badMethod.status, 405);
  assert.equal(badMethod.headers.get('Content-Type'), 'application/json');
  assert.equal(badMethod.headers.get('Access-Control-Allow-Origin'), '*');
  assert.deepEqual(await badMethod.json(), { error: 'Method not allowed' });

  const makeClaims = (overrides: Record<string, unknown> = {}) => {
    const nowSec = Math.floor(nowMs / 1000);
    return {
      sub: 'user-1',
      role: 'authenticated',
      aud: 'authenticated',
      iss: 'https://supabase.test/auth/v1',
      iat: nowSec - 10,
      exp: nowSec + 300,
      ...overrides,
    };
  };

  const validToken = await signTestJwt(makeClaims(), primaryPair.privateKey);
  const proxy = (
    body: BodyInit,
    headers: Record<string, string> = {},
    token: string | null = validToken,
  ) =>
    handler(new Request('https://proxy.test', {
      method: 'POST',
      headers: {
        apikey: 'test-key',
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body,
      duplex: 'half',
    }));
  const search = (params: Record<string, string>, token: string | null = validToken) =>
    proxy(JSON.stringify({ endpoint: '/search/movie', params }), {}, token);

  await t.test('rejects missing, malformed, unsigned, anon, wrong-issuer, and expired JWTs before cache or TMDB', async () => {
    const expiredToken = await signTestJwt(makeClaims({ exp: Math.floor(nowMs / 1000) - 5 }), primaryPair.privateKey);
    const anonToken = await signTestJwt(makeClaims({ role: 'anon' }), primaryPair.privateKey);
    const wrongIssuerToken = await signTestJwt(makeClaims({ iss: 'https://evil.test/auth/v1' }), primaryPair.privateKey);
    const badSigToken = await signTestJwt(makeClaims(), attackerPair.privateKey);

    for (const token of [null, 'not-a-jwt', 'a.b', expiredToken, anonToken, wrongIssuerToken, badSigToken]) {
      const res = await search({ query: 'auth-check' }, token);
      assert.equal(res.status, 401);
    }
    assert.equal(l2Reads, 0);
    assert.equal(upstreamCalls, 0);
  });

  const first = search({ query: 'Teste', page: '1' });
  const second = search({ page: '01', query: ' teste ', include_adult: 'false' });
  await Promise.all([upstreamStarted.promise, bothCoalescedRequestsQueued.promise]);
  await new Promise((resolve) => setTimeout(resolve, 0));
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
  assert.deepEqual(await retry.json(), { results: [{ id: 2 }] });
  assert.equal((await search({ query: 'TESTE', language: 'en-us' })).headers.get('X-Cache'), 'HIT-L1');
  assert.equal(l2Reads, 2);
  assert.equal(upstreamCalls, 2);

  await t.test('validates JSON media type, byte limit and route parameters before cache lookup', async () => {
    env.TMDB_PROXY_USER_LIMIT = '100';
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

  await t.test('enforces per-user rate limit, global upstream budget, clock expiration, and local quota fallback', async () => {
    sharedQuotaState.clear();
    env.TMDB_PROXY_USER_LIMIT = '2';
    env.TMDB_PROXY_WINDOW_SECONDS = '60';
    env.TMDB_PROXY_GLOBAL_INGRESS_LIMIT = '100';
    env.TMDB_PROXY_UPSTREAM_BUDGET = '1';
    env.TMDB_PROXY_UPSTREAM_WINDOW_SECONDS = '60';

    const quotaUserToken = await signTestJwt(makeClaims({ sub: 'user-quota', exp: Math.floor(nowMs / 1000) + 120 }), primaryPair.privateKey);
    const otherUserToken = await signTestJwt(makeClaims({ sub: 'user-other', exp: Math.floor(nowMs / 1000) + 120 }), primaryPair.privateKey);

    const ok1 = await search({ query: 'quota-1' }, quotaUserToken);
    assert.equal(ok1.status, 200);
    assert.equal(upstreamCalls, 4);

    // Second miss hits global upstream budget (budget = 1) -> 429 with Retry-After without calling TMDB
    const budgetBlocked = await search({ query: 'quota-2' }, quotaUserToken);
    assert.equal(budgetBlocked.status, 429);
    assert.ok(Number(budgetBlocked.headers.get('Retry-After')) >= 1);
    assert.equal(upstreamCalls, 4);

    // Cached L1 hit still succeeds even when upstream budget is exhausted
    const cachedHit = await search({ query: 'quota-1' }, otherUserToken);
    assert.equal(cachedHit.status, 200);
    assert.equal(cachedHit.headers.get('X-Cache'), 'HIT-L1');

    // Third request for quotaUserToken exceeds per-user limit (limit = 2) -> 429 with Retry-After
    const userBlocked = await search({ query: 'quota-1' }, quotaUserToken);
    assert.equal(userBlocked.status, 429);
    assert.ok(Number(userBlocked.headers.get('Retry-After')) >= 1);

    // Advance clock to next 60s window -> user quota & upstream budget reset, token still valid (exp +120s)
    nowMs += 65_000;
    const afterReset = await search({ query: 'quota-3' }, quotaUserToken);
    assert.equal(afterReset.status, 200);
    assert.equal(upstreamCalls, 5);

    // RPC failure falls back to local in-memory quota enforcement
    failQuotaRpc = true;
    env.TMDB_PROXY_USER_LIMIT = '1';
    const localOk = await search({ query: 'quota-1' }, otherUserToken);
    assert.equal(localOk.status, 200);
    const localBlocked = await search({ query: 'quota-1' }, otherUserToken);
    assert.equal(localBlocked.status, 429);
    assert.ok(Number(localBlocked.headers.get('Retry-After')) >= 1);
    failQuotaRpc = false;

    // Advance clock past token expiration (exp +120s) -> token rejected with 401
    nowMs += 60_000;
    const expiredNow = await search({ query: 'quota-1' }, quotaUserToken);
    assert.equal(expiredNow.status, 401);
  });
  await t.test('applies the viewer limit to cached search results and direct links', async () => {
    sharedQuotaState.clear();
    env.TMDB_PROXY_USER_LIMIT = '100';
    maximumContentRating = 16;
    const cachedSearch = await search({ query: 'teste', page: '1' });
    assert.equal(cachedSearch.headers.get('X-Cache'), 'HIT-L1');
    assert.equal(cachedSearch.headers.get('Cache-Control'), 'private, no-store');
    assert.deepEqual(await cachedSearch.json(), { results: [] });

    const blocked = await proxy(JSON.stringify({ endpoint: '/movie/2' }));
    assert.equal(blocked.status, 404);
    assert.equal(upstreamCalls, 5);

    allowedCatalogIds.add(2);
    const allowed = await search({ query: 'teste', page: '1' });
    assert.deepEqual(await allowed.json(), { results: [{ id: 2 }] });
  });
});

test('non-movie animes display total episodes instead of seasons while series and anime movies preserve existing behavior', async (t) => {
  const { queryClient } = await import('../services/queryClient.ts');
  const { queryKeys } = await import('../services/queryKeys.ts');
  t.after(() => queryClient.clear());

  assert.equal(
    resolveTvDuration(
      '',
      {
        number_of_seasons: 1,
        number_of_episodes: 1122,
        seasons: [
          { season_number: 0, episode_count: 15 },
          { season_number: 1, episode_count: 1122 },
        ],
      },
      undefined,
      { preferEpisodes: true },
    ),
    '1122 episódios',
  );
  assert.equal(
    resolveTvDuration(
      '',
      { number_of_seasons: 1, number_of_episodes: 1, seasons: [] },
      undefined,
      { preferEpisodes: true },
    ),
    '1 episódio',
  );
  assert.equal(
    resolveTvDuration(
      '',
      { number_of_seasons: 1, number_of_episodes: 0, seasons: [{ season_number: 1, episode_count: 0 }] },
      undefined,
      { preferEpisodes: true },
    ),
    '1 temporada',
  );
  assert.equal(
    resolveTvDuration(
      '',
      {
        number_of_seasons: 1,
        number_of_episodes: 24,
        seasons: [{ season_number: 1, episode_count: 24 }],
      },
      undefined,
      { preferEpisodes: false },
    ),
    '1 temporada',
  );

  t.mock.method(globalThis, 'fetch', async (_url, init: RequestInit) => {
    const { endpoint } = readProxyCall(init);
    if (endpoint === '/tv/9001') {
      return Response.json({
        id: 9001,
        name: 'Anime Longo',
        genres: [{ id: 16, name: 'Animação' }],
        original_language: 'ja',
        origin_country: ['JP'],
        number_of_seasons: 1,
        number_of_episodes: 500,
        seasons: [
          { season_number: 0, episode_count: 12 },
          { season_number: 1, episode_count: 500 },
        ],
        videos: { results: [{ site: 'YouTube', key: 'abc1234', type: 'Trailer', official: true }] },
        'watch/providers': { results: { BR: { flatrate: [{ provider_id: 283, provider_name: 'Crunchyroll' }] } } },
      });
    }
    if (endpoint === '/tv/9002') {
      return Response.json({
        id: 9002,
        name: 'Série Regular',
        genres: [{ id: 18, name: 'Drama' }],
        original_language: 'en',
        origin_country: ['US'],
        number_of_seasons: 1,
        number_of_episodes: 10,
        seasons: [{ season_number: 1, episode_count: 10 }],
      });
    }
    if (endpoint === '/movie/9003') {
      return Response.json({
        id: 9003,
        title: 'Filme de Anime',
        genres: [{ id: 16, name: 'Animação' }],
        original_language: 'ja',
        runtime: 125,
      });
    }
    throw new Error(`Unexpected endpoint: ${endpoint}`);
  });

  const baseTitle = {
    year: 2024,
    duration: '1 temporada',
    genres: ['Animação'],
    imdbRating: '8,5',
    synopsis: 'Teste',
    color: '#182230',
  };

  assert.equal(
    await loadTitleDuration({
      ...baseTitle,
      id: 'tmdb-tv-9001',
      title: 'Anime Longo',
      kind: 'Anime',
      icon: 'live-tv',
    }),
    '500 episódios',
  );
  // Mesmo sem kind='Anime' prévio, a detecção pelos detalhes do TMDB exibe em episódios.
  assert.equal(
    await loadTitleDuration({
      ...baseTitle,
      id: 'tmdb-tv-9001',
      title: 'Anime Longo',
      kind: 'Série',
      icon: 'live-tv',
    }),
    '500 episódios',
  );
  assert.equal(
    await loadTitleDuration({
      ...baseTitle,
      id: 'tmdb-tv-9002',
      title: 'Série Regular',
      kind: 'Série',
      genres: ['Drama'],
      icon: 'live-tv',
    }),
    '1 temporada',
  );
  assert.equal(
    await loadTitleDuration({
      ...baseTitle,
      id: 'tmdb-movie-9003',
      title: 'Filme de Anime',
      kind: 'Anime',
      duration: '',
      icon: 'movie',
    }),
    '2h 5min',
  );

  const fetchedAnime = await fetchTitleById('tmdb-tv-9001');
  assert.equal(fetchedAnime?.kind, 'Anime');
  assert.equal(fetchedAnime?.duration, '500 episódios');

  const richAnime = await loadRichTitleDetails({
    ...baseTitle,
    id: 'tmdb-tv-9001',
    title: 'Anime Longo',
    kind: 'Anime',
    icon: 'live-tv',
  });
  assert.equal(richAnime?.duration, '500 episódios');
  assert.equal(queryClient.getQueryData<string>(queryKeys.titleDuration('tmdb-tv-9001')), '500 episódios');
});

test('isTvSeriesOngoing classifies TMDB statuses, in_production, and next_episode_to_air accurately', () => {
  assert.equal(isTvSeriesOngoing({ status: 'Returning Series' }), true);
  assert.equal(isTvSeriesOngoing({ status: 'In Production' }), true);
  assert.equal(isTvSeriesOngoing({ status: 'Planned' }), true);
  assert.equal(isTvSeriesOngoing({ status: 'Pilot' }), true);
  assert.equal(isTvSeriesOngoing({ status: 'Ended' }), false);
  assert.equal(isTvSeriesOngoing({ status: 'Canceled' }), false);
  assert.equal(
    isTvSeriesOngoing({
      status: 'Ended',
      next_episode_to_air: { air_date: '2026-12-20', episode_number: 1, season_number: 4 },
    }),
    true,
  );
  assert.equal(isTvSeriesOngoing({ status: null, in_production: true }), true);
  assert.equal(isTvSeriesOngoing({ status: null, in_production: false }), false);
  assert.equal(isTvSeriesOngoing({ status: null, in_production: null, next_episode_to_air: null }), null);
});

test('loadTitleSeriesMetadata caches totalEpisodes and isOngoing under titleSeriesMetadata and titleTotalEpisodes', async (t) => {
  const { queryClient } = await import('../services/queryClient.ts');
  const { queryKeys } = await import('../services/queryKeys.ts');
  queryClient.clear();
  t.after(() => queryClient.clear());

  t.mock.method(globalThis, 'fetch', async (_input: string | URL | Request, init?: RequestInit) => {
    const { endpoint } = readProxyCall(init);
    if (endpoint === '/tv/5920') {
      return Response.json({
        id: 5920,
        name: 'O Mentalista',
        status: 'Ended',
        in_production: false,
        number_of_episodes: 151,
        seasons: [
          { season_number: 0, episode_count: 3 },
          { season_number: 1, episode_count: 23 },
          { season_number: 2, episode_count: 23 },
          { season_number: 3, episode_count: 24 },
          { season_number: 4, episode_count: 24 },
          { season_number: 5, episode_count: 22 },
          { season_number: 6, episode_count: 22 },
          { season_number: 7, episode_count: 13 },
        ],
      });
    }
    if (endpoint === '/tv/65942') {
      return Response.json({
        id: 65942,
        name: 'Re:Zero',
        status: 'Returning Series',
        in_production: true,
        number_of_episodes: 85,
        seasons: [
          { season_number: 1, episode_count: 25 },
          { season_number: 2, episode_count: 25 },
          { season_number: 3, episode_count: 35 },
        ],
      });
    }
    throw new Error(`Unexpected endpoint: ${endpoint}`);
  });

  const finished = await loadTitleSeriesMetadata('tmdb-tv-5920');
  assert.deepEqual(finished, {
    totalEpisodes: 151,
    isOngoing: false,
    status: 'Ended',
  });
  assert.deepEqual(getCachedTitleSeriesMetadata('tmdb-tv-5920'), finished);
  assert.equal(getCachedTitleTotalEpisodes('tmdb-tv-5920'), 151);
  assert.deepEqual(
    queryClient.getQueryData(queryKeys.titleSeriesMetadata('tmdb-tv-5920')),
    finished,
  );
  assert.equal(queryClient.getQueryData(queryKeys.titleTotalEpisodes('tmdb-tv-5920')), 151);

  const ongoing = await loadTitleSeriesMetadata('tmdb-tv-65942');
  assert.deepEqual(ongoing, {
    totalEpisodes: 85,
    isOngoing: true,
    status: 'Returning Series',
  });
  assert.deepEqual(getCachedTitleSeriesMetadata('tmdb-tv-65942'), ongoing);
  assert.equal(getCachedTitleTotalEpisodes('tmdb-tv-65942'), 85);

  // Filmes nunca disparam busca de metadados de série.
  assert.equal(await loadTitleSeriesMetadata('tmdb-movie-278'), null);
});
