import AsyncStorage from '@react-native-async-storage/async-storage';

import { registerSessionSignOutHandler, registerSessionUserChangeHandler } from '@/services/sessionLifecycle';
import { normalizeUserStarRating } from '@/utils/titleRating';

const CACHE_PREFIX = '@nextwatch/personal-rating:';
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
  const raw = await AsyncStorage.getItem(storageKey).catch(() => null);
  if (raw === null) return null;
  try {
    return normalizeUserStarRating(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeCachedPersonalRating(
  storageKey: string,
  rating: number | null,
  version: number,
): Promise<boolean> {
  if (version !== cacheVersion) return Promise.resolve(false);
  const write = rating === null
    ? AsyncStorage.removeItem(storageKey)
    : AsyncStorage.setItem(storageKey, JSON.stringify(rating));
  const pending = write.then(() => true, () => false).finally(() => pendingWrites.delete(pending));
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
