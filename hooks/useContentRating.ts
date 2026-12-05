import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/contexts/AuthContext';
import { getSessionQueryCacheVersion } from '@/services/queryClient';
import { queryKeys } from '@/services/queryKeys';
import { getConfiguredSupabaseClient } from '@/services/supabase';
import { type ContentRating, getAge, getMaximumContentRating } from '@/utils/contentRating';

const TABLE = 'user_content_preferences';
const COLUMNS = 'birth_date,maximum_rating,updated_at';

type ContentPreferences = {
  birth_date: string;
  maximum_rating: ContentRating | null;
  updated_at: string;
};

export function useContentRating() {
  const { user, token } = useAuth();
  const userId = user?.id ?? '';
  const queryKey = queryKeys.contentPreferences(userId);
  const query = useQuery({
    queryKey,
    enabled: Boolean(userId && token),
    refetchOnWindowFocus: 'always',
    queryFn: async ({ signal }) => {
      const client = getConfiguredSupabaseClient();
      if (!client) return null;
      const { data, error } = await client.from(TABLE).select(COLUMNS)
        .eq('user_id', userId).abortSignal(signal).single<ContentPreferences>();
      if (error) throw error;
      return data;
    },
  });

  const age = query.data ? getAge(query.data.birth_date) : null;
  const ageLimit = age === null ? undefined : getMaximumContentRating(age);
  const selectedRating = query.data?.maximum_rating ?? null;
  const effectiveRating = ageLimit === undefined || selectedRating === null
    ? ageLimit
    : Math.min(ageLimit, selectedRating);

  const ratingScope = query.data && effectiveRating !== undefined
    ? `${userId}:${effectiveRating}:${query.data.updated_at}`
    : undefined;

  return { ageLimit, selectedRating, effectiveRating, ratingScope, isError: query.isError, retry: query.refetch };
}

export function useSaveContentRating(ageLimit: ContentRating | undefined) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (rating: ContentRating | null) => {
      const client = getConfiguredSupabaseClient();
      if (!client || !user || ageLimit === undefined || (rating !== null && rating > ageLimit)) {
        throw new Error('Classificação indisponível.');
      }

      const cacheVersion = getSessionQueryCacheVersion();
      const { data, error } = await client.from(TABLE).update({ maximum_rating: rating })
        .eq('user_id', user.id).select(COLUMNS).single<ContentPreferences>();
      if (error) throw error;
      if (cacheVersion === getSessionQueryCacheVersion()) {
        const queryKey = queryKeys.contentPreferences(user.id);
        await queryClient.cancelQueries({ queryKey });
        if (cacheVersion === getSessionQueryCacheVersion()) queryClient.setQueryData(queryKey, data);
      }
    },
  });
}
