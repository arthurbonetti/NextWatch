import assert from 'node:assert/strict';
import test from 'node:test';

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
  titles: [movie, series, watched, unsubscribed, tooLow, otherGenre],
  totalCount: 40, eligibleCount: 30, drawGenres: ['Drama'], isFetchingCatalog: false,
};
const subscriptions = [{ active: true, provider: 'Netflix' }];
const progressTitleIds = [watched.id];
const storage = memoryStorage();
type DrawResult = { winner: MediaTitle; candidates: MediaTitle[]; eligibleCount: number };
type DrawRequest = { providers: string[]; kind: string; genres: string[]; hideWatched: boolean; watchedIds: string[]; excludeId: string | null; limit: number };

let backend = false;
const requests: { params: DrawRequest; signal?: AbortSignal; resolve: (result: DrawResult) => void }[] = [];
registerHookMocks({
  'react-native-reanimated': { useReducedMotion: () => true },
  '@react-native-async-storage/async-storage': { default: storage },
  '@/contexts/AuthContext': { useAuth: () => ({ user: { id: 'alice' }, token: 'token' }) },
  '@/hooks/useCatalog': { useCatalog: () => catalog, useTitleQuickDetails: () => ({}) },
  '@/hooks/useSubscriptions': { useSubscriptions: () => ({ subscriptions, storageReady: true }) },
  '@/hooks/useDrawHistory': {
    useDrawHistory: () => ({ history: [], storageReady: true, recordDrawAction: async () => 'entry' }),
  },
  '@/hooks/useMyList': { useMyList: () => ({ isSaved: () => false }) },
  '@/hooks/useSeriesProgress': {
    useReconcileLegacyRouletteWatched: () => {},
    useWatchedProgressSummary: () => ({ progressTitleIds, progressReady: true }),
    useSeriesProgress: () => ({ isTitleMarkedWatched: false, totalWatchedEpisodes: 0 }),
  },
  '@/services/tmdb/index': { hasCatalogBackend: () => backend },
  '@/services/repositories/catalogRepo': {
    fetchRouletteCandidateCount: async () => 30,
    fetchRouletteDraw: (params: DrawRequest, signal?: AbortSignal) => {
      const { promise, resolve } = Promise.withResolvers<DrawResult>();
      requests.push({ params, signal, resolve });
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

  await act(() => hook.current.dismissFromSheet());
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
  await act(() => hook.current.dismissFromSheet());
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
