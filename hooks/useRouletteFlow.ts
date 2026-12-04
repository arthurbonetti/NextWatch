import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

import { getDrawGenres } from '@/constants/catalog';
import { useAuth } from '@/contexts/AuthContext';
import { useCatalog, useTitleQuickDetails } from '@/hooks/useCatalog';
import { useDrawHistory } from '@/hooks/useDrawHistory';
import { useMyList } from '@/hooks/useMyList';
import { usePersistedDrawFilters } from '@/hooks/usePersistedDrawFilters';
import {
  useReconcileLegacyRouletteWatched,
  useSeriesProgress,
  useWatchedProgressSummary,
} from '@/hooks/useSeriesProgress';
import { useSubscriptions } from '@/hooks/useSubscriptions';
import { queryKeys } from '@/services/queryKeys';
import {
  fetchRouletteCandidateCount,
  fetchRouletteDraw,
} from '@/services/repositories/catalogRepo';
import { hasCatalogBackend } from '@/services/tmdb/index';
import type { DrawAction } from '@/types/drawHistory';
import type { MediaTitle } from '@/types/media';
import {
  filterRouletteCandidates,
  filterTitlesByActiveServices,
  isEligibleForDraw,
  parseRouletteDeepLinkPreset,
  pickRouletteWinner,
  resolveLockedFeaturedTitle,
} from '@/utils/roulette';

export type DrawPhase = 'filtros' | 'sorteando' | 'resultado';

export type SpinSession = {
  winner: MediaTitle;
  candidates: MediaTitle[];
  eligibleCount: number;
  spinKey: number;
};

export type RouletteDeepLinkParams = {
  drawGenre?: string;
  drawKind?: string;
  autoSpin?: string;
  drawNonce?: string;
};

export function useRouletteFlow(params: RouletteDeepLinkParams) {
  const { drawGenre, drawKind, autoSpin, drawNonce } = params;
  const reducedMotion = useReducedMotion();
  const { user, token } = useAuth();
  const backendConfigured = hasCatalogBackend();
  const {
    titles,
    totalCount,
    eligibleCount: summaryEligibleCount,
    drawGenres: summaryDrawGenres,
    status: catalogStatus,
    isFetchingCatalog,
    errorMessage: catalogError,
    refreshCatalog,
  } = useCatalog();
  const { subscriptions, storageReady } = useSubscriptions();
  const { history, storageReady: historyReady, recordDrawAction, updateDrawAction } = useDrawHistory();
  const { isSaved, toggleSavedTitle, removeFromMyList } = useMyList();
  const { progressTitleIds, progressReady, refreshProgressIds } = useWatchedProgressSummary(
    user?.id ?? null,
    token,
  );
  useReconcileLegacyRouletteWatched(
    user?.id ?? null,
    token,
    history,
    progressTitleIds,
    Boolean(historyReady && progressReady),
  );

  const [drawModalVisible, setDrawModalVisible] = useState(false);
  const [phase, setPhase] = useState<DrawPhase>('filtros');
  const [incompleteConfirmVisible, setIncompleteConfirmVisible] = useState(false);
  const [lastDrawnId, setLastDrawnId] = useState<string | null>(null);
  const [spinSession, setSpinSession] = useState<SpinSession | null>(null);
  const [pendingAutoSpin, setPendingAutoSpin] = useState(false);
  const [personalRatingWinner, setPersonalRatingWinner] = useState<MediaTitle | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  const drawEntryPromiseRef = useRef<Promise<string | null> | null>(null);
  const drawHandledRef = useRef(false);
  const handledDrawNonceRef = useRef<string | null>(null);
  const drawRequestRef = useRef<AbortController | null>(null);
  const cancelDrawRequest = useCallback(() => {
    drawRequestRef.current?.abort();
    drawRequestRef.current = null;
    setIsDrawing(false);
  }, []);

  useEffect(() => () => {
    drawRequestRef.current?.abort();
    drawRequestRef.current = null;
  }, []);

  const activeSubscriptions = useMemo(
    () => subscriptions.filter((subscription) => subscription.active),
    [subscriptions],
  );
  const activeServiceNames = useMemo(
    () => activeSubscriptions.map((subscription) => subscription.provider),
    [activeSubscriptions],
  );
  const activeServiceSet = useMemo(() => new Set(activeServiceNames), [activeServiceNames]);

  const {
    filters,
    enabledServices,
    setKind,
    toggleGenre,
    clearGenres,
    toggleService,
    setHideWatched,
    resetFilters,
    applyPreset,
  } = usePersistedDrawFilters(user?.id ?? null, activeServiceNames);

  const availableTitles = useMemo(
    () => filterTitlesByActiveServices(titles, activeServiceSet),
    [activeServiceSet, titles],
  );

  const localEligibleTitles = useMemo(
    () => (backendConfigured ? [] : availableTitles.filter(isEligibleForDraw)),
    [availableTitles, backendConfigured],
  );

  const availableGenres = useMemo(
    () => (backendConfigured ? summaryDrawGenres : getDrawGenres(localEligibleTitles)),
    [backendConfigured, localEligibleTitles, summaryDrawGenres],
  );

  const watchedTitleIds = useMemo(
    () => new Set(progressTitleIds),
    [progressTitleIds],
  );

  const enabledServiceSet = useMemo(() => new Set(enabledServices), [enabledServices]);

  const localDrawCandidates = useMemo(
    () =>
      backendConfigured
        ? []
        : filterRouletteCandidates({
            eligibleTitles: localEligibleTitles,
            enabledServiceSet,
            filters,
            watchedTitleIds,
          }),
    [backendConfigured, enabledServiceSet, filters, localEligibleTitles, watchedTitleIds],
  );

  const hasCustomFilters =
    filters.kind !== 'Todos' ||
    filters.selectedGenres.length > 0 ||
    filters.disabledServices.length > 0 ||
    filters.hideWatched;

  const enabledProvidersKey = useMemo(() => [...enabledServices].sort().join('|'), [enabledServices]);
  const rouletteFiltersKey = useMemo(
    () =>
      JSON.stringify({
        kind: filters.kind,
        genres: [...filters.selectedGenres].sort(),
        hideWatched: filters.hideWatched,
        watchedCount: filters.hideWatched ? progressTitleIds.length : 0,
      }),
    [filters.hideWatched, filters.kind, filters.selectedGenres, progressTitleIds.length],
  );

  const rouletteCountQuery = useQuery<number>({
    queryKey: queryKeys.rouletteCount(enabledProvidersKey, rouletteFiltersKey),
    networkMode: 'always',
    enabled: Boolean(
      backendConfigured &&
        token &&
        storageReady &&
        (drawModalVisible || pendingAutoSpin) &&
        hasCustomFilters &&
        enabledServices.length > 0,
    ),
    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 30,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    placeholderData: (prev) => prev,
    retry: 1,
    queryFn: ({ signal }) =>
      fetchRouletteCandidateCount(
        {
          providers: enabledServices,
          kind: filters.kind,
          genres: filters.selectedGenres,
          hideWatched: filters.hideWatched,
          watchedIds: progressTitleIds,
        },
        signal,
      ),
  });

  const availableCount = backendConfigured ? totalCount : availableTitles.length;
  const eligibleCount = backendConfigured ? summaryEligibleCount : localEligibleTitles.length;
  const drawCandidatesCount = !backendConfigured
    ? localDrawCandidates.length
    : enabledServices.length === 0
      ? 0
      : hasCustomFilters
        ? (rouletteCountQuery.data ?? 0)
        : summaryEligibleCount;

  const [lockedFeatured, setLockedFeatured] = useState<MediaTitle | null>(null);
  const nextLockedFeatured = resolveLockedFeaturedTitle({
    lockedFeatured,
    activeServiceSet,
    eligibleTitles: availableTitles,
    availableTitles,
  });
  if (nextLockedFeatured?.id !== lockedFeatured?.id) {
    setLockedFeatured(nextLockedFeatured);
  }

  const featuredSample = useMemo(() => {
    if (!nextLockedFeatured) return null;
    return availableTitles.find((item) => item.id === nextLockedFeatured.id) ?? nextLockedFeatured;
  }, [availableTitles, nextLockedFeatured]);

  const commitDrawAction = useCallback(
    (title: MediaTitle, action: DrawAction) => {
      drawHandledRef.current = true;
      const existingPromise = drawEntryPromiseRef.current;
      if (!existingPromise) {
        drawEntryPromiseRef.current = recordDrawAction(title, action);
        return;
      }
      void existingPromise.then((entryId) => {
        if (entryId) void updateDrawAction(entryId, action);
      });
    },
    [recordDrawAction, updateDrawAction],
  );

  const startDraw = useCallback(async () => {
    if (drawRequestRef.current) return;

    if (!backendConfigured) {
      const winner = pickRouletteWinner(localDrawCandidates, lastDrawnId);
      if (!winner) return;

      drawEntryPromiseRef.current = null;
      drawHandledRef.current = false;
      setLastDrawnId(winner.id);
      setSpinSession((prev) => ({
        winner,
        candidates: localDrawCandidates,
        eligibleCount: localDrawCandidates.length,
        spinKey: (prev?.spinKey ?? 0) + 1,
      }));
      setPhase(reducedMotion ? 'resultado' : 'sorteando');
      return;
    }

    if (enabledServices.length === 0) return;

    const request = new AbortController();
    drawRequestRef.current = request;
    setIsDrawing(true);
    try {
      const result = await fetchRouletteDraw({
        providers: enabledServices,
        kind: filters.kind,
        genres: filters.selectedGenres,
        hideWatched: filters.hideWatched,
        watchedIds: progressTitleIds,
        excludeId: lastDrawnId,
        limit: 20,
      }, request.signal);

      if (request.signal.aborted || !result.winner) return;

      drawEntryPromiseRef.current = null;
      drawHandledRef.current = false;
      setLastDrawnId(result.winner.id);
      setSpinSession((prev) => ({
        winner: result.winner!,
        candidates: result.candidates,
        eligibleCount: result.eligibleCount,
        spinKey: (prev?.spinKey ?? 0) + 1,
      }));
      setPhase(reducedMotion ? 'resultado' : 'sorteando');
    } catch {
      // Mantém na fase atual caso a consulta falhe
    } finally {
      if (!request.signal.aborted) {
        drawRequestRef.current = null;
        setIsDrawing(false);
      }
    }
  }, [
    backendConfigured,
    enabledServices,
    filters.hideWatched,
    filters.kind,
    filters.selectedGenres,
    lastDrawnId,
    localDrawCandidates,
    progressTitleIds,
    reducedMotion,
  ]);

  const activeWinner = spinSession?.winner ?? null;
  const winnerProgress = useSeriesProgress(user?.id ?? null, activeWinner?.id ?? '', token);
  const { duration: resolvedWinnerDuration, trailerUrl: winnerTrailerUrl } =
    useTitleQuickDetails(activeWinner);

  useEffect(() => {
    if (!drawNonce || handledDrawNonceRef.current === drawNonce) return;
    handledDrawNonceRef.current = drawNonce;

    const { kind, genres, shouldAutoSpin } = parseRouletteDeepLinkPreset({
      drawKind,
      drawGenre,
      autoSpin,
    });

    const frame = requestAnimationFrame(() => {
      cancelDrawRequest();
      applyPreset({ kind, genres });
      setIncompleteConfirmVisible(false);
      setPhase('filtros');
      setSpinSession(null);
      setDrawModalVisible(true);
      setPendingAutoSpin(shouldAutoSpin);
    });
    return () => cancelAnimationFrame(frame);
  }, [applyPreset, autoSpin, cancelDrawRequest, drawGenre, drawKind, drawNonce]);

  useEffect(() => {
    if (!pendingAutoSpin || !drawModalVisible || drawCandidatesCount === 0 || drawRequestRef.current) {
      return;
    }

    const frame = requestAnimationFrame(() => {
      setPendingAutoSpin(false);
      void startDraw();
    });
    return () => cancelAnimationFrame(frame);
  }, [drawCandidatesCount, drawModalVisible, pendingAutoSpin, startDraw]);

  const openDrawModal = useCallback(() => {
    setDrawModalVisible(true);
  }, []);

  const dismissFromSheet = useCallback(() => {
    cancelDrawRequest();
    setIncompleteConfirmVisible(false);
    setPendingAutoSpin(false);
    setPhase('filtros');
    setSpinSession(null);
    setDrawModalVisible(false);
  }, [cancelDrawRequest]);

  const handleClose = useCallback(() => {
    if (phase === 'resultado' && spinSession?.winner && !drawHandledRef.current) {
      drawHandledRef.current = true;
      void recordDrawAction(spinSession.winner, 'ignorou');
    }
    drawEntryPromiseRef.current = null;
    drawHandledRef.current = false;
    dismissFromSheet();
  }, [dismissFromSheet, phase, recordDrawAction, spinSession]);

  const handleDrawPress = useCallback(() => {
    if (drawCandidatesCount === 0 || drawRequestRef.current) return;
    if (isFetchingCatalog) {
      setIncompleteConfirmVisible(true);
      return;
    }
    void startDraw();
  }, [drawCandidatesCount, isFetchingCatalog, startDraw]);

  const confirmIncompleteDraw = useCallback(() => {
    setIncompleteConfirmVisible(false);
    void startDraw();
  }, [startDraw]);

  const cancelIncompleteDraw = useCallback(() => {
    setIncompleteConfirmVisible(false);
  }, []);

  const handleRouletteDone = useCallback(() => {
    setPhase('resultado');
  }, []);

  const handleDrawAnother = useCallback(() => {
    if (spinSession?.winner && !drawHandledRef.current) {
      drawHandledRef.current = true;
      void recordDrawAction(spinSession.winner, 'sorteou outro');
    }
    void startDraw();
  }, [recordDrawAction, spinSession, startDraw]);

  const handleWatchWinner = useCallback(() => {
    if (spinSession?.winner) {
      winnerProgress.setTitleWatched(true);
      commitDrawAction(spinSession.winner, 'assistiu');
      if (isSaved(spinSession.winner.id)) {
        removeFromMyList(spinSession.winner.id);
      }
      setPersonalRatingWinner(spinSession.winner);
    }
    handleClose();
  }, [commitDrawAction, handleClose, isSaved, removeFromMyList, spinSession, winnerProgress]);

  const handleMarkWinnerWatched = useCallback(() => {
    if (!spinSession?.winner) return;
    const alreadyWatched =
      winnerProgress.isTitleMarkedWatched ||
      winnerProgress.totalWatchedEpisodes > 0 ||
      watchedTitleIds.has(spinSession.winner.id);
    if (alreadyWatched) {
      winnerProgress.setTitleWatched(false);
      if (drawEntryPromiseRef.current) {
        commitDrawAction(
          spinSession.winner,
          isSaved(spinSession.winner.id) ? 'salvou' : 'ignorou',
        );
      }
      return;
    }
    winnerProgress.setTitleWatched(true);
    commitDrawAction(spinSession.winner, 'assistiu');
    if (isSaved(spinSession.winner.id)) {
      removeFromMyList(spinSession.winner.id);
    }
    setPersonalRatingWinner(spinSession.winner);
  }, [commitDrawAction, isSaved, removeFromMyList, spinSession, watchedTitleIds, winnerProgress]);

  const handleToggleWinnerSaved = useCallback(async () => {
    if (!spinSession?.winner) return;
    const nextSaved = !isSaved(spinSession.winner.id);
    const outcome = await toggleSavedTitle(spinSession.winner);
    if (outcome && nextSaved) {
      commitDrawAction(spinSession.winner, 'salvou');
    }
  }, [commitDrawAction, isSaved, spinSession, toggleSavedTitle]);

  const winnerDuration = resolvedWinnerDuration ?? '';
  const isWinnerSaved = activeWinner ? isSaved(activeWinner.id) : false;
  const isWinnerWatched = activeWinner
    ? winnerProgress.isTitleMarkedWatched ||
      winnerProgress.totalWatchedEpisodes > 0 ||
      watchedTitleIds.has(activeWinner.id)
    : false;

  const openWinnerRating = useCallback(() => {
    if (!spinSession?.winner || !isWinnerWatched) return;
    setPersonalRatingWinner(spinSession.winner);
  }, [isWinnerWatched, spinSession]);

  return {
    activeSubscriptions,
    activeServiceSet,
    availableTitles,
    availableCount,
    eligibleCount,
    featuredSample,
    catalogStatus,
    isFetchingCatalog,
    catalogError,
    refreshCatalog,
    storageReady,
    refreshProgressIds,
    isTitleSaved: isSaved,
    toggleSavedTitle,
    drawModalVisible,
    openDrawModal,
    phase,
    spinSession,
    incompleteConfirmVisible,
    availableGenres,
    drawCandidatesCount,
    isDrawing,
    watchedTitleIds,
    watchedCount: watchedTitleIds.size,
    filters,
    enabledServices,
    winnerDuration,
    winnerTrailerUrl,
    isWinnerSaved,
    isWinnerWatched,
    setKind,
    toggleGenre,
    clearGenres,
    toggleService,
    setHideWatched,
    resetFilters,
    handleClose,
    dismissFromSheet,
    handleDrawPress,
    confirmIncompleteDraw,
    cancelIncompleteDraw,
    handleRouletteDone,
    handleDrawAnother,
    handleWatchWinner,
    handleMarkWinnerWatched,
    handleToggleWinnerSaved,
    openWinnerRating,
    personalRatingWinner,
    closePersonalRating: () => setPersonalRatingWinner(null),
  };
}
