import { getTitleAverageRating, getTitleServices } from '../constants/catalog.ts';
import type { MediaTitle } from '../types/media.ts';

export type PreparedSearchQuery = {
  normalized: string;
  tokens: string[];
};

type NormalizedTitleSearchIndex = {
  rawTitle: string;
  rawOriginalTitle: string | undefined;
  rawGenres: MediaTitle['genres'];
  rawServices: MediaTitle['services'];
  rawService: MediaTitle['service'];
  rawProviderRegion: MediaTitle['providerRegion'];
  rawVoteCount: MediaTitle['voteCount'];
  rawPopularity: MediaTitle['popularity'];
  rawImdbRating: MediaTitle['imdbRating'];
  rawMetacriticScore: MediaTitle['metacriticScore'];
  rawPosterPath: MediaTitle['tmdbPosterPath'];
  rawSynopsis: string;
  rawCatalogSource: MediaTitle['catalogSource'];
  title: string;
  titleWordSet: Set<string>;
  originalTitle: string;
  originalTitleWordSet: Set<string>;
  genres: string[];
  services: string[];
  baseBoost: number;
};

const EMPTY_WORD_SET: ReadonlySet<string> = new Set<string>();
const titleSearchIndexCache = new WeakMap<MediaTitle, NormalizedTitleSearchIndex>();

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function prepareSearchQuery(rawQuery: string): PreparedSearchQuery {
  const normalized = normalizeSearchText(rawQuery);
  return {
    normalized,
    tokens: normalized ? normalized.split(' ').filter(Boolean) : [],
  };
}

function toPreparedQuery(query: string | PreparedSearchQuery): PreparedSearchQuery {
  return typeof query === 'string' ? prepareSearchQuery(query) : query;
}

function buildTitleSearchIndex(title: MediaTitle): NormalizedTitleSearchIndex {
  const normalizedTitle = normalizeSearchText(title.title);
  const normalizedOriginalTitle = title.originalTitle
    ? normalizeSearchText(title.originalTitle)
    : '';
  const titleServices = getTitleServices(title);

  const defaultVoteCount = title.catalogSource === 'tmdb' ? 0 : 5000;
  const defaultPopularity = title.catalogSource === 'tmdb' ? 0 : 80;
  const voteCountBoost = Math.log10(Math.max(0, title.voteCount ?? defaultVoteCount) + 1) * 35;
  const popularityBoost = Math.log10(Math.max(0, title.popularity ?? defaultPopularity) + 1) * 25;
  const ratingBoost = getTitleAverageRating(title) * 6;
  const posterBoost = title.tmdbPosterPath || title.catalogSource !== 'tmdb' ? 25 : 0;
  const synopsisBoost =
    title.synopsis && title.synopsis !== 'Sinopse indisponível no TMDB.' ? 15 : 0;

  return {
    rawTitle: title.title,
    rawOriginalTitle: title.originalTitle,
    rawGenres: title.genres,
    rawServices: title.services,
    rawService: title.service,
    rawProviderRegion: title.providerRegion,
    rawVoteCount: title.voteCount,
    rawPopularity: title.popularity,
    rawImdbRating: title.imdbRating,
    rawMetacriticScore: title.metacriticScore,
    rawPosterPath: title.tmdbPosterPath,
    rawSynopsis: title.synopsis,
    rawCatalogSource: title.catalogSource,
    title: normalizedTitle,
    titleWordSet: normalizedTitle ? new Set(normalizedTitle.split(' ')) : new Set<string>(),
    originalTitle: normalizedOriginalTitle,
    originalTitleWordSet: normalizedOriginalTitle
      ? new Set(normalizedOriginalTitle.split(' '))
      : new Set<string>(),
    genres: title.genres.map((genre) => normalizeSearchText(genre)),
    services: titleServices.map((service) => normalizeSearchText(service)),
    baseBoost: voteCountBoost + popularityBoost + ratingBoost + posterBoost + synopsisBoost,
  };
}

function getTitleSearchIndex(title: MediaTitle): NormalizedTitleSearchIndex {
  const cached = titleSearchIndexCache.get(title);
  if (
    cached &&
    cached.rawTitle === title.title &&
    cached.rawOriginalTitle === title.originalTitle &&
    cached.rawGenres === title.genres &&
    cached.rawServices === title.services &&
    cached.rawService === title.service &&
    cached.rawProviderRegion === title.providerRegion &&
    cached.rawVoteCount === title.voteCount &&
    cached.rawPopularity === title.popularity &&
    cached.rawImdbRating === title.imdbRating &&
    cached.rawMetacriticScore === title.metacriticScore &&
    cached.rawPosterPath === title.tmdbPosterPath &&
    cached.rawSynopsis === title.synopsis &&
    cached.rawCatalogSource === title.catalogSource
  ) {
    return cached;
  }

  const next = buildTitleSearchIndex(title);
  titleSearchIndexCache.set(title, next);
  return next;
}

export function computeNameMatchScore(
  normalizedName: string,
  normalizedQuery: string,
  queryTokens: string[],
  nameWordSet?: ReadonlySet<string>,
): number {
  if (!normalizedName || !normalizedQuery) return 0;
  if (normalizedName === normalizedQuery) return 1000;

  const lengthPenalty = Math.min(80, Math.max(0, (normalizedName.length - normalizedQuery.length) * 2));
  if (normalizedName.startsWith(`${normalizedQuery} `)) {
    return 750 - lengthPenalty;
  }
  if (normalizedName.startsWith(normalizedQuery)) {
    return 600 - lengthPenalty;
  }
  if (` ${normalizedName} `.includes(` ${normalizedQuery} `)) {
    return 450 - Math.min(50, lengthPenalty);
  }

  if (queryTokens.length > 1) {
    const words = nameWordSet ?? new Set(normalizedName.split(' '));
    if (queryTokens.every((token) => words.has(token))) {
      return 380;
    }
  }
  if (normalizedName.includes(normalizedQuery)) {
    return 260;
  }
  if (queryTokens.length > 1 && queryTokens.every((token) => normalizedName.includes(token))) {
    return 180;
  }
  return 0;
}

export function getSearchRelevanceScoreForPreparedQuery(
  title: MediaTitle,
  preparedQuery: PreparedSearchQuery,
): number {
  const { normalized: normalizedQuery, tokens: queryTokens } = preparedQuery;
  if (!normalizedQuery) return 0;

  const index = getTitleSearchIndex(title);
  const ptScore = computeNameMatchScore(
    index.title,
    normalizedQuery,
    queryTokens,
    index.titleWordSet,
  );
  const origScore = index.originalTitle
    ? computeNameMatchScore(
        index.originalTitle,
        normalizedQuery,
        queryTokens,
        index.originalTitleWordSet.size > 0 ? index.originalTitleWordSet : EMPTY_WORD_SET,
      ) * 0.96
    : 0;
  const nameScore = Math.max(ptScore, origScore);

  let metadataScore = 0;
  if (nameScore === 0) {
    const matchesGenre = index.genres.some((genre) => genre.includes(normalizedQuery));
    const matchesService = index.services.some((service) => service.includes(normalizedQuery));
    if (!matchesGenre && !matchesService) return 0;
    metadataScore = 40;
  }

  return nameScore + metadataScore + index.baseBoost;
}

export function matchesSearchQuery(
  title: MediaTitle,
  rawQuery: string | PreparedSearchQuery,
): boolean {
  const prepared = toPreparedQuery(rawQuery);
  return !prepared.normalized || getSearchRelevanceScoreForPreparedQuery(title, prepared) > 0;
}

export function getSearchRelevanceScore(
  title: MediaTitle,
  rawQuery: string | PreparedSearchQuery,
): number {
  return getSearchRelevanceScoreForPreparedQuery(title, toPreparedQuery(rawQuery));
}

export function rankTitlesBySearchRelevance(
  titles: readonly MediaTitle[],
  rawQuery: string | PreparedSearchQuery,
): MediaTitle[] {
  const prepared = toPreparedQuery(rawQuery);
  if (!prepared.normalized) return [...titles];

  return titles
    .map((title, index) => ({
      title,
      index,
      score: getSearchRelevanceScoreForPreparedQuery(title, prepared),
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.title);
}

export function filterAndRankTitlesBySearch(
  titles: readonly MediaTitle[],
  rawQuery: string | PreparedSearchQuery,
): MediaTitle[] {
  const prepared = toPreparedQuery(rawQuery);
  if (!prepared.normalized) return [...titles];

  const scored: { title: MediaTitle; index: number; score: number }[] = [];
  for (let index = 0; index < titles.length; index += 1) {
    const title = titles[index]!;
    const score = getSearchRelevanceScoreForPreparedQuery(title, prepared);
    if (score > 0) {
      scored.push({ title, index, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.title);
}
