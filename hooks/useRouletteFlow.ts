import AsyncStorage from '@react-native-async-storage/async-storage';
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
  getRouletteTitleServices,
  isEligibleForDraw,
  parseRouletteDeepLinkPreset,
  pickRouletteWinner,
  resolveLockedFeaturedTitle,
} from '@/utils/roulette';

export type DrawPhase = 'filtros' | 'preparando' | 'sorteando' | 'resultado';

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
    ratingScope,
    status: catalogStatus,
    isFetchingCatalog,
    errorMessage: catalogError,
    refreshCatalog,
  } = useCatalog();
  const { subscriptions, storageReady } = useSubscriptions();
  const { history, storageReady: historyReady, recordDrawAction, updateDrawAction } = useDrawHistory();
  const { isSaved, toggleSavedTitle } = useMyList();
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
  const [scopedSpin, setScopedSpin] = useState<{ ratingScope?: string; session: SpinSession } | null>(null);
  const spinSession = scopedSpin && scopedSpin.ratingScope === ratingScope ? scopedSpin.session : null;
  const [pendingAutoSpin, setPendingAutoSpin] = useState(false);
  const [ratingWinner, setRatingWinner] = useState<{ ratingScope?: string; title: MediaTitle } | null>(null);
  const personalRatingWinner = ratingWinner && ratingWinner.ratingScope === ratingScope ? ratingWinner.title : null;
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawIssue, setDrawIssue] = useState<{ type: 'empty' | 'error'; scope: string } | null>(null);

  const drawEntries = useRef(new WeakMap<SpinSession, {
    action: DrawAction;
    entry: Promise<string | null>;
  }>());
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
    filtersReady,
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

  const hasDisabledServices = enabledServices.length < activeServiceNames.length;
  const activeFilterCount =
    Number(filters.kind !== 'Todos') +
    filters.selectedGenres.length +
    Number(hasDisabledServices) +
    Number(filters.hideWatched);
  const filterSummary = [
    filters.kind !== 'Todos' ? filters.kind : null,
    filters.selectedGenres.length <= 2
      ? filters.selectedGenres.join(', ')
      : `${filters.selectedGenres.length} gêneros`,
    hasDisabledServices && enabledServices.length
      ? `${enabledServices.length} de ${activeServiceNames.length} streamings`
      : hasDisabledServices ? 'Sem streaming selecionado' : null,
    filters.hideWatched ? 'Oculta assistidos' : null,
  ].filter(Boolean);
  const hasCustomFilters = filterSummary.length > 0;
  const drawPreferencesReady = filtersReady && (!backendConfigured || Boolean(ratingScope)) &&
    (!filters.hideWatched || progressReady);

  const enabledProvidersKey = useMemo(() => [...enabledServices].sort().join('|'), [enabledServices]);
  const rouletteFiltersKey = useMemo(
    () =>
      JSON.stringify({
        kind: filters.kind,
        genres: [...filters.selectedGenres].sort(),
        hideWatched: filters.hideWatched,
        watchedIds: filters.hideWatched ? [...progressTitleIds].sort() : [],
      }),
    [filters.hideWatched, filters.kind, filters.selectedGenres, progressTitleIds],
  );

  const drawScope = JSON.stringify([enabledProvidersKey, rouletteFiltersKey, ratingScope]);
  const activeDrawIssue = drawIssue?.scope === drawScope ? drawIssue.type : null;
  const rouletteCountQuery = useQuery<number>({
    queryKey: queryKeys.rouletteCount(enabledProvidersKey, rouletteFiltersKey, ratingScope),
    networkMode: 'always',
    enabled: Boolean(
      backendConfigured &&
        token &&
        storageReady &&
        drawModalVisible &&
        phase === 'filtros' &&
        drawPreferencesReady &&
        hasCustomFilters &&
        enabledServices.length > 0,
    ),
    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 30,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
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
        ? rouletteCountQuery.data
        : summaryEligibleCount;

  const drawCandidatesLoading = !storageReady || !drawPreferencesReady ||
    catalogStatus === 'loading' || (drawCandidatesCount === undefined && rouletteCountQuery.isFetching);
  let drawMessage = null;
  if (activeDrawIssue === 'error') {
    drawMessage = 'Não foi possível realizar o sorteio. Tente novamente.';
  } else if (storageReady && activeSubscriptions.length === 0) {
    drawMessage = 'Adicione ou ative um streaming para sortear.';
  } else if (storageReady && enabledServices.length === 0) {
    drawMessage = 'Inclua pelo menos um streaming nos filtros.';
  } else if (storageReady && catalogStatus !== 'loading') {
    if (availableCount === 0) {
      drawMessage = catalogStatus === 'error'
        ? 'Atualize o catálogo no Início para tentar novamente.'
        : 'Ainda não há títulos nos seus streamings ativos.';
    } else if (eligibleCount === 0) {
      drawMessage = 'O catálogo ainda não tem títulos com a nota e a relevância mínimas da roleta.';
    } else if (activeDrawIssue === 'empty' || drawCandidatesCount === 0) {
      drawMessage = 'Nenhum título corresponde aos filtros atuais. Ajuste os filtros para tentar novamente.';
    }
  }

  const featuredStorageKey = user ? `@nextwatch/featured-title:${user.id}` : null;
  const [featured, setFeatured] = useState<{ key: string; ratingScope?: string; title: MediaTitle } | null>(null);
  const lockedFeatured = featured && featured.key === featuredStorageKey && featured.ratingScope === ratingScope
    ? featured.title
    : null;
  const featuredStillAvailable = lockedFeatured &&
    getRouletteTitleServices(lockedFeatured).some((service) => activeServiceSet.has(service));

  useEffect(() => {
    if (!featuredStorageKey || featuredStillAvailable || availableTitles.length === 0) return;
    let cancelled = false;
    void AsyncStorage.getItem(featuredStorageKey).catch(() => null).then((previousFeaturedId) => {
      if (cancelled) return;
      const title = resolveLockedFeaturedTitle({
        lockedFeatured: null,
        activeServiceSet,
        eligibleTitles: availableTitles,
        availableTitles,
        previousFeaturedId,
      });
      if (!title) return;
      setFeatured({ key: featuredStorageKey, ratingScope, title });
      void AsyncStorage.setItem(featuredStorageKey, title.id).catch(() => {});
    });
    return () => { cancelled = true; };
  }, [activeServiceSet, availableTitles, featuredStillAvailable, featuredStorageKey, ratingScope]);

  const featuredSample = featuredStillAvailable
    ? availableTitles.find((title) => title.id === lockedFeatured.id) ?? lockedFeatured
    : null;

  const commitDrawAction = useCallback(
    (session: SpinSession, action: DrawAction) => {
      const existing = drawEntries.current.get(session);
      if (existing?.action === action) return;

      const entry = existing
        ? existing.entry.then(async (entryId) => {
            if (entryId) await updateDrawAction(entryId, action);
            return entryId;
          })
        : recordDrawAction(session.winner, action);
      drawEntries.current.set(session, { action, entry });
    },
    [recordDrawAction, updateDrawAction],
  );

  // Libera outro giro depois de publicar o resultado e o último ID sorteado.
  useEffect(() => {
    if (spinSession) drawRequestRef.current = null;
  }, [spinSession]);

  const startDraw = useCallback(async () => {
    if (drawRequestRef.current || !drawPreferencesReady) return;

    setDrawModalVisible(true);
    setDrawIssue(null);
    if (enabledServices.length === 0) {
      setPhase('filtros');
      return;
    }

    const request = new AbortController();
    drawRequestRef.current = request;
    setIsDrawing(true);
    let startedSpin = false;
    try {
      const { winner, candidates, eligibleCount } = backendConfigured
        ? await fetchRouletteDraw({
            providers: enabledServices,
            kind: filters.kind,
            genres: filters.selectedGenres,
            hideWatched: filters.hideWatched,
            watchedIds: progressTitleIds,
            excludeId: lastDrawnId,
            limit: 20,
          }, request.signal)
        : {
            winner: pickRouletteWinner(localDrawCandidates, lastDrawnId),
            candidates: localDrawCandidates,
            eligibleCount: localDrawCandidates.length,
          };

      if (request.signal.aborted) return;
      if (!winner) {
        setDrawIssue({ type: 'empty', scope: drawScope });
        setPhase('filtros');
        return;
      }

      startedSpin = true;
      setLastDrawnId(winner.id);
      setScopedSpin((prev) => ({
        ratingScope,
        session: {
          winner,
          candidates,
          eligibleCount,
          spinKey: (prev?.session.spinKey ?? 0) + 1,
        },
      }));
      setPhase(reducedMotion ? 'resultado' : 'sorteando');
    } catch {
      if (!request.signal.aborted) {
        setDrawIssue({ type: 'error', scope: drawScope });
        setPhase('filtros');
      }
    } finally {
      if (!request.signal.aborted) {
        if (!startedSpin) drawRequestRef.current = null;
        setIsDrawing(false);
      }
    }
  }, [
    backendConfigured,
    drawPreferencesReady,
    drawScope,
    enabledServices,
    filters.hideWatched,
    filters.kind,
    filters.selectedGenres,
    lastDrawnId,
    localDrawCandidates,
    progressTitleIds,
    ratingScope,
    reducedMotion,
  ]);

  const activeWinner = spinSession?.winner ?? null;
  const winnerProgress = useSeriesProgress(user?.id ?? null, activeWinner?.id ?? '', token);
  const { duration: resolvedWinnerDuration, trailerUrl: winnerTrailerUrl } =
    useTitleQuickDetails(activeWinner);

  useEffect(() => {
    if (!filtersReady || !drawNonce || handledDrawNonceRef.current === drawNonce) return;

    const { kind, genres, shouldAutoSpin } = parseRouletteDeepLinkPreset({
      drawKind,
      drawGenre,
      autoSpin,
    });

    const frame = requestAnimationFrame(() => {
      handledDrawNonceRef.current = drawNonce;
      cancelDrawRequest();
      applyPreset({ kind, genres });
      setIncompleteConfirmVisible(false);
      setPhase(shouldAutoSpin ? 'preparando' : 'filtros');
      setDrawIssue(null);
      setScopedSpin(null);
      setDrawModalVisible(true);
      setPendingAutoSpin(shouldAutoSpin);
    });
    return () => cancelAnimationFrame(frame);
  }, [applyPreset, autoSpin, cancelDrawRequest, drawGenre, drawKind, drawNonce, filtersReady]);

  useEffect(() => {
    if (!pendingAutoSpin || !drawModalVisible || !storageReady || !drawPreferencesReady ||
      catalogStatus === 'loading') return;

    const frame = requestAnimationFrame(() => {
      setPendingAutoSpin(false);
      if (availableCount === 0) {
        setPhase('filtros');
        return;
      }
      void startDraw();
    });
    return () => cancelAnimationFrame(frame);
  }, [availableCount, catalogStatus, drawModalVisible, drawPreferencesReady, pendingAutoSpin, startDraw, storageReady]);

  const openDrawModal = useCallback(() => {
    if (drawRequestRef.current) return;
    setDrawIssue(null);
    setPhase('filtros');
    setDrawModalVisible(true);
  }, []);

  const drawNow = useCallback(() => {
    if (!drawPreferencesReady || drawRequestRef.current || drawModalVisible) return;
    setDrawModalVisible(true);
    if (enabledServices.length === 0 || eligibleCount === 0) {
      setPhase('filtros');
      return;
    }
    setPhase('preparando');
    if (isFetchingCatalog) {
      setIncompleteConfirmVisible(true);
      return;
    }
    void startDraw();
  }, [drawModalVisible, drawPreferencesReady, eligibleCount, enabledServices.length, isFetchingCatalog, startDraw]);

  const handleClose = useCallback(() => {
    if (phase === 'resultado' && spinSession && !drawEntries.current.has(spinSession)) {
      commitDrawAction(spinSession, 'sem ação');
    }
    cancelDrawRequest();
    setIncompleteConfirmVisible(false);
    setPendingAutoSpin(false);
    setDrawIssue(null);
    setPhase('filtros');
    setScopedSpin(null);
    setDrawModalVisible(false);
  }, [cancelDrawRequest, commitDrawAction, phase, spinSession]);

  const previousRatingScope = useRef(ratingScope);
  useEffect(() => {
    if (previousRatingScope.current === ratingScope) return;
    const hadRatingScope = previousRatingScope.current !== undefined;
    previousRatingScope.current = ratingScope;
    if (hadRatingScope) handleClose();
  }, [handleClose, ratingScope]);

  const handleDrawPress = useCallback(() => {
    if (drawCandidatesLoading || drawCandidatesCount === 0 || drawRequestRef.current) return;
    if (isFetchingCatalog) {
      setIncompleteConfirmVisible(true);
      return;
    }
    void startDraw();
  }, [drawCandidatesCount, drawCandidatesLoading, isFetchingCatalog, startDraw]);

  const confirmIncompleteDraw = useCallback(() => {
    setIncompleteConfirmVisible(false);
    void startDraw();
  }, [startDraw]);

  const cancelIncompleteDraw = useCallback(() => {
    setIncompleteConfirmVisible(false);
    if (phase === 'preparando') handleClose();
  }, [handleClose, phase]);

  const handleRouletteDone = useCallback(() => {
    setPhase('resultado');
  }, []);

  const handleDrawAnother = useCallback(() => {
    if (drawRequestRef.current) return;
    if (spinSession && !drawEntries.current.has(spinSession)) {
      commitDrawAction(spinSession, 'sorteou outro');
    }
    void startDraw();
  }, [commitDrawAction, spinSession, startDraw]);

  const handleMarkWinnerWatched = useCallback(() => {
    if (!spinSession || !winnerProgress.ready) return;
    const { winner } = spinSession;
    const nextWatched = !winnerProgress.isTitleMarkedWatched;
    winnerProgress.setTitleWatched(nextWatched);
    if (!nextWatched) {
      if (drawEntries.current.get(spinSession)?.action === 'assistiu') {
        commitDrawAction(spinSession, isSaved(winner.id) ? 'salvou' : 'sem ação');
      }
      return;
    }
    commitDrawAction(spinSession, 'assistiu');
  }, [commitDrawAction, isSaved, spinSession, winnerProgress]);

  const handleToggleWinnerSaved = useCallback(async () => {
    if (!spinSession) return;
    const nextSaved = !isSaved(spinSession.winner.id);
    const outcome = await toggleSavedTitle(spinSession.winner);
    const action = drawEntries.current.get(spinSession)?.action;
    if (outcome && nextSaved && action !== 'assistiu') {
      commitDrawAction(spinSession, 'salvou');
    }
  }, [commitDrawAction, isSaved, spinSession, toggleSavedTitle]);

  const winnerDuration = resolvedWinnerDuration ?? '';
  const isWinnerSaved = activeWinner ? isSaved(activeWinner.id) : false;
  const isWinnerWatched = winnerProgress.isTitleMarkedWatched;
  const canRateWinner = Boolean(activeWinner && (
    isWinnerWatched || winnerProgress.totalWatchedEpisodes > 0 ||
    watchedTitleIds.has(activeWinner.id)
  ));

  const openWinnerRating = useCallback(() => {
    if (!spinSession?.winner || !canRateWinner) return;
    setRatingWinner({ ratingScope, title: spinSession.winner });
  }, [canRateWinner, ratingScope, spinSession]);

  return {
    activeSubscriptions,
    activeServiceSet,
    availableTitles,
    availableCount,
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
    drawNow,
    drawPreferencesReady,
    activeFilterCount,
    filterSummary,
    phase,
    spinSession,
    incompleteConfirmVisible,
    availableGenres,
    drawCandidatesCount,
    drawCandidatesLoading,
    drawMessage,
    isDrawing,
    watchedTitleIds,
    watchedCount: watchedTitleIds.size,
    filters,
    enabledServices,
    winnerDuration,
    winnerTrailerUrl,
    isWinnerSaved,
    isWinnerWatched,
    canRateWinner,
    winnerProgressReady: winnerProgress.ready,
    setKind,
    toggleGenre,
    clearGenres,
    toggleService,
    setHideWatched,
    resetFilters,
    handleClose,
    handleDrawPress,
    confirmIncompleteDraw,
    cancelIncompleteDraw,
    handleRouletteDone,
    handleDrawAnother,
    handleMarkWinnerWatched,
    handleToggleWinnerSaved,
    openWinnerRating,
    personalRatingWinner,
    closePersonalRating: () => setRatingWinner(null),
  };
}
