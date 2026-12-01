import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef } from 'react';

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
import { hasSupabaseConfig } from '@/services/supabase';
import type { RefreshOptions } from '@/types/common';
import { createProgressIndexStore } from '@/utils/progressIndexStore';
import {
  applyEpisodeToggle,
  applySeasonToggle,
  mergeWatchedProgress,
  mergeWatchedTitleIds,
  type SeriesProgressMap,
} from '@/utils/watchedProgress';

const BASE_STORAGE_KEY = '@nextwatch/series-progress';
const PENDING_SYNC_PREFIX = '@nextwatch/series-progress-pending';
const INDEX_STORAGE_PREFIX = '@nextwatch/series-progress-index';
const WATCHED_PROGRESS_STALE_MS = 30_000;
const EMPTY_MAP: SeriesProgressMap = {};
const EMPTY_IDS: string[] = [];
const EMPTY_BY_TITLE: Record<string, SeriesProgressMap> = {};

const seriesProgressStorage = createVersionedStorage<SeriesProgressMap>({
  version: 1,
  fallback: EMPTY_MAP,
  parse: sanitizeProgressObject,
});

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

async function syncSeriesProgressEntry(
  userId: string,
  titleId: string,
  storageKey: string,
  pendingKey: string,
  hasToken: boolean,
  signal: AbortSignal,
): Promise<SeriesProgressMap> {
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

    if (!signal.aborted && (outcome === 'ok' || outcome === 'drop')) {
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
  const sequencerRef = useRef(createOperationSequencer());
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
    mutationFn: async (input) => {
      const nextMap = input.resolvedMap ?? EMPTY_MAP;
      const seq = input.seq ?? 0;
      if (!userId || !titleId || !hasToken || !hasSupabaseConfig()) {
        return 'offline';
      }

      await writeStorageFlag(pendingKey, true);
      const outcome =
        Object.keys(nextMap).length === 0
          ? await deleteSeriesProgress(userId, titleId)
          : await upsertSeriesProgress(userId, titleId, nextMap);

      if (outcome === 'drop') {
        if (sequencerRef.current.isCurrent(storageKey, seq)) {
          await writeStorageFlag(pendingKey, false);
          await progressIndexStore.setPendingState(scope, titleId, false);
        }
        throw new Error('Não foi possível salvar o progresso da série.');
      }

      if (outcome === 'ok' && sequencerRef.current.isCurrent(storageKey, seq)) {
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
      const nextMap = input.updater(previous ?? EMPTY_MAP);
      const seq = sequencerRef.current.next(storageKey);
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

  const totalWatchedEpisodes = useMemo(() => {
    let total = 0;
    for (const episodes of Object.values(activeMap)) {
      total += episodes.length;
    }
    return total;
  }, [activeMap]);

  return {
    ready: Boolean(titleId) && !activeQuery.isLoading,
    progressMap: activeMap,
    isEpisodeWatched,
    getSeasonWatchedCount,
    isSeasonCompleted,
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
