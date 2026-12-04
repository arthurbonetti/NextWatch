import AsyncStorage from '@react-native-async-storage/async-storage';
import { onlineManager, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo } from 'react';

import {
  createOperationSequencer,
  createVersionedStorage,
  parseVersionedPayload,
  readStorageFlag,
  writeStorageFlag,
} from '@/services/offlineStore';
import { queryKeys } from '@/services/queryKeys';
import {
  deleteSeriesProgress,
  fetchAllWatchedProgress,
  fetchAllWatchedProgressIds,
  fetchSeriesProgress,
  sanitizeProgressObject,
  upsertSeriesProgress,
} from '@/services/repositories/progressRepo';
import { registerSessionSignOutHandler, registerSessionUserChangeHandler } from '@/services/sessionLifecycle';
import { hasSupabaseConfig } from '@/services/supabase';
import type { RefreshOptions } from '@/types/common';
import { createProgressIndexStore } from '@/utils/progressIndexStore';
import {
  applyEpisodeToggle,
  applySeasonToggle,
  applyTitleWatchedState,
  countWatchedSeriesEpisodes,
  isTitleMarkedWatched as checkIsTitleMarkedWatched,
  mergeWatchedProgress,
  mergeWatchedTitleIds,
  selectLegacyWatchedIdsToReconcile,
  type SeriesProgressMap,
} from '@/utils/watchedProgress';

const BASE_STORAGE_KEY = '@nextwatch/series-progress';
const PENDING_SYNC_PREFIX = '@nextwatch/series-progress-pending';
const INDEX_STORAGE_PREFIX = '@nextwatch/series-progress-index';
const LEGACY_RECONCILED_PREFIX = '@nextwatch/legacy-watched-reconciled';
const WATCHED_PROGRESS_STALE_MS = 30_000;
const EMPTY_MAP: SeriesProgressMap = {};
const EMPTY_IDS: string[] = [];
const EMPTY_BY_TITLE: Record<string, SeriesProgressMap> = {};
const progressSequencer = createOperationSequencer();

const seriesProgressStorage = createVersionedStorage<SeriesProgressMap>({
  version: 1,
  fallback: EMPTY_MAP,
  parse: sanitizeProgressObject,
});

const legacyReconciledStorage = createVersionedStorage<string[]>({
  version: 1,
  fallback: EMPTY_IDS,
  parse: (raw) =>
    Array.isArray(raw)
      ? Array.from(new Set(raw.filter((id): id is string => typeof id === 'string' && id.length > 0)))
      : EMPTY_IDS,
});

let legacyReconciledCache = new Map<string, Set<string>>();
const legacyReconcileQueues = new Map<string, Promise<unknown>>();

function clearLegacyReconciledCache() {
  legacyReconciledCache = new Map();
}

registerSessionSignOutHandler('legacy-watched-progress', clearLegacyReconciledCache);
registerSessionUserChangeHandler('legacy-watched-progress', clearLegacyReconciledCache);

function enqueueLegacyReconcileTask<T>(scope: string, task: () => Promise<T>): Promise<T> {
  const prev = legacyReconcileQueues.get(scope) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(task);
  const tracked = next.catch(() => undefined).finally(() => {
    if (legacyReconcileQueues.get(scope) === tracked) {
      legacyReconcileQueues.delete(scope);
    }
  });
  legacyReconcileQueues.set(scope, tracked);
  return next;
}

async function readLegacyReconciledSet(scope: string): Promise<Set<string>> {
  const cache = legacyReconciledCache;
  const cached = cache.get(scope);
  if (cached) return cached;
  const list = await legacyReconciledStorage.read(`${LEGACY_RECONCILED_PREFIX}:${scope}`);
  const set = new Set(list);
  cache.set(scope, set);
  return set;
}

async function markLegacyWatchedReconciled(scope: string, titleIds: readonly string[]): Promise<void> {
  if (titleIds.length === 0) return;
  await enqueueLegacyReconcileTask(scope, async () => {
    const existing = await readLegacyReconciledSet(scope);
    let changed = false;
    for (const id of titleIds) {
      if (id && !existing.has(id)) {
        existing.add(id);
        changed = true;
      }
    }
    if (changed) {
      await legacyReconciledStorage.write(
        `${LEGACY_RECONCILED_PREFIX}:${scope}`,
        Array.from(existing),
      );
    }
  });
}

const progressIndexStore = createProgressIndexStore({
  storage: AsyncStorage,
  indexPrefix: INDEX_STORAGE_PREFIX,
  progressPrefix: BASE_STORAGE_KEY,
  pendingPrefix: PENDING_SYNC_PREFIX,
  parseProgress: (raw) => parseVersionedPayload(raw, 1, sanitizeProgressObject, EMPTY_MAP),
});

type WatchedProgressData = {
  ids: string[];
  byTitleId: Record<string, SeriesProgressMap>;
};

type ProgressMutationInput = {
  updater: (prev: SeriesProgressMap) => SeriesProgressMap;
  resolvedMap?: SeriesProgressMap;
  seq?: number;
};

type ProgressMutationOutcome = 'ok' | 'retry' | 'offline';

export function progressMutationScope(userId: string | null, titleId: string) {
  return { id: JSON.stringify(queryKeys.seriesProgress(userId, titleId)) };
}

export async function syncProgressBeforeRating(userId: string, titleId: string): Promise<boolean> {
  const storageKey = `${BASE_STORAGE_KEY}:${userId}:${titleId}`;
  const pendingKey = `${PENDING_SYNC_PREFIX}:${userId}:${titleId}`;
  const seq = progressSequencer.current(storageKey);
  const [localMap, pending] = await Promise.all([
    seriesProgressStorage.read(storageKey),
    readStorageFlag(pendingKey),
  ]);
  if (!progressSequencer.isCurrent(storageKey, seq)) return false;
  if (Object.keys(localMap).length === 0) return !pending;

  if (!pending) {
    // Old clients may have saved progress locally before setting a sync flag.
    const remote = await fetchSeriesProgress(userId, titleId);
    if (!remote) return false;
    if (remote.found) return progressSequencer.isCurrent(storageKey, seq);
  }

  if (!progressSequencer.isCurrent(storageKey, seq)) return false;
  const outcome = await upsertSeriesProgress(userId, titleId, localMap);
  if (outcome !== 'ok' || !progressSequencer.isCurrent(storageKey, seq)) return false;
  if (pending && await writeStorageFlag(pendingKey, false)) {
    await progressIndexStore.setPendingState(userId, titleId, false);
  }
  return true;
}

async function syncSeriesProgressEntry(
  userId: string,
  titleId: string,
  storageKey: string,
  pendingKey: string,
  hasToken: boolean,
  signal: AbortSignal,
): Promise<SeriesProgressMap> {
  const seq = progressSequencer.current(storageKey);
  const [localMap, isPending] = await Promise.all([
    seriesProgressStorage.read(storageKey),
    readStorageFlag(pendingKey),
  ]);

  if (!hasToken || !hasSupabaseConfig() || signal.aborted) {
    return localMap;
  }

  if (isPending) {
    const outcome =
      Object.keys(localMap).length === 0
        ? await deleteSeriesProgress(userId, titleId)
        : await upsertSeriesProgress(userId, titleId, localMap);

    if (!signal.aborted && progressSequencer.isCurrent(storageKey, seq)
      && (outcome === 'ok' || outcome === 'drop')) {
      await writeStorageFlag(pendingKey, false);
      await progressIndexStore.setPendingState(userId, titleId, false);
    }
    return localMap;
  }

  const remote = await fetchSeriesProgress(userId, titleId);
  if (signal.aborted || !remote) {
    return localMap;
  }

  if (remote.found) {
    await seriesProgressStorage.write(storageKey, remote.map);
    await progressIndexStore.recordTitleState(userId, titleId, {
      hasProgress: Object.keys(remote.map).length > 0,
      isPending: false,
    });
    return remote.map;
  }

  if (Object.keys(localMap).length > 0) {
    // Migra progresso salvo apenas localmente antes da sincronização em nuvem.
    const outcome = await upsertSeriesProgress(userId, titleId, localMap);
    if (outcome === 'retry') {
      await writeStorageFlag(pendingKey, true);
      await progressIndexStore.setPendingState(userId, titleId, true);
    }
  }
  return localMap;
}

async function readLocalWatchedProgress(scope: string): Promise<{
  localById: Record<string, SeriesProgressMap>;
  pendingIds: Set<string>;
}> {
  const { localById, pendingIds } = await progressIndexStore.readIndexedProgressMaps(scope);
  return { localById, pendingIds };
}

function updateWatchedSummaryEntry(
  current: string[] | undefined,
  titleId: string,
  nextMap: SeriesProgressMap,
): string[] | undefined {
  if (!current) return current;
  const hasEntries = Object.keys(nextMap).length > 0;
  if (hasEntries) {
    return current.includes(titleId) ? current : [titleId, ...current];
  }
  return current.includes(titleId) ? current.filter((id) => id !== titleId) : current;
}

function updateWatchedCacheEntry(
  current: WatchedProgressData | undefined,
  titleId: string,
  nextMap: SeriesProgressMap,
): WatchedProgressData | undefined {
  if (!current) return current;
  const hasEntries = Object.keys(nextMap).length > 0;
  const nextByTitleId = { ...current.byTitleId };
  let nextIds = current.ids;

  if (hasEntries) {
    nextByTitleId[titleId] = nextMap;
    if (!nextIds.includes(titleId)) {
      nextIds = [titleId, ...nextIds];
    }
  } else {
    delete nextByTitleId[titleId];
    if (nextIds.includes(titleId)) {
      nextIds = nextIds.filter((id) => id !== titleId);
    }
  }

  return { ids: nextIds, byTitleId: nextByTitleId };
}

export function useSeriesProgress(
  userId: string | null,
  titleId: string,
  token: string | null = null,
) {
  const hasToken = Boolean(token);
  const scope = userId ?? 'guest';
  const storageKey = `${BASE_STORAGE_KEY}:${scope}:${titleId}`;
  const pendingKey = `${PENDING_SYNC_PREFIX}:${scope}:${titleId}`;

  const queryClient = useQueryClient();
  const authQueryKey = useMemo(
    () => queryKeys.seriesProgress(userId, titleId),
    [titleId, userId],
  );
  const guestQueryKey = useMemo(() => queryKeys.seriesProgressGuest(titleId), [titleId]);
  const activeQueryKey = userId ? authQueryKey : guestQueryKey;
  const watchedQueryKey = useMemo(
    () => (userId ? queryKeys.watchedProgressIds(userId) : queryKeys.watchedProgressIdsGuest()),
    [userId],
  );
  const watchedSummaryQueryKey = useMemo(
    () => (userId ? queryKeys.watchedProgressSummary(userId) : queryKeys.watchedProgressSummaryGuest()),
    [userId],
  );

  const authQuery = useQuery<SeriesProgressMap>({
    queryKey: authQueryKey,
    enabled: Boolean(userId && titleId),
    staleTime: WATCHED_PROGRESS_STALE_MS,
    queryFn: ({ signal }) =>
      syncSeriesProgressEntry(userId!, titleId, storageKey, pendingKey, hasToken, signal),
  });

  const guestQuery = useQuery<SeriesProgressMap>({
    queryKey: guestQueryKey,
    enabled: Boolean(!userId && titleId),
    staleTime: Infinity,
    queryFn: () => seriesProgressStorage.read(storageKey),
  });

  const activeQuery = userId ? authQuery : guestQuery;
  const activeMap = titleId ? (activeQuery.data ?? EMPTY_MAP) : EMPTY_MAP;

  const { mutate: mutateProgress } = useMutation<
    ProgressMutationOutcome,
    Error,
    ProgressMutationInput,
    {
      previous: SeriesProgressMap | undefined;
      previousWatched: WatchedProgressData | undefined;
      previousSummary: string[] | undefined;
      seq: number;
    }
  >({
    networkMode: 'always',
    scope: progressMutationScope(userId, titleId),
    mutationFn: async (input) => {
      const nextMap = input.resolvedMap ?? EMPTY_MAP;
      const seq = input.seq ?? 0;
      if (!userId || !titleId || !hasToken || !hasSupabaseConfig() || !onlineManager.isOnline()) {
        return 'offline';
      }

      const outcome =
        Object.keys(nextMap).length === 0
          ? await deleteSeriesProgress(userId, titleId)
          : await upsertSeriesProgress(userId, titleId, nextMap);

      if (outcome === 'drop') {
        if (progressSequencer.isCurrent(storageKey, seq)) {
          await writeStorageFlag(pendingKey, false);
          await progressIndexStore.setPendingState(scope, titleId, false);
        }
        throw new Error('Não foi possível salvar o progresso da série.');
      }

      if (outcome === 'ok' && progressSequencer.isCurrent(storageKey, seq)) {
        await writeStorageFlag(pendingKey, false);
        await progressIndexStore.setPendingState(scope, titleId, false);
      }
      return outcome;
    },
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: activeQueryKey });
      const previous = queryClient.getQueryData<SeriesProgressMap>(activeQueryKey);
      const previousWatched = queryClient.getQueryData<WatchedProgressData>(watchedQueryKey);
      const previousSummary = queryClient.getQueryData<string[]>(watchedSummaryQueryKey);
      const nextMap = sanitizeProgressObject(input.updater(previous ?? EMPTY_MAP));
      const seq = progressSequencer.next(storageKey);
      input.resolvedMap = nextMap;
      input.seq = seq;

      queryClient.setQueryData<SeriesProgressMap>(activeQueryKey, nextMap);
      queryClient.setQueryData<WatchedProgressData | undefined>(watchedQueryKey, (current) =>
        updateWatchedCacheEntry(current, titleId, nextMap),
      );
      queryClient.setQueryData<string[] | undefined>(watchedSummaryQueryKey, (current) =>
        updateWatchedSummaryEntry(current, titleId, nextMap),
      );
      void seriesProgressStorage.write(storageKey, nextMap);
      if (userId) {
        void writeStorageFlag(pendingKey, true);
      }
      void progressIndexStore.recordTitleState(scope, titleId, {
        hasProgress: Object.keys(nextMap).length > 0,
        isPending: Boolean(userId),
      });

      return { previous, previousWatched, previousSummary, seq };
    },
    onError: (_error, _input, context) => {
      if (!context || !progressSequencer.isCurrent(storageKey, context.seq)) return;
      if (context?.previous !== undefined) {
        queryClient.setQueryData<SeriesProgressMap>(activeQueryKey, context.previous);
        void seriesProgressStorage.write(storageKey, context.previous);
        void progressIndexStore.recordTitleState(scope, titleId, {
          hasProgress: Object.keys(context.previous).length > 0,
          isPending: false,
        });
      }
      if (context?.previousWatched !== undefined) {
        queryClient.setQueryData<WatchedProgressData>(watchedQueryKey, context.previousWatched);
      }
      if (context?.previousSummary !== undefined) {
        queryClient.setQueryData<string[]>(watchedSummaryQueryKey, context.previousSummary);
      }
    },
    onSettled: (outcome) => {
      if (outcome === 'ok' && userId && hasToken) {
        void queryClient.invalidateQueries({ queryKey: activeQueryKey });
        void queryClient.invalidateQueries({ queryKey: queryKeys.titleRatingSummary(titleId) });
      }
    },
  });

  const watchedSetsBySeason = useMemo(() => {
    const map = new Map<string, Set<number>>();
    for (const [seasonKey, episodes] of Object.entries(activeMap)) {
      if (episodes && episodes.length > 0) {
        map.set(seasonKey, new Set(episodes));
      }
    }
    return map;
  }, [activeMap]);

  const isEpisodeWatched = useCallback(
    (seasonNumber: number, episodeNumber: number): boolean =>
      watchedSetsBySeason.get(String(seasonNumber))?.has(episodeNumber) ?? false,
    [watchedSetsBySeason],
  );

  const getSeasonWatchedCount = useCallback(
    (seasonNumber: number): number => {
      return activeMap[String(seasonNumber)]?.length ?? 0;
    },
    [activeMap],
  );

  const isSeasonCompleted = useCallback(
    (seasonNumber: number, episodeCount: number): boolean => {
      if (episodeCount <= 0) return false;
      return (activeMap[String(seasonNumber)]?.length ?? 0) >= episodeCount;
    },
    [activeMap],
  );

  const toggleEpisode = useCallback(
    (seasonNumber: number, episodeNumber: number) => {
      if (!titleId) return;
      mutateProgress({
        updater: (prev) => applyEpisodeToggle(prev, seasonNumber, episodeNumber),
      });
    },
    [mutateProgress, titleId],
  );

  const toggleSeason = useCallback(
    (seasonNumber: number, episodeCount: number, episodeNumbers?: number[]) => {
      if (!titleId) return;
      const targetNumbers =
        episodeNumbers && episodeNumbers.length > 0
          ? Array.from(new Set(episodeNumbers)).sort((a, b) => a - b)
          : Array.from({ length: Math.max(0, episodeCount) }, (_, idx) => idx + 1);

      if (targetNumbers.length === 0) return;

      mutateProgress({
        updater: (prev) => applySeasonToggle(prev, seasonNumber, episodeCount, targetNumbers),
      });
    },
    [mutateProgress, titleId],
  );

  const setTitleWatched = useCallback(
    (watched: boolean) => {
      if (!titleId) return;
      void markLegacyWatchedReconciled(scope, [titleId]).catch(() => {});
      mutateProgress({
        updater: (prev) => applyTitleWatchedState(prev, watched),
      });
    },
    [mutateProgress, scope, titleId],
  );

  const isTitleMarkedWatched = useMemo(
    () => checkIsTitleMarkedWatched(activeMap),
    [activeMap],
  );

  const totalWatchedEpisodes = useMemo(
    () => countWatchedSeriesEpisodes(activeMap),
    [activeMap],
  );

  return {
    ready: Boolean(titleId) && !activeQuery.isLoading,
    progressMap: activeMap,
    isTitleMarkedWatched,
    isEpisodeWatched,
    getSeasonWatchedCount,
    isSeasonCompleted,
    setTitleWatched,
    toggleEpisode,
    toggleSeason,
    totalWatchedEpisodes,
  };
}

/** Lista IDs e mapas de progresso de obras com registros marcados (local + nuvem). */
export function useWatchedProgressIds(userId: string | null, token: string | null) {
  const hasToken = Boolean(token);
  const scope = userId ?? 'guest';
  const queryClient = useQueryClient();
  const authQueryKey = useMemo(() => queryKeys.watchedProgressIds(userId), [userId]);
  const guestQueryKey = useMemo(() => queryKeys.watchedProgressIdsGuest(), []);
  const summaryQueryKey = useMemo(
    () => (userId ? queryKeys.watchedProgressSummary(userId) : queryKeys.watchedProgressSummaryGuest()),
    [userId],
  );
  const activeKey = userId ? authQueryKey : guestQueryKey;

  const authQuery = useQuery<WatchedProgressData>({
    queryKey: authQueryKey,
    enabled: Boolean(userId),
    staleTime: WATCHED_PROGRESS_STALE_MS,
    queryFn: async ({ signal }) => {
      const { localById, pendingIds } = await readLocalWatchedProgress(userId!);
      if (!hasToken || !hasSupabaseConfig() || signal.aborted) {
        return mergeWatchedProgress(localById, [], pendingIds);
      }
      const remoteResult = await fetchAllWatchedProgress(userId!, { signal });
      if (signal.aborted || !remoteResult) {
        return mergeWatchedProgress(localById, [], pendingIds);
      }

      const merged = mergeWatchedProgress(localById, remoteResult.items, pendingIds);
      queryClient.setQueryData<string[]>(summaryQueryKey, merged.ids);
      void progressIndexStore.reconcileRemoteIds(
        userId!,
        remoteResult.items.map((entry) => entry.titleId),
        { complete: remoteResult.complete },
      );
      return merged;
    },
  });

  const guestQuery = useQuery<WatchedProgressData>({
    queryKey: guestQueryKey,
    enabled: !userId,
    staleTime: Infinity,
    queryFn: async () => {
      const { localById, pendingIds } = await readLocalWatchedProgress('guest');
      return mergeWatchedProgress(localById, [], pendingIds);
    },
  });

  const activeQuery = userId ? authQuery : guestQuery;

  const refreshProgressIds = useCallback(
    async (options?: RefreshOptions) => {
      if (options?.minIntervalMs !== undefined) {
        const state = queryClient.getQueryState(activeKey);
        const lastUpdated = state?.dataUpdatedAt ?? 0;
        if (Date.now() - lastUpdated < options.minIntervalMs) {
          const hasPending = await progressIndexStore.hasPending(scope);
          if (!hasPending) {
            return;
          }
        }
      }
      await queryClient.invalidateQueries({ queryKey: activeKey });
    },
    [activeKey, queryClient, scope],
  );

  return {
    progressTitleIds: activeQuery.data?.ids ?? EMPTY_IDS,
    progressByTitleId: activeQuery.data?.byTitleId ?? EMPTY_BY_TITLE,
    progressReady: !activeQuery.isLoading,
    refreshProgressIds,
  };
}

/** Lê apenas os IDs assistidos via índice local leve e consulta paginada sem JSONB completo. */
export function useWatchedProgressSummary(userId: string | null, token: string | null) {
  const hasToken = Boolean(token);
  const scope = userId ?? 'guest';
  const queryClient = useQueryClient();
  const authSummaryKey = useMemo(() => queryKeys.watchedProgressSummary(userId), [userId]);
  const guestSummaryKey = useMemo(() => queryKeys.watchedProgressSummaryGuest(), []);
  const fullProgressKey = useMemo(() => queryKeys.watchedProgressIds(userId), [userId]);
  const activeKey = userId ? authSummaryKey : guestSummaryKey;

  const authQuery = useQuery<string[]>({
    queryKey: authSummaryKey,
    enabled: Boolean(userId),
    staleTime: WATCHED_PROGRESS_STALE_MS,
    queryFn: async ({ signal }) => {
      const index = await progressIndexStore.readIndex(userId!);
      const pendingSet = new Set(index.pendingIds);

      if (!hasToken || !hasSupabaseConfig() || signal.aborted) {
        return mergeWatchedTitleIds(index.titleIds, [], pendingSet);
      }

      const fullState = queryClient.getQueryState<WatchedProgressData>(fullProgressKey);
      if (
        fullState?.data &&
        Date.now() - fullState.dataUpdatedAt < WATCHED_PROGRESS_STALE_MS &&
        index.pendingIds.length === 0
      ) {
        return fullState.data.ids;
      }

      const remoteResult = await fetchAllWatchedProgressIds(userId!, { signal });
      if (signal.aborted || !remoteResult) {
        return mergeWatchedTitleIds(index.titleIds, [], pendingSet);
      }

      void progressIndexStore.reconcileRemoteIds(userId!, remoteResult.items, {
        complete: remoteResult.complete,
      });

      return mergeWatchedTitleIds(index.titleIds, remoteResult.items, pendingSet);
    },
  });

  const guestQuery = useQuery<string[]>({
    queryKey: guestSummaryKey,
    enabled: !userId,
    staleTime: Infinity,
    queryFn: async () => {
      const index = await progressIndexStore.readIndex('guest');
      return index.titleIds;
    },
  });

  const activeQuery = userId ? authQuery : guestQuery;

  const refreshProgressIds = useCallback(
    async (options?: RefreshOptions) => {
      if (options?.minIntervalMs !== undefined) {
        const state = queryClient.getQueryState(activeKey);
        const lastUpdated = state?.dataUpdatedAt ?? 0;
        if (Date.now() - lastUpdated < options.minIntervalMs) {
          const hasPending = await progressIndexStore.hasPending(scope);
          if (!hasPending) {
            return;
          }
        }
      }
      await queryClient.invalidateQueries({ queryKey: activeKey });
    },
    [activeKey, queryClient, scope],
  );

  return {
    progressTitleIds: activeQuery.data ?? EMPTY_IDS,
    progressReady: !activeQuery.isLoading,
    refreshProgressIds,
  };
}

/**
 * Migra uma única vez marcações legadas de "assistiu" do histórico da roleta para
 * `user_series_progress`, preservando itens que o usuário já desmarcou posteriormente.
 */
export function useReconcileLegacyRouletteWatched(
  userId: string | null,
  token: string | null,
  history: readonly { tmdbId: string; acao: string }[],
  progressTitleIds: readonly string[],
  ready: boolean,
) {
  const queryClient = useQueryClient();
  const hasToken = Boolean(token);
  const scope = userId ?? 'guest';

  useEffect(() => {
    if (!ready || history.length === 0) return;
    let cancelled = false;

    void enqueueLegacyReconcileTask(scope, async () => {
      if (cancelled) return;
      const reconciledSet = await readLegacyReconciledSet(scope);
      const toReconcile = selectLegacyWatchedIdsToReconcile(
        history,
        progressTitleIds,
        reconciledSet,
      );
      if (toReconcile.length === 0 || cancelled) return;

      const watchedQueryKey = userId
        ? queryKeys.watchedProgressIds(userId)
        : queryKeys.watchedProgressIdsGuest();
      const watchedSummaryQueryKey = userId
        ? queryKeys.watchedProgressSummary(userId)
        : queryKeys.watchedProgressSummaryGuest();

      for (const titleId of toReconcile) {
        if (cancelled) return;
        const storageKey = `${BASE_STORAGE_KEY}:${scope}:${titleId}`;
        const pendingKey = `${PENDING_SYNC_PREFIX}:${scope}:${titleId}`;
        const titleQueryKey = userId
          ? queryKeys.seriesProgress(userId, titleId)
          : queryKeys.seriesProgressGuest(titleId);

        const prevMap = await seriesProgressStorage.read(storageKey);
        const nextMap = applyTitleWatchedState(prevMap, true);
        if (!(await seriesProgressStorage.write(storageKey, nextMap))) continue;
        if (userId && !(await writeStorageFlag(pendingKey, true))) continue;
        reconciledSet.add(titleId);
        await legacyReconciledStorage.write(
          `${LEGACY_RECONCILED_PREFIX}:${scope}`,
          Array.from(reconciledSet),
        );

        queryClient.setQueryData<SeriesProgressMap>(titleQueryKey, nextMap);
        queryClient.setQueryData<WatchedProgressData | undefined>(watchedQueryKey, (current) =>
          updateWatchedCacheEntry(current, titleId, nextMap),
        );
        queryClient.setQueryData<string[] | undefined>(watchedSummaryQueryKey, (current) =>
          updateWatchedSummaryEntry(current, titleId, nextMap),
        );

        await progressIndexStore.recordTitleState(scope, titleId, {
          hasProgress: true,
          isPending: Boolean(userId),
        });

        if (userId && hasToken && hasSupabaseConfig() && onlineManager.isOnline()) {
          const outcome = await upsertSeriesProgress(userId, titleId, nextMap);
          if (outcome === 'ok' || outcome === 'drop') {
            await writeStorageFlag(pendingKey, false);
            await progressIndexStore.setPendingState(scope, titleId, false);
          }
        }
      }
    }).catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [hasToken, history, progressTitleIds, queryClient, ready, scope, userId]);
}
