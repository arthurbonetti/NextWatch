import assert from 'node:assert/strict';
import test from 'node:test';

import { useState } from 'react';

import type { EpisodeSummary, MediaTitle, RichTitleDetails, SeasonSummary } from '../types/media.ts';
import { applyEpisodeToggle, applySeasonToggle, type SeriesProgressMap } from '../utils/watchedProgress.ts';
import { act, hookHarness, registerHookMocks, waitFor } from './helpers/hookHarness.mts';
import { mediaFixture } from './helpers/mediaFixture.mts';

const series = mediaFixture('tv:1', { kind: 'Série', icon: 'live-tv' });
const season: SeasonSummary = {
  seasonNumber: 1, name: 'Temporada 1', episodeCount: 2, voteAverage: null, airDate: null, posterPath: null,
};
const episodes: EpisodeSummary[] = [1, 2].map((episodeNumber) => ({
  episodeNumber, name: `Episódio ${episodeNumber}`, runtime: 50, airDate: null, voteAverage: null,
}));
const details: RichTitleDetails = {
  duration: '2 episódios', episodeDuration: '50 min', statusLabel: null, certification: null,
  voteCount: 30, trailerUrl: null, providers: ['Netflix'], cast: [], seasons: [season], similarTitles: [],
};
const detailsGate = Promise.withResolvers<RichTitleDetails>();
const episodesGate = Promise.withResolvers<EpisodeSummary[]>();
const detailsCalls: string[] = [];
const episodesCalls: [string, number][] = [];
const toggledEpisodes: [number, number][] = [];
const toggledSeasons: [number, number, number[] | undefined][] = [];
const removed: string[] = [];
const openedServices: [string, string][] = [];
const findTitle = () => undefined;
let fallbackTitle: MediaTitle | undefined;

const catalogHooks = {
  useCatalog: () => ({ findTitle }),
  useTitleById: (id: string, enabled: boolean) => {
    assert.equal(id, series.id);
    assert.equal(enabled, true);
    return { data: fallbackTitle, isPending: !fallbackTitle };
  },
  useTitleDetails: undefined as unknown,
  useSeasonEpisodes: undefined as unknown,
};

registerHookMocks({
  'expo-linking': {},
  'expo-router': { router: {} },
  'react-native': { Share: {} },
  '@/contexts/AuthContext': {
    useAuth: () => ({ user: { id: 'alice' }, token: 'token', authReady: true, isPasswordRecovery: false }),
  },
  '@/hooks/useCatalog': catalogHooks,
  '@/services/repositories/catalogRepo': { fetchCatalogTitlesByIds: async () => ({}) },
  '@/hooks/useContentRating': { useContentRating: () => ({ effectiveRating: 18, ratingScope: 'adult' }) },
  '@/hooks/useMyList': {
    useMyList: () => ({
      storageReady: true, isSaved: () => true, findSavedTitle: () => undefined,
      removeFromMyList: (id: string) => { removed.push(id); },
    }),
  },
  '@/hooks/usePersonalRating': { usePersonalRating: () => ({ rating: null, ready: true }) },
  '@/hooks/useSeriesProgress': {
    useSeriesProgress: (userId: string, titleId: string, token: string) => {
      assert.equal(userId, 'alice');
      assert.equal(token, 'token');
      assert.equal(titleId, fallbackTitle?.id ?? '');
      const [progressMap, setProgressMap] = useState<SeriesProgressMap>({});
      return {
        progressMap,
        toggleEpisode(seasonNumber: number, episodeNumber: number) {
          toggledEpisodes.push([seasonNumber, episodeNumber]);
          setProgressMap((current) => applyEpisodeToggle(current, seasonNumber, episodeNumber));
        },
        toggleSeason(seasonNumber: number, count: number, numbers?: number[]) {
          toggledSeasons.push([seasonNumber, count, numbers]);
          setProgressMap((current) => applySeasonToggle(current, seasonNumber, count, numbers));
        },
      };
    },
  },
  '@/hooks/useSubscriptions': { useSubscriptions: () => ({ subscriptions: [] }) },
  '@/hooks/useTitleRatingSummary': { useTitleRatingSummary: () => ({ summary: null }) },
  '@/services/tmdb/titleDetails': {
    loadRichTitleDetails: (title: MediaTitle) => {
      detailsCalls.push(title.id);
      return detailsGate.promise;
    },
  },
  '@/services/tmdb/seasonEpisodes': {
    loadTvSeasonEpisodes: (id: string, seasonNumber: number) => {
      episodesCalls.push([id, seasonNumber]);
      return episodesGate.promise;
    },
  },
  '@/services/tmdb/titleMetadata': { loadTitleDuration: () => '', loadTitleTrailerUrl: () => null },
  '@/utils/haptics': {
    triggerLightImpactHaptic: () => {}, triggerSelectionHaptic: () => {}, triggerSuccessHaptic: () => {},
  },
  '@/utils/linking': {
    openStreamingService: (service: string, title: string) => { openedServices.push([service, title]); },
    prefetchStreamingLinks: () => {},
    searchWhereToWatch: () => {},
  },
});
const { useTitleDetails, useSeasonEpisodes } = await import('../hooks/catalog/useTitleDetails.ts');
Object.assign(catalogHooks, { useTitleDetails, useSeasonEpisodes });
const { useTitleDetailsController } = await import('../hooks/useTitleDetailsController.ts');

test('detalhes resolvem o título antes de carregar a temporada e coordenam progresso e avaliação', async (t) => {
  const hook = await hookHarness(t).mount(() => useTitleDetailsController([series.id, 'ignorado']));
  assert.equal(hook.current.resolvingFallback, true);
  assert.equal(hook.current.title, undefined);
  assert.deepEqual(detailsCalls, []);
  assert.deepEqual(episodesCalls, []);

  fallbackTitle = series;
  await hook.render();
  assert.equal(hook.current.title, series);
  assert.equal(hook.current.resolvingFallback, false);
  assert.equal(hook.current.loadingRichDetails, true);
  assert.deepEqual(detailsCalls, [series.id]);
  assert.deepEqual(episodesCalls, []);

  await act(() => detailsGate.resolve(details));
  await waitFor(() => {
    assert.equal(hook.current.richDetails, details);
    assert.equal(hook.current.expandedSeason, 1);
    assert.equal(hook.current.loadingSeasonNumber, 1);
    assert.deepEqual(episodesCalls, [[series.id, 1]]);
  });
  await act(() => episodesGate.resolve(episodes));
  await waitFor(() => {
    assert.deepEqual(hook.current.episodesBySeason, { 1: episodes });
    assert.equal(hook.current.loadingSeasonNumber, null);
  });

  assert.equal(hook.current.canRate, false);
  await act(() => hook.current.handlePrimaryWatchPress());
  assert.deepEqual(openedServices, [['Netflix', series.title]]);
  assert.deepEqual(removed, []);
  assert.deepEqual(hook.current.seriesProgress.progressMap, {});
  assert.equal(hook.current.personalRatingVisible, false);

  await act(() => hook.current.handleToggleEpisode(1, 1));
  assert.deepEqual(toggledEpisodes, [[1, 1]]);
  assert.equal(hook.current.canRate, true);
  assert.equal(hook.current.personalRatingVisible, false);
  assert.deepEqual(removed, []);

  await act(() => hook.current.handleToggleSeason(1, 2, [1, 2]));
  assert.deepEqual(toggledSeasons, [[1, 2, [1, 2]]]);
  assert.equal(hook.current.canRate, true);
  assert.equal(hook.current.personalRatingVisible, false);
  assert.deepEqual(removed, []);
  await act(() => hook.current.handleOpenPersonalRating());
  assert.equal(hook.current.personalRatingVisible, true);
  await act(() => hook.current.handleClosePersonalRating());
  assert.equal(hook.current.personalRatingVisible, false);
  await act(() => hook.current.handleToggleEpisode(1, 2));
  assert.equal(hook.current.personalRatingVisible, false);
  assert.deepEqual(removed, []);
});
