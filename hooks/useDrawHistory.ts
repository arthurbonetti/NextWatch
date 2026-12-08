import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';

import { sanitizeHexColor, sanitizeTmdbPath } from '@/constants/catalog';
import { useAuth } from '@/contexts/AuthContext';
import {
  createOperationSequencer,
  createPendingListStore,
  createPendingOpsMapStore,
  createVersionedStorage,
} from '@/services/offlineStore';
import { queryKeys } from '@/services/queryKeys';
import {
  clearDrawHistory as clearRemoteDrawHistory,
  fetchDrawHistory,
  insertDrawHistoryEntry,
  MAX_HISTORY_ENTRIES,
  updateDrawHistoryAction,
} from '@/services/repositories/drawHistoryRepo';
import { hasSupabaseConfig } from '@/services/supabase';
import type { RefreshOptions } from '@/types/common';
import {
  type DrawAction,
  type DrawHistoryEntry,
  isDrawAction,
  isDrawHistoryEntry,
} from '@/types/drawHistory';
import type { MediaTitle } from '@/types/media';

export type { DrawAction, DrawHistoryEntry } from '@/types/drawHistory';

const BASE_STORAGE_KEY = '@nextwatch/draw-history';
const PENDING_STORAGE_PREFIX = '@nextwatch/draw-history-pending';
const PENDING_ACTIONS_STORAGE_PREFIX = '@nextwatch/draw-history-pending-actions';
const EMPTY_HISTORY: DrawHistoryEntry[] = [];

type PendingInsert = {
  localId: string;
  entry: DrawHistoryEntry;
};

type PendingActionUpdate = {
  entryId: string;
  clientEventId?: string;
  acao: DrawAction;
};

function isPendingInsert(value: unknown): value is PendingInsert {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    typeof (value as PendingInsert).localId === 'string' &&
    isDrawHistoryEntry((value as PendingInsert).entry)
  );
}

function parsePendingActionUpdate(value: unknown): PendingActionUpdate | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<PendingActionUpdate>;
  if (typeof candidate.entryId !== 'string' || !candidate.entryId) return null;
  if (!isDrawAction(candidate.acao)) return null;
  if (
    candidate.clientEventId !== undefined &&
    (typeof candidate.clientEventId !== 'string' || !candidate.clientEventId.trim())
  ) {
    return null;
  }
  return {
    entryId: candidate.entryId,
    ...(candidate.clientEventId ? { clientEventId: candidate.clientEventId } : {}),
    acao: candidate.acao,
  };
}

function parseHistoryData(data: unknown): DrawHistoryEntry[] {
  if (!Array.isArray(data)) return [];
  return data.filter(isDrawHistoryEntry).slice(0, MAX_HISTORY_ENTRIES);
}

const drawHistoryStorage = createVersionedStorage<DrawHistoryEntry[]>({
  version: 1,
  fallback: EMPTY_HISTORY,
  parse: parseHistoryData,
});

const drawHistoryPendingStore = createPendingListStore<PendingInsert>({
  isItem: isPendingInsert,
});

const drawHistoryPendingActionsStore = createPendingOpsMapStore<PendingActionUpdate>({
  parseOp: parsePendingActionUpdate,
});

const actionSequencer = createOperationSequencer();

function generateClientEventId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function matchesEntryKey(entry: DrawHistoryEntry, targetKey: string): boolean {
  if (entry.id === targetKey) return true;
  if (entry.clientEventId && entry.clientEventId === targetKey) return true;
  if (entry.clientEventId && `local-${entry.clientEventId}` === targetKey) return true;
  return false;
}

function resolveStableKey(entry: Pick<DrawHistoryEntry, 'id' | 'clientEventId'>): string {
  return entry.clientEventId ?? entry.id;
}

function deriveClientEventIdFromKey(key: string): string | undefined {
  if (key.startsWith('local-')) {
    const stripped = key.slice('local-'.length).trim();
    return stripped || undefined;
  }
  return undefined;
}

function findPendingActionForEntry(
  pendingActions: Record<string, PendingActionUpdate>,
  entry: Pick<DrawHistoryEntry, 'id' | 'clientEventId'>,
): PendingActionUpdate | undefined {
  if (entry.clientEventId && Object.hasOwn(pendingActions, entry.clientEventId)) {
    return pendingActions[entry.clientEventId];
  }
  if (Object.hasOwn(pendingActions, entry.id)) {
    return pendingActions[entry.id];
  }
  if (entry.clientEventId) {
    const localKey = `local-${entry.clientEventId}`;
    if (Object.hasOwn(pendingActions, localKey)) {
      return pendingActions[localKey];
    }
  }
  return undefined;
}

function applyPendingActionsOverlay(
  items: readonly DrawHistoryEntry[],
  pendingActions: Record<string, PendingActionUpdate>,
): DrawHistoryEntry[] {
  if (Object.keys(pendingActions).length === 0) return [...items];
  return items.map((entry) => {
    const pending = findPendingActionForEntry(pendingActions, entry);
    return pending ? { ...entry, acao: pending.acao } : entry;
  });
}

export function useDrawHistory() {
  const { user, token } = useAuth();
  const userId = user?.id ?? null;
  const hasToken = Boolean(token);
  const storageKey = userId ? `${BASE_STORAGE_KEY}:${userId}` : null;
  const pendingKey = userId ? `${PENDING_STORAGE_PREFIX}:${userId}` : null;
  const pendingActionsKey = userId ? `${PENDING_ACTIONS_STORAGE_PREFIX}:${userId}` : null;

  const queryClient = useQueryClient();
  const queryKey = useMemo(() => queryKeys.drawHistory(userId), [userId]);
  const [syncErrorState, setSyncErrorState] = useState<{ userId: string | null; message: string | null }>({
    userId: null,
    message: null,
  });
  const syncError = syncErrorState.userId === userId ? syncErrorState.message : null;

  const reportSyncError = useCallback(
    (message: string) => {
      console.warn('[drawHistory]', message);
      setSyncErrorState({ userId, message });
    },
    [userId],
  );

  const clearSyncError = useCallback(() => {
    setSyncErrorState({ userId, message: null });
  }, [userId]);

  const { data, isLoading } = useQuery<DrawHistoryEntry[]>({
    queryKey,
    enabled: Boolean(userId),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      if (!userId || !storageKey || !pendingKey || !pendingActionsKey) return EMPTY_HISTORY;

      const [localCached, pendingList, pendingActions] = await Promise.all([
        drawHistoryStorage.read(storageKey),
        drawHistoryPendingStore.read(pendingKey),
        drawHistoryPendingActionsStore.read(pendingActionsKey).catch(() => ({} as Record<string, PendingActionUpdate>)),
      ]);

      const pendingEntries = pendingList.map((item) => item.entry);
      const baseInitialItems = [
        ...pendingEntries,
        ...localCached.filter(
          (item) => !pendingEntries.some((pending) => matchesEntryKey(pending, item.id)),
        ),
      ].slice(0, MAX_HISTORY_ENTRIES);
      const initialItems = applyPendingActionsOverlay(baseInitialItems, pendingActions);

      if (!hasToken || !hasSupabaseConfig()) {
        return initialItems;
      }

      let droppedDuringSync = false;

      if (pendingList.length > 0) {
        const { stoppedOnRetry, aborted } = await drawHistoryPendingStore.flush({
          pendingKey,
          signal,
          getId: (item) => item.localId,
          execute: async (pendingItem) => {
            const latestLocal = localCached.find(
              (item) => item.id === pendingItem.localId || matchesEntryKey(item, pendingItem.localId),
            );
            const baseEntry = latestLocal ?? pendingItem.entry;
            const latestAction = findPendingActionForEntry(pendingActions, baseEntry);
            const entryToInsert: DrawHistoryEntry = latestAction
              ? { ...baseEntry, acao: latestAction.acao }
              : baseEntry;
            const stableKey = resolveStableKey(entryToInsert);
            const seqKey = `${userId}:${stableKey}`;
            const seqBefore = actionSequencer.current(seqKey);

            const result = await insertDrawHistoryEntry(userId, entryToInsert);
            if (result.status === 'ok') {
              if (result.saved.acao === entryToInsert.acao) {
                if (actionSequencer.isCurrent(seqKey, seqBefore)) {
                  await drawHistoryPendingActionsStore.remove(pendingActionsKey, stableKey);
                }
              } else {
                await drawHistoryPendingActionsStore.set(pendingActionsKey, stableKey, {
                  entryId: result.saved.id,
                  clientEventId: result.saved.clientEventId ?? entryToInsert.clientEventId,
                  acao: entryToInsert.acao,
                });
              }
              return 'ok';
            }
            if (result.status === 'drop') {
              droppedDuringSync = true;
              reportSyncError('Alguns sorteios pendentes foram rejeitados pelo servidor.');
              await drawHistoryPendingActionsStore.remove(pendingActionsKey, stableKey).catch(() => {});
              return 'drop';
            }
            return 'retry';
          },
        });
        if (aborted || stoppedOnRetry) return initialItems;
      }

      const actionsFlush = await drawHistoryPendingActionsStore.flush({
        pendingKey: pendingActionsKey,
        scopePrefix: userId,
        sequencer: actionSequencer,
        signal,
        execute: async (_key, op) => {
          const outcome = await updateDrawHistoryAction(userId, op.entryId, op.acao, {
            clientEventId: op.clientEventId,
          });
          if (outcome === 'drop') {
            droppedDuringSync = true;
            reportSyncError('Não foi possível sincronizar uma atualização de ação do histórico.');
          }
          return outcome;
        },
      });
      if (actionsFlush.aborted || actionsFlush.stoppedOnRetry) return initialItems;

      const remoteItems = await fetchDrawHistory(userId);
      if (signal.aborted || remoteItems === null) return initialItems;

      const [remainingPending, remainingPendingActions] = await Promise.all([
        drawHistoryPendingStore.read(pendingKey),
        drawHistoryPendingActionsStore.read(pendingActionsKey).catch(() => ({} as Record<string, PendingActionUpdate>)),
      ]);
      const unsyncedLocal = remainingPending.map((item) => item.entry);
      const mergedBase = [
        ...unsyncedLocal,
        ...remoteItems.filter(
          (item) =>
            !unsyncedLocal.some(
              (u) =>
                u.id === item.id ||
                (Boolean(u.clientEventId) && u.clientEventId === item.clientEventId),
            ),
        ),
      ].slice(0, MAX_HISTORY_ENTRIES);
      const merged = applyPendingActionsOverlay(mergedBase, remainingPendingActions);

      void drawHistoryStorage.write(storageKey, merged);
      if (!droppedDuringSync) {
        clearSyncError();
      }
      return merged;
    },
  });

  const { mutateAsync: recordMutateAsync } = useMutation<
    string,
    Error,
    DrawHistoryEntry,
    { previous: DrawHistoryEntry[] | undefined }
  >({
    mutationFn: async (newEntry) => {
      if (!userId || !storageKey || !pendingKey || !pendingActionsKey) {
        throw new Error('Sessão indisponível para registrar sorteio.');
      }

      if (!hasToken || !hasSupabaseConfig()) {
        await drawHistoryPendingStore.prepend(
          pendingKey,
          { localId: newEntry.id, entry: newEntry },
          (item) => item.localId,
        );
        return newEntry.id;
      }

      const result = await insertDrawHistoryEntry(userId, newEntry);
      if (result.status === 'ok') {
        const current = queryClient.getQueryData<DrawHistoryEntry[]>(queryKey) ?? [];
        const matchedLocal = current.find((item) => matchesEntryKey(item, newEntry.id));
        const pendingActions = await drawHistoryPendingActionsStore
          .read(pendingActionsKey)
          .catch(() => ({} as Record<string, PendingActionUpdate>));
        const pendingOp = findPendingActionForEntry(pendingActions, result.saved);
        const resolvedAction = pendingOp?.acao ?? matchedLocal?.acao ?? newEntry.acao;

        const updated = current.map((item) =>
          matchesEntryKey(item, newEntry.id)
            ? { ...result.saved, acao: resolvedAction }
            : item,
        );
        queryClient.setQueryData<DrawHistoryEntry[]>(queryKey, updated);
        void drawHistoryStorage.write(storageKey, updated);

        const stableKey = resolveStableKey(result.saved);
        const seqKey = `${userId}:${stableKey}`;

        if (resolvedAction !== result.saved.acao) {
          const seq = actionSequencer.next(seqKey);
          const clientEventId = result.saved.clientEventId ?? newEntry.clientEventId;
          await drawHistoryPendingActionsStore.set(pendingActionsKey, stableKey, {
            entryId: result.saved.id,
            clientEventId,
            acao: resolvedAction,
          });
          const updateOutcome = await updateDrawHistoryAction(userId, result.saved.id, resolvedAction, {
            clientEventId,
          });
          if (updateOutcome === 'ok') {
            if (actionSequencer.isCurrent(seqKey, seq)) {
              await drawHistoryPendingActionsStore.remove(pendingActionsKey, stableKey);
            }
          } else if (updateOutcome === 'drop') {
            if (actionSequencer.isCurrent(seqKey, seq)) {
              await drawHistoryPendingActionsStore.remove(pendingActionsKey, stableKey);
            }
            reportSyncError('Não foi possível atualizar a ação do sorteio.');
          }
        }
        clearSyncError();
        return result.saved.id;
      }

      if (result.status === 'retry') {
        const current = queryClient.getQueryData<DrawHistoryEntry[]>(queryKey) ?? [];
        const latestLocal = current.find((item) => matchesEntryKey(item, newEntry.id)) ?? newEntry;
        await drawHistoryPendingStore.prepend(
          pendingKey,
          { localId: newEntry.id, entry: latestLocal },
          (item) => item.localId,
        );
        return newEntry.id;
      }

      const stableKey = resolveStableKey(newEntry);
      await drawHistoryPendingStore.update(pendingKey, (items) =>
        items.filter((item) => item.localId !== newEntry.id),
      ).catch(() => {});
      await drawHistoryPendingActionsStore.remove(pendingActionsKey, stableKey).catch(() => {});
      reportSyncError('Não foi possível sincronizar o sorteio no histórico.');
      throw new Error(result.errorMessage || 'Não foi possível registrar o sorteio.');
    },
    onMutate: async (newEntry) => {
      if (!userId || !storageKey) return { previous: undefined };
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<DrawHistoryEntry[]>(queryKey);
      const next = [newEntry, ...(previous ?? [])].slice(0, MAX_HISTORY_ENTRIES);
      queryClient.setQueryData<DrawHistoryEntry[]>(queryKey, next);
      void drawHistoryStorage.write(storageKey, next);
      return { previous };
    },
    onError: (_error, newEntry) => {
      if (storageKey) {
        const next = queryClient.setQueryData<DrawHistoryEntry[]>(queryKey, (current) =>
          current?.filter((entry) => !matchesEntryKey(entry, newEntry.id)),
        );
        if (next) void drawHistoryStorage.write(storageKey, next);
      }
    },
  });

  const { mutateAsync: updateMutateAsync } = useMutation<
    'ok' | 'retry' | 'drop',
    Error,
    { entryId: string; acao: DrawAction },
    {
      previous: DrawHistoryEntry[] | undefined;
      stableKey: string;
      seq: number;
      resolvedEntryId: string;
      clientEventId?: string;
    }
  >({
    mutationFn: async ({ entryId, acao }) => {
      if (!userId || !storageKey || !pendingKey || !pendingActionsKey) {
        return 'ok';
      }

      const current = queryClient.getQueryData<DrawHistoryEntry[]>(queryKey) ?? [];
      const matched = current.find((item) => matchesEntryKey(item, entryId));
      const resolvedEntryId = matched?.id ?? entryId;
      const clientEventId = matched?.clientEventId ?? deriveClientEventIdFromKey(entryId);

      const pendingInserts = await drawHistoryPendingStore.read(pendingKey).catch(() => []);
      const stillPendingInsert = pendingInserts.some(
        (item) =>
          item.localId === entryId ||
          item.localId === resolvedEntryId ||
          matchesEntryKey(item.entry, entryId),
      );

      if (stillPendingInsert || !hasToken || !hasSupabaseConfig()) {
        return 'retry';
      }

      return updateDrawHistoryAction(userId, resolvedEntryId, acao, {
        clientEventId,
      });
    },
    onMutate: async ({ entryId, acao }) => {
      const fallbackClientEventId = deriveClientEventIdFromKey(entryId);
      const fallbackStableKey = fallbackClientEventId ?? entryId;
      if (!userId || !storageKey || !pendingKey || !pendingActionsKey) {
        return {
          previous: undefined,
          stableKey: fallbackStableKey,
          seq: 0,
          resolvedEntryId: entryId,
          clientEventId: fallbackClientEventId,
        };
      }

      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<DrawHistoryEntry[]>(queryKey);
      const matched = (previous ?? []).find((item) => matchesEntryKey(item, entryId));
      const resolvedEntryId = matched?.id ?? entryId;
      const clientEventId = matched?.clientEventId ?? fallbackClientEventId;
      const stableKey = clientEventId ?? resolvedEntryId;
      const seqKey = `${userId}:${stableKey}`;
      const seq = actionSequencer.next(seqKey);

      const next = (previous ?? []).map((item) =>
        matchesEntryKey(item, entryId) ? { ...item, acao } : item,
      );

      await drawHistoryPendingStore.update(pendingKey, (pendingList) =>
        pendingList.map((p) =>
          p.localId === entryId || matchesEntryKey(p.entry, entryId)
            ? { ...p, entry: { ...p.entry, acao } }
            : p,
        ),
      );

      await drawHistoryPendingActionsStore.set(pendingActionsKey, stableKey, {
        entryId: resolvedEntryId,
        ...(clientEventId ? { clientEventId } : {}),
        acao,
      });

      queryClient.setQueryData<DrawHistoryEntry[]>(queryKey, next);
      void drawHistoryStorage.write(storageKey, next);

      return {
        previous,
        stableKey,
        seq,
        resolvedEntryId,
        clientEventId,
      };
    },
    onSuccess: async (outcome, _vars, onMutateResult) => {
      if (!userId || !storageKey || !pendingActionsKey || !onMutateResult) return;
      const seqKey = `${userId}:${onMutateResult.stableKey}`;

      if (outcome === 'ok') {
        if (actionSequencer.isCurrent(seqKey, onMutateResult.seq)) {
          await drawHistoryPendingActionsStore.remove(pendingActionsKey, onMutateResult.stableKey);
        }
        clearSyncError();
        return;
      }

      if (outcome === 'retry') {
        return;
      }

      if (actionSequencer.isCurrent(seqKey, onMutateResult.seq)) {
        await drawHistoryPendingActionsStore.remove(pendingActionsKey, onMutateResult.stableKey);
      }
      reportSyncError('Não foi possível atualizar a ação do sorteio.');
      if (onMutateResult.previous !== undefined) {
        queryClient.setQueryData<DrawHistoryEntry[]>(queryKey, onMutateResult.previous);
        void drawHistoryStorage.write(storageKey, onMutateResult.previous);
      }
    },
  });

  const { mutateAsync: clearMutateAsync } = useMutation<
    void,
    Error,
    void,
    {
      previous: DrawHistoryEntry[] | undefined;
      previousPending: PendingInsert[];
      previousPendingActions: Record<string, PendingActionUpdate>;
    }
  >({
    mutationFn: async () => {
      if (!userId || !hasToken || !hasSupabaseConfig()) return;
      const ok = await clearRemoteDrawHistory(userId);
      if (!ok) {
        throw new Error('Não foi possível limpar o histórico de sorteios.');
      }
    },
    onMutate: async () => {
      if (!userId || !storageKey || !pendingKey || !pendingActionsKey) {
        return { previous: undefined, previousPending: [], previousPendingActions: {} };
      }
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<DrawHistoryEntry[]>(queryKey);
      let previousPending: PendingInsert[] = [];
      await drawHistoryPendingStore.update(pendingKey, (items) => {
        previousPending = items;
        return [];
      });
      const previousPendingActions = await drawHistoryPendingActionsStore
        .read(pendingActionsKey)
        .catch(() => ({} as Record<string, PendingActionUpdate>));
      await drawHistoryPendingActionsStore.replace(pendingActionsKey, {}).catch(() => {});

      queryClient.setQueryData<DrawHistoryEntry[]>(queryKey, []);
      void drawHistoryStorage.write(storageKey, []);
      return { previous, previousPending, previousPendingActions };
    },
    onError: async (_error, _vars, context) => {
      if (storageKey && context?.previous !== undefined) {
        queryClient.setQueryData<DrawHistoryEntry[]>(queryKey, context.previous);
        void drawHistoryStorage.write(storageKey, context.previous);
      }
      if (pendingKey && context?.previousPending) {
        const previousPending = context.previousPending;
        await drawHistoryPendingStore.update(pendingKey, (current) => {
          const currentIds = new Set(current.map((item) => item.localId));
          return [...current, ...previousPending.filter((item) => !currentIds.has(item.localId))];
        }).catch(() => {});
      }
      if (pendingActionsKey && context?.previousPendingActions) {
        const currentActions = await drawHistoryPendingActionsStore
          .read(pendingActionsKey)
          .catch(() => ({} as Record<string, PendingActionUpdate>));
        await drawHistoryPendingActionsStore
          .replace(pendingActionsKey, { ...context.previousPendingActions, ...currentActions })
          .catch(() => {});
      }
      reportSyncError('Não foi possível apagar o histórico de sorteios.');
    },
    onSettled: (_data, error) => {
      if (!error && userId && hasToken) {
        clearSyncError();
        void queryClient.invalidateQueries({ queryKey });
      }
    },
  });

  const recordDrawAction = useCallback(
    async (title: MediaTitle, acao: DrawAction): Promise<string | null> => {
      if (!userId) return null;
      const clientEventId = generateClientEventId();
      const newEntry: DrawHistoryEntry = {
        id: `local-${clientEventId}`,
        clientEventId,
        tmdbId: title.id,
        sorteadoEm: new Date().toISOString(),
        acao,
        title: title.title,
        kind: title.kind,
        tmdbPosterPath: sanitizeTmdbPath(title.tmdbPosterPath),
        color: sanitizeHexColor(title.color),
      };
      try {
        return await recordMutateAsync(newEntry);
      } catch {
        return null;
      }
    },
    [recordMutateAsync, userId],
  );

  const updateDrawAction = useCallback(
    async (entryId: string, acao: DrawAction): Promise<void> => {
      if (!userId) return;
      try {
        await updateMutateAsync({ entryId, acao });
      } catch {
        // Erros definitivos e rollback são tratados em updateMutateAsync
      }
    },
    [updateMutateAsync, userId],
  );

  const clearDrawHistory = useCallback(async (): Promise<void> => {
    if (!userId) return;
    try {
      await clearMutateAsync();
    } catch {
      // Rollback já executado em onError
    }
  }, [clearMutateAsync, userId]);

  const refreshDrawHistory = useCallback(
    async (options?: RefreshOptions) => {
      if (!userId || !pendingKey || !pendingActionsKey) return;
      if (options?.minIntervalMs !== undefined) {
        const state = queryClient.getQueryState(queryKey);
        const lastUpdated = state?.dataUpdatedAt ?? 0;
        if (Date.now() - lastUpdated < options.minIntervalMs) {
          const [pending, pendingActions] = await Promise.all([
            drawHistoryPendingStore.read(pendingKey).catch(() => null),
            drawHistoryPendingActionsStore.read(pendingActionsKey).catch(() => null),
          ]);
          const hasPendingActions = pendingActions !== null && Object.keys(pendingActions).length > 0;
          if (pending?.length === 0 && !hasPendingActions) {
            return;
          }
        }
      }
      await queryClient.invalidateQueries({ queryKey });
    },
    [pendingActionsKey, pendingKey, queryClient, queryKey, userId],
  );

  return {
    history: userId ? (data ?? EMPTY_HISTORY) : EMPTY_HISTORY,
    storageReady: !userId || !isLoading,
    syncError,
    clearSyncError,
    recordDrawAction,
    updateDrawAction,
    clearDrawHistory,
    refreshDrawHistory,
  };
}
