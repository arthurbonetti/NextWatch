import AsyncStorage from '@react-native-async-storage/async-storage';

import { createVersionedStorage } from '@/services/offlineStore';
import { registerSessionSignOutHandler, registerSessionUserChangeHandler } from '@/services/sessionLifecycle';
import { normalizeUserStarRating } from '@/utils/titleRating';

const CACHE_PREFIX = '@nextwatch/personal-rating:';
const personalRatingStorage = createVersionedStorage<number | null>({
  version: 1,
  parse: normalizeUserStarRating,
  fallback: null,
});
const pendingWrites = new Set<Promise<boolean>>();
let cacheVersion = 0;

export function getPersonalRatingStorageKey(userId: string | null, titleId: string): string {
  return titleId ? `${CACHE_PREFIX}${userId ?? 'guest'}:${titleId}` : '';
}

export function getPersonalRatingCacheVersion(): number {
  return cacheVersion;
}

export async function readCachedPersonalRating(storageKey: string): Promise<number | null> {
  if (!storageKey) return null;
  return personalRatingStorage.read(storageKey).catch(() => null);
}

export function writeCachedPersonalRating(
  storageKey: string,
  rating: number | null,
  version: number,
): Promise<boolean> {
  if (version !== cacheVersion) return Promise.resolve(false);
  const write = rating === null
    ? personalRatingStorage.remove(storageKey)
    : personalRatingStorage.write(storageKey, rating);
  const pending = write.finally(() => pendingWrites.delete(pending));
  pendingWrites.add(pending);
  return pending;
}

async function clearPersonalRatingCache(userId?: string): Promise<void> {
  cacheVersion++;
  await Promise.all(pendingWrites);
  const keys = await AsyncStorage.getAllKeys();
  const staleKeys = keys.filter((key) =>
    key.startsWith(CACHE_PREFIX) && (
      !userId || (!key.startsWith(`${CACHE_PREFIX}${userId}:`) && !key.startsWith(`${CACHE_PREFIX}guest:`))
    ),
  );
  if (staleKeys.length > 0) await AsyncStorage.multiRemove(staleKeys);
}

registerSessionSignOutHandler('personal-ratings', clearPersonalRatingCache);
registerSessionUserChangeHandler('personal-ratings', clearPersonalRatingCache);
