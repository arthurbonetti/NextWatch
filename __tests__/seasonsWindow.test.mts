import assert from 'node:assert/strict';
import test from 'node:test';

import {
  selectVisibleSeasons,
  shouldCloseExpandedSeasonOnCollapse,
  type SeasonWindowItem,
} from '../utils/seasonsWindow.ts';

function makeSeasons(count: number, episodeCount = 20): SeasonWindowItem[] {
  return Array.from({ length: count }, (_, idx) => ({
    seasonNumber: idx + 1,
    episodeCount,
  }));
}

function makeProgressHelpers(watchedBySeason: Record<number, number>) {
  return {
    getSeasonWatchedCount: (seasonNumber: number) => watchedBySeason[seasonNumber] ?? 0,
    isSeasonCompleted: (seasonNumber: number, episodeCount: number) =>
      episodeCount > 0 && (watchedBySeason[seasonNumber] ?? 0) >= episodeCount,
  };
}

test('exibe todas as temporadas quando a série tem até 5 temporadas', () => {
  const seasons = makeSeasons(5);
  const visible = selectVisibleSeasons(seasons, {
    showAll: false,
    ...makeProgressHelpers({}),
  });
  assert.deepEqual(
    visible.map((s) => s.seasonNumber),
    [1, 2, 3, 4, 5],
  );
});

test('exibe as 4 primeiras temporadas quando série longa está sem progresso', () => {
  const seasons = makeSeasons(15);
  const visible = selectVisibleSeasons(seasons, {
    showAll: false,
    ...makeProgressHelpers({}),
  });
  assert.deepEqual(
    visible.map((s) => s.seasonNumber),
    [1, 2, 3, 4],
  );
});

test('mantém janela inicial 1..4 quando o progresso ainda está nas 4 primeiras temporadas', () => {
  const seasons = makeSeasons(15);
  const visible = selectVisibleSeasons(seasons, {
    showAll: false,
    ...makeProgressHelpers({ 1: 20, 2: 20, 3: 5 }),
  });
  assert.deepEqual(
    visible.map((s) => s.seasonNumber),
    [1, 2, 3, 4],
  );
});

test('prioriza a temporada em andamento quando progresso está além da 4ª temporada', () => {
  const seasons = makeSeasons(15);
  const visible = selectVisibleSeasons(seasons, {
    showAll: false,
    ...makeProgressHelpers({ 1: 20, 2: 20, 3: 20, 4: 20, 5: 20, 6: 20, 7: 20, 8: 9 }),
  });
  assert.deepEqual(
    visible.map((s) => s.seasonNumber),
    [7, 8, 9, 10],
  );
});

test('avança janela para a próxima temporada não concluída quando anteriores estão completas', () => {
  const seasons = makeSeasons(15);
  const visible = selectVisibleSeasons(seasons, {
    showAll: false,
    ...makeProgressHelpers({ 1: 20, 2: 20, 3: 20, 4: 20, 5: 20, 6: 20, 7: 20 }),
  });
  assert.deepEqual(
    visible.map((s) => s.seasonNumber),
    [7, 8, 9, 10],
  );
});

test('ajusta o limite final da janela quando a temporada em andamento é a última', () => {
  const seasons = makeSeasons(15);
  const visible = selectVisibleSeasons(seasons, {
    showAll: false,
    ...makeProgressHelpers({ 15: 4 }),
  });
  assert.deepEqual(
    visible.map((s) => s.seasonNumber),
    [12, 13, 14, 15],
  );
});

test('retorna todas as temporadas quando showAll está ativo', () => {
  const seasons = makeSeasons(10);
  const visible = selectVisibleSeasons(seasons, {
    showAll: true,
    ...makeProgressHelpers({ 8: 5 }),
  });
  assert.equal(visible.length, 10);
});

test('fecha temporada expandida ao recolher somente quando ela sai da janela visível', () => {
  const collapsed = makeSeasons(4); // temporadas 1..4
  assert.equal(shouldCloseExpandedSeasonOnCollapse(null, collapsed), false);
  assert.equal(shouldCloseExpandedSeasonOnCollapse(2, collapsed), false);
  assert.equal(shouldCloseExpandedSeasonOnCollapse(8, collapsed), true);
});
