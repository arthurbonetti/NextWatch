import type { StreamingPlan, Subscription } from '@/types/subscription';
import {
  classifySupabaseError,
  getConfiguredSupabaseClient,
  type SupabaseOutcome,
  withSupabaseClient,
} from '@/services/supabase';

const TABLE_NAME = 'user_subscriptions';
const PLANS_TABLE_NAME = 'streaming_plans';
export const MAX_MONTHLY_PRICE = 10000;

type DbStreamingPlanRow = {
  id: string;
  provider: string;
  name: string;
  billing_cycle: string;
  monthly_price: number | string;
  is_default: boolean;
  is_active: boolean;
  sort_order: number;
  last_verified_at: string | null;
  updated_at: string;
};

type DbJoinedPlan = {
  id?: string;
  name?: string;
  billing_cycle?: string;
  monthly_price?: number | string;
  is_active?: boolean;
};

type DbSubscriptionRow = {
  user_id: string;
  subscription_id: string;
  provider: string;
  plan_id: string | null;
  price_mode: string;
  monthly_price: number | string;
  billing_day: number;
  billing_month: number | null;
  active: boolean;
  renewal_alert: boolean;
  alert_days: number;
  streaming_plans?: DbJoinedPlan | DbJoinedPlan[] | null;
};

export function isStreamingPlan(value: unknown): value is StreamingPlan {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<StreamingPlan>;
  return (
    typeof item.id === 'string' &&
    item.id.length > 0 &&
    item.id.length <= 64 &&
    typeof item.provider === 'string' &&
    item.provider.length > 0 &&
    item.provider.length <= 64 &&
    typeof item.name === 'string' &&
    item.name.trim().length > 0 &&
    (item.billingCycle === 'monthly' || item.billingCycle === 'annual') &&
    typeof item.monthlyPrice === 'number' &&
    Number.isFinite(item.monthlyPrice) &&
    item.monthlyPrice > 0 &&
    item.monthlyPrice <= MAX_MONTHLY_PRICE &&
    typeof item.isDefault === 'boolean' &&
    typeof item.sortOrder === 'number' &&
    Number.isFinite(item.sortOrder)
  );
}

export function isSubscription(value: unknown): value is Subscription {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<Subscription>;
  const validPlanId =
    item.planId === undefined ||
    item.planId === null ||
    (typeof item.planId === 'string' && item.planId.length > 0 && item.planId.length <= 64);
  const validPlanName =
    item.planName === undefined ||
    item.planName === null ||
    (typeof item.planName === 'string' && item.planName.length <= 80);
  const validPriceMode =
    item.priceMode === undefined ||
    item.priceMode === 'plan' ||
    item.priceMode === 'custom';
  const validBillingCycle =
    item.billingCycle === undefined ||
    item.billingCycle === 'monthly' ||
    item.billingCycle === 'annual';
  const validBillingMonth =
    item.billingMonth === undefined ||
    item.billingMonth === null ||
    (typeof item.billingMonth === 'number' &&
      Number.isInteger(item.billingMonth) &&
      item.billingMonth >= 1 &&
      item.billingMonth <= 12);

  return (
    typeof item.id === 'string' &&
    item.id.length > 0 &&
    item.id.length <= 128 &&
    typeof item.provider === 'string' &&
    item.provider.length > 0 &&
    item.provider.length <= 64 &&
    validPlanId &&
    validPlanName &&
    validPriceMode &&
    validBillingCycle &&
    validBillingMonth &&
    typeof item.monthlyPrice === 'number' &&
    Number.isFinite(item.monthlyPrice) &&
    item.monthlyPrice > 0 &&
    item.monthlyPrice <= MAX_MONTHLY_PRICE &&
    typeof item.billingDay === 'number' &&
    Number.isInteger(item.billingDay) &&
    item.billingDay >= 1 &&
    item.billingDay <= 31 &&
    typeof item.active === 'boolean' &&
    typeof item.renewalAlert === 'boolean' &&
    (item.alertDays === 1 || item.alertDays === 3 || item.alertDays === 7)
  );
}

function mapRowToStreamingPlan(row: Partial<DbStreamingPlanRow>): StreamingPlan | null {
  const price = Number(row.monthly_price);
  const mapped: StreamingPlan = {
    id: String(row.id ?? '').slice(0, 64),
    provider: String(row.provider ?? '').slice(0, 64),
    name: String(row.name ?? '').trim().slice(0, 80),
    billingCycle: row.billing_cycle === 'annual' ? 'annual' : 'monthly',
    monthlyPrice: Number.isFinite(price) ? Math.min(MAX_MONTHLY_PRICE, Math.max(0.01, Number(price.toFixed(2)))) : 0,
    isDefault: Boolean(row.is_default),
    sortOrder: Number.isFinite(Number(row.sort_order)) ? Math.trunc(Number(row.sort_order)) : 0,
    lastVerifiedAt: typeof row.last_verified_at === 'string' ? row.last_verified_at : null,
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : new Date(0).toISOString(),
  };
  return isStreamingPlan(mapped) ? mapped : null;
}

function mapRowToSubscription(row: Partial<DbSubscriptionRow>): Subscription | null {
  const planId = typeof row.plan_id === 'string' && row.plan_id.trim() ? row.plan_id.trim().slice(0, 64) : null;
  const priceMode = row.price_mode === 'plan' && planId ? 'plan' : 'custom';
  const joinedPlanRaw = Array.isArray(row.streaming_plans) ? row.streaming_plans[0] : row.streaming_plans;
  const joinedPlanPrice = joinedPlanRaw ? Number(joinedPlanRaw.monthly_price) : Number.NaN;
  const rowPrice = Number(row.monthly_price);
  const effectivePrice =
    priceMode === 'plan' && Number.isFinite(joinedPlanPrice) && joinedPlanPrice > 0
      ? joinedPlanPrice
      : rowPrice;
  const planName =
    joinedPlanRaw && typeof joinedPlanRaw.name === 'string' && joinedPlanRaw.name.trim()
      ? joinedPlanRaw.name.trim().slice(0, 80)
      : null;
  const billingCycle =
    priceMode === 'plan' && joinedPlanRaw?.billing_cycle === 'annual' ? 'annual' : 'monthly';
  const rawBillingMonth = Number(row.billing_month);
  const billingMonth =
    billingCycle === 'annual' &&
    Number.isInteger(rawBillingMonth) &&
    rawBillingMonth >= 1 &&
    rawBillingMonth <= 12
      ? rawBillingMonth
      : null;

  const mapped: Subscription = {
    id: String(row.subscription_id ?? '').slice(0, 128),
    provider: String(row.provider ?? '').slice(0, 64),
    planId,
    planName,
    priceMode,
    billingCycle,
    monthlyPrice: Math.min(MAX_MONTHLY_PRICE, Math.max(0.01, Number(effectivePrice) || 0)),
    billingDay: Math.min(31, Math.max(1, Math.trunc(Number(row.billing_day) || 1))),
    billingMonth,
    active: Boolean(row.active),
    renewalAlert: Boolean(row.renewal_alert),
    alertDays: row.alert_days === 1 || row.alert_days === 3 || row.alert_days === 7 ? row.alert_days : 3,
  };
  return isSubscription(mapped) ? mapped : null;
}

export async function fetchStreamingPlans(signal?: AbortSignal): Promise<StreamingPlan[]> {
  const client = getConfiguredSupabaseClient();
  if (!client) throw new Error('Catálogo de planos indisponível.');

  let query = client
    .from(PLANS_TABLE_NAME)
    .select('id, provider, name, billing_cycle, monthly_price, is_default, sort_order, last_verified_at, updated_at')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (signal) {
    query = query.abortSignal(signal);
  }

  const { data, error } = await query;
  if (error || !Array.isArray(data)) {
    throw new Error('Não foi possível carregar os planos dos streamings.');
  }

  return (data as Partial<DbStreamingPlanRow>[])
    .map(mapRowToStreamingPlan)
    .filter((item): item is StreamingPlan => item !== null);
}

export async function fetchSubscriptions(userId: string, signal: AbortSignal): Promise<Subscription[]> {
  const client = getConfiguredSupabaseClient();
  if (!userId || !client) throw new Error('Serviço de assinaturas indisponível.');

  const { data, error } = await client
    .from(TABLE_NAME)
    .select('*, streaming_plans(id, name, billing_cycle, monthly_price, is_active)')
    .eq('user_id', userId)
    .abortSignal(signal);

  if (error || !Array.isArray(data)) throw new Error('Não foi possível carregar suas assinaturas.');

  return (data as Partial<DbSubscriptionRow>[])
    .map(mapRowToSubscription)
    .filter((item): item is Subscription => item !== null);
}

export async function upsertSubscription(
  userId: string,
  sub: Subscription,
): Promise<SupabaseOutcome> {
  if (!userId) return 'retry';

  const planId = sub.planId ?? null;
  const priceMode = sub.priceMode ?? (planId ? 'plan' : 'custom');

  return withSupabaseClient<SupabaseOutcome>('retry', async (client) => {
    const { error, status } = await client
      .from(TABLE_NAME)
      .upsert({
        user_id: userId,
        subscription_id: sub.id,
        provider: sub.provider,
        plan_id: planId,
        price_mode: priceMode,
        monthly_price: sub.monthlyPrice,
        billing_day: sub.billingDay,
        billing_month:
          sub.billingCycle === 'annual' && typeof sub.billingMonth === 'number'
            ? sub.billingMonth
            : null,
        active: sub.active,
        renewal_alert: sub.renewalAlert,
        alert_days: sub.alertDays,
      });

    return classifySupabaseError(error ? { code: error.code, status, message: error.message } : null);
  });
}

export async function deleteSubscription(
  userId: string,
  subId: string,
): Promise<SupabaseOutcome> {
  if (!userId) return 'retry';

  return withSupabaseClient<SupabaseOutcome>('retry', async (client) => {
    const { error, status } = await client
      .from(TABLE_NAME)
      .delete()
      .eq('user_id', userId)
      .eq('subscription_id', subId);

    return classifySupabaseError(error ? { code: error.code, status, message: error.message } : null);
  });
}
