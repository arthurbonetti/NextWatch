import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const MAX_TMDB_DISCOVER_PAGES = 500;
const RECENT_DEFAULT_MAX_PAGES = 8;
const RECENT_MAX_PAGES_CAP = 20;
const REQUEST_CONCURRENCY = 10;
const REQUEST_TIMEOUT_MS = 12_000;
const WALL_BUDGET_MS = 110_000;
const UPSERT_BATCH_SIZE = 500;
const DAY_MS = 24 * 60 * 60 * 1000;
const SAFE_TMDB_PATH_REGEX = /^\/[a-zA-Z0-9._-]{1,120}$/;

const PROVIDER_ALIASES: Record<string, string[]> = {
  Netflix: ['netflix', 'netflix standard with ads', 'netflix basic with ads'],
  'Disney+': ['disney plus', 'disney'],
  Max: ['max', 'hbo max'],
  'Prime Video': ['amazon prime video', 'prime video', 'amazon prime video with ads'],
  'Apple TV+': ['apple tv plus', 'apple tv'],
  Globoplay: ['globoplay'],
  Crunchyroll: ['crunchyroll'],
};

const CANONICAL_PROVIDERS = Object.keys(PROVIDER_ALIASES);

const GENRE_NAMES: Record<'movie' | 'tv', Record<number, string>> = {
  movie: {
    12: 'Aventura',
    14: 'Fantasia',
    16: 'Animação',
    18: 'Drama',
    27: 'Terror',
    28: 'Ação',
    35: 'Comédia',
    36: 'História',
    37: 'Faroeste',
    53: 'Suspense',
    80: 'Crime',
    99: 'Documentário',
    878: 'Ficção científica',
    9648: 'Mistério',
    10402: 'Música',
    10749: 'Romance',
    10751: 'Família',
    10752: 'Guerra',
    10770: 'Filme para TV',
  },
  tv: {
    16: 'Animação',
    18: 'Drama',
    35: 'Comédia',
    37: 'Faroeste',
    80: 'Crime',
    99: 'Documentário',
    9648: 'Mistério',
    10751: 'Família',
    10759: 'Ação e aventura',
    10762: 'Infantil',
    10763: 'Notícias',
    10764: 'Reality',
    10765: 'Ficção científica e fantasia',
    10766: 'Novela',
    10767: 'Talk show',
    10768: 'Guerra e política',
  },
};

const COVER_COLORS = ['#596b7c', '#76515e', '#397a91', '#806341', '#59517f', '#48616d'];

type MediaEndpoint = 'movie' | 'tv';
type SyncMode = 'full' | 'recent';

type TmdbProvider = {
  provider_id: number;
  provider_name: string;
};

type TmdbMediaResult = {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  overview?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  genre_ids?: number[];
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  original_language?: string;
  origin_country?: string[];
};

type TmdbDiscoverResponse = {
  results: TmdbMediaResult[];
  total_pages: number;
};

type CatalogBatchRow = {
  id: string;
  tmdb_id: number;
  endpoint: MediaEndpoint;
  title: string;
  original_title: string | null;
  kind: 'Filme' | 'Série' | 'Anime';
  year: number;
  genres: string[];
  vote_average: number;
  vote_count: number;
  popularity: number;
  synopsis: string;
  poster_path: string | null;
  backdrop_path: string | null;
  color: string;
  icon: 'movie' | 'live-tv';
  search_text: string;
};

type PageTask = {
  endpoint: MediaEndpoint;
  params: Record<string, string>;
  page: number;
};

type DateRange = {
  gte: string;
  lte: string;
};

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function resolveSecretKey(): string {
  const direct =
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim() ??
    Deno.env.get('SUPABASE_SECRET_KEY')?.trim();
  if (direct) return direct;

  const rawJson = Deno.env.get('SUPABASE_SECRET_KEYS')?.trim();
  if (rawJson) {
    try {
      const parsed: unknown = JSON.parse(rawJson);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>;
        if (typeof record.default === 'string' && record.default.trim()) {
          return record.default.trim();
        }
        for (const value of Object.values(record)) {
          if (typeof value === 'string' && value.trim()) {
            return value.trim();
          }
        }
      }
    } catch {
      // Ignora JSON inválido de SUPABASE_SECRET_KEYS
    }
  }
  return '';
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')?.trim() ?? '';
const SECRET_KEY = resolveSecretKey();
const TMDB_TOKEN = (Deno.env.get('TMDB_API_TOKEN') ?? Deno.env.get('TMDB_API_KEY') ?? '').trim();

const adminClient: SupabaseClient | null =
  SUPABASE_URL && SECRET_KEY
    ? createClient(SUPABASE_URL, SECRET_KEY, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      })
    : null;

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function sanitizeTmdbPath(path: unknown): string | null {
  if (typeof path !== 'string') return null;
  return SAFE_TMDB_PATH_REGEX.test(path) && !path.includes('..') ? path : null;
}

function mapResultToRow(
  item: TmdbMediaResult,
  endpoint: MediaEndpoint,
  providerName: string,
): CatalogBatchRow {
  const genres = (item.genre_ids ?? [])
    .map((id) => GENRE_NAMES[endpoint][id])
    .filter((genre): genre is string => Boolean(genre));
  const resolvedGenres = genres.length > 0 ? genres : ['Outros'];
  const isAnime =
    resolvedGenres.includes('Animação') &&
    (item.original_language === 'ja' ||
      item.origin_country?.includes('JP') === true ||
      providerName === 'Crunchyroll');
  const title = (item.title ?? item.name ?? 'Título sem nome').trim().slice(0, 500) || 'Título sem nome';
  const originalTitle = (item.original_title ?? item.original_name)?.trim().slice(0, 500) || null;
  const releaseDate = item.release_date ?? item.first_air_date ?? '';
  const yearNum = Number(releaseDate.slice(0, 4));
  const year = Number.isInteger(yearNum) && yearNum > 0 && yearNum <= 30000 ? yearNum : 0;
  const rawVote = Number(item.vote_average ?? 0);
  const voteAverage = Number.isFinite(rawVote)
    ? Math.round(Math.min(10, Math.max(0, rawVote)) * 10) / 10
    : 0;
  const rawVoteCount = Number(item.vote_count ?? 0);
  const voteCount = Number.isFinite(rawVoteCount) ? Math.max(0, Math.trunc(rawVoteCount)) : 0;
  const rawPopularity = Number(item.popularity ?? 0);
  const popularity = Number.isFinite(rawPopularity) ? Math.max(0, rawPopularity) : 0;
  const kind: CatalogBatchRow['kind'] = isAnime
    ? 'Anime'
    : endpoint === 'movie'
      ? 'Filme'
      : 'Série';
  const searchText = normalizeSearchText(
    [title, originalTitle ?? '', ...resolvedGenres, providerName].join(' '),
  );

  return {
    id: `tmdb-${endpoint}-${item.id}`,
    tmdb_id: item.id,
    endpoint,
    title,
    original_title: originalTitle,
    kind,
    year,
    genres: resolvedGenres,
    vote_average: voteAverage,
    vote_count: voteCount,
    popularity,
    synopsis: item.overview?.trim() || 'Sinopse indisponível no TMDB.',
    poster_path: sanitizeTmdbPath(item.poster_path),
    backdrop_path: sanitizeTmdbPath(item.backdrop_path),
    color: COVER_COLORS[Math.abs(item.id) % COVER_COLORS.length] ?? COVER_COLORS[0]!,
    icon: endpoint === 'movie' ? 'movie' : 'live-tv',
    search_text: searchText,
  };
}

function buildInitialDateRanges(now = new Date()): DateRange[] {
  const maxYear = now.getUTCFullYear() + 1;
  return [
    { gte: '1900-01-01', lte: '1989-12-31' },
    { gte: '1990-01-01', lte: '1999-12-31' },
    { gte: '2000-01-01', lte: '2009-12-31' },
    { gte: '2010-01-01', lte: '2014-12-31' },
    { gte: '2015-01-01', lte: '2019-12-31' },
    { gte: '2020-01-01', lte: '2022-12-31' },
    { gte: '2023-01-01', lte: '2024-12-31' },
    { gte: '2025-01-01', lte: `${maxYear}-12-31` },
  ];
}

function splitDateRangeMidpoint(range: DateRange): [DateRange, DateRange] | null {
  const startMs = Date.parse(`${range.gte}T00:00:00Z`);
  const endMs = Date.parse(`${range.lte}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs >= endMs) {
    return null;
  }
  const midMs = Math.floor((startMs + endMs) / (2 * DAY_MS)) * DAY_MS;
  const nextMs = midMs + DAY_MS;
  if (midMs < startMs || nextMs > endMs) return null;

  return [
    { gte: range.gte, lte: new Date(midMs).toISOString().slice(0, 10) },
    { gte: new Date(nextMs).toISOString().slice(0, 10), lte: range.lte },
  ];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function tmdbFetch<T>(
  endpoint: string,
  params: Record<string, string>,
  retries = 3,
): Promise<T> {
  const url = new URL(`${TMDB_BASE_URL}${endpoint}`);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  const isBearer = TMDB_TOKEN.startsWith('eyJ');
  if (!isBearer) {
    url.searchParams.set('api_key', TMDB_TOKEN);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        ...(isBearer ? { Authorization: `Bearer ${TMDB_TOKEN}` } : {}),
      },
      signal: controller.signal,
    });

    if (res.ok) {
      return (await res.json()) as T;
    }

    if ((res.status === 429 || res.status >= 500) && retries > 0) {
      const retryAfter = res.headers.get('Retry-After')?.trim();
      const parsedDelay = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : NaN;
      const delayMs = Number.isFinite(parsedDelay)
        ? Math.min(REQUEST_TIMEOUT_MS, Math.max(300, parsedDelay))
        : 600 * (4 - Math.min(retries, 3)) + Math.random() * 250;
      await sleep(delayMs);
      return tmdbFetch<T>(endpoint, params, retries - 1);
    }

    throw new Error(`TMDB ${endpoint} responded with HTTP ${res.status}`);
  } catch (err) {
    if (retries > 0 && err instanceof Error && err.name !== 'SyntaxError' && !err.message.includes('HTTP 4')) {
      await sleep(500 * (4 - Math.min(retries, 3)));
      return tmdbFetch<T>(endpoint, params, retries - 1);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function authorizeRequest(req: Request): Promise<boolean> {
  if (!adminClient) return false;

  const authHeader = req.headers.get('authorization')?.trim() ?? '';
  if (authHeader.toLowerCase().startsWith('bearer ') && SECRET_KEY) {
    const bearerToken = authHeader.slice(7).trim();
    if (bearerToken && constantTimeEqual(bearerToken, SECRET_KEY)) {
      return true;
    }
  }

  const syncSecret = req.headers.get('x-sync-secret')?.trim() ?? '';
  if (!syncSecret) return false;

  const { data, error } = await adminClient.rpc('verify_catalog_sync_secret', {
    p_token: syncSecret,
  });
  return !error && data === true;
}

async function pickTargetProvider(
  requestedProvider: unknown,
  mode: SyncMode,
  force: boolean,
): Promise<string | null> {
  if (!adminClient) return null;

  if (typeof requestedProvider === 'string' && requestedProvider.trim().length > 0) {
    const trimmed = requestedProvider.trim();
    if (!CANONICAL_PROVIDERS.includes(trimmed)) {
      throw new Error(`Unsupported provider: ${trimmed}`);
    }
    return trimmed;
  }

  const syncColumn = mode === 'recent' ? 'last_recent_sync_at' : 'last_complete_sync_at';
  const intervalMs = mode === 'recent' ? DAY_MS : 7 * DAY_MS;

  let query = adminClient
    .from('catalog_sync_state')
    .select('provider, last_complete_sync_at, last_recent_sync_at, status, updated_at')
    .order(syncColumn, { ascending: true, nullsFirst: true })
    .order('provider', { ascending: true });

  if (!force) {
    const cutoffIso = new Date(Date.now() - intervalMs).toISOString();
    query = query.or(`${syncColumn}.is.null,${syncColumn}.lt.${cutoffIso}`);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) return null;

  const fifteenMinutesAgoMs = Date.now() - 15 * 60 * 1000;
  const available = data.find((row) => {
    if (row.status !== 'syncing') return true;
    const updatedMs = Date.parse(String(row.updated_at ?? ''));
    return !Number.isFinite(updatedMs) || updatedMs < fifteenMinutesAgoMs;
  });
  return available?.provider ?? null;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }
  if (!SUPABASE_URL || !SECRET_KEY || !adminClient) {
    return jsonResponse({ error: 'Server configuration missing' }, 500);
  }
  if (!TMDB_TOKEN) {
    return jsonResponse({ error: 'TMDB token not configured' }, 503);
  }

  const authorized = await authorizeRequest(req);
  if (!authorized) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  let body: Record<string, unknown> = {};
  try {
    const rawText = await req.text();
    if (rawText.trim()) {
      const parsed: unknown = JSON.parse(rawText);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      } else {
        return jsonResponse({ error: 'Invalid JSON body' }, 400);
      }
    }
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  const rawMode = body.mode;
  if (rawMode !== undefined && rawMode !== 'full' && rawMode !== 'recent') {
    return jsonResponse({ error: 'Invalid sync mode' }, 400);
  }
  const mode: SyncMode = rawMode === 'recent' ? 'recent' : 'full';
  const force = body.force === true;
  const defaultLimit = mode === 'recent' ? RECENT_DEFAULT_MAX_PAGES : MAX_TMDB_DISCOVER_PAGES;
  const capLimit = mode === 'recent' ? RECENT_MAX_PAGES_CAP : MAX_TMDB_DISCOVER_PAGES;
  const rawMaxPages = typeof body.maxPages === 'number' && Number.isFinite(body.maxPages)
    ? Math.trunc(body.maxPages)
    : defaultLimit;
  const maxPagesLimit = Math.min(capLimit, Math.max(1, rawMaxPages));

  let provider: string | null;
  try {
    provider = await pickTargetProvider(body.provider, mode, force);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Invalid provider' }, 400);
  }

  if (!provider) {
    return jsonResponse({ status: 'up-to-date', mode, synced: 0 }, 200);
  }

  const startedAtMs = Date.now();
  const syncedAtIso = new Date(startedAtMs).toISOString();
  const todayIso = syncedAtIso.slice(0, 10);

  await adminClient
    .from('catalog_sync_state')
    .update({ status: 'syncing', last_error: null, updated_at: syncedAtIso })
    .eq('provider', provider);

  try {
    const watchParams = { watch_region: 'BR', language: 'pt-BR' };
    const [movieProvidersRes, tvProvidersRes] = await Promise.all([
      tmdbFetch<{ results: TmdbProvider[] }>('/watch/providers/movie', watchParams),
      tmdbFetch<{ results: TmdbProvider[] }>('/watch/providers/tv', watchParams),
    ]);

    const aliasSet = new Set(
      (PROVIDER_ALIASES[provider] ?? [provider]).map((alias) => normalizeSearchText(alias)),
    );
    const providerIds = Array.from(
      new Set(
        [...movieProvidersRes.results, ...tvProvidersRes.results]
          .filter((entry) => aliasSet.has(normalizeSearchText(entry.provider_name)))
          .map((entry) => entry.provider_id),
      ),
    );

    if (providerIds.length === 0) {
      throw new Error(`No TMDB provider IDs matched ${provider} in BR`);
    }

    const baseDiscoverParams: Record<string, string> = {
      language: 'pt-BR',
      watch_region: 'BR',
      with_watch_providers: providerIds.join('|'),
      with_watch_monetization_types: 'flatrate|free|ads',
      sort_by: 'popularity.desc',
    };

    const movieBaseParams = { ...baseDiscoverParams, region: 'BR', include_adult: 'false' };
    const tvBaseParams = baseDiscoverParams;

    const rowsById = new Map<string, CatalogBatchRow>();
    const tasks: PageTask[] = [];
    let failedPages = 0;
    let budgetExceeded = false;
    let partitionedEndpoints = 0;
    let moviePagesCount = 0;
    let tvPagesCount = 0;

    const addResults = (results: TmdbMediaResult[], endpoint: MediaEndpoint) => {
      for (const item of results) {
        if (typeof item?.id === 'number' && item.id > 0) {
          const mapped = mapResultToRow(item, endpoint, provider);
          rowsById.set(mapped.id, mapped);
        }
      }
    };

    const enqueuePages = (
      endpoint: MediaEndpoint,
      params: Record<string, string>,
      totalPages: number,
      hasResults: boolean,
      limit: number,
    ): number => {
      if (!hasResults) return 0;
      const capped = Math.min(Math.max(1, totalPages || 1), limit);
      for (let page = 2; page <= capped; page += 1) {
        tasks.push({ endpoint, params, page });
      }
      return capped;
    };

    const collectPartitionedRange = async (
      endpoint: MediaEndpoint,
      baseParams: Record<string, string>,
      range: DateRange,
    ): Promise<void> => {
      if (Date.now() - startedAtMs >= WALL_BUDGET_MS) {
        budgetExceeded = true;
        return;
      }
      const datePrefix = endpoint === 'movie' ? 'primary_release_date' : 'first_air_date';
      const sliceParams: Record<string, string> = {
        ...baseParams,
        [`${datePrefix}.gte`]: range.gte,
        [`${datePrefix}.lte`]: range.lte,
      };
      let firstPage: TmdbDiscoverResponse;
      try {
        firstPage = await tmdbFetch<TmdbDiscoverResponse>(`/discover/${endpoint}`, {
          ...sliceParams,
          page: '1',
        });
      } catch {
        failedPages += 1;
        return;
      }
      addResults(firstPage.results, endpoint);
      const totalPages = firstPage.total_pages || 1;
      if (totalPages >= MAX_TMDB_DISCOVER_PAGES) {
        const halves = splitDateRangeMidpoint(range);
        if (halves) {
          await collectPartitionedRange(endpoint, baseParams, halves[0]);
          await collectPartitionedRange(endpoint, baseParams, halves[1]);
          return;
        }
      }
      const added = enqueuePages(
        endpoint,
        sliceParams,
        totalPages,
        firstPage.results.length > 0,
        MAX_TMDB_DISCOVER_PAGES,
      );
      if (endpoint === 'movie') moviePagesCount += added;
      else tvPagesCount += added;
    };

    if (mode === 'recent') {
      const queries: { endpoint: MediaEndpoint; params: Record<string, string> }[] = [
        { endpoint: 'movie', params: movieBaseParams },
        {
          endpoint: 'movie',
          params: {
            ...movieBaseParams,
            sort_by: 'primary_release_date.desc',
            'primary_release_date.lte': todayIso,
          },
        },
        { endpoint: 'tv', params: tvBaseParams },
        {
          endpoint: 'tv',
          params: {
            ...tvBaseParams,
            sort_by: 'first_air_date.desc',
            'first_air_date.lte': todayIso,
          },
        },
      ];

      const firstPages = await Promise.allSettled(
        queries.map((q) => tmdbFetch<TmdbDiscoverResponse>(`/discover/${q.endpoint}`, { ...q.params, page: '1' })),
      );
      firstPages.forEach((outcome, index) => {
        const q = queries[index]!;
        if (outcome.status === 'rejected') {
          failedPages += 1;
          return;
        }
        addResults(outcome.value.results, q.endpoint);
        const count = enqueuePages(
          q.endpoint,
          q.params,
          outcome.value.total_pages,
          outcome.value.results.length > 0,
          maxPagesLimit,
        );
        if (q.endpoint === 'movie') moviePagesCount += count;
        else tvPagesCount += count;
      });
    } else {
      const [moviePage1, tvPage1] = await Promise.all([
        tmdbFetch<TmdbDiscoverResponse>('/discover/movie', { ...movieBaseParams, page: '1' }),
        tmdbFetch<TmdbDiscoverResponse>('/discover/tv', { ...tvBaseParams, page: '1' }),
      ]);

      const setupEndpoint = async (endpoint: MediaEndpoint, baseParams: Record<string, string>, page1: TmdbDiscoverResponse) => {
        addResults(page1.results, endpoint);
        if ((page1.total_pages || 1) >= MAX_TMDB_DISCOVER_PAGES && maxPagesLimit >= MAX_TMDB_DISCOVER_PAGES) {
          partitionedEndpoints += 1;
          for (const range of buildInitialDateRanges()) {
            await collectPartitionedRange(endpoint, baseParams, range);
          }
          return;
        }
        const count = enqueuePages(
          endpoint,
          baseParams,
          page1.total_pages,
          page1.results.length > 0,
          maxPagesLimit,
        );
        if (endpoint === 'movie') moviePagesCount += count;
        else tvPagesCount += count;
      };

      await Promise.all([
        setupEndpoint('movie', movieBaseParams, moviePage1),
        setupEndpoint('tv', tvBaseParams, tvPage1),
      ]);
    }

    let taskIndex = 0;
    const worker = async () => {
      while (taskIndex < tasks.length) {
        if (Date.now() - startedAtMs >= WALL_BUDGET_MS) {
          budgetExceeded = true;
          return;
        }
        const task = tasks[taskIndex++];
        if (!task) return;
        try {
          const response = await tmdbFetch<TmdbDiscoverResponse>(
            `/discover/${task.endpoint}`,
            { ...task.params, page: String(task.page) },
            2,
          );
          addResults(response.results, task.endpoint);
        } catch {
          failedPages += 1;
        }
      }
    };

    if (tasks.length > 0) {
      await Promise.all(
        Array.from({ length: Math.min(REQUEST_CONCURRENCY, tasks.length) }, () => worker()),
      );
    }

    const allRows = Array.from(rowsById.values());
    for (let offset = 0; offset < allRows.length; offset += UPSERT_BATCH_SIZE) {
      const batch = allRows.slice(offset, offset + UPSERT_BATCH_SIZE);
      const { error: upsertError } = await adminClient.rpc('reconcile_catalog_batch', {
        p_provider: provider,
        p_titles: batch,
        p_synced_at: syncedAtIso,
      });
      if (upsertError) {
        throw new Error(`reconcile_catalog_batch failed: ${upsertError.message}`);
      }
    }

    const seenIds = allRows.map((row) => row.id);
    const isComplete = failedPages === 0 && !budgetExceeded;
    let prunedCount = 0;

    if (mode === 'full' && isComplete && seenIds.length > 0) {
      const { data: prunedData, error: pruneError } = await adminClient.rpc(
        'prune_catalog_provider',
        {
          p_provider: provider,
          p_seen_ids: seenIds,
          p_synced_at: syncedAtIso,
        },
      );
      if (pruneError) {
        throw new Error(`prune_catalog_provider failed: ${pruneError.message}`);
      }
      prunedCount = typeof prunedData === 'number' ? prunedData : 0;
    }

    const finishedAtIso = new Date().toISOString();
    const lastError = isComplete
      ? null
      : `mode=${mode}, failedPages=${failedPages}, budgetExceeded=${budgetExceeded}`;

    await adminClient
      .from('catalog_sync_state')
      .update({
        status: isComplete ? 'ok' : 'partial',
        last_synced_at: finishedAtIso,
        ...(mode === 'recent'
          ? { last_recent_sync_at: finishedAtIso }
          : {
              title_count: seenIds.length,
              ...(isComplete
                ? { last_complete_sync_at: finishedAtIso, last_recent_sync_at: finishedAtIso }
                : {}),
            }),
        last_error: lastError,
        updated_at: finishedAtIso,
      })
      .eq('provider', provider);

    return jsonResponse(
      {
        provider,
        mode,
        status: isComplete ? 'ok' : 'partial',
        synced: seenIds.length,
        pruned: prunedCount,
        partitionedEndpoints,
        failedPages,
        budgetExceeded,
        moviePages: moviePagesCount,
        tvPages: tvPagesCount,
        durationMs: Date.now() - startedAtMs,
      },
      200,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown sync error';
    await adminClient
      .from('catalog_sync_state')
      .update({
        status: 'error',
        last_error: message.slice(0, 500),
        updated_at: new Date().toISOString(),
      })
      .eq('provider', provider);

    return jsonResponse({ provider, mode, status: 'error', error: message }, 500);
  }
});
