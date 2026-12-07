import { queryClient } from '@/services/queryClient';
import { queryKeys } from '@/services/queryKeys';
import type { MediaTitle } from '@/types/media';

import { createAbortError, hasCatalogBackend, isAbortError, raceWithAbort, request } from './client';
import { TMDB_CACHE_GC_TIME, TMDB_CACHE_STALE_TIME } from './constants';
import {
  extractRegularTmdbSeasons,
  formatMovieRuntime,
  isAnimeTvDetails,
  pickYoutubeTrailerKey,
  resolveTmdbEndpointAndId,
  resolveTvDuration,
  resolveTvProgressMetadata,
  resolveTvTotalEpisodes,
  type TvProgressMetadata,
} from './mappers';
import { CatalogRequestError, type TmdbMediaDetails, type TmdbVideosResponse } from './types';

export function cacheTvProgressMetadata(
  titleId: string,
  details: Pick<
    TmdbMediaDetails,
    'seasons' | 'number_of_episodes' | 'status' | 'in_production' | 'next_episode_to_air'
  >,
  regularSeasons = extractRegularTmdbSeasons(details),
): TvProgressMetadata {
  const metadata = resolveTvProgressMetadata(details, regularSeasons);
  queryClient.setQueryData<TvProgressMetadata>(queryKeys.titleSeriesMetadata(titleId), metadata);
  if (metadata.totalEpisodes !== null) {
    queryClient.setQueryData<number>(queryKeys.titleTotalEpisodes(titleId), metadata.totalEpisodes);
  }
  return metadata;
}

export function cacheTvTotalEpisodes(
  titleId: string,
  details: Pick<TmdbMediaDetails, 'seasons' | 'number_of_episodes'>,
  regularSeasons = extractRegularTmdbSeasons(details),
): number | null {
  const total = resolveTvTotalEpisodes(details, regularSeasons);
  if (total !== null) {
    queryClient.setQueryData<number>(queryKeys.titleTotalEpisodes(titleId), total);
    return total;
  }
  return null;
}

export function getCachedTitleTotalEpisodes(titleId: string): number | null {
  return (
    queryClient.getQueryData<number>(queryKeys.titleTotalEpisodes(titleId)) ??
    queryClient.getQueryData<TvProgressMetadata>(queryKeys.titleSeriesMetadata(titleId))?.totalEpisodes ??
    null
  );
}

export function getCachedTitleSeriesMetadata(titleId: string): TvProgressMetadata | null {
  return queryClient.getQueryData<TvProgressMetadata>(queryKeys.titleSeriesMetadata(titleId)) ?? null;
}

export async function loadTitleSeriesMetadata(
  titleId: string,
  signal?: AbortSignal,
): Promise<TvProgressMetadata | null> {
  const target = resolveTmdbEndpointAndId(titleId);
  if (!target || target.endpoint !== 'tv' || !hasCatalogBackend()) {
    return null;
  }

  try {
    const details = await request<TmdbMediaDetails>(
      `/tv/${target.tmdbId}`,
      { language: 'pt-BR' },
      { signal },
    );
    const regularSeasons = extractRegularTmdbSeasons(details);
    return cacheTvProgressMetadata(titleId, details, regularSeasons);
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) throw createAbortError();
    if (error instanceof CatalogRequestError && error.status === 404 && error.fromUpstream) {
      return null;
    }
    throw error;
  }
}

export function getCachedTitleDuration(title: MediaTitle): string {
  return queryClient.getQueryData<string>(queryKeys.titleDuration(title.id)) ?? title.duration;
}

export async function loadTitleDuration(title: MediaTitle, signal?: AbortSignal): Promise<string> {
  const target = resolveTmdbEndpointAndId(title.id);
  if (!target || !hasCatalogBackend()) {
    return title.duration;
  }

  try {
    const details = await request<TmdbMediaDetails>(
      `/${target.endpoint}/${target.tmdbId}`,
      { language: 'pt-BR' },
      { signal },
    );
    let formatted = title.duration;
    if (target.endpoint === 'movie') {
      if (details.runtime && details.runtime > 0) {
        formatted = formatMovieRuntime(details.runtime);
      }
    } else {
      const regularSeasons = extractRegularTmdbSeasons(details);
      cacheTvProgressMetadata(title.id, details, regularSeasons);
      const titleServices = title.services ?? (title.service ? [title.service] : null);
      const preferEpisodes =
        title.kind === 'Anime' || isAnimeTvDetails(details, titleServices);
      formatted = resolveTvDuration(title.duration, details, regularSeasons, { preferEpisodes });
    }
    return formatted;
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) throw createAbortError();
    if (error instanceof CatalogRequestError && error.status === 404 && error.fromUpstream) {
      return title.duration;
    }
    throw error;
  }
}

export async function fetchTitleDuration(
  title: MediaTitle,
  signal?: AbortSignal,
): Promise<string> {
  if (signal?.aborted) {
    throw createAbortError();
  }
  const cached = queryClient.getQueryData<string>(queryKeys.titleDuration(title.id));
  if (cached) {
    return cached;
  }

  const target = resolveTmdbEndpointAndId(title.id);
  if (!target || !hasCatalogBackend()) {
    return title.duration;
  }

  return raceWithAbort(
    queryClient.fetchQuery<string>({
      queryKey: queryKeys.titleDuration(title.id),
      staleTime: TMDB_CACHE_STALE_TIME,
      gcTime: TMDB_CACHE_GC_TIME,
      queryFn: ({ signal: querySignal }) => loadTitleDuration(title, querySignal),
    }),
    signal,
  );
}

export function getCachedTitleTrailerUrl(title: MediaTitle): string | null {
  return queryClient.getQueryData<string | null>(queryKeys.titleTrailerUrl(title.id)) ?? null;
}

export async function loadTitleTrailerUrl(
  title: MediaTitle,
  signal?: AbortSignal,
): Promise<string | null> {
  const target = resolveTmdbEndpointAndId(title.id);
  if (!target || !hasCatalogBackend()) {
    return null;
  }

  const loadVideos = (language: string) =>
    request<TmdbVideosResponse>(
      `/${target.endpoint}/${target.tmdbId}/videos`,
      { language },
      { signal },
    ).catch((error) => {
      if (signal?.aborted || isAbortError(error)) throw createAbortError();
      return null;
    });
  const ptRes = await loadVideos('pt-BR');
  const videoKey =
    pickYoutubeTrailerKey(ptRes?.results) ??
    pickYoutubeTrailerKey((await loadVideos('en-US'))?.results);
  return videoKey ? `https://www.youtube.com/watch?v=${videoKey}` : null;
}

export async function fetchTitleTrailerUrl(
  title: MediaTitle,
  signal?: AbortSignal,
): Promise<string | null> {
  if (signal?.aborted) {
    throw createAbortError();
  }
  const queryKey = queryKeys.titleTrailerUrl(title.id);
  if (queryClient.getQueryState(queryKey)?.status === 'success') {
    return queryClient.getQueryData<string | null>(queryKey) ?? null;
  }

  const target = resolveTmdbEndpointAndId(title.id);
  if (!target || !hasCatalogBackend()) {
    return null;
  }

  return raceWithAbort(
    queryClient.fetchQuery<string | null>({
      queryKey,
      staleTime: TMDB_CACHE_STALE_TIME,
      gcTime: TMDB_CACHE_GC_TIME,
      queryFn: ({ signal: querySignal }) => loadTitleTrailerUrl(title, querySignal),
    }),
    signal,
  );
}
