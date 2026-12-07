import { sanitizeTmdbPath } from '@/constants/catalog';
import { getSessionQueryCacheVersion, queryClient } from '@/services/queryClient';
import { queryKeys } from '@/services/queryKeys';
import type { CastMember, MediaTitle, RichTitleDetails, SeasonSummary } from '@/types/media';

import { createAbortError, hasCatalogBackend, isAbortError, raceWithAbort, request } from './client';
import { TMDB_CACHE_GC_TIME, TMDB_CACHE_STALE_TIME, TMDB_STATUS_LABELS } from './constants';
import {
  extractBrCertification,
  extractRegularTmdbSeasons,
  formatMovieRuntime,
  isAnimeTvDetails,
  mapMedia,
  pickYoutubeTrailerKey,
  resolveTmdbEndpointAndId,
  resolveTvDuration,
} from './mappers';
import { extractProvidersFromDetails } from './providers';
import { cacheTvProgressMetadata, fetchTitleTrailerUrl } from './titleMetadata';
import type { TmdbMediaDetails } from './types';

export function getCachedRichTitleDetails(titleId: string): RichTitleDetails | null {
  return queryClient.getQueryData<RichTitleDetails>(queryKeys.titleDetails(titleId)) ?? null;
}

export async function loadRichTitleDetails(
  title: MediaTitle,
  options?: { throwOnError?: boolean; signal?: AbortSignal },
): Promise<RichTitleDetails | null> {
  const target = resolveTmdbEndpointAndId(title.id);
  if (!target || !hasCatalogBackend()) {
    return null;
  }

  const cacheVersion = getSessionQueryCacheVersion();
  try {
    const append =
      target.endpoint === 'tv'
        ? 'videos,credits,recommendations,similar,content_ratings,watch/providers'
        : 'videos,credits,recommendations,similar,release_dates,watch/providers';

    const details = await request<TmdbMediaDetails>(
      `/${target.endpoint}/${target.tmdbId}`,
      { language: 'pt-BR', append_to_response: append },
      { signal: options?.signal },
    );
    if (options?.signal?.aborted || cacheVersion !== getSessionQueryCacheVersion()) throw createAbortError();

    const providers = extractProvidersFromDetails(details);
    const regularSeasons =
      target.endpoint === 'tv' ? extractRegularTmdbSeasons(details) : [];

    let duration = title.duration;
    if (target.endpoint === 'movie') {
      if (details.runtime && details.runtime > 0) {
        duration = formatMovieRuntime(details.runtime);
      }
    } else {
      cacheTvProgressMetadata(title.id, details, regularSeasons);
      const fallbackServices = title.services ?? (title.service ? [title.service] : null);
      const preferEpisodes =
        title.kind === 'Anime' ||
        isAnimeTvDetails(
          details,
          providers && providers.length > 0 ? providers : fallbackServices,
        );
      duration = resolveTvDuration(title.duration, details, regularSeasons, { preferEpisodes });
    }
    if (duration) {
      queryClient.setQueryData<string>(queryKeys.titleDuration(title.id), duration);
    }

    const rawEpRuntime =
      details.episode_run_time?.find((val) => typeof val === 'number' && val > 0) ??
      (details.last_episode_to_air?.runtime && details.last_episode_to_air.runtime > 0
        ? details.last_episode_to_air.runtime
        : null);
    const episodeDuration = rawEpRuntime ? `${rawEpRuntime}min/ep` : null;

    const videoKey = pickYoutubeTrailerKey(details.videos?.results);
    let trailerUrl = videoKey ? `https://www.youtube.com/watch?v=${videoKey}` : null;
    if (trailerUrl) {
      queryClient.setQueryData<string | null>(queryKeys.titleTrailerUrl(title.id), trailerUrl);
    } else {
      trailerUrl = await fetchTitleTrailerUrl(title, options?.signal);
      if (options?.signal?.aborted || cacheVersion !== getSessionQueryCacheVersion()) throw createAbortError();
    }

    const cast: CastMember[] = (details.credits?.cast ?? [])
      .filter((member) => Boolean(member.name?.trim()))
      .slice(0, 14)
      .map((member) => ({
        id: member.id,
        name: member.name!.trim(),
        character: member.character?.trim() || '',
        profilePath: sanitizeTmdbPath(member.profile_path),
      }));

    const seasons: SeasonSummary[] = regularSeasons.map((season) => ({
      seasonNumber: season.season_number!,
      name: season.name?.trim() || `Temporada ${season.season_number}`,
      episodeCount: season.episode_count ?? 0,
      voteAverage:
        typeof season.vote_average === 'number' && season.vote_average > 0
          ? Number(season.vote_average.toFixed(1))
          : null,
      airDate: season.air_date ?? null,
      posterPath: sanitizeTmdbPath(season.poster_path),
    }));

    const rawRelated = [
      ...(details.recommendations?.results ?? []),
      ...(details.similar?.results ?? []),
    ];
    const seenRelatedIds = new Set<number>([Number(target.tmdbId)]);
    const similarTitles: MediaTitle[] = [];
    for (const item of rawRelated) {
      if (!item?.id || seenRelatedIds.has(item.id)) continue;
      seenRelatedIds.add(item.id);
      const mapped = mapMedia(item, target.endpoint, null);
      queryClient.setQueryData<MediaTitle>(queryKeys.relatedTitle(mapped.id), mapped);
      queryClient.setQueryData<MediaTitle>(queryKeys.titleById(mapped.id), mapped);
      similarTitles.push(mapped);
      if (similarTitles.length >= 14) break;
    }

    return {
      duration,
      episodeDuration,
      statusLabel: details.status ? (TMDB_STATUS_LABELS[details.status] ?? null) : null,
      certification: extractBrCertification(target.endpoint, details),
      voteCount:
        typeof details.vote_count === 'number' && details.vote_count > 0
          ? details.vote_count
          : null,
      homepage: typeof details.homepage === 'string' && details.homepage.trim() ? details.homepage.trim() : null,
      trailerUrl,
      providers,
      cast,
      seasons,
      similarTitles,
    };
  } catch (error) {
    if (options?.signal?.aborted || isAbortError(error)) throw createAbortError();
    if (options?.throwOnError) {
      throw error;
    }
    return null;
  }
}

export async function fetchRichTitleDetails(
  title: MediaTitle,
  options?: { throwOnError?: boolean; signal?: AbortSignal },
): Promise<RichTitleDetails | null> {
  if (options?.signal?.aborted) {
    throw createAbortError();
  }
  const cached = getCachedRichTitleDetails(title.id);
  if (cached) return cached;

  const target = resolveTmdbEndpointAndId(title.id);
  if (!target || !hasCatalogBackend()) {
    return null;
  }

  return raceWithAbort(
    queryClient.fetchQuery<RichTitleDetails | null>({
      queryKey: queryKeys.titleDetails(title.id),
      staleTime: TMDB_CACHE_STALE_TIME,
      gcTime: TMDB_CACHE_GC_TIME,
      queryFn: ({ signal }) => loadRichTitleDetails(title, { ...options, signal }),
    }),
    options?.signal,
  );
}
