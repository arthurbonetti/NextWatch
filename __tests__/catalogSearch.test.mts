import assert from 'node:assert/strict';
import test from 'node:test';

import { getConfirmedTitleServices, getTitleServices, isMediaTitle } from '../constants/catalog.ts';
import type { MediaTitle } from '../types/media.ts';
import {
  filterAndRankTitlesBySearch,
  getSearchRelevanceScore,
  getSearchRelevanceScoreForPreparedQuery,
  matchesSearchQuery,
  prepareSearchQuery,
  rankTitlesBySearchRelevance,
} from '../utils/catalogSearch.ts';

function makeTitle(overrides: Partial<MediaTitle> & { id: string; title: string }): MediaTitle {
  return {
    kind: 'Filme',
    year: 2023,
    duration: '2h 00min',
    genres: ['Drama'],
    service: 'Netflix',
    services: ['Netflix'],
    imdbRating: '7.5',
    metacriticScore: 75,
    synopsis: 'Uma história envolvente.',
    color: '#182230',
    icon: 'movie',
    popularity: 50,
    voteCount: 500,
    ...overrides,
  };
}

test('legacy TMDB snapshots do not show an unconfirmed provider and can omit it', () => {
  const legacy = makeTitle({ id: 'tmdb-movie-1', title: 'Filme', catalogSource: 'tmdb' });
  assert.deepEqual(getTitleServices(legacy), []);
  assert.deepEqual(getConfirmedTitleServices(legacy), []);
  assert.equal(isMediaTitle({ ...legacy, service: undefined, services: undefined }), true);
  assert.deepEqual(getConfirmedTitleServices({ ...legacy, providerRegion: 'BR' }), ['Netflix']);
  assert.deepEqual(getConfirmedTitleServices({ ...legacy, providerRegion: 'BR', services: [] }), []);
});

test('prepareSearchQuery normalizes diacritics, punctuation, and token boundaries once', () => {
  assert.deepEqual(prepareSearchQuery('  Ficção-Científica!  '), {
    normalized: 'ficcao cientifica',
    tokens: ['ficcao', 'cientifica'],
  });
  assert.deepEqual(prepareSearchQuery('   ---   '), {
    normalized: '',
    tokens: [],
  });
});

test('filterAndRankTitlesBySearch handles accents, originalTitle, genres, services, and tie-breaking', () => {
  const exact = makeTitle({ id: 'exact', title: 'Ação Total', genres: ['Ação'], popularity: 10 });
  const prefix = makeTitle({ id: 'prefix', title: 'Ação Total: O Retorno', popularity: 90 });
  const original = makeTitle({
    id: 'orig',
    title: 'Origem Oculta',
    originalTitle: 'Acao Total Original',
    popularity: 80,
  });
  const genreMatch = makeTitle({
    id: 'genre',
    title: 'Viagem Espacial',
    genres: ['Ficção Científica', 'Ação'],
    popularity: 200,
  });
  const serviceMatch = makeTitle({
    id: 'service',
    title: 'Noite Silenciosa',
    service: 'Max',
    services: ['Max', 'Prime Video'],
    genres: ['Suspense'],
  });
  const unrelated = makeTitle({
    id: 'unrelated',
    title: 'Comédia Romântica',
    genres: ['Romance'],
    service: 'Disney+',
    services: ['Disney+'],
  });

  const all = [genreMatch, prefix, original, exact, serviceMatch, unrelated];

  const rankedAcao = filterAndRankTitlesBySearch(all, 'ação total');
  assert.deepEqual(
    rankedAcao.map((item) => item.id),
    ['exact', 'prefix', 'orig'],
  );

  const rankedGenre = filterAndRankTitlesBySearch(all, 'ficcao');
  assert.deepEqual(
    rankedGenre.map((item) => item.id),
    ['genre'],
  );

  const rankedService = filterAndRankTitlesBySearch(all, 'prime video');
  assert.deepEqual(
    rankedService.map((item) => item.id),
    ['service'],
  );

  // Tie-break preserves original order when scores are equal
  const tieA = makeTitle({ id: 'tie-a', title: 'Aventura Alfa', popularity: 50, voteCount: 500 });
  const tieB = makeTitle({ id: 'tie-b', title: 'Aventura Beta', popularity: 50, voteCount: 500 });
  const tied = filterAndRankTitlesBySearch([tieA, tieB], 'aventura');
  assert.deepEqual(
    tied.map((item) => item.id),
    ['tie-a', 'tie-b'],
  );

  // Empty query returns all titles without mutating input
  const unfiltered = filterAndRankTitlesBySearch(all, '   ');
  assert.deepEqual(
    unfiltered.map((item) => item.id),
    all.map((item) => item.id),
  );
});

test('single-pass prepared scoring matches filter+rank and refreshes cache when title fields change', () => {
  const catalog: MediaTitle[] = Array.from({ length: 1200 }, (_, idx) =>
    makeTitle({
      id: `title-${idx}`,
      title: idx % 50 === 0 ? `Coração Valente ${idx}` : `Obra Genérica ${idx}`,
      genres: idx % 3 === 0 ? ['Ação', 'Aventura'] : ['Drama'],
      popularity: 10 + (idx % 100),
      voteCount: 100 + idx,
    }),
  );

  const query = 'coração valente';
  const prepared = prepareSearchQuery(query);
  const singlePass = filterAndRankTitlesBySearch(catalog, prepared);
  const twoPass = rankTitlesBySearchRelevance(
    catalog.filter((title) => matchesSearchQuery(title, query)),
    query,
  );

  assert.equal(singlePass.length, 24);
  assert.deepEqual(
    singlePass.map((item) => item.id),
    twoPass.map((item) => item.id),
  );

  const mutable = makeTitle({ id: 'mut', title: 'Título Antigo' });
  assert.equal(getSearchRelevanceScore(mutable, 'estrela'), 0);

  mutable.title = 'Estrela Guia';
  assert.ok(getSearchRelevanceScoreForPreparedQuery(mutable, prepareSearchQuery('estrela')) > 0);
});
