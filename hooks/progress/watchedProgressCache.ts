import type { SeriesProgressMap } from '@/utils/watchedProgress';

export const WATCHED_PROGRESS_STALE_MS = 30_000;

export type WatchedProgressData = {
  ids: string[];
  byTitleId: Record<string, SeriesProgressMap>;
};

export function updateWatchedSummaryEntry(
  current: string[] | undefined,
  titleId: string,
  nextMap: SeriesProgressMap,
): string[] | undefined {
  if (!current) return current;
  const hasEntries = Object.keys(nextMap).length > 0;
  if (hasEntries) {
    return current.includes(titleId) ? current : [titleId, ...current];
  }
  return current.includes(titleId) ? current.filter((id) => id !== titleId) : current;
}

export function updateWatchedCacheEntry(
  current: WatchedProgressData | undefined,
  titleId: string,
  nextMap: SeriesProgressMap,
): WatchedProgressData | undefined {
  if (!current) return current;
  const hasEntries = Object.keys(nextMap).length > 0;
  const nextByTitleId = { ...current.byTitleId };
  let nextIds = current.ids;

  if (hasEntries) {
    nextByTitleId[titleId] = nextMap;
    if (!nextIds.includes(titleId)) {
      nextIds = [titleId, ...nextIds];
    }
  } else {
    delete nextByTitleId[titleId];
    if (nextIds.includes(titleId)) {
      nextIds = nextIds.filter((id) => id !== titleId);
    }
  }

  return { ids: nextIds, byTitleId: nextByTitleId };
}
