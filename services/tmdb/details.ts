import { sanitizeTmdbPath } from '@/constants/catalog';
import { CATALOG } from '@/constants/fallbackCatalog';
import { queryClient } from '@/services/queryClient';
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
  isUpstreamUnavailable,
  raceWithAbort,
  recordCatalogFetchStart,
  request,
  setUpstreamUnavailable,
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
  mapMedia,
  pickYoutubeTrailerKey,
  resolveTmdbEndpointAndId,
  resolveTvDuration,
} from './mappers';
import {
  extractProvidersFromDetails,
  findProviderIds,
  getWatchProviders,
} from './providers';
import { mergeTitleIntoCatalog } from './search';
import {
  CatalogBackendNotConfiguredError,
  type CatalogFetchResult,
  type MediaEndpoint,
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
  const fromSeasons = regularSeasons.reduce((acc, s) => acc + Math.max(0, s.episode_count ?? 0), 0);
  const total = fromSeasons > 0 ? fromSeasons : (details.number_of_episodes ?? 0);
  if (total > 0) {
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
): Promise<CatalogFetchResult> {
  if (signal?.aborted) {
    throw createAbortError();
  }
  if (!hasCatalogBackend()) {
    const fallback = buildStaticFallbackCatalog();
    if (!signal?.aborted) {
      onBatch?.(fallback);
    }
    return { titles: fallback, source: 'static-fallback', reason: 'not-configured' };
  }
  setUpstreamUnavailable(false);
  if (providerNames.length === 0) {
    if (!signal?.aborted) {
      onBatch?.([]);
    }
    return { titles: [], source: 'tmdb' };
  }

  const startedAt = nowMs();
  const runId = recordCatalogFetchStart(startedAt);
  if (isDevRuntime) {
    console.info(
      `[CatalogPerf] fetchAllCatalogForProviders #${runId} start (providers=${providerNames.join('|')})`,
    );
  }

  try {
    const allProviders = await getWatchProviders(signal);
    const resolvedProviders = providerNames
      .map((providerName) => ({
        providerName,
        ids: findProviderIds([providerName], allProviders),
      }))
      .filter((entry) => entry.ids.length > 0);

    if (resolvedProviders.length === 0) {
      throw new Error(`Não encontrei no TMDB os serviços ativos: ${providerNames.join(', ')}.`);
    }

    const catalogById = new Map<string, MediaTitle>();
    const idByNameKey = new Map<string, string>();

    const firstPageDescriptors = resolvedProviders.flatMap(({ providerName, ids }) => {
      const baseParams: Record<string, string> = {
        language: 'pt-BR',
        watch_region: 'BR',
        with_watch_providers: ids.join('|'),
        with_watch_monetization_types: 'flatrate|free|ads',
        sort_by: 'popularity.desc',
      };
      const movieParams: Record<string, string> = {
        ...baseParams,
        region: 'BR',
        include_adult: 'false',
      };

      return [
        { endpoint: 'movie' as const, providerName, params: movieParams },
        { endpoint: 'tv' as const, providerName, params: baseParams },
      ];
    });

    type PageStreamDescriptor = {
      endpoint: MediaEndpoint;
      providerName: string;
      params: Record<string, string>;
      maxPages: number;
    };

    const pageStreams: PageStreamDescriptor[] = [];
    let firstPagesSucceeded = 0;
    let firstPageError: unknown = null;
    let firstBatchEmitted = false;
    let firstPageIndex = 0;

    await Promise.all(
      Array.from(
        { length: Math.min(REQUEST_CONCURRENCY, firstPageDescriptors.length) },
        async () => {
          while (!signal?.aborted && firstPageIndex < firstPageDescriptors.length) {
            const descriptor = firstPageDescriptors[firstPageIndex++];
            try {
              const response = await request<TmdbMediaResponse>(
                `/discover/${descriptor.endpoint}`,
                { ...descriptor.params, page: '1' },
                { signal },
              );
              if (signal?.aborted) throw createAbortError();

              const maxPages = Math.min(response.total_pages, MAX_PAGES_PER_ENDPOINT);
              if (maxPages >= 2) {
                pageStreams.push({ ...descriptor, maxPages });
              }

              const titles = response.results.map((item) =>
                mapMedia(item, descriptor.endpoint, [descriptor.providerName]),
              );
              firstPagesSucceeded += 1;
              if (titles.length === 0) continue;
              for (const title of shuffleArray(titles)) {
                mergeTitleIntoCatalog(catalogById, idByNameKey, title);
              }
              const snapshot = Array.from(catalogById.values());
              onBatch?.(snapshot);
              if (!firstBatchEmitted && isDevRuntime) {
                console.info(
                  `[CatalogPerf] fetchAllCatalogForProviders #${runId} firstBatch emitted in ${Math.round(nowMs() - startedAt)}ms (titles=${snapshot.length})`,
                );
              }
              firstBatchEmitted = true;
            } catch (error) {
              if (signal?.aborted || isAbortError(error)) {
                throw createAbortError();
              }
              firstPageError ??= error;
            }
          }
        },
      ),
    );

    if (signal?.aborted) throw createAbortError();
    if (firstPagesSucceeded === 0 && firstPageError !== null) throw firstPageError;

    const highestMaxPage = pageStreams.reduce(
      (max, stream) => Math.max(max, stream.maxPages),
      1,
    );
    const remainingTasks: (() => Promise<MediaTitle[]>)[] = [];
    for (let page = 2; page <= highestMaxPage; page++) {
      for (const stream of pageStreams) {
        if (page > stream.maxPages) continue;
        remainingTasks.push(async () => {
          if (signal?.aborted) {
            throw createAbortError();
          }
          try {
            const pageRes = await request<TmdbMediaResponse>(
              `/discover/${stream.endpoint}`,
              {
                ...stream.params,
                page: String(page),
              },
              { retries: 2, signal },
            );
            return pageRes.results.map((item) =>
              mapMedia(item, stream.endpoint, [stream.providerName]),
            );
          } catch (error) {
            if (signal?.aborted || isAbortError(error)) {
              throw createAbortError();
            }
            return [];
          }
        });
      }
    }

    if (remainingTasks.length > 0) {
      let taskIndex = 0;
      let completedSinceEmit = 0;

      const workers = Array.from(
        { length: Math.min(REQUEST_CONCURRENCY, remainingTasks.length) },
        async () => {
          while (taskIndex < remainingTasks.length) {
            if (signal?.aborted) return;
            const currentTask = remainingTasks[taskIndex++];
            if (!currentTask) break;
            const pageTitles = await currentTask();
            if (signal?.aborted) return;
            for (const title of shuffleArray(pageTitles)) {
              mergeTitleIntoCatalog(catalogById, idByNameKey, title);
            }
            completedSinceEmit += 1;
            if (completedSinceEmit >= PROGRESSIVE_BATCH_EMIT_INTERVAL) {
              completedSinceEmit = 0;
              onBatch?.(Array.from(catalogById.values()));
            }
          }
        },
      );

      await Promise.all(workers);
    }

    if (signal?.aborted) {
      throw createAbortError();
    }

    const finalTitles = Array.from(catalogById.values());
    onBatch?.(finalTitles);
    if (isDevRuntime) {
      const { fetchCount } = getDevCatalogMetrics();
      console.info(
        `[CatalogPerf] fetchAllCatalogForProviders #${runId} finished in ${Math.round(nowMs() - startedAt)}ms (titles=${finalTitles.length}, bootFetchCount=${fetchCount})`,
      );
    }
    return { titles: finalTitles, source: 'tmdb' };
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) {
      if (isDevRuntime) {
        console.info(
          `[CatalogPerf] fetchAllCatalogForProviders #${runId} aborted after ${Math.round(nowMs() - startedAt)}ms`,
        );
      }
      throw createAbortError();
    }
    const fallback = buildStaticFallbackCatalog();
    onBatch?.(fallback);
    if (error instanceof CatalogBackendNotConfiguredError) {
      return { titles: fallback, source: 'static-fallback', reason: 'not-configured' };
    }
    return {
      titles: fallback,
      source: 'static-fallback',
      reason: 'error',
      errorMessage:
        error instanceof Error ? error.message : 'Não foi possível atualizar o catálogo.',
    };
  }
}

export async function loadTitleDuration(title: MediaTitle, signal?: AbortSignal): Promise<string> {
  const target = resolveTmdbEndpointAndId(title.id);
  if (!target || !hasCatalogBackend() || isUpstreamUnavailable()) {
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
      formatted = resolveTvDuration(title, details, regularSeasons);
    }
    return formatted;
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) throw createAbortError();
    return title.duration;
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
  if (!target || !hasCatalogBackend() || isUpstreamUnavailable()) {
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
  if (!target || !hasCatalogBackend() || isUpstreamUnavailable()) {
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
  if (!target || !hasCatalogBackend() || isUpstreamUnavailable()) {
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
  if (!target || !hasCatalogBackend() || isUpstreamUnavailable()) {
    return staticMatch;
  }

  try {
    const details = await request<TmdbMediaDetails>(
      `/${target.endpoint}/${target.tmdbId}`,
      { language: 'pt-BR', append_to_response: 'watch/providers' },
      { signal },
    );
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
      const formatted = resolveTvDuration({ duration: '' } as MediaTitle, details, regularSeasons);
      if (formatted) {
        queryClient.setQueryData<string>(queryKeys.titleDuration(titleId), formatted);
      }
    }
    const genreIds = (details.genres ?? [])
      .map((g) => g.id)
      .filter((id): id is number => typeof id === 'number');
    const providers = extractProvidersFromDetails(details) ?? [];
    const mapped = mapMedia(
      { ...details, id: details.id ?? Number(target.tmdbId), genre_ids: genreIds },
      target.endpoint,
      providers,
    );
    const resolved = mapped.id === titleId ? mapped : { ...mapped, id: titleId };
    queryClient.setQueryData<MediaTitle>(queryKeys.relatedTitle(titleId), resolved);
    return resolved;
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) throw createAbortError();
    return staticMatch;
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

  const staticMatch = CATALOG.find((item) => item.id === titleId) ?? null;
  const target = resolveTmdbEndpointAndId(titleId);
  if (!target || !hasCatalogBackend() || isUpstreamUnavailable()) {
    return staticMatch;
  }

  return raceWithAbort(
    queryClient.fetchQuery<MediaTitle | null>({
      queryKey: queryKeys.titleById(titleId),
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
  if (!target || !hasCatalogBackend() || isUpstreamUnavailable()) {
    return null;
  }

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

    const regularSeasons =
      target.endpoint === 'tv' ? extractRegularTmdbSeasons(details) : [];

    let duration = title.duration;
    if (target.endpoint === 'movie') {
      if (details.runtime && details.runtime > 0) {
        duration = formatMovieRuntime(details.runtime);
      }
    } else {
      cacheTvTotalEpisodes(title.id, details, regularSeasons);
      duration = resolveTvDuration(title, details, regularSeasons);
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
      trailerUrl = await fetchTitleTrailerUrl(title);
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
      const mapped = mapMedia(item, target.endpoint, []);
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
      providers: extractProvidersFromDetails(details),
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
  if (!target || !hasCatalogBackend() || isUpstreamUnavailable()) {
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
  if (!target || target.endpoint !== 'tv' || !hasCatalogBackend() || isUpstreamUnavailable()) {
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
  if (!target || target.endpoint !== 'tv' || !hasCatalogBackend() || isUpstreamUnavailable()) {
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
