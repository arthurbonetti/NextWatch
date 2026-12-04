import { sanitizeTmdbPath } from '@/constants/catalog';
import { CATALOG } from '@/constants/fallbackCatalog';
import { getSessionQueryCacheVersion, queryClient } from '@/services/queryClient';
import { queryKeys } from '@/services/queryKeys';
import type {
  CastMember,
  EpisodeSummary,
  MediaTitle,
  RichTitleDetails,
  SeasonSummary,
} from '@/types/media';
import { shuffleArray } from '@/utils/shuffle';
import { nowMs } from '@/utils/time';

import {
  createAbortError,
  getDevCatalogMetrics,
  hasCatalogBackend,
  isAbortError,
  raceWithAbort,
  recordCatalogFetchStart,
  request,
} from './client';
import {
  MAX_PAGES_PER_ENDPOINT,
  PROGRESSIVE_BATCH_EMIT_INTERVAL,
  REQUEST_CONCURRENCY,
  TMDB_STATUS_LABELS,
} from './constants';
import {
  extractBrCertification,
  extractRegularTmdbSeasons,
  formatMovieRuntime,
  isAnimeTvDetails,
  mapMedia,
  pickYoutubeTrailerKey,
  resolveTmdbEndpointAndId,
  resolveTvDuration,
  resolveTvTotalEpisodes,
} from './mappers';
import {
  extractProvidersFromDetails,
  findProviderIds,
  getWatchProviders,
} from './providers';
import { mergeTitleIntoCatalog } from './search';
import {
  CatalogBackendNotConfiguredError,
  CatalogRequestError,
  type CatalogPage,
  type CatalogFetchResult,
  type TmdbCatalogBatchCallback,
  type TmdbMediaDetails,
  type TmdbMediaResponse,
  type TmdbSeasonDetailsResponse,
  type TmdbVideosResponse,
} from './types';

const isDevRuntime = typeof __DEV__ !== 'undefined' && __DEV__;
const TMDB_CACHE_STALE_TIME = 1000 * 60 * 30;
const TMDB_CACHE_GC_TIME = 1000 * 60 * 60;

function buildStaticFallbackCatalog(): MediaTitle[] {
  return shuffleArray(CATALOG);
}

function cacheTvTotalEpisodes(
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
  return queryClient.getQueryData<number>(queryKeys.titleTotalEpisodes(titleId)) ?? null;
}

export function getCachedTitleDuration(title: MediaTitle): string {
  return queryClient.getQueryData<string>(queryKeys.titleDuration(title.id)) ?? title.duration;
}

export async function fetchAllCatalogForProviders(
  providerNames: string[],
  onBatch?: TmdbCatalogBatchCallback,
  signal?: AbortSignal,
  previous?: CatalogFetchResult,
): Promise<CatalogFetchResult> {
  if (signal?.aborted) {
    throw createAbortError();
  }
  if (!hasCatalogBackend()) {
    const fallback = buildStaticFallbackCatalog();
    if (!signal?.aborted) {
      onBatch?.(fallback);
    }
    return { titles: fallback, source: 'static-fallback', coverage: 'local', reason: 'not-configured' };
  }
  if (providerNames.length === 0) {
    if (!signal?.aborted) {
      onBatch?.([]);
    }
    return { titles: [], source: 'tmdb', coverage: 'complete' };
  }

  const startedAt = nowMs();
  const runId = recordCatalogFetchStart(startedAt);
  if (isDevRuntime) {
    console.info(
      `[CatalogPerf] fetchAllCatalogForProviders #${runId} start (providers=${providerNames.join('|')})`,
    );
  }

  try {
    const catalogById = new Map<string, MediaTitle>();
    const idByNameKey = new Map<string, string>();
    let initialPages = previous?.failedPages;

    if (previous?.failedPages?.length) {
      for (const title of previous.titles) {
        mergeTitleIntoCatalog(catalogById, idByNameKey, title);
      }
    } else {
      const allProviders = await getWatchProviders(signal);
      initialPages = providerNames.flatMap((providerName): CatalogPage[] => {
        const ids = findProviderIds([providerName], allProviders);
        if (ids.length === 0) return [];

        const baseParams: Record<string, string> = {
          language: 'pt-BR',
          watch_region: 'BR',
          with_watch_providers: ids.join('|'),
          with_watch_monetization_types: 'flatrate|free|ads',
          sort_by: 'popularity.desc',
        };
        return [
          { endpoint: 'movie', providerName, params: { ...baseParams, region: 'BR', include_adult: 'false' }, page: 1 },
          { endpoint: 'tv', providerName, params: baseParams, page: 1 },
        ];
      });

      if (initialPages.length === 0) {
        throw new Error(`Não encontrei no TMDB os serviços ativos: ${providerNames.join(', ')}.`);
      }
    }

    const pages = initialPages ?? [];
    type PageStream = CatalogPage & { nextPage: number; maxPages: number };

    const pageStreams: PageStream[] = [];
    const failedPages: CatalogPage[] = [];
    let pageIndex = 0;
    let firstBatchEmitted = false;
    let completedSinceEmit = 0;

    const loadPage = async (descriptor: CatalogPage) => {
      const { endpoint, params, providerName, page } = descriptor;
      let titles: MediaTitle[];
      try {
        const response = await request<TmdbMediaResponse>(
          `/discover/${endpoint}`,
          { ...params, page: String(page) },
          { retries: page === 1 ? undefined : 2, signal },
        );
        if (signal?.aborted) return;

        titles = response.results.map((item) => mapMedia(item, endpoint, [providerName]));
        if (page === 1) {
          const maxPages = Math.min(response.total_pages, MAX_PAGES_PER_ENDPOINT);
          if (maxPages >= 2) {
            pageStreams.push({ ...descriptor, nextPage: 2, maxPages });
          }
        }
      } catch (error) {
        if (signal?.aborted || isAbortError(error)) throw createAbortError();
        failedPages.push(descriptor);
        return;
      }

      for (const title of shuffleArray(titles)) {
        mergeTitleIntoCatalog(catalogById, idByNameKey, title);
      }
      const publish = page === 1
        ? titles.length > 0
        : ++completedSinceEmit >= PROGRESSIVE_BATCH_EMIT_INTERVAL;
      if (!publish) return;

      completedSinceEmit = 0;
      const snapshot = Array.from(catalogById.values());
      onBatch?.(snapshot);
      if (!firstBatchEmitted && isDevRuntime) {
        console.info(
          `[CatalogPerf] fetchAllCatalogForProviders #${runId} firstBatch emitted in ${Math.round(nowMs() - startedAt)}ms (titles=${snapshot.length})`,
        );
      }
      firstBatchEmitted = true;
    };

    await new Promise<void>((resolve, reject) => {
      let active = 0;
      let failed = false;
      const schedule = () => {
        while (!failed && !signal?.aborted && active < REQUEST_CONCURRENCY) {
          let descriptor = pages[pageIndex];
          if (descriptor) {
            pageIndex += 1;
          } else {
            // Use available slots even when some first pages are still in flight.
            const stream = pageStreams.reduce<PageStream | undefined>((next, candidate) => {
              if (candidate.nextPage > candidate.maxPages) return next;
              return !next || candidate.nextPage < next.nextPage ? candidate : next;
            }, undefined);
            if (!stream) break;
            const { endpoint, providerName, params } = stream;
            descriptor = { endpoint, providerName, params, page: stream.nextPage++ };
          }

          active += 1;
          void loadPage(descriptor).then(() => {
            active -= 1;
            schedule();
          }, (error: unknown) => {
            failed = true;
            reject(error);
          });
        }
        if (active === 0) resolve();
      };
      schedule();
    });

    if (signal?.aborted) throw createAbortError();

    if (failedPages.length > 0 && previous?.source === 'tmdb') {
      for (const title of previous.titles) {
        if (!catalogById.has(title.id)) mergeTitleIntoCatalog(catalogById, idByNameKey, title);
      }
    }
    const finalTitles = Array.from(catalogById.values());
    onBatch?.(finalTitles);
    if (isDevRuntime) {
      const { fetchCount } = getDevCatalogMetrics();
      console.info(
        `[CatalogPerf] fetchAllCatalogForProviders #${runId} finished in ${Math.round(nowMs() - startedAt)}ms (titles=${finalTitles.length}, bootFetchCount=${fetchCount})`,
      );
    }
    if (failedPages.length > 0) {
      return {
        titles: finalTitles,
        source: 'tmdb',
        coverage: 'partial',
        failedPages,
        errorMessage: 'Não foi possível carregar todo o catálogo.',
      };
    }
    return { titles: finalTitles, source: 'tmdb', coverage: 'complete' };
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) {
      if (isDevRuntime) {
        console.info(
          `[CatalogPerf] fetchAllCatalogForProviders #${runId} aborted after ${Math.round(nowMs() - startedAt)}ms`,
        );
      }
      throw createAbortError();
    }
    if (previous?.source === 'tmdb' && previous.titles.length > 0) {
      return {
        ...previous,
        coverage: 'partial',
        errorMessage: 'Não foi possível atualizar o catálogo.',
      };
    }
    const fallback = buildStaticFallbackCatalog();
    onBatch?.(fallback);
    if (error instanceof CatalogBackendNotConfiguredError) {
      return { titles: fallback, source: 'static-fallback', coverage: 'local', reason: 'not-configured' };
    }
    return {
      titles: fallback,
      source: 'static-fallback',
      coverage: 'local',
      reason: 'error',
      errorMessage:
        error instanceof Error ? error.message : 'Não foi possível atualizar o catálogo.',
    };
  }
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
      cacheTvTotalEpisodes(title.id, details, regularSeasons);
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
      cacheTvTotalEpisodes(titleId, details, regularSeasons);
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
      cacheTvTotalEpisodes(title.id, details, regularSeasons);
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
