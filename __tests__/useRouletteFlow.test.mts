import assert from 'node:assert/strict';
import test from 'node:test';

import type { DrawAction } from '../types/drawHistory.ts';
import type { MediaTitle } from '../types/media.ts';
import { act, hookHarness, memoryStorage, registerHookMocks, waitFor } from './helpers/hookHarness.mts';
import { mediaFixture } from './helpers/mediaFixture.mts';

const movie = mediaFixture('movie:1');
const series = mediaFixture('tv:1', { kind: 'Série', icon: 'live-tv' });
const watched = mediaFixture('tv:2', { kind: 'Série', icon: 'live-tv' });
const unsubscribed = mediaFixture('tv:3', { kind: 'Série', icon: 'live-tv', services: ['Prime Video'] });
const tooLow = mediaFixture('tv:4', { kind: 'Série', icon: 'live-tv', imdbRating: '4.0' });
const otherGenre = mediaFixture('tv:5', { kind: 'Série', icon: 'live-tv', genres: ['Comédia'] });
const catalog = {
  ratingScope: 'adult',
  titles: [movie, series, watched, unsubscribed, tooLow, otherGenre],
  totalCount: 40, eligibleCount: 30, drawGenres: ['Drama'], isFetchingCatalog: false,
};
const subscriptions = [{ active: true, provider: 'Netflix' }];
const progressTitleIds = [watched.id];
const storage = memoryStorage();
type DrawResult = { winner: MediaTitle | null; candidates: MediaTitle[]; eligibleCount: number };
type DrawRequest = { providers: string[]; kind: string; genres: string[]; hideWatched: boolean; watchedIds: string[]; excludeId: string | null; limit: number };

let backend = false;
let reducedMotion = true;
let winnerSaved = false;
let winnerWatched = false;
let saveOutcome: Promise<string> | null = null;
const recorded: [string, DrawAction][] = [];
const updated: [string, DrawAction][] = [];
const marked: boolean[] = [];
const removedFromList: string[] = [];
const requests: {
  params: DrawRequest;
  signal?: AbortSignal;
  resolve: (result: DrawResult) => void;
  reject: (error: Error) => void;
}[] = [];
registerHookMocks({
  'react-native-reanimated': { useReducedMotion: () => reducedMotion },
  '@react-native-async-storage/async-storage': { default: storage },
  '@/contexts/AuthContext': { useAuth: () => ({ user: { id: 'alice' }, token: 'token' }) },
  '@/hooks/useCatalog': { useCatalog: () => catalog, useTitleQuickDetails: () => ({}) },
  '@/hooks/useSubscriptions': { useSubscriptions: () => ({ subscriptions, storageReady: true }) },
  '@/hooks/useDrawHistory': {
    useDrawHistory: () => ({
      history: [], storageReady: true,
      recordDrawAction: async (title: MediaTitle, action: DrawAction) => {
        recorded.push([title.id, action]);
        return 'entry-' + recorded.length;
      },
      updateDrawAction: async (id: string, action: DrawAction) => { updated.push([id, action]); },
    }),
  },
  '@/hooks/useMyList': {
    useMyList: () => ({
      isSaved: () => winnerSaved,
      removeFromMyList: (id: string) => { removedFromList.push(id); },
      toggleSavedTitle: () => saveOutcome,
    }),
  },
  '@/hooks/useSeriesProgress': {
    useReconcileLegacyRouletteWatched: () => {},
    useWatchedProgressSummary: () => ({ progressTitleIds, progressReady: true }),
    useSeriesProgress: () => ({
      ready: true,
      isTitleMarkedWatched: winnerWatched,
      totalWatchedEpisodes: 0,
      setTitleWatched: (value: boolean) => {
        winnerWatched = value;
        marked.push(value);
      },
    }),
  },
  '@/services/tmdb/index': { hasCatalogBackend: () => backend },
  '@/services/repositories/catalogRepo': {
    fetchRouletteCandidateCount: async () => 30,
    fetchRouletteDraw: (params: DrawRequest, signal?: AbortSignal) => {
      const { promise, resolve, reject } = Promise.withResolvers<DrawResult>();
      requests.push({ params, signal, resolve, reject });
      return promise;
    },
  },
});
const { useRouletteFlow } = await import('../hooks/useRouletteFlow.ts');

test('preset do deep link filtra candidatos e dispara um único giro por nonce', async (t) => {
  await storage.setItem('@nextwatch/draw-filters:alice', JSON.stringify({ hideWatched: true }));
  const params = { drawKind: 'Série', drawGenre: 'Drama', autoSpin: '1', drawNonce: 'link-1' };
  const hook = await hookHarness(t).mount(() => useRouletteFlow(params));

  await waitFor(() => assert.deepEqual(hook.current.spinSession, {
    winner: series, candidates: [series], eligibleCount: 1, spinKey: 1,
  }));
  assert.equal(hook.current.drawModalVisible, true);
  assert.equal(hook.current.phase, 'resultado');
  assert.equal(hook.current.filters.kind, 'Série');
  assert.deepEqual(hook.current.filters.selectedGenres, ['Drama']);
  assert.equal(hook.current.drawCandidatesCount, 1);
  assert.deepEqual(recorded, []);
  assert.deepEqual(marked, []);

  await act(() => hook.current.handleClose());
  assert.deepEqual(recorded, [[series.id, 'sem ação']]);
  assert.deepEqual(marked, []);
  assert.deepEqual(removedFromList, []);
  assert.equal(hook.current.personalRatingWinner, null);
  params.drawGenre = 'Comédia';
  await hook.render();
  await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  assert.equal(hook.current.drawModalVisible, false);
  assert.equal(hook.current.spinSession, null);
  assert.deepEqual(hook.current.filters.selectedGenres, ['Drama']);
});

test('giros concorrentes compartilham uma requisição e preservam o snapshot até o próximo resultado', async (t) => {
  backend = true;
  requests.length = 0;
  await storage.removeItem('@nextwatch/draw-filters:alice');
  const hook = await hookHarness(t).mount(() => useRouletteFlow({}));
  await act(() => {
    hook.current.openDrawModal();
    hook.current.handleDrawPress();
    hook.current.handleDrawPress();
  });
  assert.equal(requests.length, 1);
  assert.equal(hook.current.isDrawing, true);
  assert.equal(hook.current.spinSession, null);
  assert.deepEqual(requests[0].params, {
    providers: ['Netflix'], kind: 'Todos', genres: [], hideWatched: false,
    watchedIds: [watched.id], excludeId: null, limit: 20,
  });
  await act(() => requests[0].resolve({ winner: movie, candidates: [movie, series], eligibleCount: 30 }));
  const first = hook.current.spinSession;
  assert.deepEqual(first, { winner: movie, candidates: [movie, series], eligibleCount: 30, spinKey: 1 });

  await act(() => {
    hook.current.handleDrawAnother();
    hook.current.handleDrawAnother();
  });
  assert.equal(requests.length, 2);
  assert.equal(requests[1].params.excludeId, movie.id);
  assert.equal(hook.current.spinSession, first);
  await act(() => requests[1].resolve({ winner: series, candidates: [series], eligibleCount: 29 }));
  assert.deepEqual(hook.current.spinSession, {
    winner: series, candidates: [series], eligibleCount: 29, spinKey: 2,
  });
  assert.equal(hook.current.isDrawing, false);
});

test('fechar um giro pendente permite outro e ignora o resultado antigo', async (t) => {
  backend = true;
  requests.length = 0;
  const hook = await hookHarness(t).mount(() => useRouletteFlow({}));
  await act(() => {
    hook.current.openDrawModal();
    hook.current.handleDrawPress();
  });
  await act(() => hook.current.handleClose());
  assert.equal(requests[0].signal?.aborted, true);
  assert.equal(hook.current.isDrawing, false);

  await act(() => {
    hook.current.openDrawModal();
    hook.current.handleDrawPress();
  });
  assert.equal(requests.length, 2);
  await act(() => requests[0].resolve({ winner: movie, candidates: [movie], eligibleCount: 1 }));
  assert.equal(hook.current.spinSession, null);
  assert.equal(hook.current.isDrawing, true);
  await act(() => requests[1].resolve({ winner: series, candidates: [series], eligibleCount: 1 }));
  assert.equal(hook.current.spinSession?.winner.id, series.id);
  assert.equal(hook.current.isDrawing, false);
});


test('Já assisti registra progresso e histórico sem efeitos implícitos e libera avaliação explícita', async (t) => {
  backend = false;
  winnerSaved = true;
  t.after(() => { winnerSaved = false; });
  recorded.length = 0;
  updated.length = 0;
  await storage.setItem('@nextwatch/draw-filters:alice', JSON.stringify({ hideWatched: true }));
  const hook = await hookHarness(t).mount(() => useRouletteFlow({
    drawKind: 'Série', drawGenre: 'Drama', autoSpin: '1', drawNonce: 'mark-winner',
  }));
  await waitFor(() => assert.equal(hook.current.spinSession?.winner, series));

  await act(() => hook.current.handleMarkWinnerWatched());
  assert.deepEqual(marked, [true]);
  assert.deepEqual(removedFromList, []);
  assert.deepEqual(recorded, [[series.id, 'assistiu']]);
  assert.equal(hook.current.personalRatingWinner, null);
  assert.equal(hook.current.drawModalVisible, true);

  await act(() => hook.current.handleClose());
  assert.deepEqual(recorded, [[series.id, 'assistiu']]);
  assert.deepEqual(updated, []);
});

test('salvar enquanto um resultado fecha atualiza o sorteio correto', async (t) => {
  backend = true;
  requests.length = 0;
  recorded.length = 0;
  updated.length = 0;
  await storage.removeItem('@nextwatch/draw-filters:alice');
  const save = Promise.withResolvers<string>();
  saveOutcome = save.promise;
  t.after(() => { saveOutcome = null; });
  const hook = await hookHarness(t).mount(() => useRouletteFlow({}));

  await act(() => hook.current.handleDrawPress());
  await act(() => requests[0].resolve({ winner: movie, candidates: [movie], eligibleCount: 1 }));
  await act(() => {
    void hook.current.handleToggleWinnerSaved();
    hook.current.handleClose();
    hook.current.handleDrawPress();
  });
  await act(() => requests[1].resolve({ winner: series, candidates: [series], eligibleCount: 1 }));
  await act(() => save.resolve('ok'));
  await act(() => hook.current.handleClose());
  assert.deepEqual(recorded, [[movie.id, 'sem ação'], [series.id, 'sem ação']]);
  assert.deepEqual(updated, [['entry-1', 'salvou']]);
});


test('sorteio direto usa as preferências salvas e permite ajustar filtros sem candidatos', async (t) => {
  backend = true;
  requests.length = 0;
  await storage.setItem('@nextwatch/draw-filters:alice', JSON.stringify({
    kind: 'Série', selectedGenres: ['Drama'], hideWatched: true,
  }));
  const hook = await hookHarness(t).mount(() => useRouletteFlow({}));
  await waitFor(() => assert.equal(hook.current.drawPreferencesReady, true));
  assert.deepEqual(hook.current.filterSummary, ['Série', 'Drama', 'Oculta assistidos']);

  await act(() => {
    hook.current.drawNow();
    hook.current.drawNow();
  });
  assert.equal(hook.current.phase, 'preparando');
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].params, {
    providers: ['Netflix'], kind: 'Série', genres: ['Drama'], hideWatched: true,
    watchedIds: [watched.id], excludeId: null, limit: 20,
  });

  await act(() => requests[0].resolve({ winner: null, candidates: [], eligibleCount: 0 }));
  assert.equal(hook.current.phase, 'filtros');
  assert.match(hook.current.drawMessage ?? '', /Nenhum título corresponde aos filtros/);

  await act(() => hook.current.setKind('Filme'));
  await waitFor(() => assert.equal(hook.current.drawCandidatesLoading, false));
  assert.equal(hook.current.drawMessage, null);
  await act(() => hook.current.handleDrawPress());
  assert.equal(requests[1].params.kind, 'Filme');
  await act(() => requests[1].resolve({ winner: movie, candidates: [movie], eligibleCount: 1 }));
  assert.equal(hook.current.phase, 'resultado');
  assert.equal(hook.current.spinSession?.winner, movie);
});

test('streamings desmarcados e falha na consulta têm mensagens distintas', async (t) => {
  backend = true;
  requests.length = 0;
  await storage.setItem('@nextwatch/draw-filters:alice', JSON.stringify({ disabledServices: ['Netflix'] }));
  const hook = await hookHarness(t).mount(() => useRouletteFlow({}));
  await waitFor(() => assert.equal(hook.current.drawPreferencesReady, true));
  await act(() => hook.current.drawNow());
  assert.equal(requests.length, 0);
  assert.equal(hook.current.phase, 'filtros');
  assert.match(hook.current.drawMessage ?? '', /Inclua pelo menos um streaming/);

  await act(() => hook.current.resetFilters());
  await act(() => hook.current.handleDrawPress());
  await act(() => requests[0].reject(new Error('Falha de rede')));
  assert.match(hook.current.drawMessage ?? '', /Não foi possível realizar o sorteio/);
  assert.equal(hook.current.isDrawing, false);
  await act(() => hook.current.handleDrawPress());
  assert.equal(requests.length, 2);
});

test('toques simultâneos no sorteio direto local publicam um único resultado', async (t) => {
  backend = false;
  await storage.removeItem('@nextwatch/draw-filters:alice');
  const hook = await hookHarness(t).mount(() => useRouletteFlow({}));
  await waitFor(() => assert.equal(hook.current.drawPreferencesReady, true));
  await act(() => {
    hook.current.drawNow();
    hook.current.drawNow();
  });
  assert.equal(hook.current.phase, 'resultado');
  assert.equal(hook.current.spinSession?.spinKey, 1);
});

test('trocar o limite fecha resultados anteriores e cancela o sorteio em andamento', async (t) => {
  backend = true;
  requests.length = 0;
  await storage.removeItem('@nextwatch/draw-filters:alice');
  const initialScope = catalog.ratingScope;
  t.after(() => { catalog.ratingScope = initialScope; });
  const hook = await hookHarness(t).mount(() => useRouletteFlow({}));

  await waitFor(() => assert.equal(hook.current.drawPreferencesReady, true));
  await act(() => hook.current.handleDrawPress());
  await act(() => requests[0].resolve({ winner: movie, candidates: [movie], eligibleCount: 1 }));
  assert.equal(hook.current.spinSession?.winner, movie);

  await act(() => hook.current.handleDrawAnother());
  catalog.ratingScope = 'restricted';
  await hook.render();
  assert.equal(hook.current.spinSession, null);
  assert.equal(hook.current.drawModalVisible, false);
  assert.equal(requests[1].signal?.aborted, true);

  await act(() => requests[1].resolve({ winner: movie, candidates: [movie], eligibleCount: 1 }));
  assert.equal(hook.current.spinSession, null);
});

test('alterar filtros ou provedores em voo aborta a requisição antiga e descarta o resultado obsoleto', async (t) => {
  backend = true;
  requests.length = 0;
  recorded.length = 0;
  updated.length = 0;
  await storage.removeItem('@nextwatch/draw-filters:alice');
  const hook = await hookHarness(t).mount(() => useRouletteFlow({}));
  await waitFor(() => assert.equal(hook.current.drawPreferencesReady, true));

  await act(() => hook.current.openDrawModal());
  await act(() => hook.current.handleDrawPress());
  assert.equal(requests.length, 1);
  assert.equal(hook.current.isDrawing, true);

  await act(() => {
    hook.current.setKind('Série');
    hook.current.toggleService('Netflix');
  });
  assert.equal(hook.current.filters.kind, 'Série');
  assert.deepEqual(hook.current.enabledServices, []);
  assert.equal(requests[0].signal?.aborted, true);
  assert.equal(hook.current.isDrawing, false);

  await act(() => requests[0].resolve({ winner: movie, candidates: [movie, series], eligibleCount: 2 }));
  assert.equal(hook.current.spinSession, null);
  assert.equal(hook.current.phase, 'filtros');
});

test('novo drawNonce com resultado revelado registra sem ação uma única vez e preserva ação já registrada', async (t) => {
  backend = true;
  requests.length = 0;
  recorded.length = 0;
  updated.length = 0;
  await storage.removeItem('@nextwatch/draw-filters:alice');
  const params: Record<string, string> = {};
  const hook = await hookHarness(t).mount(() => useRouletteFlow(params));
  await waitFor(() => assert.equal(hook.current.drawPreferencesReady, true));

  await act(() => hook.current.drawNow());
  await act(() => requests[0].resolve({ winner: movie, candidates: [movie, series], eligibleCount: 2 }));
  await act(() => hook.current.handleRouletteDone());
  assert.equal(hook.current.phase, 'resultado');

  Object.assign(params, { drawNonce: 'outro-1', drawGenre: 'Drama', drawKind: 'Série', autoSpin: '1' });
  await hook.render();
  await waitFor(() => assert.equal(requests.length, 2));
  assert.deepEqual(recorded, [[movie.id, 'sem ação']]);

  await act(() => requests[1].resolve({ winner: series, candidates: [series], eligibleCount: 1 }));
  await act(() => hook.current.handleRouletteDone());
  saveOutcome = Promise.resolve('ok');
  await act(async () => {
    await hook.current.handleToggleWinnerSaved();
  });
  saveOutcome = null;
  assert.deepEqual(recorded, [[movie.id, 'sem ação'], [series.id, 'salvou']]);

  Object.assign(params, { drawNonce: 'outro-2', drawGenre: 'Drama', drawKind: 'Filme', autoSpin: '0' });
  await hook.render();
  await waitFor(() => assert.equal(hook.current.phase, 'filtros'));
  assert.deepEqual(recorded, [[movie.id, 'sem ação'], [series.id, 'salvou']]);
});

test('conclusão atrasada da animação de giro cancelado ou antigo é descartada', async (t) => {
  backend = true;
  reducedMotion = false;
  requests.length = 0;
  await storage.removeItem('@nextwatch/draw-filters:alice');
  t.after(() => { reducedMotion = true; });
  const params: Record<string, string> = {};
  const hook = await hookHarness(t).mount(() => useRouletteFlow(params));
  await waitFor(() => assert.equal(hook.current.drawPreferencesReady, true));

  await act(() => hook.current.drawNow());
  await act(() => requests[0].resolve({ winner: movie, candidates: [movie, series], eligibleCount: 2 }));
  assert.equal(hook.current.phase, 'sorteando');
  const firstSpinKey = hook.current.spinSession?.spinKey;
  const staleCompletion = hook.current.handleRouletteDone;

  Object.assign(params, { drawNonce: 'novo-giro', drawKind: 'Série', drawGenre: 'Drama', autoSpin: '0' });
  await hook.render();
  await waitFor(() => assert.equal(hook.current.phase, 'filtros'));

  await act(() => staleCompletion(firstSpinKey));
  assert.equal(hook.current.phase, 'filtros');
  assert.equal(hook.current.spinSession, null);

  await waitFor(() => assert.equal(hook.current.drawCandidatesLoading, false));
  await act(() => hook.current.handleDrawPress());
  await waitFor(() => assert.equal(requests.length, 2));
  await act(() => requests[1].resolve({ winner: series, candidates: [series], eligibleCount: 1 }));
  assert.equal(hook.current.phase, 'sorteando');
  const secondSpinKey = hook.current.spinSession?.spinKey;
  assert.notEqual(secondSpinKey, firstSpinKey);

  await act(() => staleCompletion(firstSpinKey));
  assert.equal(hook.current.phase, 'sorteando');

  await act(() => hook.current.handleRouletteDone(secondSpinKey));
  assert.equal(hook.current.phase, 'resultado');
});

test('desmarcar assistido em título previamente salvo recalcula ação para sem ação', async (t) => {
  backend = true;
  requests.length = 0;
  recorded.length = 0;
  updated.length = 0;
  await storage.removeItem('@nextwatch/draw-filters:alice');
  winnerSaved = true;
  winnerWatched = false;
  t.after(() => {
    winnerSaved = false;
    winnerWatched = false;
  });

  const hook = await hookHarness(t).mount(() => useRouletteFlow({}));
  await waitFor(() => assert.equal(hook.current.drawPreferencesReady, true));
  await act(() => hook.current.drawNow());
  await act(() => requests[0].resolve({ winner: movie, candidates: [movie], eligibleCount: 1 }));
  await act(() => hook.current.handleRouletteDone());

  await act(() => hook.current.handleMarkWinnerWatched());
  await hook.render();
  await act(() => hook.current.handleMarkWinnerWatched());
  await act(() => hook.current.handleClose());

  assert.deepEqual(recorded, [[movie.id, 'assistiu']]);
  assert.deepEqual(updated, [['entry-1', 'sem ação']]);
});

test('salvar e remover de salvos no mesmo giro recalcula ação para sem ação', async (t) => {
  backend = true;
  requests.length = 0;
  recorded.length = 0;
  updated.length = 0;
  await storage.removeItem('@nextwatch/draw-filters:alice');
  winnerSaved = false;
  saveOutcome = Promise.resolve('ok');
  t.after(() => {
    winnerSaved = false;
    saveOutcome = null;
  });

  const hook = await hookHarness(t).mount(() => useRouletteFlow({}));
  await waitFor(() => assert.equal(hook.current.drawPreferencesReady, true));
  await act(() => hook.current.drawNow());
  await act(() => requests[0].resolve({ winner: movie, candidates: [movie], eligibleCount: 1 }));
  await act(() => hook.current.handleRouletteDone());

  await act(async () => {
    await hook.current.handleToggleWinnerSaved();
  });
  winnerSaved = true;
  await hook.render();

  await act(async () => {
    await hook.current.handleToggleWinnerSaved();
  });
  winnerSaved = false;
  await hook.render();
  await act(() => hook.current.handleClose());

  assert.deepEqual(recorded, [[movie.id, 'salvou']]);
  assert.deepEqual(updated, [['entry-1', 'sem ação']]);
});

test('gêneros indisponíveis em deep link ou após mudança de catálogo são reconciliados', async (t) => {
  backend = true;
  requests.length = 0;
  await storage.setItem('@nextwatch/draw-filters:alice', JSON.stringify({ selectedGenres: ['Drama', 'Terror'] }));
  const params: Record<string, string> = {};
  const hook = await hookHarness(t).mount(() => useRouletteFlow(params));
  await waitFor(() => assert.deepEqual(hook.current.filters.selectedGenres, ['Drama']));

  Object.assign(params, {
    drawNonce: 'ausente',
    drawGenre: 'Comédia sem acervo',
    drawKind: 'Série',
    autoSpin: '1',
  });
  await hook.render();
  await waitFor(() => assert.equal(requests.length, 1));
  assert.deepEqual(hook.current.filters.selectedGenres, []);
  assert.deepEqual(requests[0].params.genres, []);
});
