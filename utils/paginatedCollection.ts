export const DEFAULT_COLLECTION_PAGE_SIZE = 200;
export const MAX_COLLECTION_PAGE_SIZE = 500;
export const DEFAULT_MAX_COLLECTION_PAGES = 100;

export type CollectionCursor = {
  timestamp: string;
  titleId: string;
};

export type CollectionPageResult<T> = {
  items: T[];
  nextCursor: CollectionCursor | null;
  hasMore: boolean;
};

export type PaginatedFetchResult<T> = {
  items: T[];
  complete: boolean;
  pagesFetched: number;
  nextCursor: CollectionCursor | null;
};

export type PageFetchOptions = {
  cursor?: CollectionCursor | null;
  pageSize?: number;
  signal?: AbortSignal;
};

export type PaginatedFetchOptions = {
  pageSize?: number;
  maxPages?: number;
  signal?: AbortSignal;
};

export function normalizePageSize(pageSize?: number): number {
  if (typeof pageSize !== 'number' || !Number.isFinite(pageSize)) {
    return DEFAULT_COLLECTION_PAGE_SIZE;
  }
  const truncated = Math.trunc(pageSize);
  if (truncated < 1) return 1;
  if (truncated > MAX_COLLECTION_PAGE_SIZE) return MAX_COLLECTION_PAGE_SIZE;
  return truncated;
}

export function quotePostgrestValue(value: string): string {
  const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

export function buildKeysetCursorFilter(
  timestampColumn: string,
  cursor: CollectionCursor,
): string {
  const quotedTs = quotePostgrestValue(cursor.timestamp);
  const quotedId = quotePostgrestValue(cursor.titleId);
  return `${timestampColumn}.lt.${quotedTs},and(${timestampColumn}.eq.${quotedTs},title_id.lt.${quotedId})`;
}

export async function collectPaginatedPages<T>(
  fetchPage: (
    cursor: CollectionCursor | null,
    pageSize: number,
    signal?: AbortSignal,
  ) => Promise<CollectionPageResult<T> | null>,
  options: PaginatedFetchOptions & { getId: (item: T) => string },
): Promise<PaginatedFetchResult<T> | null> {
  const { getId, signal } = options;
  if (signal?.aborted) return null;

  const pageSize = normalizePageSize(options.pageSize);
  const maxPages =
    typeof options.maxPages === 'number' && Number.isFinite(options.maxPages) && options.maxPages >= 1
      ? Math.trunc(options.maxPages)
      : DEFAULT_MAX_COLLECTION_PAGES;

  const items: T[] = [];
  const seenIds = new Set<string>();
  let cursor: CollectionCursor | null = null;
  let previousCursorKey: string | null = null;
  let pagesFetched = 0;

  while (pagesFetched < maxPages) {
    if (signal?.aborted) {
      return pagesFetched === 0
        ? null
        : { items, complete: false, pagesFetched, nextCursor: cursor };
    }

    const page = await fetchPage(cursor, pageSize, signal);
    if (!page || signal?.aborted) {
      return pagesFetched === 0
        ? null
        : { items, complete: false, pagesFetched, nextCursor: cursor };
    }

    pagesFetched += 1;

    for (const item of page.items) {
      const id = getId(item);
      if (!seenIds.has(id)) {
        seenIds.add(id);
        items.push(item);
      }
    }

    if (!page.hasMore || !page.nextCursor) {
      return {
        items,
        complete: true,
        pagesFetched,
        nextCursor: null,
      };
    }

    const nextCursorKey = `${page.nextCursor.timestamp}\0${page.nextCursor.titleId}`;
    if (nextCursorKey === previousCursorKey) {
      return {
        items,
        complete: false,
        pagesFetched,
        nextCursor: page.nextCursor,
      };
    }

    previousCursorKey = nextCursorKey;
    cursor = page.nextCursor;
  }

  return {
    items,
    complete: false,
    pagesFetched,
    nextCursor: cursor,
  };
}

export function reconcilePaginatedItems<T>(params: {
  localCached: readonly T[];
  remoteItems: readonly T[];
  remoteComplete: boolean;
  getId: (item: T) => string;
}): T[] {
  const { localCached, remoteItems, remoteComplete, getId } = params;
  if (remoteComplete) {
    return [...remoteItems];
  }

  const merged: T[] = [];
  const seen = new Set<string>();

  for (const item of remoteItems) {
    const id = getId(item);
    if (!seen.has(id)) {
      seen.add(id);
      merged.push(item);
    }
  }

  for (const item of localCached) {
    const id = getId(item);
    if (!seen.has(id)) {
      seen.add(id);
      merged.push(item);
    }
  }

  return merged;
}
