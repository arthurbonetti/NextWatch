import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useSyncExternalStore } from 'react';

import type { Subscription } from '@/types/subscription';
import { useAuth } from '@/contexts/AuthContext';
import { useStreamingPlans } from '@/hooks/useStreamingPlans';
import { getSessionQueryCacheVersion } from '@/services/queryClient';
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
  persistSubscriptions,
  setLocalSubscriptionsCache,
  subscribeLocalCache,
} from '@/services/subscriptionsLocalCache';
import { hasSupabaseConfig } from '@/services/supabase';
import type { MutationOutcome } from '@/types/common';

type SubscriptionData = {
  subscriptions: Subscription[];
  source: 'local' | 'remote';
  localWriteFailed?: boolean;
};

type SubscriptionChange =
  | { type: 'save'; subscription: Subscription }
  | { type: 'toggle' | 'remove'; id: string };

const EMPTY_SUBSCRIPTIONS: Subscription[] = [];

function prepareSubscriptionChange(change: SubscriptionChange) {
  return { change, cacheVersion: getSessionQueryCacheVersion() };
}

export function useSubscriptions() {
  const { user, token, authReady } = useAuth();
  const userId = user?.id ?? null;
  const hasToken = Boolean(token);
  const storageKey = userId ? getSubscriptionsStorageKey(userId) : null;
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => queryKeys.subscriptions(userId), [userId]);
  const { plansById, isLivePlans, refreshPlans } = useStreamingPlans();

  useSyncExternalStore(subscribeLocalCache, getLocalCacheVersion, getLocalCacheVersion);
  const localEntry = userId ? getLocalSubscriptionsCache(userId) : undefined;

  const localData: SubscriptionData | undefined = Array.isArray(localEntry)
    ? { subscriptions: localEntry, source: 'local' }
    : undefined;

  const { data, isPending, isFetching, isError, refetch } = useQuery<SubscriptionData>({
    queryKey,
    enabled: Boolean(authReady && userId && hasToken),
    staleTime: 1000 * 60 * 5,
    networkMode: 'always',
    retry: 0,
    queryFn: async ({ signal }) => {
      if (!userId || !storageKey) throw new Error('Sessão indisponível.');
      await hydrateLocalSubscriptions(userId, storageKey);
      if (signal.aborted) throw new Error('Consulta de assinaturas cancelada.');

      const remoteSubs = await fetchSubscriptions(userId, signal);
      if (signal.aborted) throw new Error('Consulta de assinaturas cancelada.');
      const stored = await persistSubscriptions(storageKey, remoteSubs);
      if (signal.aborted) throw new Error('Consulta de assinaturas cancelada.');
      setLocalSubscriptionsCache(userId, remoteSubs);
      return { subscriptions: remoteSubs, source: 'remote', localWriteFailed: !stored };
    },
  });
  const availableData = data ?? localData;

  const resolvedSubscriptions = useMemo(() => {
    const raw = availableData?.subscriptions;
    if (!raw) return EMPTY_SUBSCRIPTIONS;

    return raw.map((sub) => {
      const mode = sub.priceMode ?? (sub.planId ? 'plan' : 'custom');
      if (mode !== 'plan' || !sub.planId) {
        if (sub.billingCycle === 'annual' || sub.billingMonth != null) {
          return { ...sub, billingCycle: 'monthly' as const, billingMonth: null };
        }
        return sub;
      }

      const plan = plansById.get(sub.planId);
      if (!plan || plan.provider !== sub.provider) return sub;

      return {
        ...sub,
        planName: plan.name,
        priceMode: 'plan' as const,
        billingCycle: plan.billingCycle,
        billingMonth: plan.billingCycle === 'annual' ? (sub.billingMonth ?? null) : null,
        monthlyPrice: isLivePlans ? plan.monthlyPrice : sub.monthlyPrice,
      };
    });
  }, [availableData?.subscriptions, isLivePlans, plansById]);

  const { mutate, mutateAsync, error: mutationError, data: mutationOutcome } =
    useMutation<MutationOutcome, Error, ReturnType<typeof prepareSubscriptionChange>>({
      networkMode: 'always',
      scope: { id: storageKey ?? 'subscriptions:signed-out' },
      mutationFn: async ({ change, cacheVersion }) => {
        const isCurrent = () => cacheVersion === getSessionQueryCacheVersion();
        if (!userId || !storageKey || !isCurrent()) throw new Error('Sessão indisponível.');
        await queryClient.cancelQueries({ queryKey });
        if (!isCurrent()) throw new Error('Sessão indisponível.');
        const cachedLocal = await hydrateLocalSubscriptions(userId, storageKey);
        if (!isCurrent()) throw new Error('Sessão indisponível.');
        const previous = queryClient.getQueryData<SubscriptionData>(queryKey)
          ?? { subscriptions: cachedLocal ?? [], source: 'local' };
        const current = previous.subscriptions;
        const target = change.type === 'save' ? change.subscription : current.find(({ id }) => id === change.id);
        if (!target) throw new Error('A assinatura não está mais disponível.');
        const updated = change.type === 'toggle' ? { ...target, active: !target.active } : target;
        const next = change.type === 'remove'
          ? current.filter(({ id }) => id !== target.id)
          : current.some(({ id }) => id === target.id)
            ? current.map((item) => item.id === target.id ? updated : item)
            : [...current, updated];

        if (!await persistSubscriptions(storageKey, next)) {
          throw new Error('Não foi possível salvar a alteração neste aparelho. Tente novamente.');
        }

        await queryClient.cancelQueries({ queryKey });
        if (!isCurrent()) return 'offline';
        setLocalSubscriptionsCache(userId, next);
        queryClient.setQueryData<SubscriptionData>(queryKey, { subscriptions: next, source: 'local' });

        if (!hasToken || !hasSupabaseConfig()) return 'offline';
        const outcome = change.type === 'remove'
          ? await deleteSubscription(userId, target.id)
          : await upsertSubscription(userId, updated);
        if (outcome !== 'drop') return outcome;

        if (isCurrent()) {
          const restored = await persistSubscriptions(storageKey, current);
          if (isCurrent()) {
            setLocalSubscriptionsCache(userId, current);
            queryClient.setQueryData<SubscriptionData>(queryKey, { ...previous, localWriteFailed: !restored });
          }
          if (!restored) throw new Error('A alteração foi recusada e a cópia local precisa ser atualizada.');
        }
        throw new Error(change.type === 'remove'
          ? 'Não foi possível remover a assinatura.'
          : 'Não foi possível salvar a assinatura.');
      },
      onSuccess: (outcome, { cacheVersion }) => {
        if (outcome === 'ok' && userId && hasToken && cacheVersion === getSessionQueryCacheVersion()) {
          void queryClient.invalidateQueries({ queryKey });
        }
      },
    });

  const saveSubscription = useCallback(async (subscription: Subscription) => {
    if (!userId || !isSubscription(subscription)) throw new Error('Não foi possível salvar a assinatura.');
    await mutateAsync(prepareSubscriptionChange({ type: 'save', subscription }));
  }, [mutateAsync, userId]);

  const refreshSubscriptions = useCallback(async () => {
    const [, subsResult] = await Promise.all([refreshPlans(), refetch()]);
    return subsResult;
  }, [refetch, refreshPlans]);

  return {
    subscriptions: resolvedSubscriptions,
    storageReady: !userId || Boolean(availableData) || isError,
    source: availableData?.source ?? null,
    isFetching,
    isLoading: Boolean(userId && !availableData && (isPending || isFetching)),
    errorMessage: isError && !isFetching ? 'Não foi possível carregar suas assinaturas.' : null,
    changeNotice: mutationError?.message ?? (availableData?.localWriteFailed
      ? 'Não foi possível atualizar a cópia local das assinaturas. Tente atualizar de novo.'
      : availableData?.source === 'local' && (mutationOutcome === 'offline' || mutationOutcome === 'retry')
        ? 'A alteração foi salva neste aparelho. O servidor ainda não confirmou a atualização.'
        : null),
    refreshSubscriptions,
    saveSubscription,
    toggleSubscription: (id: string) => mutate(prepareSubscriptionChange({ type: 'toggle', id })),
    removeSubscription: (id: string) => mutate(prepareSubscriptionChange({ type: 'remove', id })),
  };
}
