import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

import type { TitleRatingSummary } from '../utils/titleRating.ts';
import {
  computeWindowedSlice,
  createRatingSummaryBatchCoordinator,
  extractVisibleIndexRange,
  normalizeRatingTitleIds,
} from '../utils/ratingSummaryWindow.ts';

type MockQueryCall = {
  table: string;
  mode: 'single' | 'in';
  ids: string[];
  signal: AbortSignal | undefined;
};

const mockControl = {
  calls: [] as MockQueryCall[],
  handler: null as
    | ((call: MockQueryCall) => Promise<{ data: unknown; error: { message: string } | null }>)
    | null,
};

const root = new URL('../', import.meta.url);
const supabaseStub = `data:text/javascript,${encodeURIComponent(`
  export const classifySupabaseError = () => 'ok';
  export const withSupabaseClient = async (fallback, fn) => {
    const client = globalThis.__nextwatchRatingTestClient;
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

(globalThis as Record<string, unknown>).__nextwatchRatingTestClient = {
  from(table: string) {
    return {
      select() {
        const state: { mode: 'single' | 'in'; ids: string[]; signal?: AbortSignal } = {
          mode: 'single',
          ids: [],
        };
        const builder = {
          eq(_col: string, value: string) {
            state.mode = 'single';
            state.ids = [value];
            return builder;
          },
          in(_col: string, values: string[]) {
            state.mode = 'in';
            state.ids = [...values];
            return builder;
          },
          abortSignal(signal: AbortSignal) {
            state.signal = signal;
            return builder;
          },
          async maybeSingle() {
            const call: MockQueryCall = {
              table,
              mode: state.mode,
              ids: state.ids,
              signal: state.signal,
            };
            mockControl.calls.push(call);
            if (!mockControl.handler) return { data: null, error: null };
            return mockControl.handler(call);
          },
          then(
            onFulfilled: (value: { data: unknown; error: { message: string } | null }) => unknown,
            onRejected?: (reason: unknown) => unknown,
          ) {
            const call: MockQueryCall = {
              table,
              mode: state.mode,
              ids: state.ids,
              signal: state.signal,
            };
            mockControl.calls.push(call);
            const promise = mockControl.handler
              ? mockControl.handler(call)
              : Promise.resolve({ data: [], error: null });
            return promise.then(onFulfilled, onRejected);
          },
        };
        return builder;
      },
    };
  },
};

const { fetchTitleRatingStatsBatch, fetchTitleRatingSummary } = await import(
  '../services/repositories/ratingRepo.ts'
);

test('normalizeRatingTitleIds, extractVisibleIndexRange, and computeWindowedSlice compute lookahead windows', () => {
  const longId = 'x'.repeat(129);
  assert.deepEqual(normalizeRatingTitleIds(['', 'a', 'b', 'a', longId, 'c']), ['a', 'b', 'c']);

  assert.equal(extractVisibleIndexRange([]), null);
  assert.equal(extractVisibleIndexRange([{ index: null }, { index: -1 }]), null);
  assert.deepEqual(
    extractVisibleIndexRange([{ index: 5 }, { index: null }, { index: 2 }, { index: 8 }]),
    { start: 2, end: 8 },
  );

  const items = Array.from({ length: 100 }, (_, i) => `id-${i}`);
  assert.deepEqual(
    computeWindowedSlice(items, null, { initialCount: 12, lookaheadBefore: 2, lookaheadAfter: 8 }),
    items.slice(0, 20),
  );
  assert.deepEqual(
    computeWindowedSlice(
      items,
      { start: 10, end: 15 },
      { initialCount: 12, lookaheadBefore: 2, lookaheadAfter: 8 },
    ),
    items.slice(8, 24),
  );
  // Falls back cleanly when list shrinks past previous visible range
  assert.deepEqual(
    computeWindowedSlice(items.slice(0, 5), { start: 10, end: 15 }),
    items.slice(0, 5),
  );
  assert.deepEqual(computeWindowedSlice([], { start: 0, end: 3 }), []);
});

test('coordinator fetches only visible+lookahead window for 1,000 IDs, deduplicates, and reuses cache', async () => {
  const allIds = Array.from({ length: 1000 }, (_, i) => `tmdb-movie-${i}`);
  const cache = new Map<string, { summary: TitleRatingSummary; invalidated: boolean }>();
  const batchCalls: string[][] = [];

  const coordinator = createRatingSummaryBatchCoordinator({
    isFreshOrInFlightExternally: (id) => {
      const entry = cache.get(id);
      return Boolean(entry && !entry.invalidated);
    },
    writeSummary: (id, summary) => {
      cache.set(id, { summary, invalidated: false });
    },
    fetchBatch: async (ids) => {
      batchCalls.push([...ids]);
      const result: Record<string, TitleRatingSummary> = {};
      for (const id of ids) {
        result[id] = { titleId: id, sum: 4, count: 1, average: 4 };
      }
      return result;
    },
  });

  // Initial window (0..19)
  const initialWindow = computeWindowedSlice(allIds, null);
  await coordinator.requestWindow(initialWindow);
  assert.equal(batchCalls.length, 1);
  assert.equal(batchCalls[0]!.length, 20);
  assert.equal(cache.size, 20);

  // Small scroll overlapping 10..19 only fetches 20..25
  const scrolledWindow = computeWindowedSlice(allIds, { start: 12, end: 17 });
  await coordinator.requestWindow(scrolledWindow);
  assert.equal(batchCalls.length, 2);
  assert.deepEqual(batchCalls[1], allIds.slice(20, 26));

  // Returning to the first window performs 0 queries
  await coordinator.requestWindow(initialWindow);
  assert.equal(batchCalls.length, 2);

  // Invalidating a single title only refetches that title
  const invalidated = cache.get('tmdb-movie-3')!;
  invalidated.invalidated = true;
  await coordinator.requestWindow(initialWindow);
  assert.equal(batchCalls.length, 3);
  assert.deepEqual(batchCalls[2], ['tmdb-movie-3']);
});

test('coordinator deduplicates overlapping in-flight batches and aborts stale non-overlapping ones', async () => {
  const firstBatchGate = Promise.withResolvers<void>();
  const secondBatchGate = Promise.withResolvers<void>();
  const thirdBatchGate = Promise.withResolvers<void>();
  const cache = new Map<string, TitleRatingSummary>();
  const fetched: { ids: string[]; signal: AbortSignal }[] = [];

  const coordinator = createRatingSummaryBatchCoordinator({
    isFreshOrInFlightExternally: (id) => cache.has(id),
    writeSummary: (id, summary) => {
      cache.set(id, summary);
    },
    fetchBatch: async (ids, signal) => {
      fetched.push({ ids: [...ids], signal });
      if (fetched.length === 1) await firstBatchGate.promise;
      else if (fetched.length === 2) await secondBatchGate.promise;
      else await thirdBatchGate.promise;
      if (signal.aborted) return null;
      return Object.fromEntries(ids.map((id) => [id, { titleId: id, sum: 5, count: 1, average: 5 }]));
    },
  });

  const p1 = coordinator.requestWindow(['a', 'b', 'c']);
  // Overlapping window keeps p1 alive and only requests ['d']
  const p2 = coordinator.requestWindow(['b', 'c', 'd']);
  assert.equal(fetched.length, 2);
  assert.deepEqual(fetched[0]!.ids, ['a', 'b', 'c']);
  assert.deepEqual(fetched[1]!.ids, ['d']);
  assert.equal(fetched[0]!.signal.aborted, false);

  // Non-overlapping filter jump aborts both p1 and p2 immediately
  const p3 = coordinator.requestWindow(['x', 'y']);
  assert.equal(fetched.length, 3);
  assert.equal(fetched[0]!.signal.aborted, true);
  assert.equal(fetched[1]!.signal.aborted, true);
  assert.equal(fetched[2]!.signal.aborted, false);

  firstBatchGate.resolve();
  secondBatchGate.resolve();
  thirdBatchGate.resolve();
  await Promise.all([p1, p2, p3]);

  assert.deepEqual([...cache.keys()], ['x', 'y']);
  assert.equal(coordinator.getActiveCount(), 0);
});

test('ratingRepo propagates AbortSignal and skips subsequent chunks when aborted', async () => {
  mockControl.calls = [];

  // Already aborted batch skips Supabase entirely
  const preAborted = new AbortController();
  preAborted.abort();
  const preResult = await fetchTitleRatingStatsBatch(['m1', 'm2'], preAborted.signal);
  assert.equal(preResult, null);
  assert.equal(mockControl.calls.length, 0);

  // Multi-chunk batch aborts after first chunk
  const ids250 = Array.from({ length: 250 }, (_, i) => `id-${i}`);
  const midController = new AbortController();
  mockControl.handler = async (call) => {
    assert.equal(call.signal, midController.signal);
    midController.abort();
    return {
      data: [{ title_id: 'id-0', rating_sum: 8, rating_count: 2, average_rating: 4 }],
      error: null,
    };
  };
  const midResult = await fetchTitleRatingStatsBatch(ids250, midController.signal);
  assert.equal(midResult, null);
  assert.equal(mockControl.calls.length, 1);
  assert.equal(mockControl.calls[0]!.ids.length, 100);

  // Single summary passes signal
  mockControl.calls = [];
  const singleController = new AbortController();
  mockControl.handler = async (call) => {
    assert.equal(call.signal, singleController.signal);
    return {
      data: { title_id: 'm1', rating_sum: 9, rating_count: 2, average_rating: 4.5 },
      error: null,
    };
  };
  const summary = await fetchTitleRatingSummary('m1', singleController.signal);
  assert.deepEqual(summary, { titleId: 'm1', sum: 9, count: 2, average: 4.5 });
});
