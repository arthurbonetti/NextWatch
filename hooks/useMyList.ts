import { onlineManager, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { Alert, Platform } from 'react-native';

import { isMediaTitle } from '@/constants/catalog';
import { useAuth } from '@/contexts/AuthContext';
import {
  createOperationSequencer,
  createPendingOpsMapStore,
  createVersionedStorage,
  readStorageFlag,
  writeStorageFlag,
} from '@/services/offlineStore';
import { queryKeys } from '@/services/queryKeys';
import {
  deleteMyListTitle,
  fetchMyList,
  upsertMyListBatch,
  upsertMyListTitle,
} from '@/services/repositories/myListRepo';
import { hasSupabaseConfig } from '@/services/supabase';
import { getCachedTitleDuration } from '@/services/tmdb/index';
import type { MutationOutcome, RefreshOptions } from '@/types/common';
import type { MediaTitle } from '@/types/media';
import { reconcilePaginatedItems } from '@/utils/paginatedCollection';

const BASE_STORAGE_KEY = '@nextwatch/my-list';
const SYNCED_FLAG_PREFIX = '@nextwatch/my-list-synced';
const PENDING_OPS_PREFIX = '@nextwatch/my-list-pending';
const EMPTY_TITLES: MediaTitle[] = [];
const myListSequencer = createOperationSequencer();

type PendingOp =
  | { type: 'upsert'; title: MediaTitle }
  | { type: 'delete' };

type PendingOpsMap = Record<string, PendingOp>;

function parseStoredTitlesData(data: unknown): MediaTitle[] {
  return Array.isArray(data)
    ? data
        .filter(isMediaTitle)
        .map((item) => (item.catalogSource === 'tmdb' ? { ...item, metacriticScore: null, providerRegion: undefined } : item))
    : [];
}

function parsePendingOp(entry: unknown): PendingOp | null {
  if (!entry || typeof entry !== 'object') return null;
  const candidate = entry as { type?: unknown; title?: unknown };
  if (candidate.type === 'delete') {
    return { type: 'delete' };
  }
  if (candidate.type === 'upsert' && isMediaTitle(candidate.title)) {
    return { type: 'upsert', title: candidate.title };
  }
  return null;
}

const myListStorage = createVersionedStorage<MediaTitle[]>({
  version: 1,
  fallback: EMPTY_TITLES,
  parse: parseStoredTitlesData,
});

const myListPendingStore = createPendingOpsMapStore<PendingOp>({
  parseOp: parsePendingOp,
});

function applyPendingOps(baseItems: MediaTitle[], pendingOps: PendingOpsMap): MediaTitle[] {
  const entries = Object.entries(pendingOps);
  if (entries.length === 0) return baseItems;

  const deletedIds = new Set<string>();
  const upserts = new Map<string, MediaTitle>();
  for (const [id, op] of entries) {
    if (op.type === 'delete') deletedIds.add(id);
    else upserts.set(id, op.title);
  }

  const updatedBase: MediaTitle[] = [];
  const seen = new Set<string>();
  for (const item of baseItems) {
    if (deletedIds.has(item.id) || seen.has(item.id)) continue;
    seen.add(item.id);
    updatedBase.push(upserts.get(item.id) ?? item);
  }

  const newUpserts: MediaTitle[] = [];
  for (const [id, title] of upserts) {
    if (!seen.has(id)) {
      seen.add(id);
      newUpserts.unshift(title);
    }
  }

  return [...newUpserts, ...updatedBase];
}

function applyMyListOp(items: MediaTitle[], titleId: string, op: PendingOp): MediaTitle[] {
  const remaining = items.filter((item) => item.id !== titleId);
  return op.type === 'upsert' ? [op.title, ...remaining] : remaining;
}

function syncMyListOp(userId: string, titleId: string, op: PendingOp) {
  return op.type === 'upsert' ? upsertMyListTitle(userId, op.title) : deleteMyListTitle(userId, titleId);
}

export function useMyList() {
  const { user, token } = useAuth();
  const userId = user?.id ?? null;
  const hasToken = Boolean(token);
  const storageKey = userId ? `${BASE_STORAGE_KEY}:${userId}` : null;
  const syncedKey = userId ? `${SYNCED_FLAG_PREFIX}:${userId}` : null;
  const pendingKey = userId ? `${PENDING_OPS_PREFIX}:${userId}` : null;

  const queryClient = useQueryClient();
  const queryKey = useMemo(() => queryKeys.myList(userId), [userId]);

  const { data, isLoading } = useQuery<MediaTitle[]>({
    queryKey,
    enabled: Boolean(userId),
    networkMode: 'always',
    // Operações pendentes precisam ser enviadas mesmo com cache recente.
    refetchOnReconnect: hasToken ? 'always' : false,
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      if (!userId || !storageKey || !syncedKey || !pendingKey) return EMPTY_TITLES;

      const [cached, syncedFlag, pendingOps] = await Promise.all([
        myListStorage.read(storageKey),
        readStorageFlag(syncedKey),
        myListPendingStore.read(pendingKey),
      ]);

      if (!hasToken || !hasSupabaseConfig() || !onlineManager.isOnline()) {
        return applyPendingOps(cached, pendingOps);
      }

      let localCached = cached;
      // Reenvia mutações locais pendentes antes de consultar a nuvem
      const { remaining: remainingPending, stoppedOnRetry, aborted } =
        await myListPendingStore.flush({
          pendingKey,
          scopePrefix: userId,
          sequencer: myListSequencer,
          signal,
          execute: async (titleId, op) => {
            const outcome = await syncMyListOp(userId, titleId, op);
            if (outcome !== 'ok' || signal.aborted) return outcome;

            const next = applyMyListOp(localCached, titleId, op);
            if (!(await myListStorage.write(storageKey, next))) return 'retry';
            localCached = next;
            return 'ok';
          },
        });

      if (aborted || stoppedOnRetry) {
        return applyPendingOps(localCached, remainingPending);
      }

      const fetchedResult = await fetchMyList(userId, { signal });
      if (signal.aborted || fetchedResult === null) {
        return applyPendingOps(localCached, remainingPending);
      }

      if (!fetchedResult.complete) {
        const latestPending = await myListPendingStore.read(pendingKey);
        const reconciled = reconcilePaginatedItems({
          localCached,
          remoteItems: fetchedResult.items,
          remoteComplete: false,
          getId: (item) => item.id,
        });
        return applyPendingOps(reconciled, latestPending);
      }

      let remoteTitles = fetchedResult.items;

      // Migra títulos que existiam apenas no cache local antes da sincronização na nuvem
      if (!syncedFlag) {
        const remoteIds = new Set(remoteTitles.map((item) => item.id));
        const localOnly = localCached.filter(
          (item) => !remoteIds.has(item.id) && remainingPending[item.id]?.type !== 'delete',
        );

        if (localOnly.length > 0) {
          const now = Date.now();
          const migrationOutcome = await upsertMyListBatch(
            userId,
            localOnly.map((item, index) => ({
              title: item,
              createdAt: new Date(now - index).toISOString(),
            })),
          );
          if (signal.aborted) {
            return applyPendingOps(localCached, remainingPending);
          }
          remoteTitles = [...localOnly, ...remoteTitles];
          if (migrationOutcome === 'ok' || migrationOutcome === 'drop') {
            void writeStorageFlag(syncedKey, true);
          }
        } else {
          void writeStorageFlag(syncedKey, true);
        }
      }

      const latestPending = await myListPendingStore.read(pendingKey);
      if (!signal.aborted) void myListStorage.write(storageKey, remoteTitles);
      return applyPendingOps(remoteTitles, latestPending);
    },
  });

  const { mutateAsync } = useMutation<
    MutationOutcome,
    Error,
    { titleId: string; title?: MediaTitle }
  >({
    networkMode: 'always',
    scope: { id: pendingKey ?? PENDING_OPS_PREFIX },
    mutationFn: async ({ titleId, title }) => {
      if (!userId || !storageKey || !pendingKey) throw new Error('Sessão indisponível.');

      await queryClient.cancelQueries({ queryKey });
      const [base, pending] = await Promise.all([
        myListStorage.read(storageKey),
        myListPendingStore.read(pendingKey),
      ]);
      const current = queryClient.getQueryData<MediaTitle[]>(queryKey) ?? applyPendingOps(base, pending);
      const op: PendingOp = title && !current.some((item) => item.id === titleId)
        ? { type: 'upsert', title }
        : { type: 'delete' };

      myListSequencer.next(`${userId}:${titleId}`);
      const previousOp = await myListPendingStore.set(pendingKey, titleId, op);
      queryClient.setQueryData<MediaTitle[]>(queryKey, applyMyListOp(current, titleId, op));

      if (!hasToken || !hasSupabaseConfig() || !onlineManager.isOnline()) return 'offline';

      const outcome = await syncMyListOp(userId, titleId, op);
      if (outcome === 'drop') {
        queryClient.setQueryData<MediaTitle[]>(queryKey, current);
        if (previousOp) await myListPendingStore.set(pendingKey, titleId, previousOp);
        else await myListPendingStore.remove(pendingKey, titleId);
        throw new Error('Alteração recusada pelo servidor.');
      }

      if (outcome === 'ok') {
        const stored = await myListStorage.write(storageKey, applyMyListOp(base, titleId, op));
        if (stored) await myListPendingStore.remove(pendingKey, titleId).catch(() => {});
      }
      return outcome;
    },
    onError: () => {
      const message = 'Não foi possível atualizar sua fila. Tente novamente.';
      if (Platform.OS === 'web') globalThis.alert(message);
      else Alert.alert('Minha Lista', message);
    },
    onSuccess: (outcome) => {
      if (outcome === 'ok') void queryClient.invalidateQueries({ queryKey });
    },
  });

  const savedTitles = useMemo(
    () => (userId ? (data ?? EMPTY_TITLES) : EMPTY_TITLES),
    [data, userId],
  );

  const savedById = useMemo(
    () => new Map(savedTitles.map((item) => [item.id, item])),
    [savedTitles],
  );

  const isSaved = useCallback((id: string) => savedById.has(id), [savedById]);

  const findSavedTitle = useCallback((id: string) => savedById.get(id), [savedById]);

  const toggleSavedTitle = useCallback(
    async (title: MediaTitle): Promise<MutationOutcome | null> => {
      if (!userId) return null;
      const snapshot: MediaTitle = { ...title, duration: getCachedTitleDuration(title) };
      if (!isMediaTitle(snapshot)) return null;
      return mutateAsync({ titleId: snapshot.id, title: snapshot }).catch(() => null);
    },
    [mutateAsync, userId],
  );

  const removeFromMyList = useCallback(
    async (id: string): Promise<MutationOutcome | null> => {
      if (!userId) return null;
      return mutateAsync({ titleId: id }).catch(() => null);
    },
    [mutateAsync, userId],
  );

  const refreshMyList = useCallback(
    async (options?: RefreshOptions) => {
      if (!userId || !pendingKey) return;
      if (options?.minIntervalMs !== undefined) {
        const state = queryClient.getQueryState(queryKey);
        const lastUpdated = state?.dataUpdatedAt ?? 0;
        if (Date.now() - lastUpdated < options.minIntervalMs) {
          const pending = await myListPendingStore.read(pendingKey).catch(() => null);
          if (pending && Object.keys(pending).length === 0) {
            return;
          }
        }
      }
      await queryClient.invalidateQueries({ queryKey });
    },
    [pendingKey, queryClient, queryKey, userId],
  );

  return {
    savedTitles,
    storageReady: !userId || !isLoading,
    isSaved,
    toggleSavedTitle,
    removeFromMyList,
    findSavedTitle,
    refreshMyList,
  };
}
