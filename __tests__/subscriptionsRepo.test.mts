import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

import type { Subscription } from '../types/subscription.ts';

const root = new URL('../', import.meta.url);
const supabaseStub = `data:text/javascript,${encodeURIComponent(`
  export const client = {};
  export const getConfiguredSupabaseClient = () => client;
  export const classifySupabaseError = () => 'ok';
  export const withSupabaseClient = (_fallback, action) => action(client);
`)}`;
const storageStub = `data:text/javascript,${encodeURIComponent(`
  export const entries = new Map();
  export default {
    getItem: async (key) => entries.get(key) ?? null,
    setItem: async (key, value) => { entries.set(key, value); },
    removeItem: async (key) => { entries.delete(key); },
  };
`)}`;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/services/supabase') return nextResolve(supabaseStub, context);
    if (specifier === '@react-native-async-storage/async-storage') return nextResolve(storageStub, context);
    if (specifier.startsWith('@/')) return nextResolve(new URL(`${specifier.slice(2)}.ts`, root).href, context);
    return nextResolve(specifier, context);
  },
});

const { client } = await import(supabaseStub);
const {
  fetchStreamingPlans,
  fetchSubscriptions,
  upsertSubscription,
} = await import('../services/repositories/subscriptionsRepo.ts');

test('subscriptions distinguish a confirmed empty account from a failed read', async () => {
  const signal = new AbortController().signal;
  let result: { data: unknown; error: unknown } = { data: [], error: null };
  client.from = (table: string) => {
    assert.equal(table, 'user_subscriptions');
    return {
      select: () => ({
        eq: (column: string, value: string) => {
          assert.equal(column, 'user_id');
          assert.equal(value, 'test-user');
          return {
            abortSignal: (requestSignal: AbortSignal) => {
              assert.equal(requestSignal, signal);
              return Promise.resolve(result);
            },
          };
        },
      }),
    };
  };

  assert.deepEqual(await fetchSubscriptions('test-user', signal), []);
  result = { data: null, error: { message: 'Network request failed' } };
  await assert.rejects(fetchSubscriptions('test-user', signal), /Não foi possível carregar/);
});

test('the renewal preference keeps its lead time when a subscription is paused', async (t) => {
  const upsert = t.mock.fn(async (_row: unknown) => ({ status: 201, error: null }));
  client.from = () => ({ upsert });

  await upsertSubscription('test-user', {
    id: 'sub-1', provider: 'Max', monthlyPrice: 39.9, billingDay: 10,
    renewalAlert: true, alertDays: 7, active: false,
  });
  assert.deepEqual(upsert.mock.calls[0].arguments[0], {
    user_id: 'test-user', subscription_id: 'sub-1', provider: 'Max',
    plan_id: null, price_mode: 'custom', monthly_price: 39.9, billing_day: 10, billing_month: null,
    renewal_alert: true, alert_days: 7, active: false,
  });

  await upsertSubscription('test-user', {
    id: 'sub-2', provider: 'Netflix', planId: 'netflix-padrao', planName: 'Padrão',
    priceMode: 'plan', monthlyPrice: 51.9, billingDay: 15,
    renewalAlert: false, alertDays: 3, active: true,
  });
  assert.deepEqual(upsert.mock.calls[1].arguments[0], {
    user_id: 'test-user', subscription_id: 'sub-2', provider: 'Netflix',
    plan_id: 'netflix-padrao', price_mode: 'plan', monthly_price: 51.9, billing_day: 15, billing_month: null,
    renewal_alert: false, alert_days: 3, active: true,
  });

  await upsertSubscription('test-user', {
    id: 'sub-3', provider: 'Prime Video', planId: 'prime-anual', planName: 'Amazon Prime Anual (12x)',
    priceMode: 'plan', billingCycle: 'annual', monthlyPrice: 13.9, billingDay: 5, billingMonth: 3,
    renewalAlert: true, alertDays: 3, active: true,
  });
  assert.deepEqual(upsert.mock.calls[2].arguments[0], {
    user_id: 'test-user', subscription_id: 'sub-3', provider: 'Prime Video',
    plan_id: 'prime-anual', price_mode: 'plan', monthly_price: 13.9, billing_day: 5, billing_month: 3,
    renewal_alert: true, alert_days: 3, active: true,
  });
});

test('fetchSubscriptions resolves updated plan price from joined streaming_plans and fetchStreamingPlans maps rows', async () => {
  const signal = new AbortController().signal;
  client.from = (table: string) => {
    if (table === 'streaming_plans') {
      return {
        select: () => ({
          eq: () => ({
            order: () => ({
              abortSignal: () => Promise.resolve({
                data: [
                  {
                    id: 'netflix-padrao',
                    provider: 'Netflix',
                    name: 'Padrão',
                    billing_cycle: 'monthly',
                    monthly_price: '54.90',
                    is_default: true,
                    is_active: true,
                    sort_order: 2,
                    last_verified_at: '2026-12-07T06:15:00Z',
                    updated_at: '2026-12-07T06:15:00Z',
                  },
                ],
                error: null,
              }),
            }),
          }),
        }),
      };
    }
    return {
      select: () => ({
        eq: () => ({
          abortSignal: () => Promise.resolve({
            data: [
              {
                user_id: 'test-user',
                subscription_id: 'netflix-1',
                provider: 'Netflix',
                plan_id: 'netflix-padrao',
                price_mode: 'plan',
                monthly_price: 51.9,
                billing_day: 10,
                billing_month: null,
                active: true,
                renewal_alert: false,
                alert_days: 3,
                streaming_plans: { id: 'netflix-padrao', name: 'Padrão', billing_cycle: 'monthly', monthly_price: 54.9, is_active: true },
              },
              {
                user_id: 'test-user',
                subscription_id: 'prime-1',
                provider: 'Prime Video',
                plan_id: 'prime-anual',
                price_mode: 'plan',
                monthly_price: 13.9,
                billing_day: 18,
                billing_month: 3,
                active: true,
                renewal_alert: true,
                alert_days: 3,
                streaming_plans: { id: 'prime-anual', name: 'Amazon Prime Anual (12x)', billing_cycle: 'annual', monthly_price: 13.9, is_active: true },
              },
            ],
            error: null,
          }),
        }),
      }),
    };
  };

  const plans = await fetchStreamingPlans(signal);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].monthlyPrice, 54.9);

  const subs = await fetchSubscriptions('test-user', signal);
  assert.equal(subs.length, 2);
  assert.equal(subs[0].planId, 'netflix-padrao');
  assert.equal(subs[0].planName, 'Padrão');
  assert.equal(subs[0].priceMode, 'plan');
  assert.equal(subs[0].billingCycle, 'monthly');
  assert.equal(subs[0].billingMonth, null);
  assert.equal(subs[0].monthlyPrice, 54.9);

  assert.equal(subs[1].planId, 'prime-anual');
  assert.equal(subs[1].billingCycle, 'annual');
  assert.equal(subs[1].billingDay, 18);
  assert.equal(subs[1].billingMonth, 3);
});

test('subscription storage reads legacy entries and keeps synchronous snapshots during hydration', async () => {
  const { entries } = await import(storageStub);
  const {
    clearSubscriptionsLocalCache,
    getLocalSubscriptionsCache,
    getSubscriptionsStorageKey,
    hydrateLocalSubscriptions,
    persistSubscriptions,
    setLocalSubscriptionsCache,
  } = await import('../services/subscriptionsLocalCache.ts');
  const userId = 'test-user';
  const key = getSubscriptionsStorageKey(userId);
  const subscription: Subscription = {
    id: 'sub-1', provider: 'Max', monthlyPrice: 39.9, billingDay: 10,
    renewalAlert: true, alertDays: 7, active: true,
  };
  const legacy = [subscription];
  entries.set(key, JSON.stringify([...legacy, { id: 'invalid' }]));

  const hydration = hydrateLocalSubscriptions(userId, key);
  assert.equal(hydrateLocalSubscriptions(userId, key), hydration);
  const hydrated = await hydration;
  assert.deepEqual(hydrated, legacy);
  assert.equal(getLocalSubscriptionsCache(userId), hydrated);

  clearSubscriptionsLocalCache();
  const pending = hydrateLocalSubscriptions(userId, key);
  const latest = [{ ...subscription, active: false }];
  setLocalSubscriptionsCache(userId, latest);
  await pending;
  assert.equal(getLocalSubscriptionsCache(userId), latest);

  assert.equal(await persistSubscriptions(key, latest), true);
  assert.deepEqual(JSON.parse(entries.get(key)!), { __v: 1, data: latest });
  clearSubscriptionsLocalCache();
  assert.deepEqual(await hydrateLocalSubscriptions(userId, key), latest);
});
