import {
  classifySupabaseError,
  type SupabaseOutcome,
  withSupabaseClient,
} from '@/services/supabase';
import type { RemoteProgressEntry, SeriesProgressMap } from '@/utils/watchedProgress';
import {
  buildKeysetCursorFilter,
  collectPaginatedPages,
  type CollectionCursor,
  type CollectionPageResult,
  normalizePageSize,
  type PageFetchOptions,
  type PaginatedFetchOptions,
  type PaginatedFetchResult,
} from '@/utils/paginatedCollection';

const TABLE_NAME = 'user_series_progress';
const EMPTY_MAP: SeriesProgressMap = {};

type DbSeriesProgressRow = {
  user_id: string;
  title_id: string;
  progress: SeriesProgressMap;
  updated_at?: string;
};

export function sanitizeProgressObject(parsed: unknown): SeriesProgressMap {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return EMPTY_MAP;
  }
  const result: SeriesProgressMap = {};
  for (const [seasonKey, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (!Array.isArray(value)) continue;
    const validEpisodes = Array.from(
      new Set(
        value.filter(
          (ep): ep is number => typeof ep === 'number' && Number.isInteger(ep) && ep > 0,
        ),
      ),
    ).sort((a, b) => a - b);
    if (validEpisodes.length > 0) {
      result[seasonKey] = validEpisodes;
    }
  }
  return result;
}

export async function fetchSeriesProgress(
  userId: string,
  titleId: string,
): Promise<{ found: boolean; map: SeriesProgressMap } | null> {
  if (!userId || !titleId) return null;

  return withSupabaseClient<{ found: boolean; map: SeriesProgressMap } | null>(null, async (client) => {
    const { data, error } = await client
      .from(TABLE_NAME)
      .select('progress')
      .eq('user_id', userId)
      .eq('title_id', titleId)
      .maybeSingle();

    if (error) return null;
    if (!data) {
      return { found: false, map: EMPTY_MAP };
    }
    return {
      found: true,
      map: sanitizeProgressObject((data as Partial<DbSeriesProgressRow>).progress),
    };
  });
}

export async function fetchWatchedProgressPage(
  userId: string,
  options?: PageFetchOptions,
): Promise<CollectionPageResult<RemoteProgressEntry> | null> {
  const signal = options?.signal;
  if (!userId || signal?.aborted) return null;

  const pageSize = normalizePageSize(options?.pageSize);
  const cursor = options?.cursor ?? null;

  return withSupabaseClient<CollectionPageResult<RemoteProgressEntry> | null>(null, async (client) => {
    if (signal?.aborted) return null;

    let query = client
      .from(TABLE_NAME)
      .select('title_id,progress,updated_at')
      .eq('user_id', userId);

    if (cursor) {
      query = query.or(buildKeysetCursorFilter('updated_at', cursor));
    }

    query = query
      .order('updated_at', { ascending: false })
      .order('title_id', { ascending: false })
      .limit(pageSize + 1);

    const requestQuery = signal ? query.abortSignal(signal) : query;
    const { data, error } = await requestQuery;

    if (signal?.aborted || error || !Array.isArray(data)) return null;

    const rawRows = data as { title_id?: unknown; progress?: unknown; updated_at?: unknown }[];
    const hasMore = rawRows.length > pageSize;
    const pageRows = hasMore ? rawRows.slice(0, pageSize) : rawRows;

    const items: RemoteProgressEntry[] = [];
    for (const row of pageRows) {
      if (typeof row?.title_id === 'string' && row.title_id.length > 0) {
        items.push({
          titleId: row.title_id,
          progress: sanitizeProgressObject(row.progress),
        });
      }
    }

    let nextCursor: CollectionCursor | null = null;
    if (hasMore && pageRows.length > 0) {
      const lastRow = pageRows[pageRows.length - 1];
      if (
        typeof lastRow?.updated_at === 'string' &&
        lastRow.updated_at.length > 0 &&
        typeof lastRow?.title_id === 'string' &&
        lastRow.title_id.length > 0
      ) {
        nextCursor = {
          timestamp: lastRow.updated_at,
          titleId: lastRow.title_id,
        };
      }
    }

    return {
      items,
      nextCursor,
      hasMore: Boolean(hasMore && nextCursor),
    };
  });
}

export async function fetchAllWatchedProgress(
  userId: string,
  options?: PaginatedFetchOptions,
): Promise<PaginatedFetchResult<RemoteProgressEntry> | null> {
  if (!userId || options?.signal?.aborted) return null;

  return collectPaginatedPages<RemoteProgressEntry>(
    (cursor, pageSize, signal) => fetchWatchedProgressPage(userId, { cursor, pageSize, signal }),
    {
      ...options,
      getId: (entry) => entry.titleId,
    },
  );
}

export async function fetchWatchedProgressIdsPage(
  userId: string,
  options?: PageFetchOptions,
): Promise<CollectionPageResult<string> | null> {
  const signal = options?.signal;
  if (!userId || signal?.aborted) return null;

  const pageSize = normalizePageSize(options?.pageSize);
  const cursor = options?.cursor ?? null;

  return withSupabaseClient<CollectionPageResult<string> | null>(null, async (client) => {
    if (signal?.aborted) return null;

    let query = client
      .from(TABLE_NAME)
      .select('title_id,updated_at')
      .eq('user_id', userId)
      .neq('progress', '{}');

    if (cursor) {
      query = query.or(buildKeysetCursorFilter('updated_at', cursor));
    }

    query = query
      .order('updated_at', { ascending: false })
      .order('title_id', { ascending: false })
      .limit(pageSize + 1);

    const requestQuery = signal ? query.abortSignal(signal) : query;
    const { data, error } = await requestQuery;

    if (signal?.aborted || error || !Array.isArray(data)) return null;

    const rawRows = data as { title_id?: unknown; updated_at?: unknown }[];
    const hasMore = rawRows.length > pageSize;
    const pageRows = hasMore ? rawRows.slice(0, pageSize) : rawRows;

    const items: string[] = [];
    for (const row of pageRows) {
      if (typeof row?.title_id === 'string' && row.title_id.length > 0) {
        items.push(row.title_id);
      }
    }

    let nextCursor: CollectionCursor | null = null;
    if (hasMore && pageRows.length > 0) {
      const lastRow = pageRows[pageRows.length - 1];
      if (
        typeof lastRow?.updated_at === 'string' &&
        lastRow.updated_at.length > 0 &&
        typeof lastRow?.title_id === 'string' &&
        lastRow.title_id.length > 0
      ) {
        nextCursor = {
          timestamp: lastRow.updated_at,
          titleId: lastRow.title_id,
        };
      }
    }

    return {
      items,
      nextCursor,
      hasMore: Boolean(hasMore && nextCursor),
    };
  });
}

export async function fetchAllWatchedProgressIds(
  userId: string,
  options?: PaginatedFetchOptions,
): Promise<PaginatedFetchResult<string> | null> {
  if (!userId || options?.signal?.aborted) return null;

  return collectPaginatedPages<string>(
    (cursor, pageSize, signal) => fetchWatchedProgressIdsPage(userId, { cursor, pageSize, signal }),
    {
      ...options,
      getId: (id) => id,
    },
  );
}

export async function upsertSeriesProgress(
  userId: string,
  titleId: string,
  progress: SeriesProgressMap,
): Promise<SupabaseOutcome> {
  if (!userId || !titleId) return 'retry';

  return withSupabaseClient<SupabaseOutcome>('retry', async (client) => {
    const payload: DbSeriesProgressRow = {
      user_id: userId,
      title_id: titleId.slice(0, 128),
      progress,
      updated_at: new Date().toISOString(),
    };
    const { error, status } = await client
      .from(TABLE_NAME)
      .upsert(payload);

    return classifySupabaseError(error ? { code: error.code, status, message: error.message } : null);
  });
}

export async function deleteSeriesProgress(
  userId: string,
  titleId: string,
): Promise<SupabaseOutcome> {
  if (!userId || !titleId) return 'retry';

  return withSupabaseClient<SupabaseOutcome>('retry', async (client) => {
    const { error, status } = await client
      .from(TABLE_NAME)
      .delete()
      .eq('user_id', userId)
      .eq('title_id', titleId);

    return classifySupabaseError(error ? { code: error.code, status, message: error.message } : null);
  });
}
