import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const root = new URL('../', import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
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

const { getFallbackIconGlyph } = await import('../utils/iconFallback.ts');
const { createProgressIndexStore } = await import('../utils/progressIndexStore.ts');
type IndexedStorageAdapter = import('../utils/progressIndexStore.ts').IndexedStorageAdapter;
const { mergeWatchedTitleIds } = await import('../utils/watchedProgress.ts');
type SeriesProgressMap = import('../utils/watchedProgress.ts').SeriesProgressMap;

function createTrackedIndexedStorage(
  initial: Record<string, string> = {},
): IndexedStorageAdapter & {
  rawMap: Map<string, string>;
  getAllKeysCalls: number;
  multiGetCalls: readonly (readonly string[])[];
} {
  const rawMap = new Map<string, string>(Object.entries(initial));
  const multiGetCalls: (readonly string[])[] = [];

  const adapter = {
    rawMap,
    getAllKeysCalls: 0,
    multiGetCalls,
    async getItem(key: string) {
      return rawMap.get(key) ?? null;
    },
    async setItem(key: string, value: string) {
      rawMap.set(key, value);
    },
    async removeItem(key: string) {
      rawMap.delete(key);
    },
    async getAllKeys() {
      adapter.getAllKeysCalls += 1;
      return Array.from(rawMap.keys());
    },
    async multiGet(keys: readonly string[]) {
      multiGetCalls.push([...keys]);
      return keys.map((key) => [key, rawMap.get(key) ?? null] as const);
    },
  };

  return adapter;
}

function parseTestProgress(raw: string | null): SeriesProgressMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as { __v?: number; data?: SeriesProgressMap };
    const payload = parsed?.__v === 1 ? parsed.data : (parsed as unknown as SeriesProgressMap);
    return payload && typeof payload === 'object' ? payload : {};
  } catch {
    return {};
  }
}

test('createProgressIndexStore bootstraps legacy keys once and avoids getAllKeys on subsequent reads', async () => {
  const storage = createTrackedIndexedStorage({
    '@nextwatch/series-progress:u1:tmdb-tv-1': JSON.stringify({ __v: 1, data: { '1': [1, 2] } }),
    '@nextwatch/series-progress:u1:tmdb-tv-empty': JSON.stringify({ __v: 1, data: {} }),
    '@nextwatch/series-progress-pending:u1:tmdb-tv-1': '1',
    '@nextwatch/series-progress:u2:tmdb-tv-other': JSON.stringify({ __v: 1, data: { '1': [1] } }),
    '@nextwatch/my-list:u1': JSON.stringify({ __v: 1, data: [] }),
  });

  const store = createProgressIndexStore({
    storage,
    indexPrefix: '@nextwatch/series-progress-index',
    progressPrefix: '@nextwatch/series-progress',
    pendingPrefix: '@nextwatch/series-progress-pending',
    parseProgress: parseTestProgress,
  });

  const firstIndex = await store.readIndex('u1');
  assert.equal(storage.getAllKeysCalls, 1);
  assert.equal(firstIndex.bootstrapped, true);
  assert.deepEqual(firstIndex.titleIds, ['tmdb-tv-1']);
  assert.deepEqual(firstIndex.pendingIds, ['tmdb-tv-1']);

  // Leituras e atualizações seguintes nunca devem chamar getAllKeys novamente
  const secondIndex = await store.readIndex('u1');
  assert.equal(storage.getAllKeysCalls, 1);
  assert.deepEqual(secondIndex, firstIndex);

  await store.recordTitleState('u1', 'tmdb-movie-9', { hasProgress: true, isPending: true });
  await store.setPendingState('u1', 'tmdb-tv-1', false);
  assert.equal(storage.getAllKeysCalls, 1);
  assert.equal(await store.hasPending('u1'), true);

  storage.rawMap.set(
    '@nextwatch/series-progress:u1:tmdb-movie-9',
    JSON.stringify({ __v: 1, data: { '0': [1] } }),
  );

  const mapsResult = await store.readIndexedProgressMaps('u1');
  assert.equal(storage.getAllKeysCalls, 1);
  assert.deepEqual(mapsResult.titleIds, ['tmdb-movie-9', 'tmdb-tv-1']);
  assert.deepEqual(Array.from(mapsResult.pendingIds), ['tmdb-movie-9']);
  assert.deepEqual(mapsResult.localById['tmdb-movie-9'], { '0': [1] });
  assert.deepEqual(mapsResult.localById['tmdb-tv-1'], { '1': [1, 2] });
  // multiGet final leu apenas as 2 chaves do usuário no índice
  assert.deepEqual(storage.multiGetCalls[storage.multiGetCalls.length - 1], [
    '@nextwatch/series-progress:u1:tmdb-movie-9',
    '@nextwatch/series-progress:u1:tmdb-tv-1',
  ]);
});

test('createProgressIndexStore reconciles remote IDs safely for partial and complete syncs', async () => {
  const storage = createTrackedIndexedStorage();
  const store = createProgressIndexStore({
    storage,
    indexPrefix: '@nextwatch/series-progress-index',
    progressPrefix: '@nextwatch/series-progress',
    pendingPrefix: '@nextwatch/series-progress-pending',
    parseProgress: parseTestProgress,
  });

  await store.recordTitleState('u1', 'local-pending', { hasProgress: true, isPending: true });
  await store.recordTitleState('u1', 'local-old', { hasProgress: true, isPending: false });

  // Carga parcial preserva 'local-old' além do pendente e remoto
  const partialReconciled = await store.reconcileRemoteIds('u1', ['remote-1'], { complete: false });
  assert.deepEqual(partialReconciled.titleIds, ['local-pending', 'remote-1', 'local-old']);

  // Carga completa remove 'local-old' que não existe mais remotamente, mas preserva 'local-pending'
  const completeReconciled = await store.reconcileRemoteIds('u1', ['remote-1', 'remote-2'], {
    complete: true,
  });
  assert.deepEqual(completeReconciled.titleIds, ['local-pending', 'remote-1', 'remote-2']);
});

test('mergeWatchedTitleIds prioritizes pending edits and pending deletes without losing local IDs', () => {
  const merged = mergeWatchedTitleIds(
    ['local-edited', 'local-only'],
    ['remote-deleted', 'remote-1', 'local-edited'],
    new Set(['local-edited', 'remote-deleted']),
  );

  assert.deepEqual(merged, ['local-edited', 'remote-1', 'local-only']);
});

test('getFallbackIconGlyph provides legible glyphs for essential icons and default bullet', () => {
  assert.equal(getFallbackIconGlyph('close'), '×');
  assert.equal(getFallbackIconGlyph('check'), '✓');
  assert.equal(getFallbackIconGlyph('arrow-back'), '←');
  assert.equal(getFallbackIconGlyph('visibility-off'), '◎');
  assert.equal(getFallbackIconGlyph('non-existent-icon'), '•');
});
