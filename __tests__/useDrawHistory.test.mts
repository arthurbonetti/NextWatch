import assert from 'node:assert/strict';
import test from 'node:test';

import type { DrawAction, DrawHistoryEntry } from '../types/drawHistory.ts';
import { act, hookHarness, memoryStorage, registerHookMocks, waitFor } from './helpers/hookHarness.mts';
import { mediaFixture } from './helpers/mediaFixture.mts';

const storage = memoryStorage();
const auth = { user: { id: 'alice' }, token: 'token' as string | null };
const remote: DrawHistoryEntry[] = [];
const pendingKey = '@nextwatch/draw-history-pending:alice';
const insertResult = Promise.withResolvers<'retry'>();
const clearResult = Promise.withResolvers<boolean>();
const insertCalls: [string, DrawHistoryEntry][] = [];
const actionCalls: [string, string, DrawAction][] = [];
const clearCalls: string[] = [];
registerHookMocks({
  '@react-native-async-storage/async-storage': { default: storage },
  '@/contexts/AuthContext': { useAuth: () => auth },
  '@/services/supabase': { hasSupabaseConfig: () => true },
  '@/services/repositories/drawHistoryRepo': {
    MAX_HISTORY_ENTRIES: 100,
    fetchDrawHistory: async () => [...remote],
    insertDrawHistoryEntry: async (id: string, entry: DrawHistoryEntry) => {
      insertCalls.push([id, entry]);
      if (insertCalls.length === 1) return { status: await insertResult.promise };
      const saved = { ...entry, id: 'remote-1' };
      remote.unshift(saved);
      return { status: 'ok', saved };
    },
    updateDrawHistoryAction: async (id: string, entryId: string, action: DrawAction) => {
      actionCalls.push([id, entryId, action]);
      remote[0] = { ...remote[0], acao: action };
    },
    clearDrawHistory: async (id: string) => {
      clearCalls.push(id);
      if (clearCalls.length === 1) return clearResult.promise;
      remote.length = 0;
      return true;
    },
  },
});
const { useDrawHistory } = await import('../hooks/useDrawHistory.ts');
const title = mediaFixture('movie:1');

test('histórico exibe o sorteio antes da resposta e reenvia PendingInsert com a ação atualizada', async (t) => {
  const hook = await hookHarness(t).mount(useDrawHistory);
  await waitFor(() => assert.equal(hook.current.storageReady, true));
  let insert: ReturnType<typeof hook.current.recordDrawAction>;
  await act(() => { insert = hook.current.recordDrawAction(title, 'sem ação'); });
  await waitFor(() => {
    assert.equal(insertCalls.length, 1);
    assert.equal(hook.current.history.length, 1);
  });
  const [entry] = hook.current.history;
  assert.match(entry.id, /^local-/);
  assert.equal(entry.tmdbId, title.id);
  assert.equal(entry.acao, 'sem ação');
  await act(async () => {
    insertResult.resolve('retry');
    assert.equal(await insert, entry.id);
  });
  assert.deepEqual(JSON.parse((await storage.getItem(pendingKey))!), [{ localId: entry.id, entry }]);

  await act(() => hook.current.updateDrawAction(entry.id, 'salvou'));
  await waitFor(() => assert.equal(hook.current.history[0]?.acao, 'salvou'));
  assert.deepEqual(actionCalls, []);
  assert.deepEqual(JSON.parse((await storage.getItem(pendingKey))!), [
    { localId: entry.id, entry: { ...entry, acao: 'salvou' } },
  ]);
  await act(() => hook.current.refreshDrawHistory());
  await waitFor(() => assert.deepEqual(hook.current.history.map(({ id, acao }) => [id, acao]), [
    ['remote-1', 'salvou'],
  ]));
  assert.deepEqual(insertCalls[1], ['alice', { ...entry, acao: 'salvou' }]);
  assert.deepEqual(JSON.parse((await storage.getItem(pendingKey))!), []);

  await act(() => hook.current.updateDrawAction('remote-1', 'assistiu'));
  await waitFor(() => assert.equal(hook.current.history[0]?.acao, 'assistiu'));
  assert.deepEqual(actionCalls, [['alice', 'remote-1', 'assistiu']]);
});

test('limpeza otimista restaura histórico e pendências se recusada e esvazia ambos se confirmada', async (t) => {
  const hook = await hookHarness(t).mount(useDrawHistory);
  await waitFor(() => assert.equal(hook.current.storageReady, true));
  auth.token = null;
  await hook.render();
  let localId: string | null = null;
  await act(async () => { localId = await hook.current.recordDrawAction(title, 'sorteou outro'); });
  await waitFor(() => assert.equal(hook.current.history[0]?.id, localId));
  assert.match(localId!, /^local-/);
  const previousHistory = hook.current.history;
  const previousPending = await storage.getItem(pendingKey);
  assert.equal(JSON.parse(previousPending!).length, 1);

  auth.token = 'token';
  await hook.render();
  let clear: Promise<void>;
  await act(() => { clear = hook.current.clearDrawHistory(); });
  await waitFor(() => {
    assert.deepEqual(clearCalls, ['alice']);
    assert.deepEqual(hook.current.history, []);
  });
  assert.deepEqual(JSON.parse((await storage.getItem(pendingKey))!), []);
  await act(async () => {
    clearResult.resolve(false);
    await clear;
  });
  await waitFor(() => assert.deepEqual(hook.current.history, previousHistory));
  assert.equal(await storage.getItem(pendingKey), previousPending);
  await act(() => hook.current.clearDrawHistory());
  await waitFor(() => assert.deepEqual(hook.current.history, []));
  assert.deepEqual(clearCalls, ['alice', 'alice']);
  assert.deepEqual(JSON.parse((await storage.getItem(pendingKey))!), []);
  await hook.remount();
  await waitFor(() => assert.equal(hook.current.storageReady, true));
  assert.deepEqual(hook.current.history, []);
});
