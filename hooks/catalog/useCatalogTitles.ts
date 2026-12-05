import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { useContentRating } from '@/hooks/useContentRating';
import { queryKeys } from '@/services/queryKeys';
import { fetchCatalogTitleById, fetchCatalogTitlesByIds } from '@/services/repositories/catalogRepo';
import { hasCatalogBackend } from '@/services/tmdb/client';
import { TMDB_CACHE_GC_TIME, TMDB_CACHE_STALE_TIME } from '@/services/tmdb/constants';
import { loadTitleById } from '@/services/tmdb/titleLookup';
import type { MediaTitle } from '@/types/media';

import { EMPTY_STRINGS } from './emptyValues';
import { useVisibleCatalogTitles } from './useVisibleCatalogTitles';

export function useTitleById(titleId: string, enabled = true) {
  const { effectiveRating, ratingScope, isError: ratingError } = useContentRating();
  const unrestricted = effectiveRating === 18;
  const query = useQuery<MediaTitle | null>({
    queryKey: unrestricted ? queryKeys.titleById(titleId) : ['visibleCatalogTitle', titleId, ratingScope],
    networkMode: 'always',
    enabled: Boolean(enabled && titleId && ratingScope),
    staleTime: TMDB_CACHE_STALE_TIME,
    gcTime: TMDB_CACHE_GC_TIME,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 0,
    queryFn: async ({ signal }) => {
      const fromDb = await fetchCatalogTitleById(titleId, signal);
      if (fromDb || !unrestricted) return fromDb;
      return loadTitleById(titleId, signal);
    },
  });
  return { ...query, isPending: query.isPending && !ratingError };
}

export function useTitlesByIds(
  ids: readonly string[],
  options: {
    enabled: boolean;
    resolveKnown?: (id: string) => MediaTitle | undefined;
  },
) {
  const { enabled, resolveKnown } = options;
  const queryClient = useQueryClient();
  const { unrestricted, visibleById } = useVisibleCatalogTitles(ids, enabled);

  const missingIds = useMemo(() => {
    if (!unrestricted) return EMPTY_STRINGS;
    const seen = new Set<string>();
    const missing: string[] = [];
    for (const id of ids) {
      if (!id || seen.has(id)) continue;
      seen.add(id);
      if (
        resolveKnown?.(id) ||
        queryClient.getQueryData<MediaTitle>(queryKeys.titleById(id)) ||
        queryClient.getQueryData<MediaTitle>(queryKeys.relatedTitle(id))
      ) {
        continue;
      }
      missing.push(id);
    }
    return missing;
  }, [ids, queryClient, resolveKnown, unrestricted]);

  const sortedMissingKey = useMemo(() => [...missingIds].sort().join('|'), [missingIds]);

  const dbBatchQuery = useQuery<Record<string, MediaTitle>>({
    queryKey: queryKeys.catalogTitlesBatch(sortedMissingKey),
    networkMode: 'always',
    enabled: Boolean(enabled && hasCatalogBackend() && missingIds.length > 0),
    staleTime: TMDB_CACHE_STALE_TIME,
    gcTime: TMDB_CACHE_GC_TIME,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 0,
    queryFn: async ({ signal }) => {
      const resolved = await fetchCatalogTitlesByIds(missingIds, signal);
      for (const [id, title] of Object.entries(resolved)) {
        queryClient.setQueryData<MediaTitle>(queryKeys.titleById(id), title);
      }
      return resolved;
    },
  });

  const dbResolved = dbBatchQuery.data;
  const remainingIds = useMemo(() => {
    if (!enabled || missingIds.length === 0) return EMPTY_STRINGS;
    if (hasCatalogBackend() && !dbBatchQuery.isFetched) return EMPTY_STRINGS;
    return missingIds.filter((id) => !dbResolved?.[id]);
  }, [dbBatchQuery.isFetched, dbResolved, enabled, missingIds]);

  const queries = useQueries({
    queries: remainingIds.map((id) => ({
      queryKey: queryKeys.titleById(id),
      enabled: true,
      staleTime: TMDB_CACHE_STALE_TIME,
      gcTime: TMDB_CACHE_GC_TIME,
      refetchOnWindowFocus: false,
      retry: 0,
      queryFn: ({ signal }: { signal: AbortSignal }) => loadTitleById(id, signal),
    })),
  });

  const fetchedById = useMemo(() => {
    const map: Record<string, MediaTitle> = { ...(dbResolved ?? {}) };
    remainingIds.forEach((id, idx) => {
      const resolved = queries[idx]?.data;
      if (resolved) {
        map[id] = resolved;
      }
    });
    return map;
  }, [dbResolved, queries, remainingIds]);

  const resolveTitle = useCallback(
    (id: string): MediaTitle | undefined =>
      unrestricted
        ? resolveKnown?.(id) ??
          queryClient.getQueryData<MediaTitle>(queryKeys.titleById(id)) ??
          queryClient.getQueryData<MediaTitle>(queryKeys.relatedTitle(id)) ??
          fetchedById[id]
        : visibleById?.get(id),
    [fetchedById, queryClient, resolveKnown, unrestricted, visibleById],
  );

  return { resolveTitle };
}
