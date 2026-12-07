import assert from 'node:assert/strict';
import test from 'node:test';

import {
  formatBirthDateInput,
  getAge,
  getMaxBirthDateIso,
  getMaximumContentRating,
  isoDateToLocalDate,
  localDateToIsoDate,
  parseBirthDateInput,
} from '../utils/contentRating.ts';
import { getBrazilianContentRating } from '../supabase/functions/_shared/contentRating.ts';

test('data de nascimento usa o calendário brasileiro e só aceita datas reais', () => {
  assert.equal(formatBirthDateInput('29.02.2000'), '29/02/2000');
  assert.equal(parseBirthDateInput('29/02/2000'), '2000-02-29');
  assert.equal(parseBirthDateInput('29/02/2001'), null);
  assert.equal(parseBirthDateInput('01/01/9999'), null);
  assert.equal(getMaxBirthDateIso(new Date('2026-12-05T02:59:59Z')), '2026-12-04');
  assert.equal(getMaxBirthDateIso(new Date('2026-12-05T03:00:00Z')), '2026-12-05');
  assert.equal(isoDateToLocalDate('2000-02-29')?.getDate(), 29);
  assert.equal(isoDateToLocalDate('2001-02-29'), null);
  assert.equal(isoDateToLocalDate('29/02/2000'), null);
  assert.equal(localDateToIsoDate(isoDateToLocalDate('1995-07-14')!), '1995-07-14');
  assert.equal(getAge('2010-12-05', new Date('2026-12-05T02:59:59Z')), 15);
  assert.equal(getAge('2010-12-05', new Date('2026-12-05T03:00:00Z')), 16);
  assert.equal(getMaximumContentRating(15), 14);
  assert.equal(getMaximumContentRating(16), 16);
  assert.equal(getMaximumContentRating(21), 18);
});

test('classificação do catálogo considera somente faixas brasileiras reconhecidas', () => {
  assert.equal(getBrazilianContentRating({
    results: [
      { iso_3166_1: 'US', release_dates: [{ certification: '18' }] },
      { iso_3166_1: 'BR', release_dates: [{ certification: '' }, { certification: '12' }, { certification: 'A16' }] },
    ],
  }), 16);
  assert.equal(getBrazilianContentRating({ results: [{ iso_3166_1: 'BR', rating: 'Livre' }] }), 0);
  assert.equal(getBrazilianContentRating({ results: [{ iso_3166_1: 'BR', rating: '6' }] }), 6);
  assert.equal(getBrazilianContentRating({ results: [{ iso_3166_1: 'BR', rating: 'NR' }] }), null);
  assert.equal(getBrazilianContentRating({ results: [{ iso_3166_1: 'US', rating: 'TV-Y' }] }), null);
});
