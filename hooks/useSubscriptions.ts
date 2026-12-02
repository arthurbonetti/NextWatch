import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useSyncExternalStore } from 'react';

import type { Subscription } from '@/types/subscription';
import { useAuth } from '@/contexts/AuthContext';
import { queryKeys } from '@/services/queryKeys';
import {
  deleteSubscription,
  fetchSubscriptions,
  isSubscription,
  upsertSubscription,
} from '@/services/repositories/subscriptionsRepo';
import {
  getLocalCacheVersion,
  getLocalSubscriptionsCache,
  getSubscriptionsStorageKey,
  hydrateLocalSubscriptions,
  setLocalSubscriptionsCache,
  subscribeLocalCache,
} from '@/services/subscriptionsLocalCache';
import { hasSupabaseConfig } from '@/services/supabase';
import type { MutationOutcome } from '@/types/common';

type SubscriptionData = {
  subscriptions: Subscription[];
  source: 'local' | 'remote';
};

const EMPTY_SUBSCRIPTIONS: Subscription[] = [];

export function useSubscriptions() {
  const { user, token } = useAuth();
  const userId = user?.id ?? null;
  const hasToken = Boolean(token);
  const storageKey = userId ? getSubscriptionsStorageKey(userId) : null;
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => queryKeys.subscriptions(userId), [userId]);

  useSyncExternalStore(subscribeLocalCache, getLocalCacheVersion, getLocalCacheVersion);
  const localEntry = userId ? getLocalSubscriptionsCache(userId) : undefined;

  const localData: SubscriptionData | undefined = Array.isArray(localEntry)
    ? { subscriptions: localEntry, source: 'local' }
    : undefined;

  const { data, isPending, isFetching, isError, refetch } = useQuery<SubscriptionData>({
    queryKey,
    enabled: Boolean(userId && hasToken),
    staleTime: 1000 * 60 * 5,
    networkMode: 'always',
    retry: 0,
    queryFn: async ({ signal }) => {
      if (!userId || !storageKey) throw new Error('Sessão indisponível.');
      await hydrateLocalSubscriptions(userId, storageKey);
      if (signal.aborted) throw new Error('Consulta de assinaturas cancelada.');

      const remoteSubs = await fetchSubscriptions(userId, signal);
      if (signal.aborted) throw new Error('Consulta de assinaturas cancelada.');
      setLocalSubscriptionsCache(userId, remoteSubs);
      AsyncStorage.setItem(storageKey, JSON.stringify(remoteSubs)).catch(() => {});
      return { subscriptions: remoteSubs, source: 'remote' };
    },
  });
  const availableData = data ?? localData;

  const { mutate: upsertMutate } = useMutation<
    MutationOutcome,
    Error,
    Subscription,
    { previous: SubscriptionData | undefined }
  >({
    mutationFn: async (subscription) => {
      if (!userId || !hasToken || !hasSupabaseConfig()) return 'offline';
      const outcome = await upsertSubscription(userId, subscription);
      if (outcome === 'drop') {
        throw new Error('Não foi possível salvar a assinatura.');
      }
      return outcome;
    },
    onMutate: async (subscription) => {
      if (!userId || !storageKey) return { previous: undefined };
      await queryClient.cancelQueries({ queryKey });
      const cachedLocal = getLocalSubscriptionsCache(userId);
      const previous =
        queryClient.getQueryData<SubscriptionData>(queryKey) ??
        (Array.isArray(cachedLocal) ? { subscriptions: cachedLocal, source: 'local' as const } : undefined);
      const current = previous?.subscriptions ?? [];
      const exists = current.some((item) => item.id === subscription.id);
      const next = exists
        ? current.map((item) => (item.id === subscription.id ? subscription : item))
        : [...current, subscription];
      setLocalSubscriptionsCache(userId, next);
      queryClient.setQueryData<SubscriptionData>(queryKey, { subscriptions: next, source: 'local' });
      AsyncStorage.setItem(storageKey, JSON.stringify(next)).catch(() => {});
      return { previous };
    },
    onError: (_error, _subscription, context) => {
      if (userId && storageKey && context?.previous !== undefined) {
        setLocalSubscriptionsCache(userId, context.previous.subscriptions);
        queryClient.setQueryData<SubscriptionData>(queryKey, context.previous);
        AsyncStorage.setItem(storageKey, JSON.stringify(context.previous.subscriptions)).catch(() => {});
      }
    },
    onSettled: (outcome) => {
      if (outcome === 'ok' && userId && hasToken) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
  });

  const { mutate: removeMutate } = useMutation<
    MutationOutcome,
    Error,
    string,
    { previous: SubscriptionData | undefined }
  >({
    mutationFn: async (subId) => {
      if (!userId || !hasToken || !hasSupabaseConfig()) return 'offline';
      const outcome = await deleteSubscription(userId, subId);
      if (outcome === 'drop') {
        throw new Error('Não foi possível remover a assinatura.');
      }
      return outcome;
    },
    onMutate: async (subId) => {
      if (!userId || !storageKey) return { previous: undefined };
      await queryClient.cancelQueries({ queryKey });
      const cachedLocal = getLocalSubscriptionsCache(userId);
      const previous =
        queryClient.getQueryData<SubscriptionData>(queryKey) ??
        (Array.isArray(cachedLocal) ? { subscriptions: cachedLocal, source: 'local' as const } : undefined);
      const next = (previous?.subscriptions ?? []).filter((item) => item.id !== subId);
      setLocalSubscriptionsCache(userId, next);
      queryClient.setQueryData<SubscriptionData>(queryKey, { subscriptions: next, source: 'local' });
      AsyncStorage.setItem(storageKey, JSON.stringify(next)).catch(() => {});
      return { previous };
    },
    onError: (_error, _subId, context) => {
      if (userId && storageKey && context?.previous !== undefined) {
        setLocalSubscriptionsCache(userId, context.previous.subscriptions);
        queryClient.setQueryData<SubscriptionData>(queryKey, context.previous);
        AsyncStorage.setItem(storageKey, JSON.stringify(context.previous.subscriptions)).catch(() => {});
      }
    },
    onSettled: (outcome) => {
      if (outcome === 'ok' && userId && hasToken) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
  });

  const saveSubscription = useCallback(
    (subscription: Subscription) => {
      if (!userId || !isSubscription(subscription)) return;
      upsertMutate(subscription);
    },
    [upsertMutate, userId],
  );

  const toggleSubscription = useCallback(
    (id: string) => {
      if (!userId) return;
      const cachedLocal = getLocalSubscriptionsCache(userId);
      const current =
        queryClient.getQueryData<SubscriptionData>(queryKey)?.subscriptions ??
        (Array.isArray(cachedLocal) ? cachedLocal : EMPTY_SUBSCRIPTIONS);
      const target = current.find((item) => item.id === id);
      if (!target) return;
      upsertMutate({ ...target, active: !target.active });
    },
    [queryClient, queryKey, upsertMutate, userId],
  );

  const removeSubscription = useCallback(
    (id: string) => {
      if (!userId) return;
      removeMutate(id);
    },
    [removeMutate, userId],
  );

  return {
    subscriptions: availableData?.subscriptions ?? EMPTY_SUBSCRIPTIONS,
    storageReady: !userId || Boolean(availableData) || isError,
    source: availableData?.source ?? null,
    isFetching,
    isLoading: Boolean(userId && !availableData && (isPending || isFetching)),
    errorMessage: isError && !isFetching ? 'Não foi possível carregar suas assinaturas.' : null,
    refreshSubscriptions: refetch,
    saveSubscription,
    toggleSubscription,
    removeSubscription,
  };
}
