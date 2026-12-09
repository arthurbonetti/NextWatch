import { useInfiniteQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ViewToken } from 'react-native';

import type { MaterialIconName } from '@/components/atoms/AppIcon';
import {
  getTitleAverageRating,
  getTitleServices,
} from '@/constants/catalog';
import { useAuth } from '@/contexts/AuthContext';
import { useCatalog, useCatalogSearch, useTitleDurationPrefetch } from '@/hooks/useCatalog';
import { useSubscriptions } from '@/hooks/useSubscriptions';
import { queryKeys } from '@/services/queryKeys';
import { type CatalogPageResult, fetchCatalogPage } from '@/services/repositories/catalogRepo';
import { hasCatalogBackend } from '@/services/tmdb/index';
import type { MediaKind, MediaTitle } from '@/types/media';
import {
  getSearchRelevanceScoreForPreparedQuery,
  prepareSearchQuery,
} from '@/utils/catalogSearch';
import { type ExploreSortOption, sortExploreTitles } from '@/utils/exploreSort';
import {
  computeWindowedSlice,
  extractVisibleIndexRange,
  type VisibleIndexRange,
} from '@/utils/ratingSummaryWindow';

export type RatingFilter = 'Qualquer nota' | '6+' | '7+' | '8+';
export type SortOption = ExploreSortOption;

const PAGE_SIZE = 30;
const SEARCH_DEBOUNCE_MS = 350;

export const EXPLORE_SORT_OPTIONS: { value: SortOption; label: string; icon: MaterialIconName }[] = [
  { value: 'default', label: 'Mais populares', icon: 'trending-up' },
  { value: 'rating', label: 'Maior nota', icon: 'star' },
  { value: 'year', label: 'Mais recentes', icon: 'schedule' },
  { value: 'title', label: 'A–Z', icon: 'sort-by-alpha' },
  { value: 'title_desc', label: 'Z–A', icon: 'sort-by-alpha' },
];

export type ActiveFilterChip = {
  key: string;
  label: string;
  service?: string;
  onRemove: () => void;
};

/**
 * Gerencia busca, filtros, ordenação, paginação infinita no banco e prefetch de duração
 * do catálogo na tela Explorar (`app/(tabs)/explore.tsx`).
 */
export function useExploreCatalog() {
  const { token } = useAuth();
  const hasAuthSession = Boolean(token);
  const backendConfigured = hasCatalogBackend();
  const {
    titles: summaryTitles,
    totalCount: summaryTotalCount,
    availableServices,
    availableGenres,
    activeProviders,
    ratingScope,
    status: catalogStatus,
    isFetchingCatalog,
    errorMessage: catalogError,
    refreshCatalog,
  } = useCatalog();
  const { subscriptions, storageReady } = useSubscriptions();
  const { prefetchDurations, getDuration } = useTitleDurationPrefetch();

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'Todos' | MediaKind>('Todos');
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>('Qualquer nota');
  const [sortBy, setSortBy] = useState<SortOption>('default');
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const [visibleRange, setVisibleRange] = useState<VisibleIndexRange | null>(null);

  useEffect(() => {
    const trimmed = search.trim();
    if (!trimmed) {
      setDebouncedSearch('');
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedSearch(trimmed);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const {
    results: remoteResults,
    isSearching: searchLoading,
    isMatch: remoteSearchMatched,
    errorMessage: searchError,
    retrySearch,
  } = useCatalogSearch(search);

  const activeServices = useMemo(
    () => new Set(subscriptions.filter((item) => item.active).map((item) => item.provider)),
    [subscriptions],
  );

  const serviceNames = useMemo(() => {
    const availableSet = new Set(availableServices);
    const activeOrdered = subscriptions
      .filter((item) => item.active && (availableSet.size === 0 || availableSet.has(item.provider)))
      .map((item) => item.provider);
    return Array.from(new Set(activeOrdered));
  }, [availableServices, subscriptions]);

  const effectiveSelectedServices = useMemo(
    () => selectedServices.filter((service) => serviceNames.includes(service)),
    [selectedServices, serviceNames],
  );

  const effectiveSelectedGenres = useMemo(
    () => selectedGenres.filter((genre) => availableGenres.includes(genre)),
    [availableGenres, selectedGenres],
  );

  const targetProviders = useMemo(
    () => (effectiveSelectedServices.length > 0 ? effectiveSelectedServices : activeProviders),
    [activeProviders, effectiveSelectedServices],
  );
  const targetProvidersKey = useMemo(() => [...targetProviders].sort().join('|'), [targetProviders]);
  const minRating = ratingFilter === 'Qualquer nota' ? 0 : Number(ratingFilter.replace('+', ''));
  const filtersKey = useMemo(
    () =>
      JSON.stringify({
        kindFilter,
        genres: [...effectiveSelectedGenres].sort(),
        minRating,
        search: debouncedSearch.toLocaleLowerCase(),
        sortBy,
      }),
    [debouncedSearch, effectiveSelectedGenres, kindFilter, minRating, sortBy],
  );

  const pageQuery = useInfiniteQuery<CatalogPageResult>({
    queryKey: queryKeys.catalogPage(targetProvidersKey, filtersKey, ratingScope),
    networkMode: 'always',
    enabled: Boolean(hasAuthSession && ratingScope && backendConfigured && storageReady && targetProviders.length > 0),
    initialPageParam: 0,
    staleTime: 1000 * 60 * 15,
    gcTime: 1000 * 60 * 60,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
    queryFn: ({ pageParam, signal }) =>
      fetchCatalogPage(
        {
          providers: targetProviders,
          kind: kindFilter,
          genres: effectiveSelectedGenres,
          minRating,
          search: debouncedSearch,
          sort: sortBy,
          limit: PAGE_SIZE,
          offset: typeof pageParam === 'number' ? pageParam : 0,
        },
        signal,
      ),
    getNextPageParam: (lastPage, allPages) => {
      if (!lastPage.hasMore) return undefined;
      return allPages.reduce((sum, page) => sum + page.titles.length, 0);
    },
  });

  const handlePullRefresh = useCallback(async () => {
    setPullRefreshing(true);
    try {
      await Promise.all([
        refreshCatalog(),
        hasAuthSession && ratingScope && remoteSearchMatched ? retrySearch() : undefined,
      ]);
    } finally {
      setPullRefreshing(false);
    }
  }, [hasAuthSession, ratingScope, refreshCatalog, remoteSearchMatched, retrySearch]);

  const handleSearchChange = useCallback((nextSearch: string) => {
    setSearch(nextSearch);
  }, []);

  const toggleService = useCallback((service: string) => {
    setSelectedServices((current) =>
      current.includes(service)
        ? current.filter((item) => item !== service)
        : [...current, service],
    );
  }, []);

  const toggleGenre = useCallback((genre: string) => {
    setSelectedGenres((current) =>
      current.includes(genre) ? current.filter((item) => item !== genre) : [...current, genre],
    );
  }, []);

  const hasFilterCriteria =
    kindFilter !== 'Todos' ||
    effectiveSelectedGenres.length > 0 ||
    effectiveSelectedServices.length > 0 ||
    ratingFilter !== 'Qualquer nota';
  const activeSheetFilterCount =
    effectiveSelectedServices.length +
    effectiveSelectedGenres.length +
    Number(ratingFilter !== 'Qualquer nota') +
    Number(sortBy !== 'default');
  const hasActiveFilter = hasFilterCriteria || search.trim().length > 0;
  const hasResettableFilters = hasFilterCriteria || sortBy !== 'default';

  const clearAllFilters = useCallback(() => {
    setKindFilter('Todos');
    setSelectedGenres([]);
    setSelectedServices([]);
    setRatingFilter('Qualquer nota');
    setSortBy('default');
  }, []);

  const localFallbackTitles = useMemo(() => {
    if (backendConfigured) return [] as MediaTitle[];
    return summaryTitles.filter((title) =>
      getTitleServices(title).some((service) => activeServices.has(service)),
    );
  }, [activeServices, backendConfigured, summaryTitles]);

  const dbPagesTitles = useMemo(() => {
    if (!backendConfigured || !pageQuery.data?.pages.length) return [] as MediaTitle[];
    const dedup = new Map<string, MediaTitle>();
    for (const page of pageQuery.data.pages) {
      for (const title of page.titles) {
        if (!dedup.has(title.id)) dedup.set(title.id, title);
      }
    }
    return Array.from(dedup.values());
  }, [backendConfigured, pageQuery.data?.pages]);

  const results = useMemo(() => {
    const rawQuery = search.trim();
    const preparedQuery = prepareSearchQuery(rawQuery);
    const hasQuery = preparedQuery.normalized.length > 0;

    if (!backendConfigured) {
      const scoreById = new Map<string, number>();
      const localMatched = hasQuery
        ? localFallbackTitles.filter((title) => {
            const score = getSearchRelevanceScoreForPreparedQuery(title, preparedQuery);
            if (score > 0) {
              scoreById.set(title.id, score);
              return true;
            }
            return false;
          })
        : localFallbackTitles;

      const filtered = localMatched.filter((title) => {
        const matchesKind = kindFilter === 'Todos' || title.kind === kindFilter;
        const matchesGenre =
          effectiveSelectedGenres.length === 0 ||
          effectiveSelectedGenres.every((genre) => title.genres.includes(genre));
        const matchesService =
          effectiveSelectedServices.length === 0 ||
          getTitleServices(title).some((service) => effectiveSelectedServices.includes(service));
        const matchesRating = minRating <= 0 || getTitleAverageRating(title) >= minRating;
        return matchesKind && matchesGenre && matchesService && matchesRating;
      });

      return sortExploreTitles(filtered, sortBy, {
        hasQuery,
        scoreById,
        fallbackScore: (title) => getSearchRelevanceScoreForPreparedQuery(title, preparedQuery),
      });
    }

    const baseTitles = dbPagesTitles;
    const hasRemoteMerge = rawQuery.length >= 2 && remoteSearchMatched && remoteResults.length > 0;
    if (!hasRemoteMerge) {
      if (hasQuery && sortBy === 'default') {
        return sortExploreTitles(baseTitles, sortBy, {
          hasQuery: true,
          fallbackScore: (title) => getSearchRelevanceScoreForPreparedQuery(title, preparedQuery),
        });
      }
      return baseTitles;
    }

    const mergedById = new Map<string, MediaTitle>();
    for (const item of baseTitles) {
      mergedById.set(item.id, item);
    }
    for (const item of remoteResults) {
      const matchesKind = kindFilter === 'Todos' || item.kind === kindFilter;
      const matchesGenre =
        effectiveSelectedGenres.length === 0 ||
        effectiveSelectedGenres.every((genre) => item.genres.includes(genre));
      const matchesService =
        effectiveSelectedServices.length === 0 ||
        getTitleServices(item).some((service) => effectiveSelectedServices.includes(service));
      const matchesRating = minRating <= 0 || getTitleAverageRating(item) >= minRating;
      if (!matchesKind || !matchesGenre || !matchesService || !matchesRating) continue;
      if (!mergedById.has(item.id) || item.providerRegion === 'BR') {
        mergedById.set(item.id, item);
      }
    }

    return sortExploreTitles(Array.from(mergedById.values()), sortBy, {
      hasQuery: true,
      fallbackScore: (title) => getSearchRelevanceScoreForPreparedQuery(title, preparedQuery),
    });
  }, [
    backendConfigured,
    dbPagesTitles,
    effectiveSelectedGenres,
    effectiveSelectedServices,
    kindFilter,
    localFallbackTitles,
    minRating,
    remoteResults,
    remoteSearchMatched,
    search,
    sortBy,
  ]);

  const dbTotalCount = pageQuery.data?.pages[0]?.totalCount ?? 0;
  const totalAvailableCount = backendConfigured ? summaryTotalCount : localFallbackTitles.length;
  const totalResultsCount = !backendConfigured
    ? results.length
    : search.trim().length >= 2 && remoteSearchMatched && remoteResults.length > 0
      ? Math.max(dbTotalCount, results.length)
      : dbTotalCount;

  const isInitialCatalogLoading =
    results.length === 0 &&
    (!storageReady ||
      (activeServices.size > 0 &&
        (backendConfigured
          ? pageQuery.isPending || (pageQuery.isFetching && !pageQuery.data) || catalogStatus === 'loading'
          : catalogStatus === 'loading' || isFetchingCatalog)));

  const exploreError =
    catalogError ??
    (backendConfigured && pageQuery.isError && !pageQuery.isFetching
      ? 'Não foi possível carregar os títulos do catálogo.'
      : null);

  const isSortedByRelevance = sortBy === 'default' && search.trim().length > 0;
  const activeSortLabel = isSortedByRelevance
    ? 'Relevância'
    : (EXPLORE_SORT_OPTIONS.find((opt) => opt.value === sortBy)?.label ?? 'Mais populares');

  const activeFilterChips = useMemo<ActiveFilterChip[]>(() => {
    const chips: ActiveFilterChip[] = [];
    for (const service of effectiveSelectedServices) {
      chips.push({
        key: `service-${service}`,
        label: service,
        service,
        onRemove: () => toggleService(service),
      });
    }
    for (const genre of effectiveSelectedGenres) {
      chips.push({
        key: `genre-${genre}`,
        label: genre,
        onRemove: () => toggleGenre(genre),
      });
    }
    if (ratingFilter !== 'Qualquer nota') {
      chips.push({
        key: `rating-${ratingFilter}`,
        label: `Nota ${ratingFilter}`,
        onRemove: () => setRatingFilter('Qualquer nota'),
      });
    }
    if (sortBy !== 'default') {
      chips.push({
        key: `sort-${sortBy}`,
        label: activeSortLabel,
        onRemove: () => setSortBy('default'),
      });
    }
    return chips;
  }, [
    activeSortLabel,
    effectiveSelectedGenres,
    effectiveSelectedServices,
    ratingFilter,
    sortBy,
    toggleGenre,
    toggleService,
  ]);

  useEffect(() => {
    setVisibleRange(null);
  }, [
    effectiveSelectedGenres,
    effectiveSelectedServices,
    kindFilter,
    ratingFilter,
    search,
    sortBy,
  ]);

  const visibleRatingIds = useMemo(
    () =>
      computeWindowedSlice(results, visibleRange, {
        initialCount: 12,
        lookaheadBefore: 2,
        lookaheadAfter: 8,
      }).map((item) => item.id),
    [results, visibleRange],
  );

  useEffect(() => {
    prefetchDurations(results.slice(0, 14));
  }, [prefetchDurations, results]);

  const handleViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<MediaTitle>[] }) => {
      prefetchDurations(
        viewableItems
          .map((entry) => entry.item)
          .filter((item): item is MediaTitle => Boolean(item)),
      );
      const nextRange = extractVisibleIndexRange(viewableItems);
      setVisibleRange((prev) => {
        if (prev === null && nextRange === null) return prev;
        if (prev && nextRange && prev.start === nextRange.start && prev.end === nextRange.end) {
          return prev;
        }
        return nextRange;
      });
    },
    [prefetchDurations],
  );

  const loadMore = useCallback(() => {
    if (!backendConfigured || !pageQuery.hasNextPage || pageQuery.isFetchingNextPage) return;
    void pageQuery.fetchNextPage();
  }, [backendConfigured, pageQuery]);

  return {
    search,
    handleSearchChange,
    kindFilter,
    setKindFilter,
    genres: availableGenres,
    serviceNames,
    selectedServices: effectiveSelectedServices,
    setSelectedServices,
    toggleService,
    selectedGenres: effectiveSelectedGenres,
    setSelectedGenres,
    toggleGenre,
    ratingFilter,
    setRatingFilter,
    sortBy,
    setSortBy,
    activeSortLabel,
    isSortedByRelevance,
    clearAllFilters,
    activeServicesCount: activeServices.size,
    availableTitles: results,
    results,
    totalAvailableCount,
    totalResultsCount,
    hasNextPage: Boolean(backendConfigured && pageQuery.hasNextPage),
    isFetchingNextPage: Boolean(backendConfigured && pageQuery.isFetchingNextPage),
    loadMore,
    visibleRatingIds,
    activeFilterChips,
    activeSheetFilterCount,
    hasActiveFilter,
    hasResettableFilters,
    isInitialCatalogLoading,
    isFetchingCatalog: Boolean(isFetchingCatalog || (backendConfigured && pageQuery.isFetching && !pageQuery.isFetchingNextPage)),
    searchLoading,
    searchError,
    catalogError: exploreError,
    retrySearch,
    pullRefreshing,
    handlePullRefresh,
    getDuration,
    handleViewableItemsChanged,
  };
}
