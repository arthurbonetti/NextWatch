import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo } from 'react';

import { getAllGenres, getDrawGenres, getTitleServices } from '@/constants/catalog';
import { CATALOG } from '@/constants/fallbackCatalog';
import { useAuth } from '@/contexts/AuthContext';
import { useContentRating } from '@/hooks/useContentRating';
import { useSubscriptions } from '@/hooks/useSubscriptions';
import { queryKeys } from '@/services/queryKeys';
import { type CatalogSummary, fetchCatalogSummary } from '@/services/repositories/catalogRepo';
import { hasCatalogBackend } from '@/services/tmdb/client';
import type { MediaTitle } from '@/types/media';
import { isEligibleForDraw } from '@/utils/roulette';

import { EMPTY_STRINGS, EMPTY_TITLES } from './emptyValues';

export type CatalogStatus = 'loading' | 'ready' | 'needs-api-key' | 'error';

export function useCatalog() {
  const { token } = useAuth();
  const hasAuthSession = Boolean(token);
  const { effectiveRating, ratingScope, isError: ratingError, retry: retryRating } = useContentRating();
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
  const summaryKey = useMemo(() => queryKeys.catalogSummary(providerKey, ratingScope), [providerKey, ratingScope]);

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
    enabled: Boolean(hasAuthSession && ratingScope && backendConfigured && storageReady && activeProviders.length > 0),
    staleTime: 1000 * 60 * 15,
    gcTime: 1000 * 60 * 60,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
    queryFn: ({ signal }) => fetchCatalogSummary(activeProviders, signal),
  });

  const fallbackMeta = useMemo(() => {
    if (backendConfigured || !hasAuthSession || effectiveRating !== 18 || activeProviders.length === 0) return null;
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
  }, [activeProviders, backendConfigured, effectiveRating, hasAuthSession]);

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
    if (ratingError && !ratingScope) return 'error';
    if (!storageReady || !ratingScope) {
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
  }, [activeProviders.length, backendConfigured, data, hasAuthSession, isError, isFetching, isLoading, ratingError, ratingScope, storageReady, subscriptionsError]);

  const errorMessage = hasAuthSession
    ? (subscriptionsError ??
      ((ratingError && !ratingScope) || (isError && !isFetching) ? 'Não foi possível atualizar o catálogo.' : null))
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
      (effectiveRating === 18
        ? queryClient.getQueryData<MediaTitle>(queryKeys.titleById(id)) ??
          queryClient.getQueryData<MediaTitle>(queryKeys.relatedTitle(id))
        : undefined),
    [effectiveRating, queryClient, titlesById],
  );

  const refreshCatalog = useCallback(async () => {
    if (!hasAuthSession || !storageReady) return;
    await Promise.all([refreshSubscriptions(), retryRating()]);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['catalogSummary'] }),
      queryClient.invalidateQueries({ queryKey: ['dailyCatalogTitles'] }),
      queryClient.invalidateQueries({ queryKey: ['catalogPage'] }),
      queryClient.invalidateQueries({ queryKey: ['rouletteCount'] }),
    ]);
  }, [hasAuthSession, queryClient, refreshSubscriptions, retryRating, storageReady]);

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
    ratingScope,
    status,
    isFetchingCatalog: Boolean(
      hasAuthSession && backendConfigured && activeProviders.length > 0 && isFetching,
    ),
    errorMessage,
    refreshCatalog,
    findTitle,
  };
}
