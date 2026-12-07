import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { FALLBACK_STREAMING_PLANS } from '@/constants/subscriptions';
import { useAuth } from '@/contexts/AuthContext';
import { createVersionedStorage } from '@/services/offlineStore';
import { queryKeys } from '@/services/queryKeys';
import { fetchStreamingPlans, isStreamingPlan } from '@/services/repositories/subscriptionsRepo';
import { hasSupabaseConfig } from '@/services/supabase';
import type { StreamingPlan } from '@/types/subscription';

const PLANS_STORAGE_KEY = '@nextwatch/streaming_plans';
const plansStorage = createVersionedStorage<StreamingPlan[] | null>({
  version: 1,
  parse: (data) => {
    if (!Array.isArray(data)) return null;
    const valid = data.filter(isStreamingPlan);
    return valid.length > 0 ? valid : null;
  },
  fallback: null,
});

export function useStreamingPlans() {
  const { authReady, token } = useAuth();
  const hasToken = Boolean(token);
  const [cachedPlans, setCachedPlans] = useState<StreamingPlan[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void plansStorage.read(PLANS_STORAGE_KEY).then((stored) => {
      if (!cancelled && stored && stored.length > 0) {
        setCachedPlans(stored);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const { data: remotePlans, isFetching, refetch } = useQuery<StreamingPlan[]>({
    queryKey: queryKeys.streamingPlans(),
    enabled: Boolean(authReady && hasToken && hasSupabaseConfig()),
    staleTime: 1000 * 60 * 5,
    networkMode: 'always',
    retry: 1,
    queryFn: async ({ signal }) => {
      const plans = await fetchStreamingPlans(signal);
      if (plans.length > 0) {
        void plansStorage.write(PLANS_STORAGE_KEY, plans);
      }
      return plans;
    },
  });

  const plans = useMemo(() => {
    if (remotePlans && remotePlans.length > 0) return remotePlans;
    if (cachedPlans && cachedPlans.length > 0) return cachedPlans;
    return FALLBACK_STREAMING_PLANS;
  }, [cachedPlans, remotePlans]);

  const plansById = useMemo(
    () => new Map(plans.map((plan) => [plan.id, plan])),
    [plans],
  );

  const plansByProvider = useMemo(() => {
    const grouped = new Map<string, StreamingPlan[]>();
    for (const plan of plans) {
      const list = grouped.get(plan.provider) ?? [];
      list.push(plan);
      grouped.set(plan.provider, list);
    }
    return grouped;
  }, [plans]);

  return {
    plans,
    plansById,
    plansByProvider,
    isLivePlans: Boolean(remotePlans && remotePlans.length > 0),
    isFetchingPlans: isFetching,
    refreshPlans: refetch,
  };
}
