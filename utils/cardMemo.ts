import type { DrawHistoryEntry } from '@/types/drawHistory';
import type { MediaTitle } from '@/types/media';
import type { TitleRatingSummary } from '@/utils/titleRating';
import type { SeriesProgressMap } from '@/utils/watchedProgress';

function areStringArraysEqual(
  a: readonly string[] | undefined,
  b: readonly string[] | undefined,
  maxItems?: number,
): boolean {
  if (a === b) return true;
  if (!a || !b) return !a && !b;
  const lenA = maxItems !== undefined ? Math.min(a.length, maxItems) : a.length;
  const lenB = maxItems !== undefined ? Math.min(b.length, maxItems) : b.length;
  if (lenA !== lenB) return false;
  for (let i = 0; i < lenA; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Compara duas médias de avaliação da comunidade por valor (`count` e `average`).
 */
export function areRatingSummariesEqual(
  prev: TitleRatingSummary | null | undefined,
  next: TitleRatingSummary | null | undefined,
): boolean {
  if (prev === next) return true;
  if (!prev || !next) return !prev && !next;
  return prev.count === next.count && prev.average === next.average;
}

/**
 * Compara os campos visuais de `MediaTitle` renderizados nos cards de lista.
 */
export function areMediaTitleCardFieldsEqual(
  prev: MediaTitle | undefined,
  next: MediaTitle | undefined,
): boolean {
  if (prev === next) return true;
  if (!prev || !next) return false;

  const prevServices = prev.services ?? [];
  const nextServices = next.services ?? [];

  return (
    prev.id === next.id &&
    prev.title === next.title &&
    prev.year === next.year &&
    prev.kind === next.kind &&
    prev.duration === next.duration &&
    prev.imdbRating === next.imdbRating &&
    prev.metacriticScore === next.metacriticScore &&
    prev.color === next.color &&
    prev.icon === next.icon &&
    prev.tmdbPosterPath === next.tmdbPosterPath &&
    prev.tmdbBackdropPath === next.tmdbBackdropPath &&
    prev.service === next.service &&
    prev.providerRegion === next.providerRegion &&
    areStringArraysEqual(prevServices, nextServices) &&
    areStringArraysEqual(prev.genres, next.genres, 2)
  );
}

/**
 * Compara dois registros de histórico de sorteio pelos campos exibidos nos cards.
 */
export function areDrawHistoryEntriesEqual(
  prev: DrawHistoryEntry | undefined,
  next: DrawHistoryEntry | undefined,
): boolean {
  if (prev === next) return true;
  if (!prev || !next) return false;

  return (
    prev.id === next.id &&
    prev.tmdbId === next.tmdbId &&
    prev.acao === next.acao &&
    prev.sorteadoEm === next.sorteadoEm &&
    prev.title === next.title &&
    prev.kind === next.kind &&
    prev.tmdbPosterPath === next.tmdbPosterPath &&
    prev.color === next.color
  );
}

export type ComparableMediaTitleCardProps = {
  title: MediaTitle;
  duration?: string;
  userRatingSummary?: TitleRatingSummary | null;
  showUserRating?: boolean;
  onOpen: (title: MediaTitle) => void;
  actionIcon: string;
  actionLabel: string;
  onAction: (title: MediaTitle) => void;
  actionButtonStyle?: unknown;
  actionIconColor?: string;
  imagePriority?: 'low' | 'normal' | 'high';
};

/**
 * Comparador de `React.memo` para `MediaTitleCard`, evitando re-render quando
 * notas ou provedores de outros títulos mudam em segundo plano.
 */
export function areMediaTitleCardPropsEqual(
  prev: ComparableMediaTitleCardProps,
  next: ComparableMediaTitleCardProps,
): boolean {
  return (
    prev.duration === next.duration &&
    prev.showUserRating === next.showUserRating &&
    prev.actionIcon === next.actionIcon &&
    prev.actionLabel === next.actionLabel &&
    prev.actionButtonStyle === next.actionButtonStyle &&
    prev.actionIconColor === next.actionIconColor &&
    prev.imagePriority === next.imagePriority &&
    prev.onOpen === next.onOpen &&
    prev.onAction === next.onAction &&
    areRatingSummariesEqual(prev.userRatingSummary, next.userRatingSummary) &&
    areMediaTitleCardFieldsEqual(prev.title, next.title)
  );
}

export type ComparableWatchedTitleCardProps = {
  id: string;
  title?: MediaTitle;
  drawEntry?: DrawHistoryEntry;
  progressMap?: SeriesProgressMap;
  userRatingSummary?: TitleRatingSummary | null;
  personalRating?: number | null;
  onOpen: (id: string) => void;
  onRate?: (id: string, titleName: string) => void;
};

/**
 * Comparador de `React.memo` para `WatchedTitleCard`.
 */
export function areWatchedTitleCardPropsEqual(
  prev: ComparableWatchedTitleCardProps,
  next: ComparableWatchedTitleCardProps,
): boolean {
  return (
    prev.id === next.id &&
    prev.progressMap === next.progressMap &&
    prev.personalRating === next.personalRating &&
    prev.onOpen === next.onOpen &&
    prev.onRate === next.onRate &&
    areRatingSummariesEqual(prev.userRatingSummary, next.userRatingSummary) &&
    areMediaTitleCardFieldsEqual(prev.title, next.title) &&
    areDrawHistoryEntriesEqual(prev.drawEntry, next.drawEntry)
  );
}

export type ComparableDrawHistoryCardProps = {
  entry: DrawHistoryEntry;
  resolvedTitle?: MediaTitle;
  onPress?: (tmdbId: string) => void;
};

/**
 * Comparador de `React.memo` para `DrawHistoryCard`.
 */
export function areDrawHistoryCardPropsEqual(
  prev: ComparableDrawHistoryCardProps,
  next: ComparableDrawHistoryCardProps,
): boolean {
  return (
    prev.onPress === next.onPress &&
    areDrawHistoryEntriesEqual(prev.entry, next.entry) &&
    areMediaTitleCardFieldsEqual(prev.resolvedTitle, next.resolvedTitle)
  );
}
