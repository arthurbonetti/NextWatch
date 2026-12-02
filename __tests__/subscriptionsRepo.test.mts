import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const supabaseStub = `data:text/javascript,${encodeURIComponent(`
  export const client = {};
  export const getConfiguredSupabaseClient = () => client;
  export const classifySupabaseError = () => 'ok';
  export const withSupabaseClient = (_fallback, action) => action(client);
`)}`;
registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier === '@/services/supabase' ? supabaseStub : specifier, context);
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
