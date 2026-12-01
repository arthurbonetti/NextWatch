import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { queryKeys } from '@/services/queryKeys';
import {
  fetchTitleRatingStatsBatch,
  fetchTitleRatingSummary,
} from '@/services/repositories/ratingRepo';
import { hasSupabaseConfig } from '@/services/supabase';
import {
  createRatingSummaryBatchCoordinator,
  normalizeRatingTitleIds,
} from '@/utils/ratingSummaryWindow';
import { createEmptyRatingSummary, type TitleRatingSummary } from '@/utils/titleRating';

const RATING_SUMMARY_STALE_TIME_MS = 45_000;
const EMPTY_SUMMARY_SINGLETON = createEmptyRatingSummary('');

/** Busca a média e a contagem de avaliações dos usuários para um título específico. */
export function useTitleRatingSummary(titleId: string) {
  const { token } = useAuth();
  const hasToken = Boolean(token);
  const queryKey = useMemo(() => queryKeys.titleRatingSummary(titleId), [titleId]);

  const query = useQuery<TitleRatingSummary>({
    queryKey,
    enabled: Boolean(titleId),
    staleTime: RATING_SUMMARY_STALE_TIME_MS,
    queryFn: async ({ signal }) => {
      if (!hasToken || !hasSupabaseConfig()) {
        return createEmptyRatingSummary(titleId);
      }
      const summary = await fetchTitleRatingSummary(titleId, signal);
      if (signal.aborted) {
        throw signal.reason ?? new Error('Aborted');
      }
      return summary ?? createEmptyRatingSummary(titleId);
    },
  });

  const summary = titleId
    ? (query.data ?? createEmptyRatingSummary(titleId))
    : createEmptyRatingSummary('');

  return {
    summary,
    isLoading: Boolean(titleId && query.isLoading),
    refetch: query.refetch,
  };
}

/**
 * Busca sob demanda as médias de avaliações apenas para a janela de cartões visíveis
 * e próxima antecipação, deduplicando por ID e alimentando o cache individual.
 */
export function useTitleRatingSummaries(titleIds: readonly string[]) {
  const { token } = useAuth();
  const hasToken = Boolean(token);
  const queryClient = useQueryClient();

  const normalizedIds = useMemo(() => normalizeRatingTitleIds(titleIds), [titleIds]);
  const windowKey = useMemo(() => normalizedIds.join(','), [normalizedIds]);

  const mountedRef = useRef(true);
  const isWritingBatchRef = useRef(false);
  const windowIdsRef = useRef<string[]>(normalizedIds);
  const windowIdSetRef = useRef<Set<string>>(new Set(normalizedIds));

  const [revision, setRevision] = useState(0);
  const [invalidationTick, setInvalidationTick] = useState(0);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    windowIdsRef.current = normalizedIds;
    windowIdSetRef.current = new Set(normalizedIds);
  }, [normalizedIds]);

  const coordinator = useMemo(
    () =>
      createRatingSummaryBatchCoordinator({
        isFreshOrInFlightExternally: (id) => {
          const state = queryClient.getQueryState<TitleRatingSummary>(
            queryKeys.titleRatingSummary(id),
          );
          if (!state) return false;
          if (state.fetchStatus === 'fetching') return true;
          return (
            state.data !== undefined &&
            !state.isInvalidated &&
            Date.now() - state.dataUpdatedAt < RATING_SUMMARY_STALE_TIME_MS
          );
        },
        writeSummary: (id, summary) => {
          queryClient.setQueryData<TitleRatingSummary>(queryKeys.titleRatingSummary(id), summary);
        },
        fetchBatch: (ids, signal) => fetchTitleRatingStatsBatch(ids, signal),
        onBatchStart: () => {
          if (mountedRef.current) {
            setIsLoading(true);
          }
        },
        onBatchEnd: (activeCount) => {
          if (mountedRef.current) {
            setIsLoading(activeCount > 0);
          }
        },
        onBatchWriteStart: () => {
          isWritingBatchRef.current = true;
        },
        onBatchWriteEnd: (appliedCount) => {
          isWritingBatchRef.current = false;
          if (mountedRef.current && appliedCount > 0) {
            setRevision((value) => value + 1);
          }
        },
      }),
    [queryClient],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      coordinator.abortAll();
    };
  }, [coordinator]);

  useEffect(() => {
    return queryClient.getQueryCache().subscribe((event) => {
      if (!mountedRef.current || isWritingBatchRef.current || event.type !== 'updated') {
        return;
      }
      const key = event.query.queryKey;
      if (
        key[0] !== 'titleRatingSummary' ||
        typeof key[1] !== 'string' ||
        !windowIdSetRef.current.has(key[1])
      ) {
        return;
      }
      if (event.action.type === 'success' || event.action.type === 'setState') {
        setRevision((value) => value + 1);
      } else if (event.action.type === 'invalidate') {
        setInvalidationTick((value) => value + 1);
      }
    });
  }, [queryClient]);

  useEffect(() => {
    if (!hasToken || !hasSupabaseConfig() || windowIdsRef.current.length === 0) {
      coordinator.abortAll();
      return;
    }
    void coordinator.requestWindow(windowIdsRef.current);
  }, [coordinator, hasToken, invalidationTick, windowKey]);

  const getSummary = useCallback(
    (titleId: string): TitleRatingSummary => {
      void revision;
      if (!titleId) return EMPTY_SUMMARY_SINGLETON;
      return (
        queryClient.getQueryData<TitleRatingSummary>(queryKeys.titleRatingSummary(titleId)) ??
        EMPTY_SUMMARY_SINGLETON
      );
    },
    [queryClient, revision],
  );

  return {
    getSummary,
    isLoading: Boolean(hasToken && normalizedIds.length > 0 && isLoading),
  };
}
