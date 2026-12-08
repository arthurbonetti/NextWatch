import assert from 'node:assert/strict';
import test from 'node:test';

import type { DrawAction, DrawHistoryEntry } from '../types/drawHistory.ts';
import { act, hookHarness, memoryStorage, registerHookMocks, waitFor } from './helpers/hookHarness.mts';
import { mediaFixture } from './helpers/mediaFixture.mts';

const storage = memoryStorage();
const auth = { user: { id: 'alice' }, token: 'token' as string | null };
const remote: DrawHistoryEntry[] = [];
const pendingKey = '@nextwatch/draw-history-pending:alice';
const pendingActionsKey = '@nextwatch/draw-history-pending-actions:alice';
let insertBehavior: 'mock-first-retry' | 'lose-ack' | 'drop' | 'ok' = 'mock-first-retry';
let updateBehavior: 'ok' | 'retry' | 'drop' = 'ok';
let remoteSequence = 0;
const insertResult = Promise.withResolvers<'retry'>();
const clearResult = Promise.withResolvers<boolean>();
const insertCalls: [string, DrawHistoryEntry][] = [];
const actionCalls: [string, string, DrawAction, string | undefined][] = [];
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
      if (insertBehavior === 'mock-first-retry' && insertCalls.length === 1) {
        return { status: await insertResult.promise };
      }
      if (insertBehavior === 'drop') {
        return { status: 'drop', errorMessage: 'Violação de constraint check' };
      }
      const existing = entry.clientEventId
        ? remote.find((row) => row.clientEventId === entry.clientEventId)
        : undefined;
      const saved = existing ?? { ...entry, id: `remote-${++remoteSequence}` };
      if (!existing) {
        remote.unshift(saved);
      }
      if (insertBehavior === 'lose-ack') {
        insertBehavior = 'ok';
        return { status: 'retry' };
      }
      return { status: 'ok', saved };
    },
    updateDrawHistoryAction: async (
      id: string,
      entryId: string,
      action: DrawAction,
      options?: { clientEventId?: string },
    ) => {
      actionCalls.push([id, entryId, action, options?.clientEventId]);
      if (updateBehavior === 'retry') return 'retry';
      if (updateBehavior === 'drop') return 'drop';
      const target = remote.find(
        (entry) =>
          entry.id === entryId ||
          (options?.clientEventId !== undefined && entry.clientEventId === options.clientEventId),
      );
      if (!target) return 'retry';
      target.acao = action;
      return 'ok';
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

function resetState(offline = false) {
  auth.token = offline ? null : 'token';
  insertBehavior = 'ok';
  updateBehavior = 'ok';
  remoteSequence = 0;
  remote.length = 0;
  insertCalls.length = 0;
  actionCalls.length = 0;
  clearCalls.length = 0;
  storage.entries.clear();
}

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
  assert.deepEqual(actionCalls, [['alice', 'remote-1', 'assistiu', entry.clientEventId]]);
});

test('limpeza otimista restaura histórico e pendências se recusada e esvazia ambos se confirmada', async (t) => {
  resetState(false);
  insertBehavior = 'ok';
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

test('perda de confirmação no insert mantém clientEventId estável e reenvio idempotente não duplica', async (t) => {
  resetState(false);
  insertBehavior = 'lose-ack';
  const hook = await hookHarness(t).mount(useDrawHistory);
  await waitFor(() => assert.equal(hook.current.storageReady, true));

  let id: string | null = null;
  await act(async () => {
    id = await hook.current.recordDrawAction(title, 'sem ação');
  });
  assert.match(id!, /^local-/);
  await waitFor(() => assert.ok(hook.current.history[0]?.clientEventId));

  await act(() => hook.current.refreshDrawHistory());
  await waitFor(() => assert.equal(hook.current.history[0]?.id, 'remote-1'));

  assert.equal(insertCalls.length, 2);
  assert.equal(insertCalls[0][1].clientEventId, insertCalls[1][1].clientEventId);
  assert.equal(hook.current.history.length, 1);
});

test('falha definitiva no insert expõe syncError, remove otimista e limpa pendências', async (t) => {
  resetState(false);
  insertBehavior = 'drop';
  const hook = await hookHarness(t).mount(useDrawHistory);
  await waitFor(() => assert.equal(hook.current.storageReady, true));

  let id: string | null = null;
  await act(async () => {
    id = await hook.current.recordDrawAction(title, 'sem ação');
  });
  assert.equal(id, null);
  assert.equal(hook.current.history.length, 0);
  assert.ok(hook.current.syncError);
  assert.equal(storage.entries.get(pendingKey) ?? '[]', '[]');

  insertBehavior = 'ok';
  await act(async () => {
    id = await hook.current.recordDrawAction(title, 'salvou');
  });
  assert.equal(id, 'remote-1');
  assert.equal(hook.current.syncError, null);
});

test('falha de rede no update persiste na fila pendente, sobrevive ao refresh e sincroniza ao recuperar', async (t) => {
  resetState(false);
  const hook = await hookHarness(t).mount(useDrawHistory);
  await waitFor(() => assert.equal(hook.current.storageReady, true));

  let id: string | null = null;
  await act(async () => {
    id = await hook.current.recordDrawAction(title, 'assistiu');
  });
  assert.equal(id, 'remote-1');

  updateBehavior = 'retry';
  await act(() => hook.current.updateDrawAction(id!, 'sem ação'));
  assert.equal(hook.current.history[0]?.acao, 'sem ação');

  const storedActions = JSON.parse(storage.entries.get(pendingActionsKey) ?? '{}');
  assert.equal(Object.keys(storedActions).length, 1);

  await act(() => hook.current.refreshDrawHistory());
  assert.equal(hook.current.history[0]?.acao, 'sem ação');

  updateBehavior = 'ok';
  await act(() => hook.current.refreshDrawHistory());
  await waitFor(() => assert.equal(remote[0]?.acao, 'sem ação'));
  assert.equal(hook.current.history[0]?.acao, 'sem ação');
  assert.deepEqual(JSON.parse(storage.entries.get(pendingActionsKey) ?? '{}'), {});
});

test('updateDrawAction usando ID local após sincronização atualiza via chave estável', async (t) => {
  resetState(true);
  const hook = await hookHarness(t).mount(useDrawHistory);
  await waitFor(() => assert.equal(hook.current.storageReady, true));

  let localId: string | null = null;
  await act(async () => {
    localId = await hook.current.recordDrawAction(title, 'assistiu');
  });
  assert.match(localId!, /^local-/);

  auth.token = 'token';
  await hook.render();
  await act(() => hook.current.refreshDrawHistory());
  await waitFor(() => assert.equal(hook.current.history[0]?.id, 'remote-1'));

  await act(() => hook.current.updateDrawAction(localId!, 'sem ação'));
  await waitFor(() => assert.equal(hook.current.history[0]?.acao, 'sem ação'));
  assert.equal(remote[0]?.acao, 'sem ação');
  assert.equal(actionCalls.length, 1);
});
