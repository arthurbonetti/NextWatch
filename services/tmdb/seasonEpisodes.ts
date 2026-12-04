import { queryClient } from '@/services/queryClient';
import { queryKeys } from '@/services/queryKeys';
import type { EpisodeSummary } from '@/types/media';

import { createAbortError, hasCatalogBackend, isAbortError, raceWithAbort, request } from './client';
import { TMDB_CACHE_GC_TIME, TMDB_CACHE_STALE_TIME } from './constants';
import { resolveTmdbEndpointAndId } from './mappers';
import type { TmdbSeasonDetailsResponse } from './types';

export function getCachedTvSeasonEpisodes(
  titleId: string,
  seasonNumber: number,
): EpisodeSummary[] | null {
  return (
    queryClient.getQueryData<EpisodeSummary[]>(queryKeys.seasonEpisodes(titleId, seasonNumber)) ??
    null
  );
}

export async function loadTvSeasonEpisodes(
  titleId: string,
  seasonNumber: number,
  options?: { throwOnError?: boolean; signal?: AbortSignal },
): Promise<EpisodeSummary[]> {
  const target = resolveTmdbEndpointAndId(titleId);
  if (!target || target.endpoint !== 'tv' || !hasCatalogBackend()) {
    return [];
  }

  try {
    const res = await request<TmdbSeasonDetailsResponse>(
      `/tv/${target.tmdbId}/season/${seasonNumber}`,
      { language: 'pt-BR' },
      { signal: options?.signal },
    );
    return (res.episodes ?? [])
      .filter((ep) => typeof ep.episode_number === 'number' && ep.episode_number > 0)
      .map((ep) => ({
        episodeNumber: ep.episode_number!,
        name: ep.name?.trim() || `Episódio ${ep.episode_number}`,
        runtime: typeof ep.runtime === 'number' && ep.runtime > 0 ? ep.runtime : null,
        airDate: ep.air_date ?? null,
        voteAverage:
          typeof ep.vote_average === 'number' && ep.vote_average > 0
            ? Number(ep.vote_average.toFixed(1))
            : null,
      }));
  } catch (error) {
    if (options?.signal?.aborted || isAbortError(error)) throw createAbortError();
    if (options?.throwOnError) {
      throw error;
    }
    return [];
  }
}

export async function fetchTvSeasonEpisodes(
  titleId: string,
  seasonNumber: number,
  options?: { throwOnError?: boolean; signal?: AbortSignal },
): Promise<EpisodeSummary[]> {
  if (options?.signal?.aborted) {
    throw createAbortError();
  }
  const cached = getCachedTvSeasonEpisodes(titleId, seasonNumber);
  if (cached) return cached;

  const target = resolveTmdbEndpointAndId(titleId);
  if (!target || target.endpoint !== 'tv' || !hasCatalogBackend()) {
    return [];
  }

  return raceWithAbort(
    queryClient.fetchQuery<EpisodeSummary[]>({
      queryKey: queryKeys.seasonEpisodes(titleId, seasonNumber),
      staleTime: TMDB_CACHE_STALE_TIME,
      gcTime: TMDB_CACHE_GC_TIME,
      queryFn: ({ signal }) => loadTvSeasonEpisodes(titleId, seasonNumber, { ...options, signal }),
    }),
    options?.signal,
  );
}
