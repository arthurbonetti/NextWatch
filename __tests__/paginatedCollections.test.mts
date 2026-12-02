import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

import {
  buildKeysetCursorFilter,
  reconcilePaginatedItems,
} from '../utils/paginatedCollection.ts';

type RecordedQuery = {
  table: string;
  columns: string;
  eqFilters: Record<string, unknown>;
  neqFilters: Record<string, unknown>;
  orFilter: string | null;
  orders: { column: string; ascending: boolean }[];
  limit: number | null;
  signal: AbortSignal | undefined;
};

const mockControl = {
  calls: [] as RecordedQuery[],
  handler: null as
    | ((query: RecordedQuery) => Promise<{ data: unknown; error: { message: string } | null }>)
    | null,
};

const root = new URL('../', import.meta.url);
const supabaseStub = `data:text/javascript,${encodeURIComponent(`
  export const classifySupabaseError = () => 'ok';
  export const withSupabaseClient = async (fallback, fn) => {
    const client = globalThis.__nextwatchPaginatedTestClient;
    if (!client) return fallback;
    try {
      return await fn(client);
    } catch {
      return fallback;
    }
  };
`)}`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/services/supabase') return nextResolve(supabaseStub, context);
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

(globalThis as Record<string, unknown>).__nextwatchPaginatedTestClient = {
  from(table: string) {
    return {
      select(columns: string) {
        const state: RecordedQuery = {
          table,
          columns,
          eqFilters: {},
          neqFilters: {},
          orFilter: null,
          orders: [],
          limit: null,
          signal: undefined,
        };
        const builder = {
          eq(column: string, value: unknown) {
            state.eqFilters[column] = value;
            return builder;
          },
          neq(column: string, value: unknown) {
            state.neqFilters[column] = value;
            return builder;
          },
          or(filter: string) {
            state.orFilter = filter;
            return builder;
          },
          order(column: string, opts?: { ascending?: boolean }) {
            state.orders.push({ column, ascending: opts?.ascending ?? true });
            return builder;
          },
          limit(count: number) {
            state.limit = count;
            return builder;
          },
          abortSignal(signal: AbortSignal) {
            state.signal = signal;
            return builder;
          },
          then(
            onFulfilled: (value: { data: unknown; error: { message: string } | null }) => unknown,
            onRejected?: (reason: unknown) => unknown,
          ) {
            mockControl.calls.push({
              ...state,
              eqFilters: { ...state.eqFilters },
              neqFilters: { ...state.neqFilters },
              orders: [...state.orders],
            });
            const promise = mockControl.handler
              ? mockControl.handler(state)
              : Promise.resolve({ data: [], error: null });
            return promise.then(onFulfilled, onRejected);
          },
        };
        return builder;
      },
    };
  },
};

const { fetchMyList, fetchMyListPage } = await import('../services/repositories/myListRepo.ts');
const {
  fetchAllWatchedProgress,
  fetchAllWatchedProgressIds,
  fetchWatchedProgressPage,
  sanitizeProgressObject,
} = await import('../services/repositories/progressRepo.ts');

test('sanitizeProgressObject keeps valid watched marks within the database limits', () => {
  assert.deepEqual(sanitizeProgressObject({
    '0': [2, 1, 1],
    '01': [3],
    '1': [10_001, 10_000, 2.5, 3, 3, '2', -1],
    '1\n': [1],
    '2': {},
    '999': [1],
    '1000': [1],
  }), { '0': [1], '1': [3, 10_000], '999': [1] });

  const episodes = Array.from({ length: 5_001 }, (_, index) => index + 1);
  const longSeries = sanitizeProgressObject({ '1': episodes, '2': episodes, '3': [1] });
  assert.deepEqual(longSeries, { '1': episodes.slice(0, 5_000), '2': episodes.slice(0, 5_000) });
  const manySeasons = Object.fromEntries(Array.from({ length: 129 }, (_, index) => [index, [1]]));
  assert.equal(Object.keys(sanitizeProgressObject(manySeasons)).length, 128);
});

function makeDbMyListRow(titleId: string, createdAt: string) {
  return {
    user_id: 'user-1',
    title_id: titleId,
    title: `Title ${titleId}`,
    kind: 'Filme',
    year: 2024,
    duration: '1h 40min',
    genres: ['Drama'],
    service: 'Netflix',
    services: ['Netflix'],
    imdb_rating: '7.5',
    metacritic_score: null,
    synopsis: 'Sinopse',
    color: '#182230',
    icon: 'movie',
    rating_source: 'TMDB',
    catalog_source: 'tmdb',
    tmdb_poster_path: null,
    tmdb_backdrop_path: null,
    original_title: null,
    popularity: 10,
    vote_count: 100,
    created_at: createdAt,
  };
}

test('buildKeysetCursorFilter quotes ISO timestamps with timezone/colons and escapes title_id safely', () => {
  const filter = buildKeysetCursorFilter('created_at', {
    timestamp: '2026-12-01T20:00:00.123+00:00',
    titleId: 'tmdb-"movie"-1\\a',
  });

  assert.equal(
    filter,
    'created_at.lt."2026-12-01T20:00:00.123+00:00",and(created_at.eq."2026-12-01T20:00:00.123+00:00",title_id.lt."tmdb-\\"movie\\"-1\\\\a")',
  );
});

test('myListRepo paginates across tied timestamps and detects partial page failures without losing items', async () => {
  const dataset = [
    makeDbMyListRow('tmdb-movie-4', '2026-12-01T12:00:00Z'),
    makeDbMyListRow('tmdb-movie-3', '2026-12-01T12:00:00Z'),
    makeDbMyListRow('tmdb-movie-2', '2026-12-01T12:00:00Z'),
    makeDbMyListRow('tmdb-movie-1', '2026-11-30T10:00:00Z'),
  ];

  mockControl.calls = [];
  mockControl.handler = async (query) => {
    const startAfterCursor = query.orFilter
      ? dataset.findIndex((row) => query.orFilter!.includes(`"${row.title_id}"`)) + 1
      : 0;
    const limit = query.limit ?? 10;
    return {
      data: dataset.slice(startAfterCursor, startAfterCursor + limit),
      error: null,
    };
  };

  const singlePage = await fetchMyListPage('user-1', { pageSize: 2 });
  assert.ok(singlePage);
  assert.equal(singlePage.hasMore, true);
  assert.deepEqual(
    singlePage.items.map((item) => item.id),
    ['tmdb-movie-4', 'tmdb-movie-3'],
  );
  assert.deepEqual(singlePage.nextCursor, {
    timestamp: '2026-12-01T12:00:00Z',
    titleId: 'tmdb-movie-3',
  });

  mockControl.calls = [];
  const fullResult = await fetchMyList('user-1', { pageSize: 2 });
  assert.ok(fullResult);
  assert.equal(fullResult.complete, true);
  assert.equal(fullResult.pagesFetched, 2);
  assert.deepEqual(
    fullResult.items.map((item) => item.id),
    ['tmdb-movie-4', 'tmdb-movie-3', 'tmdb-movie-2', 'tmdb-movie-1'],
  );
  assert.deepEqual(mockControl.calls[0]?.orders, [
    { column: 'created_at', ascending: false },
    { column: 'title_id', ascending: false },
  ]);

  // Falha na página 2 deve preservar os itens da página 1 e marcar complete = false
  let callCount = 0;
  mockControl.calls = [];
  mockControl.handler = async () => {
    callCount += 1;
    if (callCount === 1) {
      return { data: dataset.slice(0, 3), error: null };
    }
    return { data: null, error: { message: 'timeout' } };
  };

  const partialResult = await fetchMyList('user-1', { pageSize: 2 });
  assert.ok(partialResult);
  assert.equal(partialResult.complete, false);
  assert.equal(partialResult.pagesFetched, 1);
  assert.deepEqual(
    partialResult.items.map((item) => item.id),
    ['tmdb-movie-4', 'tmdb-movie-3'],
  );

  // AbortSignal já cancelado evita qualquer consulta
  mockControl.calls = [];
  const controller = new AbortController();
  controller.abort();
  const aborted = await fetchMyList('user-1', { signal: controller.signal });
  assert.equal(aborted, null);
  assert.equal(mockControl.calls.length, 0);
});

test('progressRepo paginates full progress and lightweight IDs with tied updated_at and partial fallback', async () => {
  const rows = [
    { title_id: 'tmdb-tv-3', progress: { '1': [1, 2] }, updated_at: '2026-12-01T15:00:00Z' },
    { title_id: 'tmdb-tv-2', progress: { '1': [1] }, updated_at: '2026-12-01T15:00:00Z' },
    { title_id: 'tmdb-tv-1', progress: { '2': [3] }, updated_at: '2026-11-29T09:00:00Z' },
  ];

  mockControl.calls = [];
  mockControl.handler = async (query) => {
    const startAfterCursor = query.orFilter
      ? rows.findIndex((row) => query.orFilter!.includes(`"${row.title_id}"`)) + 1
      : 0;
    const limit = query.limit ?? 10;
    return {
      data: rows.slice(startAfterCursor, startAfterCursor + limit),
      error: null,
    };
  };

  const page1 = await fetchWatchedProgressPage('user-1', { pageSize: 2 });
  assert.ok(page1);
  assert.equal(page1.hasMore, true);
  assert.deepEqual(
    page1.items.map((item) => item.titleId),
    ['tmdb-tv-3', 'tmdb-tv-2'],
  );

  const fullProgress = await fetchAllWatchedProgress('user-1', { pageSize: 2 });
  assert.ok(fullProgress);
  assert.equal(fullProgress.complete, true);
  assert.equal(fullProgress.pagesFetched, 2);
  assert.deepEqual(
    fullProgress.items.map((item) => item.titleId),
    ['tmdb-tv-3', 'tmdb-tv-2', 'tmdb-tv-1'],
  );

  mockControl.calls = [];
  const lightweightIds = await fetchAllWatchedProgressIds('user-1', { pageSize: 2 });
  assert.ok(lightweightIds);
  assert.equal(lightweightIds.complete, true);
  assert.deepEqual(lightweightIds.items, ['tmdb-tv-3', 'tmdb-tv-2', 'tmdb-tv-1']);
  assert.equal(mockControl.calls[0]?.columns, 'title_id,updated_at');
  assert.equal(mockControl.calls[0]?.neqFilters.progress, '{}');

  // Falha parcial na leitura leve de IDs mantém complete = false
  let idCalls = 0;
  mockControl.handler = async () => {
    idCalls += 1;
    if (idCalls === 1) return { data: rows.slice(0, 3), error: null };
    return { data: null, error: { message: 'network error' } };
  };
  const partialIds = await fetchAllWatchedProgressIds('user-1', { pageSize: 2 });
  assert.ok(partialIds);
  assert.equal(partialIds.complete, false);
  assert.deepEqual(partialIds.items, ['tmdb-tv-3', 'tmdb-tv-2']);
});

test('reconcilePaginatedItems preserves older cached items on partial sync and replaces when complete', () => {
  const localCached = [{ id: 'a' }, { id: 'b' }, { id: 'old-cached' }];
  const remotePartial = [{ id: 'new-remote' }, { id: 'a' }];

  const partialMerged = reconcilePaginatedItems({
    localCached,
    remoteItems: remotePartial,
    remoteComplete: false,
    getId: (item) => item.id,
  });
  assert.deepEqual(
    partialMerged.map((item) => item.id),
    ['new-remote', 'a', 'b', 'old-cached'],
  );

  const completeMerged = reconcilePaginatedItems({
    localCached,
    remoteItems: remotePartial,
    remoteComplete: true,
    getId: (item) => item.id,
  });
  assert.deepEqual(
    completeMerged.map((item) => item.id),
    ['new-remote', 'a'],
  );
});
