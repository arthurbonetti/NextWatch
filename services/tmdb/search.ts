import { CATALOG } from '@/constants/fallbackCatalog';
import type { MediaTitle } from '@/types/media';
import {
  filterAndRankTitlesBySearch,
  getSearchRelevanceScore,
  normalizeSearchText,
  prepareSearchQuery,
  rankTitlesBySearchRelevance,
} from '@/utils/catalogSearch';

import {
  createAbortError,
  hasCatalogBackend,
  isAbortError,
  isUpstreamUnavailable,
  request,
} from './client';
import { MAX_SEARCH_QUERY_LENGTH, REQUEST_CONCURRENCY } from './constants';
import { mapMedia } from './mappers';
import { fetchTitleProvidersInBrazil } from './providers';
import type { MediaEndpoint, TmdbMediaResponse, TmdbMediaResult } from './types';

export function searchStaticCatalog(encodedQuery: string): MediaTitle[] {
  return filterAndRankTitlesBySearch(CATALOG, encodedQuery);
}

export function mergeTitleIntoCatalog(
  byId: Map<string, MediaTitle>,
  byNameKey: Map<string, string>,
  incoming: MediaTitle,
): void {
  const nameKey = `${incoming.kind}-${normalizeSearchText(incoming.title)}-${incoming.year}`;
  const existingId = byId.has(incoming.id) ? incoming.id : byNameKey.get(nameKey);
  const existing = existingId ? byId.get(existingId) : undefined;

  if (existingId && existing) {
    const previousServices = existing.services ?? [existing.service];
    const services = [...new Set([...previousServices, ...(incoming.services ?? [incoming.service])])];
    if (services.length !== previousServices.length) {
      byId.set(existingId, { ...existing, service: services[0] ?? existing.service, services });
    }
  } else {
    const entry: MediaTitle = incoming.services
      ? incoming
      : { ...incoming, services: [incoming.service] };
    byId.set(entry.id, entry);
    byNameKey.set(nameKey, entry.id);
  }
}

export async function searchCatalogTitles(
  query: string,
  fallbackProviders: string[] = [],
  signal?: AbortSignal,
  onBatch?: (titles: MediaTitle[]) => void,
): Promise<MediaTitle[]> {
  if (signal?.aborted) {
    throw createAbortError();
  }
  const encodedQuery = query.trim().slice(0, MAX_SEARCH_QUERY_LENGTH);
  if (encodedQuery.length < 2) return [];
  if (!hasCatalogBackend() || isUpstreamUnavailable()) {
    return searchStaticCatalog(encodedQuery);
  }

  try {
    type SearchEntry = {
      item: TmdbMediaResult;
      endpoint: MediaEndpoint;
      title: MediaTitle;
      score: number;
    };
    const entriesByEndpoint: Record<MediaEndpoint, SearchEntry[]> = { movie: [], tv: [] };
    let entries: SearchEntry[] = [];
    const preparedQuery = prepareSearchQuery(encodedQuery);

    const snapshot = () => {
      const deduplicated = new Map<string, MediaTitle>();
      const idByNameKey = new Map<string, string>();
      for (const { title } of entries) {
        mergeTitleIntoCatalog(deduplicated, idByNameKey, title);
      }
      return rankTitlesBySearchRelevance(Array.from(deduplicated.values()), preparedQuery);
    };

    const loadBasicResults = async (endpoint: MediaEndpoint) => {
      const { results } = await request<TmdbMediaResponse>(
        `/search/${endpoint}`,
        {
          language: 'pt-BR',
          ...(endpoint === 'movie' ? { region: 'BR' } : {}),
          query: encodedQuery,
          include_adult: 'false',
          page: '1',
        },
        { signal },
      );
      if (signal?.aborted) throw createAbortError();
      entriesByEndpoint[endpoint] = results.map((item) => {
        const title = mapMedia(item, endpoint, fallbackProviders);
        return { item, endpoint, title, score: getSearchRelevanceScore(title, preparedQuery) };
      });
      entries = [...entriesByEndpoint.movie, ...entriesByEndpoint.tv].sort((a, b) => b.score - a.score);
      if (results.length > 0) onBatch?.(snapshot());
    };

    const searches = await Promise.allSettled([loadBasicResults('movie'), loadBasicResults('tv')]);
    if (signal?.aborted) throw createAbortError();
    if (entries.length === 0 && searches.some((result) => result.status === 'rejected')) {
      return searchStaticCatalog(encodedQuery);
    }

    const enrichmentLimit = Math.min(16, entries.length);
    let nextEntry = 0;
    await Promise.all(
      Array.from({ length: Math.min(REQUEST_CONCURRENCY, enrichmentLimit) }, async () => {
        while (!signal?.aborted && nextEntry < enrichmentLimit) {
          const entry = entries[nextEntry++];
          const providers = await fetchTitleProvidersInBrazil(entry.endpoint, entry.item.id, signal);
          if (signal?.aborted) throw createAbortError();
          if (providers.length > 0) {
            const previousServices = entry.title.services ?? [entry.title.service];
            const servicesChanged =
              providers.length !== previousServices.length ||
              providers.some((provider, idx) => provider !== previousServices[idx]);
            if (servicesChanged) {
              entry.title = mapMedia(entry.item, entry.endpoint, providers);
              onBatch?.(snapshot());
            }
          }
        }
      }),
    );
    if (signal?.aborted) throw createAbortError();
    return snapshot();
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) {
      throw createAbortError();
    }
    return searchStaticCatalog(encodedQuery);
  }
}
