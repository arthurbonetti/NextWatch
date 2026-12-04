import AsyncStorage from '@react-native-async-storage/async-storage';

import { createVersionedStorage, parseVersionedPayload } from '@/services/offlineStore';
import { sanitizeProgressObject } from '@/services/repositories/progressRepo';
import { createProgressIndexStore } from '@/utils/progressIndexStore';
import type { SeriesProgressMap } from '@/utils/watchedProgress';

export const BASE_STORAGE_KEY = '@nextwatch/series-progress';
export const PENDING_SYNC_PREFIX = '@nextwatch/series-progress-pending';
const INDEX_STORAGE_PREFIX = '@nextwatch/series-progress-index';
export const EMPTY_MAP: SeriesProgressMap = {};

export const seriesProgressStorage = createVersionedStorage<SeriesProgressMap>({
  version: 1,
  fallback: EMPTY_MAP,
  parse: sanitizeProgressObject,
});

export const progressIndexStore = createProgressIndexStore({
  storage: AsyncStorage,
  indexPrefix: INDEX_STORAGE_PREFIX,
  progressPrefix: BASE_STORAGE_KEY,
  pendingPrefix: PENDING_SYNC_PREFIX,
  parseProgress: (raw) => parseVersionedPayload(raw, 1, sanitizeProgressObject, EMPTY_MAP),
});
