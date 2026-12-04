import assert from 'node:assert/strict';
import test from 'node:test';

import { getLocalDayNumber, selectDailyTitles } from '../utils/dailyTitles.ts';

test('a seleção fica estável durante o dia e muda na virada local', () => {
  const titles = Array.from({ length: 12 }, (_, index) => ({ id: `movie:${index}` }));
  const morning = getLocalDayNumber(new Date(2026, 11, 31, 8));
  const night = getLocalDayNumber(new Date(2026, 11, 31, 23, 59));
  const nextDay = getLocalDayNumber(new Date(2027, 0, 1));
  const selected = selectDailyTitles(titles, morning);

  assert.equal(nextDay, night + 1);
  assert.equal(selected.length, 8);
  assert.deepEqual(selectDailyTitles([...titles].reverse(), night), selected);
  assert.notDeepEqual(selectDailyTitles(titles, nextDay), selected);
});

test('catálogos com dois títulos alternam a ordem e catálogos menores mantêm os disponíveis', () => {
  const titles = [{ id: 'movie:1' }, { id: 'tv:1' }];
  assert.notDeepEqual(selectDailyTitles(titles, 10), selectDailyTitles(titles, 11));
  assert.deepEqual(selectDailyTitles(titles.slice(0, 1), 11), titles.slice(0, 1));
  assert.deepEqual(selectDailyTitles([], 11), []);
});
