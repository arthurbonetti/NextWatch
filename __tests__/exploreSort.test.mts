import assert from 'node:assert/strict';
import test from 'node:test';

import type { MediaTitle } from '../types/media.ts';
import { sortExploreTitles } from '../utils/exploreSort.ts';

function makeTitle(overrides: Partial<MediaTitle> & Pick<MediaTitle, 'id' | 'title'>): MediaTitle {
  return {
    id: overrides.id,
    title: overrides.title,
    kind: overrides.kind ?? 'Filme',
    year: overrides.year ?? 2024,
    duration: overrides.duration ?? '1h 40min',
    genres: overrides.genres ?? ['Drama'],
    service: overrides.service ?? 'Netflix',
    services: overrides.services ?? ['Netflix'],
    imdbRating: overrides.imdbRating ?? '7.5',
    metacriticScore: overrides.metacriticScore ?? 75,
    synopsis: overrides.synopsis ?? '',
    color: overrides.color ?? '#182230',
    icon: overrides.icon ?? 'movie',
    popularity: overrides.popularity,
    voteCount: overrides.voteCount ?? 100,
  };
}

test('sortExploreTitles orders "Mais populares" descending by popularity regardless of arrival order', () => {
  const high = makeTitle({ id: 'tmdb-movie-1', title: 'Popular', popularity: 250 });
  const mid = makeTitle({ id: 'tmdb-movie-2', title: 'Medio', popularity: 80 });
  const low = makeTitle({ id: 'tmdb-movie-3', title: 'Baixo', popularity: 12 });
  const missingPop = makeTitle({ id: 'tmdb-movie-4', title: 'Sem pop', popularity: undefined });
  const nanPop = makeTitle({ id: 'tmdb-movie-5', title: 'NaN pop', popularity: Number.NaN });

  const forward = sortExploreTitles([low, missingPop, high, nanPop, mid], 'default');
  const reversed = sortExploreTitles([mid, nanPop, high, missingPop, low], 'default');

  assert.deepEqual(
    forward.map((item) => item.id),
    ['tmdb-movie-1', 'tmdb-movie-2', 'tmdb-movie-3', 'tmdb-movie-5', 'tmdb-movie-4'],
  );
  assert.deepEqual(
    reversed.map((item) => item.id),
    forward.map((item) => item.id),
  );
});

test('sortExploreTitles breaks popularity ties deterministically by rating, votes, title, and id', () => {
  const a = makeTitle({ id: 'id-b', title: 'Alpha', popularity: 50, imdbRating: '8.0', metacriticScore: 80, voteCount: 200 });
  const b = makeTitle({ id: 'id-a', title: 'Alpha', popularity: 50, imdbRating: '8.0', metacriticScore: 80, voteCount: 200 });
  const c = makeTitle({ id: 'id-c', title: 'Beta', popularity: 50, imdbRating: '8.5', metacriticScore: 85, voteCount: 100 });

  const sortedA = sortExploreTitles([a, b, c], 'default');
  const sortedB = sortExploreTitles([c, b, a], 'default');

  assert.deepEqual(
    sortedA.map((item) => item.id),
    ['id-c', 'id-a', 'id-b'],
  );
  assert.deepEqual(
    sortedB.map((item) => item.id),
    sortedA.map((item) => item.id),
  );
});

test('sortExploreTitles ranks search queries by relevance score first, then popularity', () => {
  const exactLowPop = makeTitle({ id: 'exact', title: 'Matrix', popularity: 20 });
  const partialHighPop = makeTitle({ id: 'partial', title: 'Animatrix', popularity: 300 });
  const exactHighPop = makeTitle({ id: 'exact-2', title: 'Matrix Reloaded', popularity: 90 });

  const scoreById = new Map<string, number>([
    ['exact', 100],
    ['exact-2', 100],
    ['partial', 40],
  ]);

  const sorted = sortExploreTitles([partialHighPop, exactLowPop, exactHighPop], 'default', {
    hasQuery: true,
    scoreById,
  });

  assert.deepEqual(
    sorted.map((item) => item.id),
    ['exact-2', 'exact', 'partial'],
  );
});

test('sortExploreTitles orders "title" (A-Z) and "title_desc" (Z-A) deterministically', () => {
  const b = makeTitle({ id: 'id-2', title: 'Beta' });
  const a1 = makeTitle({ id: 'id-b', title: 'Alpha' });
  const a2 = makeTitle({ id: 'id-a', title: 'Alpha' });
  const c = makeTitle({ id: 'id-3', title: 'Zeta' });

  assert.deepEqual(
    sortExploreTitles([b, a1, c, a2], 'title').map((item) => item.id),
    ['id-a', 'id-b', 'id-2', 'id-3'],
  );
  assert.deepEqual(
    sortExploreTitles([b, a1, c, a2], 'title_desc').map((item) => item.id),
    ['id-3', 'id-2', 'id-a', 'id-b'],
  );
});
