/** Factory centralizada de query keys do TanStack Query. */
export const queryKeys = {
  contentPreferences: (userId: string) => ['contentPreferences', userId] as const,
  profile: (userId: string | null) => ['profile', userId] as const,
  avatarSignedUrl: (userId: string | null, avatarPath: string | null) =>
    ['avatarSignedUrl', userId, avatarPath] as const,
  subscriptions: (userId: string | null) => ['subscriptions', userId] as const,
  streamingPlans: () => ['streamingPlans'] as const,
  myList: (userId: string | null) => ['myList', userId] as const,
  drawHistory: (userId: string | null) => ['drawHistory', userId] as const,
  seriesProgress: (userId: string | null, titleId: string) => ['seriesProgress', userId, titleId] as const,
  seriesProgressGuest: (titleId: string) => ['seriesProgress', 'guest', titleId] as const,
  watchedProgressIds: (userId: string | null) => ['watchedProgressIds', userId] as const,
  watchedProgressIdsGuest: () => ['watchedProgressIds', 'guest'] as const,
  watchedProgressSummary: (userId: string | null) => ['watchedProgressSummary', userId] as const,
  watchedProgressSummaryGuest: () => ['watchedProgressSummary', 'guest'] as const,
  catalog: (providerKey: string) => ['catalog', providerKey] as const,
  catalogSummary: (providerKey: string, ratingScope?: string) => ['catalogSummary', providerKey, ratingScope] as const,
  dailyCatalogTitles: (providers: readonly string[], day: number, ratingScope?: string) =>
    ['dailyCatalogTitles', providers, day, ratingScope] as const,
  catalogPage: (providerKey: string, filtersKey: string, ratingScope?: string) =>
    ['catalogPage', providerKey, filtersKey, ratingScope] as const,
  rouletteCount: (providerKey: string, filtersKey: string, ratingScope?: string) =>
    ['rouletteCount', providerKey, filtersKey, ratingScope] as const,
  catalogSearch: (normalizedQuery: string) => ['catalogSearch', normalizedQuery] as const,
  restrictedCatalogSearch: (query: string, ratingScope?: string) => ['restrictedCatalogSearch', query, ratingScope] as const,
  visibleCatalogTitles: (ids: readonly string[], ratingScope?: string) => ['visibleCatalogTitles', ids, ratingScope] as const,
  catalogTitlesBatch: (idsKey: string) => ['catalogTitlesBatch', idsKey] as const,
  titleById: (titleId: string) => ['titleById', titleId] as const,
  relatedTitle: (titleId: string) => ['relatedTitle', titleId] as const,
  titleDetails: (titleId: string) => ['titleDetails', titleId] as const,
  seasonEpisodes: (titleId: string, seasonNumber: number) => ['seasonEpisodes', titleId, seasonNumber] as const,
  titleDuration: (titleId: string) => ['titleDuration', titleId] as const,
  titleTrailerUrl: (titleId: string) => ['titleTrailerUrl', titleId] as const,
  titleTotalEpisodes: (titleId: string) => ['titleTotalEpisodes', titleId] as const,
  titleSeriesMetadata: (titleId: string) => ['titleSeriesMetadata', titleId] as const,
  personalRating: (userId: string | null, titleId: string) => ['personalRating', userId, titleId] as const,
  titleRatingSummary: (titleId: string) => ['titleRatingSummary', titleId] as const,
};
