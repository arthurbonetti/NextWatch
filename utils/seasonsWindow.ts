export const SEASONS_COLLAPSE_THRESHOLD = 5;
export const SEASONS_INITIAL_VISIBLE_COUNT = 4;

export type SeasonWindowItem = {
  seasonNumber: number;
  episodeCount: number;
};

type SelectVisibleSeasonsOptions = {
  showAll: boolean;
  getSeasonWatchedCount: (seasonNumber: number) => number;
  isSeasonCompleted: (seasonNumber: number, episodeCount: number) => boolean;
};

/**
 * Seleciona quais temporadas devem ficar visíveis na seção "Temporadas e progresso".
 * Séries com até 5 temporadas ou com expansão ativada exibem todas; séries maiores
 * exibem uma janela inicial de 4 temporadas, priorizando a temporada em andamento.
 */
export function selectVisibleSeasons<T extends SeasonWindowItem>(
  seasons: readonly T[],
  { showAll, getSeasonWatchedCount, isSeasonCompleted }: SelectVisibleSeasonsOptions,
): T[] {
  if (showAll || seasons.length <= SEASONS_COLLAPSE_THRESHOLD) {
    return [...seasons];
  }

  let activeIdx = seasons.findIndex((season) => {
    if (season.episodeCount <= 0) return false;
    const watched = getSeasonWatchedCount(season.seasonNumber);
    return watched > 0 && !isSeasonCompleted(season.seasonNumber, season.episodeCount);
  });

  if (activeIdx === -1) {
    const hasAnyWatched = seasons.some(
      (season) => getSeasonWatchedCount(season.seasonNumber) > 0,
    );
    if (hasAnyWatched) {
      activeIdx = seasons.findIndex(
        (season) =>
          season.episodeCount > 0 && !isSeasonCompleted(season.seasonNumber, season.episodeCount),
      );
    }
  }

  if (activeIdx < SEASONS_INITIAL_VISIBLE_COUNT) {
    return seasons.slice(0, SEASONS_INITIAL_VISIBLE_COUNT);
  }

  // Mantém 1 temporada anterior como contexto antes da temporada ativa.
  const maxStart = Math.max(0, seasons.length - SEASONS_INITIAL_VISIBLE_COUNT);
  const start = Math.min(Math.max(0, activeIdx - 1), maxStart);
  return seasons.slice(start, start + SEASONS_INITIAL_VISIBLE_COUNT);
}

/**
 * Indica se a temporada atualmente expandida ficará oculta após recolher a lista.
 */
export function shouldCloseExpandedSeasonOnCollapse(
  expandedSeason: number | null,
  collapsedSeasons: readonly SeasonWindowItem[],
): boolean {
  if (expandedSeason === null) return false;
  return !collapsedSeasons.some((season) => season.seasonNumber === expandedSeason);
}
