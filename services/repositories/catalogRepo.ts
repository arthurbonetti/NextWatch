import { sanitizeHexColor, sanitizeTmdbPath } from '@/constants/catalog';
import { queryClient } from '@/services/queryClient';
import { queryKeys } from '@/services/queryKeys';
import { getConfiguredSupabaseClient } from '@/services/supabase';
import type { MediaIcon, MediaKind, MediaTitle } from '@/types/media';
import { normalizeSearchText } from '@/utils/catalogSearch';
import type { ExploreSortOption } from '@/utils/exploreSort';

const CATALOG_TABLE = 'catalog_titles';
const BATCH_CHUNK_SIZE = 100;
const DEFAULT_PAGE_SIZE = 30;
const DEFAULT_DRAW_LIMIT = 20;

const CATALOG_SELECT_COLUMNS =
  'id, tmdb_id, endpoint, title, original_title, kind, year, genres, services, vote_average, vote_count, popularity, synopsis, poster_path, backdrop_path, color, icon';

export type CatalogTitleRow = {
  id: string;
  tmdb_id?: number;
  endpoint?: 'movie' | 'tv' | string;
  title: string;
  original_title: string | null;
  kind: string;
  year: number;
  genres: string[] | null;
  services: string[] | null;
  vote_average: number | string;
  vote_count: number | null;
  popularity: number | null;
  synopsis: string | null;
  poster_path: string | null;
  backdrop_path: string | null;
  color: string | null;
  icon: string | null;
};

export type CatalogSummary = {
  totalCount: number;
  eligibleCount: number;
  availableServices: string[];
  availableGenres: string[];
  drawGenres: string[];
  lastSyncedAt: string | null;
  featuredTitles: MediaTitle[];
};

export type CatalogPageQueryParams = {
  providers: readonly string[];
  kind?: 'Todos' | MediaKind;
  genres?: readonly string[];
  minRating?: number;
  search?: string;
  sort?: ExploreSortOption;
  limit?: number;
  offset?: number;
};

export type CatalogPageResult = {
  titles: MediaTitle[];
  totalCount: number;
  hasMore: boolean;
};

export type RouletteQueryParams = {
  providers: readonly string[];
  kind?: 'Todos' | MediaKind;
  genres?: readonly string[];
  hideWatched?: boolean;
  watchedIds?: readonly string[];
};

export type RouletteDrawParams = RouletteQueryParams & {
  excludeId?: string | null;
  limit?: number;
};

export type RouletteDrawResult = {
  winner: MediaTitle | null;
  candidates: MediaTitle[];
  eligibleCount: number;
};

function createAbortError(): Error {
  const err = new Error('Aborted');
  err.name = 'AbortError';
  return err;
}

function attachAbortSignal<T extends { abortSignal?: (signal: AbortSignal) => T }>(
  builder: T,
  signal?: AbortSignal,
): T {
  if (signal && typeof builder.abortSignal === 'function') {
    return builder.abortSignal(signal);
  }
  return builder;
}

function normalizeMediaKind(raw: string): MediaKind {
  if (raw === 'Filme' || raw === 'Série' || raw === 'Anime') return raw;
  return 'Filme';
}

function normalizeMediaIcon(raw: string | null | undefined, kind: MediaKind): MediaIcon {
  if (raw === 'movie' || raw === 'live-tv' || raw === 'theaters') return raw;
  return kind === 'Filme' ? 'movie' : 'live-tv';
}

export function normalizeCatalogSearchInput(raw: string): string {
  return normalizeSearchText(raw);
}

export function mapCatalogRowToMediaTitle(row: CatalogTitleRow): MediaTitle {
  const kind = normalizeMediaKind(row.kind);
  const services = Array.isArray(row.services)
    ? row.services.filter((item): item is string => typeof item === 'string' && item.length > 0)
    : [];
  const genres = Array.isArray(row.genres)
    ? row.genres.filter((item): item is string => typeof item === 'string' && item.length > 0)
    : [];
  const voteAverage = Number(row.vote_average);
  const imdbRating =
    Number.isFinite(voteAverage) && voteAverage > 0
      ? voteAverage.toFixed(1).replace('.', ',')
      : '—';
  const duration = queryClient.getQueryData<string>(queryKeys.titleDuration(row.id)) ?? '';
  const popularity = Number(row.popularity);
  const voteCount = Number(row.vote_count);

  return {
    id: row.id,
    title: row.title,
    kind,
    year: Number.isFinite(Number(row.year)) ? Math.max(0, Math.trunc(Number(row.year))) : 0,
    duration,
    genres: genres.length > 0 ? genres : ['Outros'],
    providerRegion: 'BR',
    services,
    ...(services[0] ? { service: services[0] } : {}),
    imdbRating,
    metacriticScore: null,
    synopsis: row.synopsis?.trim() || 'Sinopse indisponível no TMDB.',
    color: sanitizeHexColor(row.color) ?? '#596b7c',
    icon: normalizeMediaIcon(row.icon, kind),
    ratingSource: 'TMDB',
    catalogSource: 'tmdb',
    tmdbPosterPath: sanitizeTmdbPath(row.poster_path),
    tmdbBackdropPath: sanitizeTmdbPath(row.backdrop_path),
    ...(typeof row.original_title === 'string' && row.original_title.trim()
      ? { originalTitle: row.original_title }
      : {}),
    popularity: Number.isFinite(popularity) ? popularity : 0,
    voteCount: Number.isFinite(voteCount) ? Math.max(0, Math.trunc(voteCount)) : 0,
  };
}

function emptyCatalogSummary(): CatalogSummary {
  return {
    totalCount: 0,
    eligibleCount: 0,
    availableServices: [],
    availableGenres: [],
    drawGenres: [],
    lastSyncedAt: null,
    featuredTitles: [],
  };
}

export async function fetchCatalogSummary(
  providers: readonly string[],
  signal?: AbortSignal,
): Promise<CatalogSummary> {
  if (signal?.aborted) throw createAbortError();
  if (providers.length === 0) return emptyCatalogSummary();

  const client = getConfiguredSupabaseClient();
  if (!client) throw new Error('Catálogo indisponível sem conexão ao Supabase.');

  const builder = attachAbortSignal(
    client.rpc('get_catalog_summary', { p_providers: [...providers] }),
    signal,
  );
  const { data, error } = await builder;
  if (signal?.aborted) throw createAbortError();
  if (error || !data || typeof data !== 'object') {
    throw new Error('Não foi possível carregar o resumo do catálogo.');
  }

  const payload = data as {
    totalCount?: number;
    eligibleCount?: number;
    availableServices?: unknown;
    availableGenres?: unknown;
    drawGenres?: unknown;
    lastSyncedAt?: unknown;
    featuredTitles?: unknown;
  };

  const toStringArray = (value: unknown): string[] =>
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string' && item.length > 0)
      : [];

  const featuredRows = Array.isArray(payload.featuredTitles)
    ? (payload.featuredTitles as CatalogTitleRow[])
    : [];

  return {
    totalCount: Math.max(0, Math.trunc(Number(payload.totalCount) || 0)),
    eligibleCount: Math.max(0, Math.trunc(Number(payload.eligibleCount) || 0)),
    availableServices: toStringArray(payload.availableServices),
    availableGenres: toStringArray(payload.availableGenres),
    drawGenres: toStringArray(payload.drawGenres),
    lastSyncedAt: typeof payload.lastSyncedAt === 'string' ? payload.lastSyncedAt : null,
    featuredTitles: featuredRows
      .filter((row) => row && typeof row.id === 'string' && row.id.length > 0)
      .map(mapCatalogRowToMediaTitle),
  };
}

export async function fetchCatalogPage(
  params: CatalogPageQueryParams,
  signal?: AbortSignal,
): Promise<CatalogPageResult> {
  if (signal?.aborted) throw createAbortError();
  if (params.providers.length === 0) {
    return { titles: [], totalCount: 0, hasMore: false };
  }

  const client = getConfiguredSupabaseClient();
  if (!client) throw new Error('Catálogo indisponível sem conexão ao Supabase.');

  const limit = Math.max(1, Math.min(60, Math.trunc(params.limit ?? DEFAULT_PAGE_SIZE)));
  const offset = Math.max(0, Math.trunc(params.offset ?? 0));
  const normalizedSearch = params.search ? normalizeCatalogSearchInput(params.search) : '';

  const builder = attachAbortSignal(
    client.rpc('query_catalog_titles', {
      p_providers: [...params.providers],
      p_kind: params.kind && params.kind !== 'Todos' ? params.kind : null,
      p_genres: params.genres?.length ? [...params.genres] : null,
      p_min_rating: params.minRating ?? 0,
      p_search: normalizedSearch || null,
      p_sort: params.sort ?? 'default',
      p_limit: limit,
      p_offset: offset,
    }),
    signal,
  );

  const { data, error } = await builder;
  if (signal?.aborted) throw createAbortError();
  if (error || !Array.isArray(data)) {
    throw new Error('Não foi possível carregar os títulos do catálogo.');
  }

  const rows = data as (CatalogTitleRow & { total_count?: number | string })[];
  const titles = rows.map(mapCatalogRowToMediaTitle);
  const rawTotal = rows[0]?.total_count;
  const parsedTotal = rawTotal !== undefined ? Number(rawTotal) : 0;
  const totalCount = Number.isFinite(parsedTotal) ? Math.max(0, Math.trunc(parsedTotal)) : 0;

  return {
    titles,
    totalCount,
    hasMore: rows.length > 0 && offset + rows.length < totalCount,
  };
}

export async function fetchDailyCatalogTitles(
  providers: readonly string[],
  day: number,
  signal?: AbortSignal,
): Promise<MediaTitle[]> {
  if (signal?.aborted) throw createAbortError();
  if (providers.length === 0) return [];

  const client = getConfiguredSupabaseClient();
  if (!client) throw new Error('Catálogo indisponível sem conexão ao Supabase.');

  const { data, error } = await attachAbortSignal(
    client.rpc('get_daily_catalog_titles', { p_providers: [...providers], p_day: day })
      .select(CATALOG_SELECT_COLUMNS),
    signal,
  );
  if (signal?.aborted) throw createAbortError();
  if (error || !Array.isArray(data)) {
    throw new Error('Não foi possível carregar as sugestões do dia.');
  }

  return (data as CatalogTitleRow[]).map(mapCatalogRowToMediaTitle);
}

export async function fetchRouletteCandidateCount(
  params: RouletteQueryParams,
  signal?: AbortSignal,
): Promise<number> {
  if (signal?.aborted) throw createAbortError();
  if (params.providers.length === 0) return 0;

  const client = getConfiguredSupabaseClient();
  if (!client) throw new Error('Roleta indisponível sem conexão ao Supabase.');

  const builder = attachAbortSignal(
    client.rpc('count_roulette_candidates', {
      p_providers: [...params.providers],
      p_kind: params.kind && params.kind !== 'Todos' ? params.kind : null,
      p_genres: params.genres?.length ? [...params.genres] : null,
      p_hide_watched: Boolean(params.hideWatched),
      p_watched_ids: params.hideWatched && params.watchedIds?.length ? [...params.watchedIds] : null,
    }),
    signal,
  );

  const { data, error } = await builder;
  if (signal?.aborted) throw createAbortError();
  if (error) {
    throw new Error('Não foi possível contar os títulos elegíveis para sorteio.');
  }
  return Math.max(0, Math.trunc(Number(data) || 0));
}

export async function fetchRouletteDraw(
  params: RouletteDrawParams,
  signal?: AbortSignal,
): Promise<RouletteDrawResult> {
  if (signal?.aborted) throw createAbortError();
  if (params.providers.length === 0) {
    return { winner: null, candidates: [], eligibleCount: 0 };
  }

  const client = getConfiguredSupabaseClient();
  if (!client) throw new Error('Roleta indisponível sem conexão ao Supabase.');

  const limit = Math.max(1, Math.min(30, Math.trunc(params.limit ?? DEFAULT_DRAW_LIMIT)));
  const builder = attachAbortSignal(
    client.rpc('draw_roulette_titles', {
      p_providers: [...params.providers],
      p_kind: params.kind && params.kind !== 'Todos' ? params.kind : null,
      p_genres: params.genres?.length ? [...params.genres] : null,
      p_hide_watched: Boolean(params.hideWatched),
      p_watched_ids: params.hideWatched && params.watchedIds?.length ? [...params.watchedIds] : null,
      p_exclude_id: params.excludeId ?? null,
      p_limit: limit,
    }),
    signal,
  );

  const { data, error } = await builder;
  if (signal?.aborted) throw createAbortError();
  if (error || !Array.isArray(data)) {
    throw new Error('Não foi possível realizar o sorteio no catálogo.');
  }

  const rows = data as (CatalogTitleRow & { eligible_count?: number | string })[];
  const candidates = rows.map(mapCatalogRowToMediaTitle);
  const rawEligible = rows[0]?.eligible_count;
  const parsedEligible = rawEligible !== undefined ? Number(rawEligible) : candidates.length;
  const eligibleCount = Number.isFinite(parsedEligible)
    ? Math.max(0, Math.trunc(parsedEligible))
    : candidates.length;

  return {
    winner: candidates[0] ?? null,
    candidates,
    eligibleCount,
  };
}

export async function fetchCatalogTitleById(
  titleId: string,
  signal?: AbortSignal,
): Promise<MediaTitle | null> {
  if (signal?.aborted) throw createAbortError();
  if (!titleId) return null;

  const client = getConfiguredSupabaseClient();
  if (!client) return null;

  const builder = attachAbortSignal(
    client.from(CATALOG_TABLE).select(CATALOG_SELECT_COLUMNS).eq('id', titleId),
    signal,
  );
  const { data, error } = await builder.maybeSingle<CatalogTitleRow>();
  if (signal?.aborted) throw createAbortError();
  if (error || !data) return null;

  return mapCatalogRowToMediaTitle(data);
}

export async function fetchCatalogTitlesByIds(
  titleIds: readonly string[],
  signal?: AbortSignal,
): Promise<Record<string, MediaTitle>> {
  if (signal?.aborted) throw createAbortError();
  const uniqueIds = Array.from(new Set(titleIds.filter((id) => id.length > 0 && id.length <= 128)));
  if (uniqueIds.length === 0) return {};

  const client = getConfiguredSupabaseClient();
  if (!client) return {};

  const result: Record<string, MediaTitle> = {};
  for (let offset = 0; offset < uniqueIds.length; offset += BATCH_CHUNK_SIZE) {
    if (signal?.aborted) throw createAbortError();
    const chunk = uniqueIds.slice(offset, offset + BATCH_CHUNK_SIZE);
    const builder = attachAbortSignal(
      client.from(CATALOG_TABLE).select(CATALOG_SELECT_COLUMNS).in('id', chunk),
      signal,
    );
    const { data, error } = await builder;
    if (signal?.aborted) throw createAbortError();
    if (error || !Array.isArray(data)) continue;
    for (const row of data as CatalogTitleRow[]) {
      if (row && typeof row.id === 'string' && row.id.length > 0) {
        result[row.id] = mapCatalogRowToMediaTitle(row);
      }
    }
  }

  return result;
}
