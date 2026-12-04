import { onlineManager, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { createOperationSequencer, readStorageFlag, writeStorageFlag } from '@/services/offlineStore';
import { queryKeys } from '@/services/queryKeys';
import {
  deleteSeriesProgress,
  fetchSeriesProgress,
  sanitizeProgressObject,
  upsertSeriesProgress,
} from '@/services/repositories/progressRepo';
import { hasSupabaseConfig } from '@/services/supabase';
import {
  applyEpisodeToggle,
  applySeasonToggle,
  applyTitleWatchedState,
  countWatchedSeriesEpisodes,
  isTitleMarkedWatched as checkIsTitleMarkedWatched,
  type SeriesProgressMap,
} from '@/utils/watchedProgress';

import {
  BASE_STORAGE_KEY,
  EMPTY_MAP,
  PENDING_SYNC_PREFIX,
  progressIndexStore,
  seriesProgressStorage,
} from './progressStorage';
import { markLegacyWatchedReconciled } from './useLegacyRouletteReconcile';
import {
  updateWatchedCacheEntry,
  updateWatchedSummaryEntry,
  WATCHED_PROGRESS_STALE_MS,
  type WatchedProgressData,
} from './watchedProgressCache';

const progressSequencer = createOperationSequencer();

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
