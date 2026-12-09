import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

import type { DrawHistoryEntry } from '../types/drawHistory.ts';
import type { MediaTitle } from '../types/media.ts';
import {
  areDrawHistoryCardPropsEqual,
  areMediaTitleCardPropsEqual,
  areWatchedTitleCardPropsEqual,
} from '../utils/cardMemo.ts';
import type { TitleRatingSummary } from '../utils/titleRating.ts';
import type { SeriesProgressMap } from '../utils/watchedProgress.ts';

const root = new URL('../', import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      return nextResolve(new URL(`${specifier.slice(2)}.ts`, root).href, context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  TMDB_CARD_POSTER_SIZE,
  TMDB_DETAIL_BACKDROP_SIZE,
  TMDB_IMAGE_DEFAULT_SIZES,
  tmdbImageUri,
} = await import('../utils/tmdbImage.ts');

function createTitle(overrides: Partial<MediaTitle> = {}): MediaTitle {
  return {
    id: 'tmdb-movie-101',
    title: 'Filme Exemplo',
    kind: 'Filme',
    year: 2024,
    duration: '2h 10min',
    genres: ['Drama', 'Suspense', 'Mistério'],
    service: 'Netflix',
    services: ['Netflix', 'Max'],
    imdbRating: '8,2',
    metacriticScore: null,
    synopsis: 'Sinopse de teste.',
    color: '#182230',
    icon: 'movie',
    tmdbPosterPath: '/poster-101.jpg',
    tmdbBackdropPath: '/backdrop-101.jpg',
    ...overrides,
  };
}

test('TMDB image sizing constants enforce w342 for cards and w780 for details backdrops', () => {
  assert.equal(TMDB_CARD_POSTER_SIZE, 'w342');
  assert.equal(TMDB_DETAIL_BACKDROP_SIZE, 'w780');
  assert.equal(TMDB_IMAGE_DEFAULT_SIZES.poster, 'w342');
  assert.equal(TMDB_IMAGE_DEFAULT_SIZES.backdrop, 'w780');

  assert.equal(
    tmdbImageUri('/poster.jpg', TMDB_CARD_POSTER_SIZE),
    'https://image.tmdb.org/t/p/w342/poster.jpg',
  );
  assert.equal(
    tmdbImageUri('/backdrop.jpg', TMDB_DETAIL_BACKDROP_SIZE),
    'https://image.tmdb.org/t/p/w780/backdrop.jpg',
  );
});

test('areMediaTitleCardPropsEqual avoids unnecessary re-renders on background updates and detects real changes', () => {
  const onOpen = () => {};
  const onAction = () => {};
  const baseSummary: TitleRatingSummary = {
    titleId: 'tmdb-movie-101',
    count: 4,
    average: 4.5,
  };

  const baseProps = {
    title: createTitle(),
    duration: '2h 10min',
    userRatingSummary: baseSummary,
    showUserRating: true,
    onOpen,
    actionIcon: 'bookmark-add',
    actionLabel: 'Salvar na minha lista',
    onAction,
    imagePriority: 'normal' as const,
  };

  // Novo objeto equivalente (ex.: re-render da lista com outra instância de summary ou novo array services idêntico)
  const equivalentProps = {
    ...baseProps,
    title: createTitle({
      synopsis: 'Outra sinopse não exibida no card',
      popularity: 999,
      genres: ['Drama', 'Suspense', 'Aventura'],
      services: ['Netflix', 'Max'],
    }),
    userRatingSummary: { titleId: 'tmdb-movie-101', count: 4, average: 4.5 },
  };
  assert.equal(areMediaTitleCardPropsEqual(baseProps, equivalentProps), true);

  // Chegada de nota da comunidade em segundo plano
  assert.equal(
    areMediaTitleCardPropsEqual(baseProps, {
      ...baseProps,
      userRatingSummary: { titleId: 'tmdb-movie-101', count: 5, average: 4.6 },
    }),
    false,
  );

  // Enriquecimento de provedores em segundo plano
  assert.equal(
    areMediaTitleCardPropsEqual(baseProps, {
      ...baseProps,
      title: createTitle({ services: ['Netflix', 'Max', 'Prime Video'] }),
    }),
    false,
  );

  // Chegada da duração em segundo plano
  assert.equal(
    areMediaTitleCardPropsEqual(baseProps, {
      ...baseProps,
      duration: '2h 15min',
    }),
    false,
  );

  // Mudança no estado salvo
  assert.equal(
    areMediaTitleCardPropsEqual(baseProps, {
      ...baseProps,
      actionIcon: 'bookmark',
    }),
    false,
  );
});

test('areWatchedTitleCardPropsEqual and areDrawHistoryCardPropsEqual compare visible fields accurately', () => {
  const onOpen = () => {};
  const progress: SeriesProgressMap = { 1: [1, 2, 3] };
  const drawEntry: DrawHistoryEntry = {
    id: 'draw-1',
    tmdbId: 'tmdb-tv-42',
    acao: 'assistiu',
    sorteadoEm: '2026-12-01T18:00:00.000Z',
    title: 'Série Teste',
    kind: 'Série',
    tmdbPosterPath: '/tv42.jpg',
    color: '#182230',
  };

  const onRate = () => {};
  const watchedBase = {
    id: 'tmdb-tv-42',
    title: createTitle({ id: 'tmdb-tv-42', kind: 'Série', tmdbPosterPath: '/tv42.jpg' }),
    drawEntry,
    progressMap: progress,
    userRatingSummary: { titleId: 'tmdb-tv-42', count: 2, average: 4.0 },
    personalRating: 4,
    onOpen,
    onRate,
  };

  assert.equal(
    areWatchedTitleCardPropsEqual(watchedBase, {
      ...watchedBase,
      userRatingSummary: { titleId: 'tmdb-tv-42', count: 2, average: 4.0 },
      drawEntry: { ...drawEntry },
    }),
    true,
  );

  assert.equal(
    areWatchedTitleCardPropsEqual(watchedBase, {
      ...watchedBase,
      personalRating: 0,
    }),
    false,
  );

  assert.equal(
    areWatchedTitleCardPropsEqual(watchedBase, {
      ...watchedBase,
      progressMap: { 1: [1, 2, 3, 4] },
    }),
    false,
  );

  const historyBase = {
    entry: drawEntry,
    resolvedTitle: watchedBase.title,
    onPress: onOpen,
  };

  assert.equal(
    areDrawHistoryCardPropsEqual(historyBase, {
      ...historyBase,
      entry: { ...drawEntry },
      resolvedTitle: createTitle({ id: 'tmdb-tv-42', kind: 'Série', tmdbPosterPath: '/tv42.jpg' }),
    }),
    true,
  );

  assert.equal(
    areDrawHistoryCardPropsEqual(historyBase, {
      ...historyBase,
      resolvedTitle: createTitle({
        id: 'tmdb-tv-42',
        kind: 'Série',
        tmdbPosterPath: '/tv42-updated.jpg',
      }),
    }),
    false,
  );
});
