import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { queryKeys } from '@/services/queryKeys';
import { TMDB_CACHE_GC_TIME, TMDB_CACHE_STALE_TIME } from '@/services/tmdb/constants';
import { loadTvSeasonEpisodes } from '@/services/tmdb/seasonEpisodes';
import { loadRichTitleDetails } from '@/services/tmdb/titleDetails';
import { loadTitleDuration, loadTitleTrailerUrl } from '@/services/tmdb/titleMetadata';
import type { EpisodeSummary, MediaTitle, RichTitleDetails, SeasonSummary } from '@/types/media';

import { EMPTY_TITLES } from './emptyValues';
import { useVisibleCatalogTitles } from './useVisibleCatalogTitles';

const EMPTY_EPISODES: EpisodeSummary[] = [];

export function useTitleDetails(title: MediaTitle | undefined) {
  const queryClient = useQueryClient();
  const titleId = title?.id ?? '';

  const query = useQuery<RichTitleDetails | null>({
    queryKey: queryKeys.titleDetails(titleId),
    networkMode: 'always',
    enabled: Boolean(titleId),
    staleTime: TMDB_CACHE_STALE_TIME,
    gcTime: TMDB_CACHE_GC_TIME,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 0,
    queryFn: ({ signal }) =>
      title
        ? loadRichTitleDetails(title, { throwOnError: true, signal })
        : Promise.resolve(null),
  });

  const similarTitles = query.data?.similarTitles ?? EMPTY_TITLES;
  const similarIds = useMemo(() => similarTitles.map((item) => item.id), [similarTitles]);
  const { unrestricted, visibleById } = useVisibleCatalogTitles(similarIds);
  const details = useMemo(() => {
    if (!query.data || unrestricted) return query.data ?? null;
    return {
      ...query.data,
      similarTitles: similarTitles.filter((item) => visibleById?.has(item.id)),
    };
  }, [query.data, similarTitles, unrestricted, visibleById]);

  const cachedDuration = title
    ? (queryClient.getQueryData<string>(queryKeys.titleDuration(title.id)) ?? title.duration)
    : '';

  return {
    details,
    cachedDuration,
    isLoading: query.isLoading || (query.isFetching && query.data === undefined),
    error:
      query.error && !query.isFetching
        ? 'Não foi possível carregar detalhes adicionais no momento.'
        : null,
    refetch: query.refetch,
  };
}

export function useTitleQuickDetails(title: MediaTitle | null) {
  const titleId = title?.id ?? '';

  const durationQuery = useQuery<string>({
    queryKey: queryKeys.titleDuration(titleId),
    enabled: Boolean(title),
    staleTime: TMDB_CACHE_STALE_TIME,
    gcTime: TMDB_CACHE_GC_TIME,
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
    staleTime: TMDB_CACHE_STALE_TIME,
    gcTime: TMDB_CACHE_GC_TIME,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 0,
    queryFn: ({ signal }) =>
      title ? loadTitleTrailerUrl(title, signal) : Promise.resolve(null),
  });

  const duration = title
    ? (durationQuery.data ?? title.duration)
    : undefined;
  const trailerUrl = title ? (trailerQuery.data ?? null) : null;

  return {
    duration,
    trailerUrl,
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
    staleTime: TMDB_CACHE_STALE_TIME,
    gcTime: TMDB_CACHE_GC_TIME,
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
        const cached = queryClient.getQueryData<EpisodeSummary[]>(
          queryKeys.seasonEpisodes(titleId, season.seasonNumber),
        );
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
