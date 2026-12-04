import assert from 'node:assert/strict';
import test from 'node:test';

import { formatCatalogSourceRating, sanitizeTmdbPath as sanitizeAppPath } from '../constants/catalog.ts';
import * as appTmdb from '../services/tmdb/constants.ts';
import * as shared from '../supabase/functions/_shared/catalogMetadata.ts';
import { normalizeSearchText as normalizeAppText } from '../utils/catalogSearch.ts';

test('app and sync-catalog normalize the same search text', () => {
  const cases = [
    ['  Ficção-Científica!  ', 'ficcao cientifica'],
    ['AC\u0327A\u0303O — Disney+ 2', 'acao disney 2'],
    ['東京 / The Office\tUS', 'the office us'],
    ['🎬 ...', ''],
    ['', ''],
  ];
  for (const [input, expected] of cases) {
    assert.equal(normalizeAppText(input), expected, input);
    assert.equal(shared.normalizeSearchText(input), expected, input);
  }
});

test('app and sync-catalog accept the same TMDB image paths', () => {
  const accepted = ['/Poster_01-2.jpg', '/.poster', `/${'a'.repeat(120)}`];
  const rejected = [
    undefined, null, 123, {}, '', 'poster.jpg', '/', '/nested/image.jpg',
    '//tmdb.org', '/has..dots.jpg', '/%2e%2e', '/space here.jpg',
    '/poster.jpg?size=1', '/poster.jpg#fragment', `/${'a'.repeat(121)}`,
  ];
  for (const path of accepted) {
    assert.equal(sanitizeAppPath(path), path, path);
    assert.equal(shared.sanitizeTmdbPath(path), path, path);
  }
  for (const path of rejected) {
    assert.equal(sanitizeAppPath(path), null, String(path));
    assert.equal(shared.sanitizeTmdbPath(path), null, String(path));
  }
});

test('app and sync-catalog use the same genres, colors, and provider aliases', () => {
  assert.deepEqual(appTmdb.GENRE_NAMES, shared.GENRE_NAMES);
  assert.deepEqual(appTmdb.COVER_COLORS, shared.COVER_COLORS);
  assert.deepEqual(appTmdb.PROVIDER_ALIASES, shared.PROVIDER_ALIASES);
  assert.deepEqual(Object.keys(appTmdb.PROVIDER_ALIASES), shared.CANONICAL_PROVIDERS);
});

test('formatCatalogSourceRating formats valid source scores and omits empty or zero values', () => {
  assert.equal(formatCatalogSourceRating({ imdbRating: '8.2' }), '8,2');
  assert.equal(formatCatalogSourceRating({ imdbRating: '7,5' }), '7,5');
  assert.equal(formatCatalogSourceRating({ imdbRating: '0' }), null);
  assert.equal(formatCatalogSourceRating({ imdbRating: '' }), null);
  assert.equal(formatCatalogSourceRating({ imdbRating: 'N/A' }), null);
});
