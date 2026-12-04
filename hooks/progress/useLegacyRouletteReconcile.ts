import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { createVersionedStorage, writeStorageFlag } from '@/services/offlineStore';
import { queryKeys } from '@/services/queryKeys';
import { upsertSeriesProgress } from '@/services/repositories/progressRepo';
import { registerSessionSignOutHandler, registerSessionUserChangeHandler } from '@/services/sessionLifecycle';
import { hasSupabaseConfig } from '@/services/supabase';
import {
  applyTitleWatchedState,
  selectLegacyWatchedIdsToReconcile,
  type SeriesProgressMap,
} from '@/utils/watchedProgress';

import {
  BASE_STORAGE_KEY,
  PENDING_SYNC_PREFIX,
  progressIndexStore,
  seriesProgressStorage,
} from './progressStorage';
import { updateWatchedCacheEntry, updateWatchedSummaryEntry, type WatchedProgressData } from './watchedProgressCache';

const LEGACY_RECONCILED_PREFIX = '@nextwatch/legacy-watched-reconciled';
const EMPTY_IDS: string[] = [];

const legacyReconciledStorage = createVersionedStorage<string[]>({
  version: 1,
  fallback: EMPTY_IDS,
  parse: (raw) =>
    Array.isArray(raw)
      ? Array.from(new Set(raw.filter((id): id is string => typeof id === 'string' && id.length > 0)))
      : EMPTY_IDS,
});

let legacyReconciledCache = new Map<string, Set<string>>();
const legacyReconcileQueues = new Map<string, Promise<unknown>>();

function clearLegacyReconciledCache() {
  legacyReconciledCache = new Map();
}

registerSessionSignOutHandler('legacy-watched-progress', clearLegacyReconciledCache);
registerSessionUserChangeHandler('legacy-watched-progress', clearLegacyReconciledCache);

function enqueueLegacyReconcileTask<T>(scope: string, task: () => Promise<T>): Promise<T> {
  const prev = legacyReconcileQueues.get(scope) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(task);
  const tracked = next.catch(() => undefined).finally(() => {
    if (legacyReconcileQueues.get(scope) === tracked) {
      legacyReconcileQueues.delete(scope);
    }
  });
  legacyReconcileQueues.set(scope, tracked);
  return next;
}

async function readLegacyReconciledSet(scope: string): Promise<Set<string>> {
  const cache = legacyReconciledCache;
  const cached = cache.get(scope);
  if (cached) return cached;
  const list = await legacyReconciledStorage.read(`${LEGACY_RECONCILED_PREFIX}:${scope}`);
  const set = new Set(list);
  cache.set(scope, set);
  return set;
}

export async function markLegacyWatchedReconciled(scope: string, titleIds: readonly string[]): Promise<void> {
  if (titleIds.length === 0) return;
  await enqueueLegacyReconcileTask(scope, async () => {
    const existing = await readLegacyReconciledSet(scope);
    let changed = false;
    for (const id of titleIds) {
      if (id && !existing.has(id)) {
        existing.add(id);
        changed = true;
      }
    }
    if (changed) {
      await legacyReconciledStorage.write(
        `${LEGACY_RECONCILED_PREFIX}:${scope}`,
        Array.from(existing),
      );
    }
  });
}

/**
 * Migra uma única vez marcações legadas de "assistiu" do histórico da roleta para
 * `user_series_progress`, preservando itens que o usuário já desmarcou posteriormente.
 */
export function useReconcileLegacyRouletteWatched(
  userId: string | null,
  token: string | null,
  history: readonly { tmdbId: string; acao: string }[],
  progressTitleIds: readonly string[],
  ready: boolean,
) {
  const queryClient = useQueryClient();
  const hasToken = Boolean(token);
  const scope = userId ?? 'guest';

  useEffect(() => {
    if (!ready || history.length === 0) return;
    let cancelled = false;

    void enqueueLegacyReconcileTask(scope, async () => {
      if (cancelled) return;
      const reconciledSet = await readLegacyReconciledSet(scope);
      const toReconcile = selectLegacyWatchedIdsToReconcile(
        history,
        progressTitleIds,
        reconciledSet,
      );
      if (toReconcile.length === 0 || cancelled) return;

      const watchedQueryKey = userId
        ? queryKeys.watchedProgressIds(userId)
        : queryKeys.watchedProgressIdsGuest();
      const watchedSummaryQueryKey = userId
        ? queryKeys.watchedProgressSummary(userId)
        : queryKeys.watchedProgressSummaryGuest();

      for (const titleId of toReconcile) {
        if (cancelled) return;
        const storageKey = `${BASE_STORAGE_KEY}:${scope}:${titleId}`;
        const pendingKey = `${PENDING_SYNC_PREFIX}:${scope}:${titleId}`;
        const titleQueryKey = userId
          ? queryKeys.seriesProgress(userId, titleId)
          : queryKeys.seriesProgressGuest(titleId);

        const prevMap = await seriesProgressStorage.read(storageKey);
        const nextMap = applyTitleWatchedState(prevMap, true);
        if (!(await seriesProgressStorage.write(storageKey, nextMap))) continue;
        if (userId && !(await writeStorageFlag(pendingKey, true))) continue;
        reconciledSet.add(titleId);
        await legacyReconciledStorage.write(
          `${LEGACY_RECONCILED_PREFIX}:${scope}`,
          Array.from(reconciledSet),
        );

        queryClient.setQueryData<SeriesProgressMap>(titleQueryKey, nextMap);
        queryClient.setQueryData<WatchedProgressData | undefined>(watchedQueryKey, (current) =>
          updateWatchedCacheEntry(current, titleId, nextMap),
        );
        queryClient.setQueryData<string[] | undefined>(watchedSummaryQueryKey, (current) =>
          updateWatchedSummaryEntry(current, titleId, nextMap),
        );

        await progressIndexStore.recordTitleState(scope, titleId, {
          hasProgress: true,
          isPending: Boolean(userId),
        });

        if (userId && hasToken && hasSupabaseConfig() && onlineManager.isOnline()) {
          const outcome = await upsertSeriesProgress(userId, titleId, nextMap);
          if (outcome === 'ok' || outcome === 'drop') {
            await writeStorageFlag(pendingKey, false);
            await progressIndexStore.setPendingState(scope, titleId, false);
          }
        }
      }
    }).catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [hasToken, history, progressTitleIds, queryClient, ready, scope, userId]);
}
