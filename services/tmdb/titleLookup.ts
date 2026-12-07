import { CATALOG } from '@/constants/fallbackCatalog';
import { getSessionQueryCacheVersion, queryClient } from '@/services/queryClient';
import { queryKeys } from '@/services/queryKeys';
import type { MediaTitle } from '@/types/media';

import { createAbortError, hasCatalogBackend, isAbortError, raceWithAbort, request } from './client';
import { TMDB_CACHE_GC_TIME, TMDB_CACHE_STALE_TIME } from './constants';
import {
  extractRegularTmdbSeasons,
  formatMovieRuntime,
  isAnimeTvDetails,
  mapMedia,
  resolveTmdbEndpointAndId,
  resolveTvDuration,
} from './mappers';
import { extractProvidersFromDetails } from './providers';
import { cacheTvProgressMetadata } from './titleMetadata';
import { CatalogBackendNotConfiguredError, CatalogRequestError, type TmdbMediaDetails } from './types';

export function findCachedRelatedTitle(id: string): MediaTitle | undefined {
  return (
    queryClient.getQueryData<MediaTitle>(queryKeys.relatedTitle(id)) ??
    queryClient.getQueryData<MediaTitle>(queryKeys.titleById(id))
  );
}

export async function loadTitleById(titleId: string, signal?: AbortSignal): Promise<MediaTitle | null> {
  const cachedRelated = queryClient.getQueryData<MediaTitle>(queryKeys.relatedTitle(titleId));
  if (cachedRelated) return cachedRelated;

  const staticMatch = CATALOG.find((item) => item.id === titleId) ?? null;
  const target = resolveTmdbEndpointAndId(titleId);
  if (!target) return staticMatch;
  if (!hasCatalogBackend()) {
    if (staticMatch) return staticMatch;
    throw new CatalogBackendNotConfiguredError();
  }

  const cacheVersion = getSessionQueryCacheVersion();
  try {
    const details = await request<TmdbMediaDetails>(
      `/${target.endpoint}/${target.tmdbId}`,
      { language: 'pt-BR', append_to_response: 'watch/providers' },
      { signal },
    );
    if (signal?.aborted || cacheVersion !== getSessionQueryCacheVersion()) throw createAbortError();
    const genreIds = (details.genres ?? [])
      .map((g) => g.id)
      .filter((id): id is number => typeof id === 'number');
    const providers = extractProvidersFromDetails(details);
    let tvDuration = '';
    if (target.endpoint === 'movie') {
      if (details.runtime && details.runtime > 0) {
        queryClient.setQueryData<string>(
          queryKeys.titleDuration(titleId),
          formatMovieRuntime(details.runtime),
        );
      }
    } else {
      const regularSeasons = extractRegularTmdbSeasons(details);
      cacheTvProgressMetadata(titleId, details, regularSeasons);
      const preferEpisodes =
        staticMatch?.kind === 'Anime' ||
        isAnimeTvDetails({ ...details, genre_ids: genreIds }, providers);
      tvDuration = resolveTvDuration('', details, regularSeasons, { preferEpisodes });
      if (tvDuration) {
        queryClient.setQueryData<string>(queryKeys.titleDuration(titleId), tvDuration);
      }
    }
    const mapped = mapMedia(
      { ...details, id: details.id ?? Number(target.tmdbId), genre_ids: genreIds },
      target.endpoint,
      providers,
    );
    const resolved =
      mapped.id === titleId
        ? mapped
        : { ...mapped, id: titleId, ...(tvDuration ? { duration: tvDuration } : {}) };
    queryClient.setQueryData<MediaTitle>(queryKeys.relatedTitle(titleId), resolved);
    return resolved;
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) throw createAbortError();
    if (error instanceof CatalogRequestError && error.status === 404 && error.fromUpstream) {
      return staticMatch;
    }
    throw error;
  }
}

export async function fetchTitleById(
  titleId: string,
  signal?: AbortSignal,
): Promise<MediaTitle | null> {
  if (signal?.aborted) {
    throw createAbortError();
  }
  const cached = findCachedRelatedTitle(titleId);
  if (cached) return cached;

  return raceWithAbort(
    queryClient.fetchQuery<MediaTitle | null>({
      queryKey: queryKeys.titleById(titleId),
      networkMode: 'always',
      retry: 0,
      staleTime: TMDB_CACHE_STALE_TIME,
      gcTime: TMDB_CACHE_GC_TIME,
      queryFn: ({ signal: querySignal }) => loadTitleById(titleId, querySignal),
    }),
    signal,
  );
}
