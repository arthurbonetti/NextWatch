import { getTitleAverageRating } from '../constants/catalog.ts';
import type { MediaTitle } from '../types/media.ts';

export type ExploreSortOption = 'default' | 'rating' | 'year' | 'title' | 'title_desc';

export type SortExploreTitlesOptions = {
  hasQuery?: boolean;
  scoreById?: ReadonlyMap<string, number>;
  fallbackScore?: (title: MediaTitle) => number;
};

function getNormalizedPopularity(title: MediaTitle): number {
  return typeof title.popularity === 'number' && Number.isFinite(title.popularity)
    ? title.popularity
    : -1;
}

function compareTitleAndId(a: MediaTitle, b: MediaTitle): number {
  const titleDiff = a.title.localeCompare(b.title, 'pt-BR');
  if (titleDiff !== 0) return titleDiff;
  return a.id.localeCompare(b.id);
}

function comparePopularityTieBreakers(a: MediaTitle, b: MediaTitle): number {
  const popDiff = getNormalizedPopularity(b) - getNormalizedPopularity(a);
  if (popDiff !== 0) return popDiff;
  const ratingDiff = getTitleAverageRating(b) - getTitleAverageRating(a);
  if (ratingDiff !== 0) return ratingDiff;
  const voteDiff = (b.voteCount ?? 0) - (a.voteCount ?? 0);
  if (voteDiff !== 0) return voteDiff;
  return compareTitleAndId(a, b);
}

/**
 * Ordena títulos do catálogo Explorar de forma determinística e independente
 * da ordem de chegada das páginas na rede.
 */
export function sortExploreTitles(
  titles: readonly MediaTitle[],
  sortBy: ExploreSortOption,
  options?: SortExploreTitlesOptions,
): MediaTitle[] {
  if (titles.length <= 1) return [...titles];

  if (sortBy === 'rating') {
    return [...titles].sort((a, b) => {
      const ratingDiff = getTitleAverageRating(b) - getTitleAverageRating(a);
      if (ratingDiff !== 0) return ratingDiff;
      const popDiff = getNormalizedPopularity(b) - getNormalizedPopularity(a);
      if (popDiff !== 0) return popDiff;
      return compareTitleAndId(a, b);
    });
  }

  if (sortBy === 'year') {
    return [...titles].sort((a, b) => {
      const yearDiff = (b.year || 0) - (a.year || 0);
      if (yearDiff !== 0) return yearDiff;
      const ratingDiff = getTitleAverageRating(b) - getTitleAverageRating(a);
      if (ratingDiff !== 0) return ratingDiff;
      return compareTitleAndId(a, b);
    });
  }

  if (sortBy === 'title') {
    return [...titles].sort(compareTitleAndId);
  }

  if (sortBy === 'title_desc') {
    return [...titles].sort((a, b) => {
      const titleDiff = b.title.localeCompare(a.title, 'pt-BR');
      return titleDiff !== 0 ? titleDiff : a.id.localeCompare(b.id);
    });
  }

  if (options?.hasQuery) {
    const scoreById = options.scoreById;
    const fallbackScore = options.fallbackScore;
    return titles
      .map((title) => ({
        title,
        score: scoreById?.get(title.id) ?? (fallbackScore ? fallbackScore(title) : 0),
      }))
      .sort((a, b) => {
        const scoreDiff = b.score - a.score;
        if (scoreDiff !== 0) return scoreDiff;
        return comparePopularityTieBreakers(a.title, b.title);
      })
      .map((entry) => entry.title);
  }

  return [...titles].sort(comparePopularityTieBreakers);
}
