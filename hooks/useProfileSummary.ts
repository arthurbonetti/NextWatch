import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { useVisibleCatalogTitles } from '@/hooks/catalog/useVisibleCatalogTitles';
import { useCatalog, useTitlesByIds } from '@/hooks/useCatalog';
import { useDrawHistory } from '@/hooks/useDrawHistory';
import { useMyList } from '@/hooks/useMyList';
import { useProfile } from '@/hooks/useProfile';
import {
  useReconcileLegacyRouletteWatched,
  useWatchedProgressSummary,
} from '@/hooks/useSeriesProgress';
import { useSubscriptions } from '@/hooks/useSubscriptions';
import type { MediaTitle } from '@/types/media';

const DEFAULT_PREVIEW_HISTORY_LIMIT = 3;
const MIN_MANUAL_REFRESH_DURATION_MS = 650;
const FOCUS_REFRESH_MIN_INTERVAL_MS = 3000;

type UseProfileSummaryOptions = {
  previewHistoryLimit?: number;
};

/**
 * Agrega contadores, status do catálogo e prévia do histórico exibidos na tela de Perfil,
 * centralizando o estado derivado de assinaturas, listas, progresso e sorteios.
 */
export function useProfileSummary(options?: UseProfileSummaryOptions) {
  const previewHistoryLimit = options?.previewHistoryLimit ?? DEFAULT_PREVIEW_HISTORY_LIMIT;

  const { user, token } = useAuth();
  const { profile, refreshProfile } = useProfile();
  const { subscriptions } = useSubscriptions();
  const { findSavedTitle, refreshMyList } = useMyList();
  const { history, storageReady: historyReady, refreshDrawHistory } = useDrawHistory();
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
  const {
    totalCount,
    lastSyncedAt,
    status,
    isFetchingCatalog,
    errorMessage,
    findTitle,
    refreshCatalog,
  } = useCatalog();

  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
      }
    };
  }, []);

  const isRefreshingCatalog = status === 'loading' || isFetchingCatalog || isManualRefreshing;

  const handleRefreshCatalog = useCallback(async () => {
    if (isRefreshingCatalog) return;
    setIsManualRefreshing(true);
    const startedAt = Date.now();
    try {
      await refreshCatalog();
    } finally {
      const remaining = Math.max(0, MIN_MANUAL_REFRESH_DURATION_MS - (Date.now() - startedAt));
      if (remaining === 0) {
        setIsManualRefreshing(false);
      } else {
        refreshTimerRef.current = setTimeout(() => {
          refreshTimerRef.current = null;
          setIsManualRefreshing(false);
        }, remaining);
      }
    }
  }, [isRefreshingCatalog, refreshCatalog]);

  const refreshSummary = useCallback(() => {
    void refreshProfile();
    void refreshMyList({ minIntervalMs: FOCUS_REFRESH_MIN_INTERVAL_MS });
    void refreshDrawHistory({ minIntervalMs: FOCUS_REFRESH_MIN_INTERVAL_MS });
    void refreshProgressIds({ minIntervalMs: FOCUS_REFRESH_MIN_INTERVAL_MS });
  }, [refreshDrawHistory, refreshMyList, refreshProfile, refreshProgressIds]);

  const activeSubscriptions = useMemo(
    () => subscriptions.filter((subscription) => subscription.active),
    [subscriptions],
  );

  const monthlyTotal = useMemo(
    () => activeSubscriptions.reduce((total, subscription) => total + subscription.monthlyPrice, 0),
    [activeSubscriptions],
  );

  const watchedCount = useMemo(() => new Set(progressTitleIds).size, [progressTitleIds]);

  const historyIds = useMemo(() => history.map((entry) => entry.tmdbId), [history]);
  const { unrestricted, visibleById } = useVisibleCatalogTitles(historyIds);
  const visibleHistory = useMemo(
    () => unrestricted ? history : history.filter((entry) => visibleById?.has(entry.tmdbId)),
    [history, unrestricted, visibleById],
  );

  const previewHistory = useMemo(
    () => visibleHistory.slice(0, previewHistoryLimit),
    [previewHistoryLimit, visibleHistory],
  );

  const previewHistoryIds = useMemo(
    () => previewHistory.map((entry) => entry.tmdbId),
    [previewHistory],
  );

  const resolveKnownHistoryTitle = useCallback(
    (tmdbId: string): MediaTitle | undefined => findTitle(tmdbId) ?? findSavedTitle(tmdbId),
    [findSavedTitle, findTitle],
  );

  const { resolveTitle: resolveBatchHistoryTitle } = useTitlesByIds(previewHistoryIds, {
    enabled: Boolean(unrestricted && user && token && previewHistoryIds.length > 0),
    resolveKnown: resolveKnownHistoryTitle,
  });

  const resolveHistoryTitle = useCallback(
    (tmdbId: string): MediaTitle | undefined =>
      visibleById?.get(tmdbId) ?? resolveKnownHistoryTitle(tmdbId) ?? resolveBatchHistoryTitle(tmdbId),
    [resolveBatchHistoryTitle, resolveKnownHistoryTitle, visibleById],
  );

  return {
    profile,
    activeSubscriptionsCount: activeSubscriptions.length,
    monthlyTotal,
    watchedCount,
    historyCount: visibleHistory.length,
    previewHistory,
    resolveHistoryTitle,
    catalogCount: totalCount,
    catalogLastSyncedAt: lastSyncedAt,
    catalogStatus: status,
    catalogErrorMessage: errorMessage,
    isRefreshingCatalog,
    handleRefreshCatalog,
    refreshSummary,
  };
}
