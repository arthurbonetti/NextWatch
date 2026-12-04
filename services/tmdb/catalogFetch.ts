import { CATALOG } from '@/constants/fallbackCatalog';
import type { MediaTitle } from '@/types/media';
import { shuffleArray } from '@/utils/shuffle';
import { nowMs } from '@/utils/time';

import {
  createAbortError,
  getDevCatalogMetrics,
  hasCatalogBackend,
  isAbortError,
  recordCatalogFetchStart,
  request,
} from './client';
import { MAX_PAGES_PER_ENDPOINT, PROGRESSIVE_BATCH_EMIT_INTERVAL, REQUEST_CONCURRENCY } from './constants';
import { mapMedia } from './mappers';
import { findProviderIds, getWatchProviders } from './providers';
import { mergeTitleIntoCatalog } from './search';
import {
  CatalogBackendNotConfiguredError,
  type CatalogFetchResult,
  type CatalogPage,
  type TmdbCatalogBatchCallback,
  type TmdbMediaResponse,
} from './types';

const isDevRuntime = typeof __DEV__ !== 'undefined' && __DEV__;

function buildStaticFallbackCatalog(): MediaTitle[] {
  return shuffleArray(CATALOG);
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
