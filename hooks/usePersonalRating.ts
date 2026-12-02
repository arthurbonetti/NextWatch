import AsyncStorage from '@react-native-async-storage/async-storage';
import { onlineManager, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { progressMutationScope, syncProgressBeforeRating } from '@/hooks/useSeriesProgress';
import { queryKeys } from '@/services/queryKeys';
import {
  deleteTitleRating,
  fetchTitleRating,
  upsertTitleRating,
} from '@/services/repositories/ratingRepo';
import { hasSupabaseConfig } from '@/services/supabase';
import { normalizeUserStarRating } from '@/utils/titleRating';

const CACHE_PREFIX = '@nextwatch/personal-rating:';

async function readCachedPersonalRating(storageKey: string): Promise<number | null> {
  if (!storageKey) return null;
  const raw = await AsyncStorage.getItem(storageKey).catch(() => null);
  if (raw === null) return null;
  try {
    return normalizeUserStarRating(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function writeCachedPersonalRating(storageKey: string, rating: number | null): Promise<boolean> {
  const write = rating === null
    ? AsyncStorage.removeItem(storageKey)
    : AsyncStorage.setItem(storageKey, JSON.stringify(rating));
  return write.then(() => true, () => false);
}

export function usePersonalRating(userId: string | null, titleId: string) {
  const { token } = useAuth();
  const hasToken = Boolean(token);
  const queryClient = useQueryClient();
  const storageKey = titleId ? `${CACHE_PREFIX}${userId ?? 'guest'}:${titleId}` : '';
  const queryKey = useMemo(() => queryKeys.personalRating(userId, titleId), [titleId, userId]);
  const summaryKey = useMemo(() => queryKeys.titleRatingSummary(titleId), [titleId]);

  const query = useQuery<number | null>({
    queryKey,
    enabled: Boolean(titleId),
    staleTime: 30_000,
    queryFn: async () => {
      const localRating = await readCachedPersonalRating(storageKey);
      if (!userId || !hasToken || !hasSupabaseConfig()) {
        return localRating;
      }

      const remote = await fetchTitleRating(userId, titleId);
      if (remote.found) {
        await writeCachedPersonalRating(storageKey, remote.rating);
        return remote.rating;
      }

      return localRating;
    },
  });

  const { mutateAsync, isPending: isSaving } = useMutation<boolean, Error, number | null>({
    networkMode: 'always',
    scope: progressMutationScope(userId, titleId),
    mutationFn: async (nextRating) => {
      if (userId) {
        if (!hasToken || !hasSupabaseConfig() || !onlineManager.isOnline()) return false;
        if (nextRating !== null && !(await syncProgressBeforeRating(userId, titleId))) return false;

        const outcome = nextRating === null
          ? await deleteTitleRating(userId, titleId)
          : await upsertTitleRating(userId, titleId, nextRating);
        if (outcome !== 'ok') return false;
      }

      await queryClient.cancelQueries({ queryKey });
      const stored = await writeCachedPersonalRating(storageKey, nextRating);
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
      return mutateAsync(normalized).catch(() => false);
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
