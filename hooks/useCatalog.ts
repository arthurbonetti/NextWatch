import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { useSubscriptions } from '@/hooks/useSubscriptions';
import { queryKeys } from '@/services/queryKeys';
import {
  type CatalogFetchResult,
  type CatalogSearchResult,
  fetchAllCatalogForProviders,
  findCachedRelatedTitle,
  getCachedTitleDuration,
  getCachedTitleTotalEpisodes,
  getCachedTitleTrailerUrl,
  getCachedTvSeasonEpisodes,
  getDevCatalogMetrics,
  hasCatalogBackend,
  loadRichTitleDetails,
  loadTitleById,
  loadTitleDuration,
  loadTitleTrailerUrl,
  loadTvSeasonEpisodes,
  searchCatalogTitles,
} from '@/services/tmdb';
import type { EpisodeSummary, MediaTitle, RichTitleDetails, SeasonSummary } from '@/types/media';
import { nowMs } from '@/utils/time';

export type CatalogStatus = 'loading' | 'ready' | 'needs-api-key' | 'error';

const EMPTY_TITLES: MediaTitle[] = [];
const EMPTY_EPISODES: EpisodeSummary[] = [];

const isDevRuntime = typeof __DEV__ !== 'undefined' && __DEV__;

let devFirstHookMountAt: number | null = null;
let devFirstUiBatchLogged = false;

export function useCatalog() {
  const { token } = useAuth();
  const hasAuthSession = Boolean(token);
  const {
    subscriptions, storageReady, errorMessage: subscriptionsError, refreshSubscriptions,
  } = useSubscriptions();
  const queryClient = useQueryClient();

  const providerKey = useMemo(
    () =>
      Array.from(
        new Set(
          subscriptions
            .filter((subscription) => subscription.active)
            .map((subscription) => subscription.provider),
        ),
      )
        .sort()
        .join('|'),
    [subscriptions],
  );
  const activeProviders = useMemo(
    () => (providerKey ? providerKey.split('|') : []),
    [providerKey],
  );
  const catalogKey = useMemo(() => queryKeys.catalog(providerKey), [providerKey]);

  useEffect(() => {
    if (!isDevRuntime || !hasAuthSession || devFirstHookMountAt !== null) return;
    devFirstHookMountAt = nowMs();
  }, [hasAuthSession]);

  useEffect(() => {
    if (!storageReady) return;
    void queryClient.cancelQueries({
      queryKey: ['catalog'],
      predicate: (query) => query.queryKey[1] !== providerKey,
    });
  }, [providerKey, queryClient, storageReady]);

  const { data, isLoading, isFetching, isError, refetch } = useQuery<CatalogFetchResult>({
    queryKey: catalogKey,
    networkMode: 'always',
    enabled: Boolean(hasAuthSession && storageReady && activeProviders.length > 0),
    staleTime: 1000 * 60 * 30,
    gcTime: 1000 * 60 * 60,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 0,
    queryFn: ({ signal }) => {
      const previous = queryClient.getQueryData<CatalogFetchResult>(catalogKey);
      return fetchAllCatalogForProviders(
        activeProviders,
        (batchTitles) => {
          if (!signal.aborted && previous?.coverage !== 'complete' && batchTitles.length > 0) {
            queryClient.setQueryData<CatalogFetchResult>(
              catalogKey,
              { ...previous, titles: batchTitles, source: 'tmdb', coverage: 'partial' },
              { updatedAt: 0 },
            );
          }
        },
        signal,
        previous,
      );
    },
  });

  const titles = useMemo(
    () =>
      hasAuthSession && activeProviders.length > 0
        ? (data?.titles ?? EMPTY_TITLES)
        : EMPTY_TITLES,
    [activeProviders.length, data?.titles, hasAuthSession],
  );

  useEffect(() => {
    if (!isDevRuntime || !hasAuthSession || devFirstUiBatchLogged || titles.length === 0) return;
    devFirstUiBatchLogged = true;
    const now = nowMs();
    const metrics = getDevCatalogMetrics();
    const sinceMount = devFirstHookMountAt !== null ? Math.round(now - devFirstHookMountAt) : 0;
    const sinceFetch =
      metrics.lastFetchStartedAt !== null ? Math.round(now - metrics.lastFetchStartedAt) : 0;
    console.info(
      `[CatalogPerf] UI first batch visible in ${sinceMount}ms (sinceFetchStart=${sinceFetch}ms, titles=${titles.length}, providerKey="${providerKey}", bootFetchCount=${metrics.fetchCount})`,
    );
  }, [hasAuthSession, providerKey, titles.length]);

  const status: CatalogStatus = useMemo(() => {
    if (!hasAuthSession || !hasCatalogBackend()) {
      return 'needs-api-key';
    }
    if (!storageReady) {
      return 'loading';
    }
    if (activeProviders.length === 0) {
      return subscriptionsError ? 'error' : 'ready';
    }
    if (!isFetching && (data?.errorMessage || isError)) {
      return 'error';
    }
    if (data?.reason === 'not-configured') return 'needs-api-key';
    if (titles.length > 0) {
      return 'ready';
    }
    if (isLoading || isFetching) {
      return 'loading';
    }
    return data ? 'ready' : 'loading';
  }, [activeProviders.length, data, hasAuthSession, isError, isFetching, isLoading, storageReady, subscriptionsError, titles.length]);

  const errorMessage = hasAuthSession
    ? (subscriptionsError ?? (isFetching ? null : data?.errorMessage) ??
      (isError && !isFetching ? 'Não foi possível atualizar o catálogo.' : null))
    : null;

  const titlesById = useMemo(() => {
    const map = new Map<string, MediaTitle>();
    for (const title of titles) {
      map.set(title.id, title);
    }
    return map;
  }, [titles]);

  const findTitle = useCallback(
    (id: string) =>
      titlesById.get(id) ??
      queryClient.getQueryData<MediaTitle>(queryKeys.titleById(id)) ??
      findCachedRelatedTitle(id),
    [queryClient, titlesById],
  );

  const refreshCatalog = useCallback(async () => {
    if (!hasAuthSession || !storageReady) return;
    if (subscriptionsError) await refreshSubscriptions();
    if (activeProviders.length > 0) await refetch();
  }, [activeProviders.length, hasAuthSession, refetch, refreshSubscriptions, storageReady, subscriptionsError]);

  return {
    titles,
    status,
    isFetchingCatalog: Boolean(hasAuthSession && activeProviders.length > 0 && isFetching),
    errorMessage,
    refreshCatalog,
    findTitle,
  };
}

export function useCatalogSearch(rawQuery: string, debounceMs = 350) {
  const { token } = useAuth();
  const hasAuthSession = Boolean(token);
  const queryClient = useQueryClient();

  const [debouncedRaw, setDebouncedRaw] = useState('');
  const trimmedCurrent = rawQuery.trim();
  const normalizedCurrent = trimmedCurrent.toLocaleLowerCase();

  useEffect(() => {
    if (trimmedCurrent.length < 2) return;
    const timer = setTimeout(() => {
      setDebouncedRaw(trimmedCurrent);
    }, debounceMs);
    return () => {
      clearTimeout(timer);
    };
  }, [debounceMs, trimmedCurrent]);

  const normalizedDebounced =
    normalizedCurrent.length >= 2 && debouncedRaw.trim().length >= 2
      ? debouncedRaw.trim().toLocaleLowerCase()
      : '';
  const isMatch = normalizedCurrent.length >= 2 && normalizedDebounced === normalizedCurrent;
  const searchKey = queryKeys.catalogSearch(isMatch ? normalizedDebounced : '');

  const { data, isPending, isFetching, isError, refetch } = useQuery<CatalogSearchResult>({
    queryKey: searchKey,
    networkMode: 'always',
    enabled: hasAuthSession && isMatch,
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 0,
    queryFn: async ({ signal }) => {
      const previous = queryClient.getQueryData<CatalogSearchResult>(searchKey);
      const result = await searchCatalogTitles(normalizedDebounced, signal, (titles) => {
        if (!signal.aborted && !previous?.titles.length) {
          queryClient.setQueryData<CatalogSearchResult>(
            searchKey,
            { titles, source: 'tmdb', coverage: 'partial' },
            { updatedAt: 0 },
          );
        }
      });
      if (signal.aborted) return result;
      for (const item of result.titles) {
        queryClient.setQueryData<MediaTitle>(queryKeys.titleById(item.id), (existing) =>
          existing?.providerRegion && !item.providerRegion ? existing : item,
        );
      }
      if (result.errorMessage && previous?.source === 'tmdb') {
        const titles = new Map(previous.titles.map((title) => [title.id, title]));
        for (const title of result.titles) {
          if (!titles.get(title.id)?.providerRegion || title.providerRegion) titles.set(title.id, title);
        }
        return { ...result, titles: [...titles.values()], source: 'tmdb', coverage: 'partial' };
      }
      return result;
    },
  });

  return {
    results: isMatch ? (data?.titles ?? EMPTY_TITLES) : EMPTY_TITLES,
    isSearching: Boolean(
      hasAuthSession && normalizedCurrent.length >= 2 &&
        (!isMatch || ((isFetching || isPending) && !data?.titles.length)),
    ),
    isMatch,
    errorMessage: isMatch && !isFetching
      ? (data?.errorMessage ?? (isError ? 'Não foi possível pesquisar no catálogo online.' : null))
      : null,
    retrySearch: refetch,
  };
}

export function useTitleById(titleId: string, enabled = true) {
  return useQuery<MediaTitle | null>({
    queryKey: queryKeys.titleById(titleId),
    networkMode: 'always',
    enabled: Boolean(enabled && titleId),
    staleTime: 1000 * 60 * 30,
    gcTime: 1000 * 60 * 60,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 0,
    queryFn: ({ signal }) => loadTitleById(titleId, signal),
  });
}

export function useTitleQuickDetails(title: MediaTitle | null) {
  const titleId = title?.id ?? '';

  const durationQuery = useQuery<string>({
    queryKey: queryKeys.titleDuration(titleId),
    enabled: Boolean(title),
    staleTime: 1000 * 60 * 30,
    gcTime: 1000 * 60 * 60,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 0,
    queryFn: async ({ signal }) => {
      if (!title) return '';
      const resolved = await loadTitleDuration(title, signal);
      return resolved || title.duration;
    },
  });

  const trailerQuery = useQuery<string | null>({
    queryKey: queryKeys.titleTrailerUrl(titleId),
    enabled: Boolean(title),
    staleTime: 1000 * 60 * 30,
    gcTime: 1000 * 60 * 60,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 0,
    queryFn: ({ signal }) =>
      title ? loadTitleTrailerUrl(title, signal) : Promise.resolve(null),
  });

  const duration = title
    ? (durationQuery.data || getCachedTitleDuration(title))
    : undefined;
  const trailerUrl = title
    ? (trailerQuery.data !== undefined ? trailerQuery.data : getCachedTitleTrailerUrl(title))
    : null;

  return {
    duration,
    trailerUrl,
  };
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
        const cached =
          queryClient.getQueryData<string>(queryKeys.titleDuration(title.id)) ??
          getCachedTitleDuration(title);
        if (title.duration || cached || fetchedDurationIdsRef.current.has(title.id)) {
          continue;
        }
        fetchedDurationIdsRef.current.add(title.id);
        void queryClient
          .fetchQuery<string>({
            queryKey: queryKeys.titleDuration(title.id),
            staleTime: 1000 * 60 * 30,
            gcTime: 1000 * 60 * 60,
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
      getCachedTitleDuration(title),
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
      if (
        title.duration ||
        queryClient.getQueryData<string>(queryKeys.titleDuration(title.id)) ||
        getCachedTitleDuration(title)
      ) {
        continue;
      }
      missing.push(title);
    }
    return missing;
  }, [queryClient, titles]);

  const durationQueries = useQueries({
    queries: titlesMissingDuration.map((title) => ({
      queryKey: queryKeys.titleDuration(title.id),
      staleTime: 1000 * 60 * 30,
      gcTime: 1000 * 60 * 60,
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
      getCachedTitleDuration(title),
    [queryClient, resolvedById],
  );

  return { getDuration };
}

export function useTitleTotalEpisodes(title: MediaTitle | undefined, enabled: boolean) {
  const cachedTotal = title ? getCachedTitleTotalEpisodes(title.id) : null;
  useQuery<string>({
    queryKey: queryKeys.titleDuration(title?.id ?? ''),
    enabled: Boolean(title && enabled && cachedTotal === null),
    staleTime: 1000 * 60 * 30,
    refetchOnWindowFocus: false,
    retry: 0,
    queryFn: ({ signal }) => title ? loadTitleDuration(title, signal) : Promise.resolve(''),
  });

  return cachedTotal;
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

  const missingIds = useMemo(() => {
    const seen = new Set<string>();
    const missing: string[] = [];
    for (const id of ids) {
      if (!id || seen.has(id)) continue;
      seen.add(id);
      if (
        resolveKnown?.(id) ||
        queryClient.getQueryData<MediaTitle>(queryKeys.titleById(id)) ||
        findCachedRelatedTitle(id)
      ) {
        continue;
      }
      missing.push(id);
    }
    return missing;
  }, [ids, queryClient, resolveKnown]);

  const queries = useQueries({
    queries: missingIds.map((id) => ({
      queryKey: queryKeys.titleById(id),
      enabled,
      staleTime: 1000 * 60 * 30,
      gcTime: 1000 * 60 * 60,
      refetchOnWindowFocus: false,
      retry: 0,
      queryFn: ({ signal }: { signal: AbortSignal }) => loadTitleById(id, signal),
    })),
  });

  const fetchedById = useMemo(() => {
    const map: Record<string, MediaTitle> = {};
    missingIds.forEach((id, idx) => {
      const resolved = queries[idx]?.data;
      if (resolved) {
        map[id] = resolved;
      }
    });
    return map;
  }, [missingIds, queries]);

  const resolveTitle = useCallback(
    (id: string): MediaTitle | undefined =>
      resolveKnown?.(id) ??
      queryClient.getQueryData<MediaTitle>(queryKeys.titleById(id)) ??
      findCachedRelatedTitle(id) ??
      fetchedById[id],
    [fetchedById, queryClient, resolveKnown],
  );

  return { resolveTitle };
}

export function useTitleDetails(title: MediaTitle | undefined) {
  const queryClient = useQueryClient();
  const titleId = title?.id ?? '';

  const query = useQuery<RichTitleDetails | null>({
    queryKey: queryKeys.titleDetails(titleId),
    networkMode: 'always',
    enabled: Boolean(titleId),
    staleTime: 1000 * 60 * 30,
    gcTime: 1000 * 60 * 60,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 0,
    queryFn: ({ signal }) =>
      title
        ? loadRichTitleDetails(title, { throwOnError: true, signal })
        : Promise.resolve(null),
  });

  const cachedDuration = title
    ? (queryClient.getQueryData<string>(queryKeys.titleDuration(title.id)) ??
      getCachedTitleDuration(title))
    : '';

  return {
    details: query.data ?? null,
    cachedDuration,
    isLoading: query.isLoading || (query.isFetching && query.data === undefined),
    error:
      query.error && !query.isFetching
        ? 'Não foi possível carregar detalhes adicionais no momento.'
        : null,
    refetch: query.refetch,
  };
}

export function useSeasonEpisodes(
  titleId: string,
  seasonNumber: number | null,
  enabled = true,
  seasons?: readonly SeasonSummary[],
) {
  const queryClient = useQueryClient();
  const validSeason = seasonNumber !== null && seasonNumber > 0 ? seasonNumber : 0;

  const query = useQuery<EpisodeSummary[]>({
    queryKey: queryKeys.seasonEpisodes(titleId, validSeason),
    enabled: Boolean(enabled && titleId && validSeason > 0),
    staleTime: 1000 * 60 * 30,
    gcTime: 1000 * 60 * 60,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 0,
    queryFn: ({ signal }) =>
      loadTvSeasonEpisodes(titleId, validSeason, { throwOnError: true, signal }),
  });

  const episodes = query.data ?? EMPTY_EPISODES;

  const episodesBySeason = useMemo(() => {
    const base: Partial<Record<number, EpisodeSummary[]>> = {};
    if (titleId && seasons) {
      for (const season of seasons) {
        const queryCached = queryClient.getQueryData<EpisodeSummary[]>(
          queryKeys.seasonEpisodes(titleId, season.seasonNumber),
        );
        const cached = queryCached ?? getCachedTvSeasonEpisodes(titleId, season.seasonNumber);
        if (cached) {
          base[season.seasonNumber] = cached;
        }
      }
    }
    if (validSeason > 0 && episodes.length > 0) {
      base[validSeason] = episodes;
    }
    return base;
  }, [episodes, queryClient, seasons, titleId, validSeason]);

  return {
    episodes,
    episodesBySeason,
    isLoading: query.isLoading || (query.isFetching && query.data === undefined),
    error: query.error && !query.isFetching ? 'Não foi possível carregar os episódios.' : null,
    refetch: query.refetch,
  };
}
