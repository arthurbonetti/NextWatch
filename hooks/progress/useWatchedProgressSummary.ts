import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { queryKeys } from '@/services/queryKeys';
import { fetchAllWatchedProgress, fetchAllWatchedProgressIds } from '@/services/repositories/progressRepo';
import { hasSupabaseConfig } from '@/services/supabase';
import type { RefreshOptions } from '@/types/common';
import { mergeWatchedProgress, mergeWatchedTitleIds, type SeriesProgressMap } from '@/utils/watchedProgress';

import { progressIndexStore } from './progressStorage';
import { WATCHED_PROGRESS_STALE_MS, type WatchedProgressData } from './watchedProgressCache';

const EMPTY_IDS: string[] = [];
const EMPTY_BY_TITLE: Record<string, SeriesProgressMap> = {};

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
      const { localById, pendingIds } = await progressIndexStore.readIndexedProgressMaps(userId!);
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
      const { localById, pendingIds } = await progressIndexStore.readIndexedProgressMaps('guest');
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
