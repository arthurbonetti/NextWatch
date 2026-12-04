import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { readPositiveIntEnv } from '../_shared/env.ts';

const QUOTA_RPC_TIMEOUT_MS = 2000;
const MAX_LOCAL_QUOTA_BUCKETS = 2000;
const DEFAULT_USER_RATE_LIMIT = 60;
const DEFAULT_GLOBAL_INGRESS_LIMIT = 600;
const DEFAULT_RATE_LIMIT_WINDOW_SECONDS = 60;
const DEFAULT_UPSTREAM_BUDGET = 120;
const DEFAULT_UPSTREAM_WINDOW_SECONDS = 60;

type QuotaDecision = {
  allowed: boolean;
  currentCount: number;
  retryAfterSeconds: number;
};

type LocalQuotaEntry = {
  windowStartMs: number;
  count: number;
};

const localRateLimits = new Map<string, LocalQuotaEntry>();

function consumeLocalQuota(bucketKey: string, limit: number, windowSeconds: number): QuotaDecision {
  const nowMs = Date.now();
  const windowMs = windowSeconds * 1000;
  const windowStartMs = Math.floor(nowMs / windowMs) * windowMs;
  const retryAfterSeconds = Math.max(1, Math.ceil((windowStartMs + windowMs - nowMs) / 1000));

  const existing = localRateLimits.get(bucketKey);
  let nextCount = 1;
  if (existing && existing.windowStartMs === windowStartMs) {
    nextCount = Math.min(existing.count + 1, limit + 1);
  }

  if (!localRateLimits.has(bucketKey) && localRateLimits.size >= MAX_LOCAL_QUOTA_BUCKETS) {
    for (const [key, entry] of localRateLimits) {
      if (entry.windowStartMs < windowStartMs || localRateLimits.size >= MAX_LOCAL_QUOTA_BUCKETS) {
        localRateLimits.delete(key);
        if (localRateLimits.size < MAX_LOCAL_QUOTA_BUCKETS) break;
      }
    }
  }

  localRateLimits.delete(bucketKey);
  localRateLimits.set(bucketKey, { windowStartMs, count: nextCount });

  return {
    allowed: nextCount <= limit,
    currentCount: Math.min(nextCount, limit),
    retryAfterSeconds,
  };
}

async function consumeSharedQuota(
  adminClient: SupabaseClient | null,
  bucketKey: string,
  limit: number,
  windowSeconds: number,
): Promise<QuotaDecision> {
  if (!adminClient) {
    return consumeLocalQuota(bucketKey, limit, windowSeconds);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), QUOTA_RPC_TIMEOUT_MS);
  try {
    const { data, error } = await adminClient
      .rpc('consume_tmdb_proxy_quota', {
        p_bucket_key: bucketKey,
        p_limit: limit,
        p_window_seconds: windowSeconds,
      })
      .abortSignal(controller.signal);

    const row = Array.isArray(data) ? data[0] : data;
    if (
      !error &&
      row &&
      typeof row.allowed === 'boolean' &&
      typeof row.current_count === 'number' &&
      typeof row.retry_after_seconds === 'number'
    ) {
      return {
        allowed: row.allowed,
        currentCount: row.current_count,
        retryAfterSeconds: Math.max(1, Math.trunc(row.retry_after_seconds)),
      };
    }
  } catch {
    // Fallback local em memória quando o RPC de cota estiver indisponível
  } finally {
    clearTimeout(timer);
  }

  return consumeLocalQuota(bucketKey, limit, windowSeconds);
}

function logQuotaExceeded(
  scope: 'user' | 'global-ingress' | 'global-upstream',
  decision: QuotaDecision,
  limit: number,
  windowSeconds: number,
): void {
  console.warn(
    `[tmdb-proxy] quota exceeded scope=${scope} count=${decision.currentCount} limit=${limit} windowSeconds=${windowSeconds} retryAfter=${decision.retryAfterSeconds}`,
  );
}

export async function checkIngressQuota(
  adminClient: SupabaseClient | null,
  userId: string,
): Promise<{ error: string; retryAfterSeconds: number } | null> {
  const windowSeconds = readPositiveIntEnv('TMDB_PROXY_WINDOW_SECONDS', DEFAULT_RATE_LIMIT_WINDOW_SECONDS);
  const userLimit = readPositiveIntEnv('TMDB_PROXY_USER_LIMIT', DEFAULT_USER_RATE_LIMIT);
  const userQuota = await consumeSharedQuota(adminClient, `user:${userId}`, userLimit, windowSeconds);
  if (!userQuota.allowed) {
    logQuotaExceeded('user', userQuota, userLimit, windowSeconds);
    return { error: 'Too many requests for user', retryAfterSeconds: userQuota.retryAfterSeconds };
  }

  const globalIngressLimit = readPositiveIntEnv(
    'TMDB_PROXY_GLOBAL_INGRESS_LIMIT',
    DEFAULT_GLOBAL_INGRESS_LIMIT,
  );
  const ingressQuota = await consumeSharedQuota(adminClient, 'global:ingress', globalIngressLimit, windowSeconds);
  if (!ingressQuota.allowed) {
    logQuotaExceeded('global-ingress', ingressQuota, globalIngressLimit, windowSeconds);
    return { error: 'Too many catalog requests', retryAfterSeconds: ingressQuota.retryAfterSeconds };
  }

  return null;
}

export async function consumeUpstreamQuota(adminClient: SupabaseClient | null): Promise<QuotaDecision> {
  const windowSeconds = readPositiveIntEnv(
    'TMDB_PROXY_UPSTREAM_WINDOW_SECONDS',
    DEFAULT_UPSTREAM_WINDOW_SECONDS,
  );
  const budget = readPositiveIntEnv('TMDB_PROXY_UPSTREAM_BUDGET', DEFAULT_UPSTREAM_BUDGET);
  const quota = await consumeSharedQuota(adminClient, 'global:upstream', budget, windowSeconds);
  if (!quota.allowed) {
    logQuotaExceeded('global-upstream', quota, budget, windowSeconds);
  }
  return quota;
}
