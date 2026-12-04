import { onlineManager, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { progressMutationScope, syncProgressBeforeRating } from '@/hooks/useSeriesProgress';
import {
  getPersonalRatingCacheVersion,
  getPersonalRatingStorageKey,
  readCachedPersonalRating,
  writeCachedPersonalRating,
} from '@/services/personalRatingCache';
import { queryKeys } from '@/services/queryKeys';
import {
  deleteTitleRating,
  fetchTitleRating,
  upsertTitleRating,
} from '@/services/repositories/ratingRepo';
import { hasSupabaseConfig } from '@/services/supabase';
import { normalizeUserStarRating } from '@/utils/titleRating';

export function usePersonalRating(userId: string | null, titleId: string) {
  const { token } = useAuth();
  const hasToken = Boolean(token);
  const queryClient = useQueryClient();
  const storageKey = getPersonalRatingStorageKey(userId, titleId);
  const queryKey = useMemo(() => queryKeys.personalRating(userId, titleId), [titleId, userId]);
  const summaryKey = useMemo(() => queryKeys.titleRatingSummary(titleId), [titleId]);

  const query = useQuery<number | null>({
    queryKey,
    enabled: Boolean(titleId),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const version = getPersonalRatingCacheVersion();
      const localRating = await readCachedPersonalRating(storageKey);
      if (signal.aborted || !userId || !hasToken || !hasSupabaseConfig()) {
        return localRating;
      }

      const remote = await fetchTitleRating(userId, titleId);
      if (!signal.aborted && remote.found) {
        await writeCachedPersonalRating(storageKey, remote.rating, version);
        return remote.rating;
      }

      return localRating;
    },
  });

  const { mutateAsync, isPending: isSaving } = useMutation<boolean, Error, { rating: number | null; version: number }>({
    networkMode: 'always',
    scope: progressMutationScope(userId, titleId),
    mutationFn: async ({ rating: nextRating, version }) => {
      if (version !== getPersonalRatingCacheVersion()) return false;
      if (userId) {
        if (!hasToken || !hasSupabaseConfig() || !onlineManager.isOnline()) return false;
        if (nextRating !== null && !(await syncProgressBeforeRating(userId, titleId))) return false;
        if (version !== getPersonalRatingCacheVersion()) return false;

        const outcome = nextRating === null
          ? await deleteTitleRating(userId, titleId)
          : await upsertTitleRating(userId, titleId, nextRating);
        if (outcome !== 'ok') return false;
      }

      await queryClient.cancelQueries({ queryKey });
      const stored = await writeCachedPersonalRating(storageKey, nextRating, version);
      if (version !== getPersonalRatingCacheVersion()) return false;
      if (!stored && !userId) return false;
      queryClient.setQueryData<number | null>(queryKey, nextRating);
      if (userId) void queryClient.invalidateQueries({ queryKey: summaryKey });
      return true;
    },
  });

  const saveRating = useCallback(
    async (nextRating: number | null): Promise<boolean> => {
      if (!titleId) return false;
      const normalized = normalizeUserStarRating(nextRating);
      if (nextRating !== null && normalized === null) return false;
      return mutateAsync({ rating: normalized, version: getPersonalRatingCacheVersion() }).catch(() => false);
    },
    [mutateAsync, titleId],
  );

  return {
    rating: titleId ? (query.data ?? null) : null,
    ready: !titleId || !query.isLoading,
    isSaving,
    saveRating,
  };
}
