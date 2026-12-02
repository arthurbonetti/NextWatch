import { getTitleServices } from '@/constants/catalog';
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
  request,
} from './client';
import { MAX_SEARCH_QUERY_LENGTH, REQUEST_CONCURRENCY } from './constants';
import { mapMedia } from './mappers';
import { fetchTitleProvidersInBrazil } from './providers';
import type { CatalogSearchResult, MediaEndpoint, TmdbMediaResponse, TmdbMediaResult } from './types';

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
    if (existingId !== incoming.id) return;
    const previousServices = getTitleServices(existing);
    const services = [...new Set([...previousServices, ...getTitleServices(incoming)])];
    if (services.length !== previousServices.length || (incoming.providerRegion && !existing.providerRegion)) {
      byId.set(existingId, { ...existing, service: services[0], services, providerRegion: existing.providerRegion ?? incoming.providerRegion });
    }
  } else {
    byId.set(incoming.id, incoming);
    byNameKey.set(nameKey, incoming.id);
  }
}

export async function searchCatalogTitles(
  query: string,
  signal?: AbortSignal,
  onBatch?: (titles: MediaTitle[]) => void,
): Promise<CatalogSearchResult> {
  if (signal?.aborted) {
    throw createAbortError();
  }
  const encodedQuery = query.trim().slice(0, MAX_SEARCH_QUERY_LENGTH);
  if (encodedQuery.length < 2) return { titles: [], source: 'tmdb', coverage: 'complete' };
  if (!hasCatalogBackend()) {
    return { titles: searchStaticCatalog(encodedQuery), source: 'static-fallback', coverage: 'local', reason: 'not-configured' };
  }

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
      const title = mapMedia(item, endpoint, null);
      return { item, endpoint, title, score: getSearchRelevanceScore(title, preparedQuery) };
    });
    entries = [...entriesByEndpoint.movie, ...entriesByEndpoint.tv].sort((a, b) => b.score - a.score);
    if (results.length > 0) onBatch?.(snapshot());
  };

  const searches = await Promise.allSettled([loadBasicResults('movie'), loadBasicResults('tv')]);
  if (signal?.aborted) throw createAbortError();
  const failures = searches.filter((result) => result.status === 'rejected').length;
  if (failures === searches.length) {
    return {
      titles: searchStaticCatalog(encodedQuery),
      source: 'static-fallback',
      coverage: 'local',
      reason: 'error',
      errorMessage: 'Não foi possível pesquisar no catálogo online.',
    };
  }

  const enrichmentLimit = Math.min(16, entries.length);
  let nextEntry = 0;
  await Promise.all(
    Array.from({ length: Math.min(REQUEST_CONCURRENCY, enrichmentLimit) }, async () => {
      while (!signal?.aborted && nextEntry < enrichmentLimit) {
        const entry = entries[nextEntry++];
        const providers = await fetchTitleProvidersInBrazil(entry.endpoint, entry.item.id, signal);
        if (signal?.aborted) throw createAbortError();
        if (providers !== null) {
          entry.title = mapMedia(entry.item, entry.endpoint, providers);
          if (providers.length > 0) onBatch?.(snapshot());
        }
      }
    }),
  );
  if (signal?.aborted) throw createAbortError();
  return {
    titles: snapshot(),
    source: 'tmdb',
    coverage: failures > 0 ? 'partial' : 'complete',
    ...(failures > 0 && { errorMessage: 'A busca retornou resultados parciais.' }),
  };
}
