import { createVersionedStorage } from '@/services/offlineStore';
import { isSubscription } from '@/services/repositories/subscriptionsRepo';
import { registerSessionSignOutHandler, registerSessionUserChangeHandler } from '@/services/sessionLifecycle';
import type { Subscription } from '@/types/subscription';

const BASE_STORAGE_KEY = '@nextwatch/subscriptions';
const subscriptionsStorage = createVersionedStorage<Subscription[] | null>({
  version: 1,
  parse: (data) => Array.isArray(data) ? data.filter(isSubscription) : null,
  fallback: null,
});

export const persistSubscriptions = subscriptionsStorage.write;

const localSubscriptionsCache = new Map<string, Subscription[] | null>();
const localHydrationInFlight = new Map<string, Promise<Subscription[] | null>>();
const localCacheWriteSeq = new Map<string, number>();
const localCacheListeners = new Set<() => void>();
let localCacheVersion = 0;

function notifyLocalCacheListeners() {
  localCacheVersion += 1;
  for (const listener of localCacheListeners) {
    listener();
  }
}

export function getSubscriptionsStorageKey(userId: string): string {
  return `${BASE_STORAGE_KEY}:${userId}`;
}

export function subscribeLocalCache(listener: () => void) {
  localCacheListeners.add(listener);
  return () => {
    localCacheListeners.delete(listener);
  };
}

export function getLocalCacheVersion() {
  return localCacheVersion;
}

export function getLocalSubscriptionsCache(userId: string): Subscription[] | null | undefined {
  return localSubscriptionsCache.get(userId);
}

export function setLocalSubscriptionsCache(userId: string, value: Subscription[] | null) {
  localCacheWriteSeq.set(userId, (localCacheWriteSeq.get(userId) ?? 0) + 1);
  localSubscriptionsCache.set(userId, value);
  notifyLocalCacheListeners();
}

export function clearSubscriptionsLocalCache(): void {
  localSubscriptionsCache.clear();
  localHydrationInFlight.clear();
  localCacheWriteSeq.clear();
  notifyLocalCacheListeners();
}

registerSessionSignOutHandler('subscriptions', clearSubscriptionsLocalCache);
registerSessionUserChangeHandler('subscriptions', clearSubscriptionsLocalCache);

export function hydrateLocalSubscriptions(
  userId: string,
  storageKey: string,
): Promise<Subscription[] | null> {
  const existing = localSubscriptionsCache.get(userId);
  if (existing !== undefined) {
    return Promise.resolve(existing);
  }

  const inFlight = localHydrationInFlight.get(userId);
  if (inFlight) {
    return inFlight;
  }

  const writeSeqAtStart = localCacheWriteSeq.get(userId) ?? 0;
  const promise = subscriptionsStorage.read(storageKey)
    .catch(() => null)
    .then((parsed) => {
      if (
        localHydrationInFlight.get(userId) === promise &&
        (localCacheWriteSeq.get(userId) ?? 0) === writeSeqAtStart &&
        localSubscriptionsCache.get(userId) === undefined
      ) {
        setLocalSubscriptionsCache(userId, parsed);
      }
      return parsed;
    })
    .finally(() => {
      if (localHydrationInFlight.get(userId) === promise) {
        localHydrationInFlight.delete(userId);
      }
    });

  localHydrationInFlight.set(userId, promise);
  return promise;
}
