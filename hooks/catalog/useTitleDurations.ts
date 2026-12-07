import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { isSerialTitle } from '@/constants/catalog';
import { queryKeys } from '@/services/queryKeys';
import { TMDB_CACHE_GC_TIME, TMDB_CACHE_STALE_TIME } from '@/services/tmdb/constants';
import { resolveTmdbEndpointAndId, type TvProgressMetadata } from '@/services/tmdb/mappers';
import { loadTitleDuration, loadTitleSeriesMetadata } from '@/services/tmdb/titleMetadata';
import type { MediaTitle } from '@/types/media';

function hasStaleAnimeSeasonDuration(title: MediaTitle): boolean {
  return (
    title.kind === 'Anime' &&
    isSerialTitle(title) &&
    Boolean(resolveTmdbEndpointAndId(title.id)) &&
    /\btemporadas?\b/i.test(title.duration)
  );
}

function needsDurationResolution(
  title: MediaTitle,
  queryClient: ReturnType<typeof useQueryClient>,
): boolean {
  if (queryClient.getQueryData<string>(queryKeys.titleDuration(title.id))) {
    return false;
  }
  return !title.duration || hasStaleAnimeSeasonDuration(title);
}

export function useTitleDurationPrefetch() {
  const queryClient = useQueryClient();
  const [durationsById, setDurationsById] = useState<Record<string, string>>({});
  const fetchedDurationIdsRef = useRef(new Set<string>());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const prefetchDurations = useCallback(
    (items: readonly MediaTitle[]) => {
      for (const title of items) {
        if (
          !needsDurationResolution(title, queryClient) ||
          fetchedDurationIdsRef.current.has(title.id)
        ) {
          continue;
        }
        fetchedDurationIdsRef.current.add(title.id);
        void queryClient
          .fetchQuery<string>({
            queryKey: queryKeys.titleDuration(title.id),
            staleTime: TMDB_CACHE_STALE_TIME,
            gcTime: TMDB_CACHE_GC_TIME,
            queryFn: ({ signal }) => loadTitleDuration(title, signal),
          })
          .then((resolved) => {
            if (!mountedRef.current || !resolved) return;
            setDurationsById((prev) =>
              prev[title.id] === resolved ? prev : { ...prev, [title.id]: resolved },
            );
          })
          .catch(() => {
            fetchedDurationIdsRef.current.delete(title.id);
          });
      }
    },
    [queryClient],
  );

  const getDuration = useCallback(
    (title: MediaTitle): string =>
      durationsById[title.id] ??
      queryClient.getQueryData<string>(queryKeys.titleDuration(title.id)) ??
      title.duration,
    [durationsById, queryClient],
  );

  return {
    prefetchDurations,
    getDuration,
  };
}

export function useTitlesDurations(titles: readonly MediaTitle[]) {
  const queryClient = useQueryClient();
  const titlesMissingDuration = useMemo(() => {
    const seen = new Set<string>();
    const missing: MediaTitle[] = [];
    for (const title of titles) {
      if (seen.has(title.id)) continue;
      seen.add(title.id);
      if (!needsDurationResolution(title, queryClient)) {
        continue;
      }
      missing.push(title);
    }
    return missing;
  }, [queryClient, titles]);

  const durationQueries = useQueries({
    queries: titlesMissingDuration.map((title) => ({
      queryKey: queryKeys.titleDuration(title.id),
      staleTime: TMDB_CACHE_STALE_TIME,
      gcTime: TMDB_CACHE_GC_TIME,
      refetchOnWindowFocus: false,
      retry: 0,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        loadTitleDuration(title, signal),
    })),
  });

  const resolvedById = useMemo(() => {
    const map: Record<string, string> = {};
    titlesMissingDuration.forEach((title, idx) => {
      const resolved = durationQueries[idx]?.data;
      if (resolved) {
        map[title.id] = resolved;
      }
    });
    return map;
  }, [durationQueries, titlesMissingDuration]);

  const getDuration = useCallback(
    (title: MediaTitle): string =>
      resolvedById[title.id] ??
      queryClient.getQueryData<string>(queryKeys.titleDuration(title.id)) ??
      title.duration,
    [queryClient, resolvedById],
  );

  return { getDuration };
}

export function useTitleSeriesMetadata(
  titleId: string | undefined,
  enabled: boolean,
): TvProgressMetadata | null {
  const target = titleId ? resolveTmdbEndpointAndId(titleId) : null;
  const query = useQuery<TvProgressMetadata | null>({
    queryKey: queryKeys.titleSeriesMetadata(titleId ?? ''),
    enabled: Boolean(enabled && titleId && target?.endpoint === 'tv'),
    staleTime: TMDB_CACHE_STALE_TIME,
    gcTime: TMDB_CACHE_GC_TIME,
    refetchOnWindowFocus: false,
    retry: 1,
    queryFn: ({ signal }) => (titleId ? loadTitleSeriesMetadata(titleId, signal) : Promise.resolve(null)),
  });

  return query.data ?? null;
}

export function useTitleTotalEpisodes(title: MediaTitle | undefined, enabled: boolean) {
  return useTitleSeriesMetadata(title?.id, enabled)?.totalEpisodes ?? null;
}
