import assert from 'node:assert/strict';
import test from 'node:test';

import { onlineManager } from '@tanstack/react-query';

import type { MediaTitle } from '../types/media.ts';
import { act, hookHarness, memoryStorage, registerHookMocks, waitFor } from './helpers/hookHarness.mts';
import { mediaFixture } from './helpers/mediaFixture.mts';

const storage = memoryStorage();
const removed = mediaFixture('movie:1');
const added = mediaFixture('movie:2');
const remoteOnly = mediaFixture('movie:3');
const userId = 'alice';
const pendingKey = '@nextwatch/my-list-pending:alice';
const remote = new Map([[removed.id, removed], [remoteOnly.id, remoteOnly]]);
const calls: string[] = [];
const firstWrite = Promise.withResolvers<void>();

registerHookMocks({
  'react-native': { Platform: { OS: 'android' }, Alert: { alert() {} } },
  '@react-native-async-storage/async-storage': { default: storage },
  '@/contexts/AuthContext': { useAuth: () => ({ user: { id: userId }, token: 'token' }) },
  '@/services/supabase': { hasSupabaseConfig: () => true },
  '@/services/tmdb/index': { getCachedTitleDuration: (title: MediaTitle) => title.duration },
  '@/services/repositories/myListRepo': {
    upsertMyListTitle: async (id: string, title: MediaTitle) => {
      calls.push(`upsert:${id}:${title.id}`);
      await firstWrite.promise;
      remote.set(title.id, title);
      return 'ok';
    },
    deleteMyListTitle: async (id: string, titleId: string) => {
      calls.push(`delete:${id}:${titleId}`);
      remote.delete(titleId);
      return 'ok';
    },
    fetchMyList: async (id: string) => {
      calls.push(`fetch:${id}`);
      return { items: [...remote.values()], complete: true };
    },
    upsertMyListBatch: async () => { assert.fail('A lista já havia sido sincronizada'); },
  },
});

const { useMyList } = await import('../hooks/useMyList.ts');

test('Minha Lista aplica as mutações offline e drena a fila ao reconectar com cache recente', async (t) => {
  const harness = hookHarness(t);
  const previousOnline = onlineManager.isOnline();
  onlineManager.setOnline(false);
  t.after(() => onlineManager.setOnline(previousOnline));
  await storage.setItem('@nextwatch/my-list:alice', JSON.stringify({ __v: 1, data: [removed] }));
  await storage.setItem('@nextwatch/my-list-synced:alice', '1');

  const hook = await harness.mount(useMyList);
  await waitFor(() => assert.deepEqual(hook.current.savedTitles, [removed]));
  await act(async () => {
    assert.equal(await hook.current.toggleSavedTitle(added), 'offline');
  });
  await waitFor(() => assert.deepEqual(hook.current.savedTitles, [added, removed]));
  await act(async () => {
    assert.equal(await hook.current.removeFromMyList(removed.id), 'offline');
  });
  await waitFor(() => assert.deepEqual(hook.current.savedTitles, [added]));
  assert.deepEqual(JSON.parse((await storage.getItem(pendingKey))!), {
    [added.id]: { type: 'upsert', title: added },
    [removed.id]: { type: 'delete' },
  });
  assert.deepEqual(calls, []);

  // Reload from the persisted queue with an empty in-memory query cache.
  await hook.remount();
  await waitFor(() => assert.deepEqual(hook.current.savedTitles, [added]));
  await act(() => onlineManager.setOnline(true));
  await waitFor(() => assert.deepEqual(calls, [`upsert:${userId}:${added.id}`]));
  assert.deepEqual(hook.current.savedTitles, [added]);
  await act(() => firstWrite.resolve());
  await waitFor(() => assert.deepEqual(hook.current.savedTitles, [remoteOnly, added]));
  assert.deepEqual(calls, [`upsert:${userId}:${added.id}`, `delete:${userId}:${removed.id}`, `fetch:${userId}`]);
  assert.deepEqual(JSON.parse((await storage.getItem(pendingKey))!), {});
});
