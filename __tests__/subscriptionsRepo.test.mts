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
const { fetchSubscriptions, upsertSubscription } = await import('../services/repositories/subscriptionsRepo.ts');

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
    user_id: 'test-user', subscription_id: 'sub-1', provider: 'Max', monthly_price: 39.9, billing_day: 10,
    renewal_alert: true, alert_days: 7, active: false,
  });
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
