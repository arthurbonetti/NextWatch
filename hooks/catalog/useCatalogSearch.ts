import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { queryKeys } from '@/services/queryKeys';
import { searchCatalogTitles } from '@/services/tmdb/search';
import type { CatalogSearchResult } from '@/services/tmdb/types';
import type { MediaTitle } from '@/types/media';

import { EMPTY_TITLES } from './emptyValues';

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
