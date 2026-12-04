import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const storageStub = `data:text/javascript,${encodeURIComponent(`
  export const entries = new Map();
  export const heldWrite = Promise.withResolvers();
  export default {
    getAllKeys: async () => [...entries.keys()],
    getItem: async (key) => entries.get(key) ?? null,
    setItem: async (key, value) => {
      await heldWrite.promise;
      entries.set(key, value);
    },
    multiRemove: async (keys) => { for (const key of keys) entries.delete(key); },
    removeItem: async (key) => { entries.delete(key); },
  };
`)}`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@react-native-async-storage/async-storage') return nextResolve(storageStub, context);
    if (specifier.startsWith('@/')) return nextResolve(new URL(`${specifier.slice(2)}.ts`, root).href, context);
    return nextResolve(specifier, context);
  },
});

test('ratings stay scoped to the incoming account and pending writes are cleared at logout', async () => {
  const { entries, heldWrite } = await import(storageStub);
  const { runSessionSignOutHandlers, runSessionUserChangeHandlers } = await import('../services/sessionLifecycle.ts');
  const {
    getPersonalRatingCacheVersion,
    getPersonalRatingStorageKey,
    writeCachedPersonalRating,
  } = await import('../services/personalRatingCache.ts');

  const previous = getPersonalRatingStorageKey('user-a', 'title');
  const current = getPersonalRatingStorageKey('user-b', 'title');
  const guest = getPersonalRatingStorageKey(null, 'title');
  for (const key of [previous, current, guest]) entries.set(key, '3');

  await runSessionUserChangeHandlers('user-b');
  assert.deepEqual([...entries.keys()], [current, guest]);

  const version = getPersonalRatingCacheVersion();
  const write = writeCachedPersonalRating(current, 4, version);
  const signOut = runSessionSignOutHandlers();
  assert.equal(await writeCachedPersonalRating(previous, 5, version), false);
  heldWrite.resolve();
  await Promise.all([write, signOut]);
  assert.equal(entries.size, 0);
});
