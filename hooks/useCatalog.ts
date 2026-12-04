import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  getAllGenres,
  getDrawGenres,
  getTitleServices,
  isSerialTitle,
} from '@/constants/catalog';
import { CATALOG } from '@/constants/fallbackCatalog';
import { useAuth } from '@/contexts/AuthContext';
import { useSubscriptions } from '@/hooks/useSubscriptions';
import { queryKeys } from '@/services/queryKeys';
import {
  type CatalogSummary,
  fetchCatalogSummary,
  fetchCatalogTitleById,
  fetchCatalogTitlesByIds,
} from '@/services/repositories/catalogRepo';
import {
  type CatalogSearchResult,
  findCachedRelatedTitle,
  getCachedTitleDuration,
  getCachedTitleTotalEpisodes,
  getCachedTitleTrailerUrl,
  getCachedTvSeasonEpisodes,
  hasCatalogBackend,
  loadRichTitleDetails,
  loadTitleById,
  loadTitleDuration,
  loadTitleTrailerUrl,
  loadTvSeasonEpisodes,
  resolveTmdbEndpointAndId,
  searchCatalogTitles,
} from '@/services/tmdb/index';
import type { EpisodeSummary, MediaTitle, RichTitleDetails, SeasonSummary } from '@/types/media';
import { isEligibleForDraw } from '@/utils/roulette';

export type CatalogStatus = 'loading' | 'ready' | 'needs-api-key' | 'error';

const EMPTY_TITLES: MediaTitle[] = [];
const EMPTY_STRINGS: string[] = [];
const EMPTY_EPISODES: EpisodeSummary[] = [];

export function useCatalog() {
  const { token } = useAuth();
  const hasAuthSession = Boolean(token);
  const backendConfigured = hasCatalogBackend();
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
    () => (providerKey ? providerKey.split('|') : EMPTY_STRINGS),
    [providerKey],
  );
  const summaryKey = useMemo(() => queryKeys.catalogSummary(providerKey), [providerKey]);

  useEffect(() => {
    if (!storageReady) return;
    void queryClient.cancelQueries({
      queryKey: ['catalogSummary'],
      predicate: (query) => query.queryKey[1] !== providerKey,
    });
  }, [providerKey, queryClient, storageReady]);

  const { data, isLoading, isFetching, isError } = useQuery<CatalogSummary>({
    queryKey: summaryKey,
    networkMode: 'always',
    enabled: Boolean(hasAuthSession && backendConfigured && storageReady && activeProviders.length > 0),
    staleTime: 1000 * 60 * 15,
    gcTime: 1000 * 60 * 60,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
    queryFn: ({ signal }) => fetchCatalogSummary(activeProviders, signal),
  });

  const fallbackMeta = useMemo(() => {
    if (backendConfigured || !hasAuthSession || activeProviders.length === 0) return null;
    const activeSet = new Set(activeProviders);
    const matching = CATALOG.filter((item) =>
      getTitleServices(item).some((service) => activeSet.has(service)),
    );
    const eligible = matching.filter(isEligibleForDraw);
    return {
      titles: matching,
      totalCount: matching.length,
      eligibleCount: eligible.length,
      availableServices: Array.from(
        new Set(matching.flatMap((item) => getTitleServices(item)).filter((s) => activeSet.has(s))),
      ),
      availableGenres: getAllGenres(matching),
      drawGenres: getDrawGenres(eligible),
    };
  }, [activeProviders, backendConfigured, hasAuthSession]);

  const titles = useMemo(() => {
    if (!hasAuthSession || activeProviders.length === 0) return EMPTY_TITLES;
    if (!backendConfigured) return fallbackMeta?.titles ?? EMPTY_TITLES;
    return data?.featuredTitles ?? EMPTY_TITLES;
  }, [activeProviders.length, backendConfigured, data?.featuredTitles, fallbackMeta?.titles, hasAuthSession]);

  const totalCount = hasAuthSession && activeProviders.length > 0
    ? (backendConfigured ? (data?.totalCount ?? 0) : (fallbackMeta?.totalCount ?? 0))
    : 0;

  const eligibleCount = hasAuthSession && activeProviders.length > 0
    ? (backendConfigured ? (data?.eligibleCount ?? 0) : (fallbackMeta?.eligibleCount ?? 0))
    : 0;

  const availableServices = hasAuthSession && activeProviders.length > 0
    ? (backendConfigured ? (data?.availableServices ?? EMPTY_STRINGS) : (fallbackMeta?.availableServices ?? EMPTY_STRINGS))
    : EMPTY_STRINGS;

  const availableGenres = hasAuthSession && activeProviders.length > 0
    ? (backendConfigured ? (data?.availableGenres ?? EMPTY_STRINGS) : (fallbackMeta?.availableGenres ?? EMPTY_STRINGS))
    : EMPTY_STRINGS;

  const drawGenres = hasAuthSession && activeProviders.length > 0
    ? (backendConfigured ? (data?.drawGenres ?? EMPTY_STRINGS) : (fallbackMeta?.drawGenres ?? EMPTY_STRINGS))
    : EMPTY_STRINGS;

  const lastSyncedAt = backendConfigured ? (data?.lastSyncedAt ?? null) : null;

  const status: CatalogStatus = useMemo(() => {
    if (!hasAuthSession || !backendConfigured) {
      return 'needs-api-key';
    }
    if (!storageReady) {
      return 'loading';
    }
    if (activeProviders.length === 0) {
      return subscriptionsError ? 'error' : 'ready';
    }
    if (!isFetching && isError) {
      return 'error';
    }
    if (data) {
      return 'ready';
    }
    if (isLoading || isFetching) {
      return 'loading';
    }
    return 'loading';
  }, [activeProviders.length, backendConfigured, data, hasAuthSession, isError, isFetching, isLoading, storageReady, subscriptionsError]);

  const errorMessage = hasAuthSession
    ? (subscriptionsError ??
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
    await refreshSubscriptions();
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['catalogSummary'] }),
      queryClient.invalidateQueries({ queryKey: ['catalogPage'] }),
      queryClient.invalidateQueries({ queryKey: ['rouletteCount'] }),
    ]);
  }, [hasAuthSession, queryClient, refreshSubscriptions, storageReady]);

  return {
    titles,
    totalCount,
    eligibleCount,
    availableServices,
    availableGenres,
    drawGenres,
    lastSyncedAt,
    activeProviders,
    providerKey,
    status,
    isFetchingCatalog: Boolean(
      hasAuthSession && backendConfigured && activeProviders.length > 0 && isFetching,
    ),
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
    queryFn: async ({ signal }) => {
      const fromDb = await fetchCatalogTitleById(titleId, signal);
      if (fromDb) return fromDb;
      return loadTitleById(titleId, signal);
    },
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

  const sortedMissingKey = useMemo(() => [...missingIds].sort().join('|'), [missingIds]);

  const dbBatchQuery = useQuery<Record<string, MediaTitle>>({
    queryKey: ['catalogTitlesBatch', sortedMissingKey] as const,
    networkMode: 'always',
    enabled: Boolean(enabled && hasCatalogBackend() && missingIds.length > 0),
    staleTime: 1000 * 60 * 30,
    gcTime: 1000 * 60 * 60,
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
      staleTime: 1000 * 60 * 30,
      gcTime: 1000 * 60 * 60,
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
