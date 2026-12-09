import { isSerialTitle } from '../constants/catalog.ts';
import type { DrawHistoryEntry } from '../types/drawHistory.ts';
import type { MediaTitle } from '../types/media.ts';

export type SeriesProgressMap = Record<string, number[]>;

export type RemoteProgressEntry = {
  titleId: string;
  progress: SeriesProgressMap;
};

export type WatchedProgressSummary = {
  label: string;
  percent: number | null;
  completed: boolean;
};

export type SeasonEpisodeSummary = {
  seasonNumber: number;
  episodeCount: number;
};

export function applyEpisodeToggle(
  prev: SeriesProgressMap,
  seasonNumber: number,
  episodeNumber: number,
): SeriesProgressMap {
  const key = String(seasonNumber);
  const current = prev[key] ?? [];
  const exists = current.includes(episodeNumber);
  const nextEpisodes = exists
    ? current.filter((ep) => ep !== episodeNumber)
    : [...current, episodeNumber].sort((a, b) => a - b);

  if (nextEpisodes.length === 0) {
    const rest = { ...prev };
    delete rest[key];
    return rest;
  }
  return { ...prev, [key]: nextEpisodes };
}

export function applySeasonToggle(
  prev: SeriesProgressMap,
  seasonNumber: number,
  episodeCount: number,
  episodeNumbers?: readonly number[],
): SeriesProgressMap {
  const key = String(seasonNumber);
  const targetNumbers =
    episodeNumbers && episodeNumbers.length > 0
      ? Array.from(new Set(episodeNumbers)).sort((a, b) => a - b)
      : Array.from({ length: Math.max(0, episodeCount) }, (_, idx) => idx + 1);

  if (targetNumbers.length === 0) return prev;

  const current = prev[key] ?? [];
  const allWatched = targetNumbers.every((num) => current.includes(num));
  if (allWatched) {
    const rest = { ...prev };
    delete rest[key];
    return rest;
  }
  return { ...prev, [key]: targetNumbers };
}

export function isTitleMarkedWatched(progressMap: SeriesProgressMap | undefined): boolean {
  return Boolean(progressMap?.['0']?.includes(1));
}

export function applyTitleWatchedState(
  prev: SeriesProgressMap,
  watched: boolean,
): SeriesProgressMap {
  if (watched) {
    if (isTitleMarkedWatched(prev)) return prev;
    return { ...prev, '0': [1] };
  }
  if (!prev['0']) return prev;
  const rest = { ...prev };
  delete rest['0'];
  return rest;
}

export function isMovieCompleted(progressMap: SeriesProgressMap | undefined): boolean {
  return isTitleMarkedWatched(progressMap);
}

export function isSeriesCompleted(
  progressMap: SeriesProgressMap | undefined,
  seasons: readonly SeasonEpisodeSummary[],
  options?: { isOngoing?: boolean | null },
): boolean {
  if (options?.isOngoing === true) return false;
  const regularSeasons = seasons.filter((s) => s.seasonNumber > 0 && s.episodeCount > 0);
  if (regularSeasons.length === 0 || !progressMap) return false;
  return regularSeasons.every(
    (season) => (progressMap[String(season.seasonNumber)]?.length ?? 0) >= season.episodeCount,
  );
}

export function buildWatchedTitleIdsOrdered(
  history: readonly { tmdbId: string; acao: string }[],
  progressTitleIds: readonly string[],
): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const id of progressTitleIds) {
    if (!seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  }
  for (const entry of history) {
    if (entry.acao === 'assistiu' && !seen.has(entry.tmdbId)) {
      seen.add(entry.tmdbId);
      ordered.push(entry.tmdbId);
    }
  }
  return ordered;
}

export function computeMyListsCounts(
  savedTitleIds: readonly string[],
  watchedTitleIds: readonly string[],
): { queueCount: number; watchedCount: number; totalCount: number } {
  const queueCount = new Set(savedTitleIds).size;
  const watchedCount = new Set(watchedTitleIds).size;
  return {
    queueCount,
    watchedCount,
    totalCount: queueCount + watchedCount,
  };
}

function hasEntries(map: SeriesProgressMap | undefined): map is SeriesProgressMap {
  return Boolean(map && Object.keys(map).length > 0);
}

/** Mescla progresso local e remoto dando prioridade a mutações locais pendentes. */
export function mergeWatchedProgress(
  localById: Record<string, SeriesProgressMap>,
  remoteRows: readonly RemoteProgressEntry[],
  pendingIds: ReadonlySet<string>,
): { ids: string[]; byTitleId: Record<string, SeriesProgressMap> } {
  const ids: string[] = [];
  const byTitleId: Record<string, SeriesProgressMap> = {};
  const seen = new Set<string>();

  for (const titleId of pendingIds) {
    seen.add(titleId);
    const localMap = localById[titleId];
    if (hasEntries(localMap)) {
      ids.push(titleId);
      byTitleId[titleId] = localMap;
    }
  }

  for (const row of remoteRows) {
    if (seen.has(row.titleId)) continue;
    seen.add(row.titleId);
    if (hasEntries(row.progress)) {
      ids.push(row.titleId);
      byTitleId[row.titleId] = row.progress;
    }
  }

  for (const [titleId, localMap] of Object.entries(localById)) {
    if (seen.has(titleId)) continue;
    seen.add(titleId);
    if (hasEntries(localMap)) {
      ids.push(titleId);
      byTitleId[titleId] = localMap;
    }
  }

  return { ids, byTitleId };
}

/** Mescla apenas IDs de títulos assistidos priorizando pendências locais e evitando perder registros em cargas parciais. */
export function mergeWatchedTitleIds(
  localTitleIds: readonly string[],
  remoteTitleIds: readonly string[],
  pendingIds: ReadonlySet<string>,
): string[] {
  const localSet = new Set(localTitleIds);
  const seen = new Set<string>();
  const ids: string[] = [];

  for (const titleId of pendingIds) {
    seen.add(titleId);
    if (localSet.has(titleId)) {
      ids.push(titleId);
    }
  }

  for (const titleId of remoteTitleIds) {
    if (seen.has(titleId)) continue;
    seen.add(titleId);
    ids.push(titleId);
  }

  for (const titleId of localTitleIds) {
    if (seen.has(titleId)) continue;
    seen.add(titleId);
    ids.push(titleId);
  }

  return ids;
}

export function countWatchedSeriesEpisodes(progressMap: SeriesProgressMap | undefined): number {
  if (!progressMap) return 0;
  let total = 0;
  for (const [seasonKey, episodes] of Object.entries(progressMap)) {
    if (Number(seasonKey) > 0) {
      total += episodes.length;
    }
  }
  return total;
}

/** Retorna verdadeiro quando o usuário assistiu qualquer parte da obra (episódio ou marcação direta). */
export function hasWatchedAnyPart(input: {
  isSerial: boolean;
  progressMap?: SeriesProgressMap;
  hasRouletteWatched?: boolean;
}): boolean {
  if (input.hasRouletteWatched) return true;
  if (!input.progressMap) return false;
  if (isTitleMarkedWatched(input.progressMap)) return true;
  if (input.isSerial) {
    return countWatchedSeriesEpisodes(input.progressMap) > 0;
  }
  return false;
}

/** Seleciona IDs marcados como "assistiu" no histórico legado que ainda não foram migrados nem desfeitos. */
export function selectLegacyWatchedIdsToReconcile(
  history: readonly { tmdbId: string; acao: string }[],
  progressTitleIds: readonly string[],
  reconciledIds: ReadonlySet<string>,
): string[] {
  const existingProgressSet = new Set(progressTitleIds);
  const seen = new Set<string>();
  const toReconcile: string[] = [];

  for (const entry of history) {
    if (entry.acao !== 'assistiu') continue;
    const id = entry.tmdbId;
    if (!id || seen.has(id) || existingProgressSet.has(id) || reconciledIds.has(id)) {
      continue;
    }
    seen.add(id);
    toReconcile.push(id);
  }

  return toReconcile;
}

export function summarizeWatchedProgress(input: {
  isSerial: boolean;
  progressMap?: SeriesProgressMap;
  totalEpisodes?: number | null;
  isOngoing?: boolean | null;
}): WatchedProgressSummary {
  if (!input.isSerial) {
    return { label: 'Assistido', percent: 100, completed: true };
  }

  const ongoing = input.isOngoing === true;
  const watched = countWatchedSeriesEpisodes(input.progressMap);
  if (watched === 0) {
    if (isTitleMarkedWatched(input.progressMap)) {
      return { label: 'Assistido', percent: null, completed: !ongoing };
    }
    return { label: 'Assistido pela Roleta', percent: null, completed: !ongoing };
  }

  if (typeof input.totalEpisodes === 'number' && input.totalEpisodes > 0) {
    const clamped = Math.min(watched, input.totalEpisodes);
    const percent = Math.round((clamped / input.totalEpisodes) * 100);
    return {
      label: `${clamped}/${input.totalEpisodes} ep.`,
      percent,
      completed: clamped >= input.totalEpisodes && !ongoing,
    };
  }

  return {
    label: watched === 1 ? '1 episódio assistido' : `${watched} episódios assistidos`,
    percent: null,
    completed: false,
  };
}

/** Determina se uma entrada de progresso representa obra seriada mesmo antes de resolver o catálogo. */
export function isWatchedEntrySerial(input: {
  id: string;
  title?: Pick<MediaTitle, 'id' | 'kind' | 'icon'>;
  drawEntry?: Pick<DrawHistoryEntry, 'kind'>;
  progressMap?: SeriesProgressMap;
}): boolean {
  if (input.title) return isSerialTitle(input.title);
  if (input.drawEntry?.kind === 'Série') return true;
  if (input.drawEntry?.kind === 'Anime' && !input.id.startsWith('tmdb-movie-')) return true;
  if (input.id.startsWith('tmdb-tv-')) return true;
  return countWatchedSeriesEpisodes(input.progressMap) > 0;
}

/** Sorteia um item da lista evitando repetir o último sorteado quando houver alternativas. */
export function pickRandomSavedTitle<T extends { id: string }>(
  items: readonly T[],
  lastId?: string | null,
): T | null {
  if (items.length === 0) return null;
  if (items.length === 1) return items[0] ?? null;
  const candidates = lastId ? items.filter((item) => item.id !== lastId) : items;
  const pool = candidates.length > 0 ? candidates : items;
  return pool[Math.floor(Math.random() * pool.length)] ?? null;
}
