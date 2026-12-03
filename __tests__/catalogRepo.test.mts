import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const supabaseStub = `data:text/javascript,${encodeURIComponent(`
  export const client = {};
  export const getConfiguredSupabaseClient = () => currentClient;
  let currentClient = client;
  export const setMockClient = (next) => { currentClient = next; };
`)}`;

const expoNetworkStub = `data:text/javascript,${encodeURIComponent(`
  export const getNetworkStateAsync = async () => ({ isConnected: true, isInternetReachable: true });
  export const addNetworkStateListener = () => ({ remove() {} });
`)}`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/services/supabase') return nextResolve(supabaseStub, context);
    if (specifier === 'expo-network') return nextResolve(expoNetworkStub, context);
    if (specifier === 'react-native') {
      return nextResolve('data:text/javascript,export const Platform = { OS: "web" }, AppState = {}', context);
    }
    if (specifier.startsWith('@/')) {
      return nextResolve(new URL(`${specifier.slice(2)}.ts`, root).href, context);
    }
    if (
      context.parentURL?.startsWith(root.href) &&
      !context.parentURL.includes('/node_modules/') &&
      specifier.startsWith('.') &&
      !/\.[a-z]+$/.test(specifier)
    ) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});

const { client, setMockClient } = await import(supabaseStub);
const {
  fetchCatalogPage,
  fetchCatalogSummary,
  fetchRouletteCandidateCount,
  fetchRouletteDraw,
  mapCatalogRowToMediaTitle,
} = await import('../services/repositories/catalogRepo.ts');

test('mapCatalogRowToMediaTitle converts DB row to confirmed BR MediaTitle', () => {
  const mapped = mapCatalogRowToMediaTitle({
    id: 'tmdb-movie-550',
    tmdb_id: 550,
    endpoint: 'movie',
    title: 'Clube da Luta',
    original_title: 'Fight Club',
    kind: 'Filme',
    year: 1999,
    genres: ['Drama', 'Suspense'],
    services: ['Netflix', 'Max'],
    vote_average: 8.4,
    vote_count: 29000,
    popularity: 95.5,
    synopsis: '  ',
    poster_path: '/poster.jpg',
    backdrop_path: '../bad-path',
    color: '#123456',
    icon: 'movie',
  });

  assert.equal(mapped.id, 'tmdb-movie-550');
  assert.equal(mapped.imdbRating, '8,4');
  assert.equal(mapped.providerRegion, 'BR');
  assert.deepEqual(mapped.services, ['Netflix', 'Max']);
  assert.equal(mapped.service, 'Netflix');
  assert.equal(mapped.synopsis, 'Sinopse indisponível no TMDB.');
  assert.equal(mapped.tmdbPosterPath, '/poster.jpg');
  assert.equal(mapped.tmdbBackdropPath, null);
  assert.equal(mapped.ratingSource, 'TMDB');
  assert.equal(mapped.catalogSource, 'tmdb');
});

test('fetchCatalogSummary maps summary counts, genres, and featured titles', async () => {
  setMockClient(client);
  let capturedRpc = '';
  let capturedArgs: Record<string, unknown> = {};

  client.rpc = (name: string, args: Record<string, unknown>) => {
    capturedRpc = name;
    capturedArgs = args;
    return Promise.resolve({
      data: {
        totalCount: 12450,
        eligibleCount: 8320,
        availableServices: ['Max', 'Netflix'],
        availableGenres: ['Ação', 'Drama'],
        drawGenres: ['Drama'],
        lastSyncedAt: '2026-12-02T11:46:28.156Z',
        featuredTitles: [
          {
            id: 'tmdb-tv-100',
            title: 'Série Destaque',
            original_title: null,
            kind: 'Série',
            year: 2024,
            genres: ['Drama'],
            services: ['Netflix'],
            vote_average: 0,
            vote_count: 10,
            popularity: 120,
            synopsis: 'Resumo',
            poster_path: null,
            backdrop_path: null,
            color: 'invalid',
            icon: 'live-tv',
          },
        ],
      },
      error: null,
    });
  };

  const summary = await fetchCatalogSummary(['Netflix', 'Max']);
  assert.equal(capturedRpc, 'get_catalog_summary');
  assert.deepEqual(capturedArgs, { p_providers: ['Netflix', 'Max'] });
  assert.equal(summary.totalCount, 12450);
  assert.equal(summary.eligibleCount, 8320);
  assert.deepEqual(summary.availableServices, ['Max', 'Netflix']);
  assert.equal(summary.featuredTitles.length, 1);
  assert.equal(summary.featuredTitles[0]?.imdbRating, '—');
  assert.equal(summary.featuredTitles[0]?.color, '#596b7c');
});

test('fetchCatalogPage normalizes search, computes hasMore, and propagates RPC errors', async () => {
  setMockClient(client);
  let capturedParams: Record<string, unknown> = {};

  client.rpc = (name: string, args: Record<string, unknown>) => {
    assert.equal(name, 'query_catalog_titles');
    capturedParams = args;
    return Promise.resolve({
      data: [
        {
          id: 'tmdb-movie-1',
          title: 'Duna',
          original_title: 'Dune',
          kind: 'Filme',
          year: 2021,
          genres: ['Ficção científica'],
          services: ['Max'],
          vote_average: 7.8,
          vote_count: 10000,
          popularity: 200,
          synopsis: 'Epico.',
          poster_path: '/duna.jpg',
          backdrop_path: null,
          color: '#397a91',
          icon: 'movie',
          total_count: 45,
        },
      ],
      error: null,
    });
  };

  const page = await fetchCatalogPage({
    providers: ['Max'],
    kind: 'Filme',
    genres: ['Ficção científica'],
    minRating: 7,
    search: 'Coração: Parte 1',
    sort: 'rating',
    limit: 30,
    offset: 0,
  });

  assert.equal(capturedParams.p_search, 'coracao parte 1');
  assert.equal(capturedParams.p_sort, 'rating');
  assert.equal(page.totalCount, 45);
  assert.equal(page.hasMore, true);
  assert.equal(page.titles.length, 1);

  client.rpc = () => Promise.resolve({ data: null, error: { message: 'boom' } });
  await assert.rejects(fetchCatalogPage({ providers: ['Max'] }), /Não foi possível carregar/);

  setMockClient(null);
  await assert.rejects(fetchCatalogPage({ providers: ['Max'] }), /indisponível/);
  setMockClient(client);
});

test('fetchRouletteCandidateCount and fetchRouletteDraw map winner, candidates, and errors', async () => {
  setMockClient(client);

  client.rpc = (name: string) => {
    if (name === 'count_roulette_candidates') {
      return Promise.resolve({ data: 312, error: null });
    }
    assert.equal(name, 'draw_roulette_titles');
    return Promise.resolve({
      data: [
        {
          id: 'tmdb-movie-7',
          title: 'Vencedor',
          original_title: null,
          kind: 'Filme',
          year: 2020,
          genres: ['Ação'],
          services: ['Prime Video'],
          vote_average: 7.5,
          vote_count: 500,
          popularity: 50,
          synopsis: 'Acao',
          poster_path: null,
          backdrop_path: null,
          color: '#596b7c',
          icon: 'movie',
          eligible_count: 312,
        },
        {
          id: 'tmdb-movie-8',
          title: 'Candidato 2',
          original_title: null,
          kind: 'Filme',
          year: 2021,
          genres: ['Ação'],
          services: ['Prime Video'],
          vote_average: 7.1,
          vote_count: 300,
          popularity: 40,
          synopsis: 'Acao 2',
          poster_path: null,
          backdrop_path: null,
          color: '#596b7c',
          icon: 'movie',
          eligible_count: 312,
        },
      ],
      error: null,
    });
  };

  const count = await fetchRouletteCandidateCount({
    providers: ['Prime Video'],
    kind: 'Filme',
    genres: ['Ação'],
    hideWatched: true,
    watchedIds: ['tmdb-movie-99'],
  });
  assert.equal(count, 312);

  const draw = await fetchRouletteDraw({
    providers: ['Prime Video'],
    kind: 'Filme',
    genres: ['Ação'],
    excludeId: 'tmdb-movie-99',
  });
  assert.equal(draw.eligibleCount, 312);
  assert.equal(draw.winner?.id, 'tmdb-movie-7');
  assert.equal(draw.candidates.length, 2);

  client.rpc = () => Promise.resolve({ data: null, error: { message: 'rpc failed' } });
  await assert.rejects(fetchRouletteDraw({ providers: ['Prime Video'] }), /realizar o sorteio/);
});
