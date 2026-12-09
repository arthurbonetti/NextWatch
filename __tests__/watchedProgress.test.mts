import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyEpisodeToggle,
  applySeasonToggle,
  applyTitleWatchedState,
  buildWatchedTitleIdsOrdered,
  computeMyListsCounts,
  hasWatchedAnyPart,
  isMovieCompleted,
  isSeriesCompleted,
  isTitleMarkedWatched,
  isWatchedEntrySerial,
  mergeWatchedProgress,
  pickRandomSavedTitle,
  selectLegacyWatchedIdsToReconcile,
  summarizeWatchedProgress,
} from '../utils/watchedProgress.ts';

test('mergeWatchedProgress prioritizes pending local edits and deletes over stale remote rows', () => {
  const result = mergeWatchedProgress(
    {
      'tmdb-movie-1': { '0': [1] },
      'tmdb-movie-2': {},
      'tmdb-tv-3': { '1': [1] },
      'tmdb-tv-4': { '1': [1, 2] },
    },
    [
      { titleId: 'tmdb-movie-2', progress: { '0': [1] } },
      { titleId: 'tmdb-tv-3', progress: { '1': [1, 2, 3] } },
    ],
    new Set(['tmdb-movie-1', 'tmdb-movie-2']),
  );

  assert.deepEqual(result.ids, ['tmdb-movie-1', 'tmdb-tv-3', 'tmdb-tv-4']);
  assert.deepEqual(result.byTitleId['tmdb-movie-1'], { '0': [1] });
  assert.equal(result.byTitleId['tmdb-movie-2'], undefined);
  assert.deepEqual(result.byTitleId['tmdb-tv-3'], { '1': [1, 2, 3] });
  assert.deepEqual(result.byTitleId['tmdb-tv-4'], { '1': [1, 2] });
});

test('summarizeWatchedProgress formats movies, anime movies, partial/complete series, and roulette entries', () => {
  assert.deepEqual(
    summarizeWatchedProgress({ isSerial: false, progressMap: { '0': [1] } }),
    { label: 'Assistido', percent: 100, completed: true },
  );

  assert.deepEqual(
    summarizeWatchedProgress({ isSerial: true, progressMap: { '1': [1, 2], '2': [1] }, totalEpisodes: 10 }),
    { label: '3/10 ep.', percent: 30, completed: false },
  );

  assert.deepEqual(
    summarizeWatchedProgress({ isSerial: true, progressMap: { '1': [1, 2, 3, 4] }, totalEpisodes: 3 }),
    { label: '3/3 ep.', percent: 100, completed: true },
  );

  assert.deepEqual(
    summarizeWatchedProgress({ isSerial: true, progressMap: { '1': [1] }, totalEpisodes: null }),
    { label: '1 episódio assistido', percent: null, completed: false },
  );

  assert.deepEqual(
    summarizeWatchedProgress({ isSerial: true, progressMap: { '0': [1] }, totalEpisodes: 12 }),
    { label: 'Assistido', percent: null, completed: true },
  );

  assert.deepEqual(
    summarizeWatchedProgress({ isSerial: true, progressMap: undefined, totalEpisodes: 12 }),
    { label: 'Assistido pela Roleta', percent: null, completed: true },
  );

  // Série/anime em exibição (isOngoing: true) com todos os episódios disponíveis assistidos permanece em andamento.
  assert.deepEqual(
    summarizeWatchedProgress({
      isSerial: true,
      progressMap: { '1': Array.from({ length: 85 }, (_, i) => i + 1) },
      totalEpisodes: 85,
      isOngoing: true,
    }),
    { label: '85/85 ep.', percent: 100, completed: false },
  );

  // Série/anime finalizado (isOngoing: false) com todos os episódios assistidos é marcado como concluído.
  assert.deepEqual(
    summarizeWatchedProgress({
      isSerial: true,
      progressMap: { '1': Array.from({ length: 151 }, (_, i) => i + 1) },
      totalEpisodes: 151,
      isOngoing: false,
    }),
    { label: '151/151 ep.', percent: 100, completed: true },
  );

  // Marcação direta ou via roleta em obra em exibição não marca como concluída.
  assert.deepEqual(
    summarizeWatchedProgress({
      isSerial: true,
      progressMap: { '0': [1] },
      totalEpisodes: 12,
      isOngoing: true,
    }),
    { label: 'Assistido', percent: null, completed: false },
  );
  assert.deepEqual(
    summarizeWatchedProgress({
      isSerial: true,
      progressMap: undefined,
      totalEpisodes: 12,
      isOngoing: true,
    }),
    { label: 'Assistido pela Roleta', percent: null, completed: false },
  );
});

test('applyEpisodeToggle, applySeasonToggle, isMovieCompleted, and isSeriesCompleted track completion accurately', () => {
  let map = applyEpisodeToggle({}, 0, 1);
  assert.equal(isMovieCompleted(map), true);
  map = applyEpisodeToggle(map, 0, 1);
  assert.equal(isMovieCompleted(map), false);

  const seasons = [
    { seasonNumber: 1, episodeCount: 2 },
    { seasonNumber: 2, episodeCount: 2 },
  ];
  let tvMap = applySeasonToggle({}, 1, 2);
  assert.equal(isSeriesCompleted(tvMap, seasons), false);
  tvMap = applyEpisodeToggle(tvMap, 2, 1);
  assert.equal(isSeriesCompleted(tvMap, seasons), false);
  tvMap = applyEpisodeToggle(tvMap, 2, 2);
  assert.equal(isSeriesCompleted(tvMap, seasons), true);
  assert.equal(isSeriesCompleted(tvMap, seasons, { isOngoing: false }), true);
  assert.equal(isSeriesCompleted(tvMap, seasons, { isOngoing: true }), false);
  tvMap = applySeasonToggle(tvMap, 2, 2);
  assert.equal(isSeriesCompleted(tvMap, seasons), false);
});

test('buildWatchedTitleIdsOrdered and computeMyListsCounts keep Profile count aligned with Queue + Watched', () => {
  const watchedIds = buildWatchedTitleIdsOrdered(
    [
      { tmdbId: 'm1', acao: 'assistiu' },
      { tmdbId: 'm2', acao: 'ignorou' },
      { tmdbId: 's1', acao: 'assistiu' },
    ],
    ['s1', 's2'],
  );
  assert.deepEqual(watchedIds, ['s1', 's2', 'm1']);

  const counts = computeMyListsCounts(['q1', 'q2'], watchedIds);
  assert.deepEqual(counts, { queueCount: 2, watchedCount: 3, totalCount: 5 });
});

test('hasWatchedAnyPart unlocks user rating for any watched percentage (> 0%) or direct title mark', () => {
  assert.equal(hasWatchedAnyPart({ isSerial: false, progressMap: {} }), false);
  assert.equal(hasWatchedAnyPart({ isSerial: false, progressMap: { '0': [1] } }), true);
  assert.equal(hasWatchedAnyPart({ isSerial: false, progressMap: {}, hasRouletteWatched: true }), true);

  assert.equal(hasWatchedAnyPart({ isSerial: true, progressMap: {} }), false);
  assert.equal(hasWatchedAnyPart({ isSerial: true, progressMap: { '1': [1] } }), true);
  assert.equal(hasWatchedAnyPart({ isSerial: true, progressMap: { '0': [1] } }), true);
  assert.equal(hasWatchedAnyPart({ isSerial: true, progressMap: {}, hasRouletteWatched: true }), true);
});

test('applyTitleWatchedState and isTitleMarkedWatched share the same progress record across roulette and details', () => {
  let movieMap = applyTitleWatchedState({}, true);
  assert.deepEqual(movieMap, { '0': [1] });
  assert.equal(isTitleMarkedWatched(movieMap), true);
  assert.equal(isMovieCompleted(movieMap), true);

  movieMap = applyTitleWatchedState(movieMap, false);
  assert.deepEqual(movieMap, {});
  assert.equal(isTitleMarkedWatched(movieMap), false);
  assert.equal(isMovieCompleted(movieMap), false);

  // Preserva episódios de série já marcados ao marcar ou desmarcar título visto pela roleta.
  let seriesMap = applyTitleWatchedState({ '1': [1, 2] }, true);
  assert.deepEqual(seriesMap, { '1': [1, 2], '0': [1] });
  assert.equal(isTitleMarkedWatched(seriesMap), true);

  seriesMap = applyTitleWatchedState(seriesMap, false);
  assert.deepEqual(seriesMap, { '1': [1, 2] });
  assert.equal(isTitleMarkedWatched(seriesMap), false);
});

test('selectLegacyWatchedIdsToReconcile migrates legacy history once without resurrecting unmarked titles', () => {
  const history = [
    { tmdbId: 'm1', acao: 'assistiu' },
    { tmdbId: 'm2', acao: 'assistiu' },
    { tmdbId: 'm3', acao: 'salvou' },
    { tmdbId: 's1', acao: 'assistiu' },
  ];

  // m1 já está em progressTitleIds; m2 foi desmarcado (presente em reconciledIds).
  const toReconcile = selectLegacyWatchedIdsToReconcile(
    history,
    ['m1'],
    new Set(['m2']),
  );

  assert.deepEqual(toReconcile, ['s1']);
});

test('summarizeWatchedProgress keeps 200/201 incomplete and handles finished vs ongoing 13/13 series', () => {
  assert.deepEqual(
    summarizeWatchedProgress({
      isSerial: true,
      progressMap: { '1': Array.from({ length: 200 }, (_, i) => i + 1) },
      totalEpisodes: 201,
      isOngoing: false,
    }),
    { label: '200/201 ep.', percent: 100, completed: false },
  );

  assert.deepEqual(
    summarizeWatchedProgress({
      isSerial: true,
      progressMap: { '1': Array.from({ length: 13 }, (_, i) => i + 1) },
      totalEpisodes: 13,
      isOngoing: false,
    }),
    { label: '13/13 ep.', percent: 100, completed: true },
  );

  assert.deepEqual(
    summarizeWatchedProgress({
      isSerial: true,
      progressMap: { '1': Array.from({ length: 13 }, (_, i) => i + 1) },
      totalEpisodes: 13,
      isOngoing: true,
    }),
    { label: '13/13 ep.', percent: 100, completed: false },
  );
});

test('isWatchedEntrySerial and pickRandomSavedTitle handle fallback progress and non-repeating draws', () => {
  assert.equal(isWatchedEntrySerial({ id: 'bebe-rena', progressMap: { '1': [1] } }), true);
  assert.equal(isWatchedEntrySerial({ id: 'tmdb-movie-10', progressMap: { '0': [1] } }), false);
  assert.equal(isWatchedEntrySerial({ id: 'tmdb-tv-10', progressMap: {} }), true);

  assert.equal(pickRandomSavedTitle([], null), null);
  const single = [{ id: 'a' }];
  assert.deepEqual(pickRandomSavedTitle(single, 'a'), { id: 'a' });
  const two = [{ id: 'a' }, { id: 'b' }];
  assert.deepEqual(pickRandomSavedTitle(two, 'a'), { id: 'b' });
});
