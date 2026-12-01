import { parseVersionedPayload } from '@/utils/offlineStoreCore';
import type { SeriesProgressMap } from '@/utils/watchedProgress';

export type IndexedStorageAdapter = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
  getAllKeys: () => Promise<readonly string[]>;
  multiGet: (keys: readonly string[]) => Promise<readonly [string, string | null][]>;
};

export type LocalProgressIndex = {
  bootstrapped: boolean;
  titleIds: string[];
  pendingIds: string[];
};

const INDEX_VERSION = 1;
const EMPTY_INDEX: LocalProgressIndex = {
  bootstrapped: false,
  titleIds: [],
  pendingIds: [],
};

const indexQueues = new Map<string, Promise<unknown>>();

function enqueueIndexTask<T>(key: string, task: () => Promise<T>): Promise<T> {
  const prev = indexQueues.get(key) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(task);
  const tracked = next.finally(() => {
    if (indexQueues.get(key) === tracked) {
      indexQueues.delete(key);
    }
  });
  indexQueues.set(key, tracked);
  return next;
}

function sanitizeIdList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of value) {
    if (typeof entry === 'string' && entry.length > 0 && !seen.has(entry)) {
      seen.add(entry);
      result.push(entry);
    }
  }
  return result;
}

function parseIndexPayload(raw: string | null): LocalProgressIndex {
  return parseVersionedPayload<LocalProgressIndex>(
    raw,
    INDEX_VERSION,
    (data) => {
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return EMPTY_INDEX;
      }
      const record = data as Record<string, unknown>;
      if (record.bootstrapped !== true) {
        return EMPTY_INDEX;
      }
      return {
        bootstrapped: true,
        titleIds: sanitizeIdList(record.titleIds),
        pendingIds: sanitizeIdList(record.pendingIds),
      };
    },
    EMPTY_INDEX,
  );
}

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function moveToFront(ids: readonly string[], targetId: string): string[] {
  return [targetId, ...ids.filter((id) => id !== targetId)];
}

export function createProgressIndexStore(options: {
  storage: IndexedStorageAdapter;
  indexPrefix: string;
  progressPrefix: string;
  pendingPrefix: string;
  parseProgress: (raw: string | null) => SeriesProgressMap;
}) {
  const { storage, indexPrefix, progressPrefix, pendingPrefix, parseProgress } = options;

  function buildIndexKey(scope: string): string {
    return `${indexPrefix}:${scope}`;
  }

  function buildProgressKey(scope: string, titleId: string): string {
    return `${progressPrefix}:${scope}:${titleId}`;
  }

  async function writeIndexUnsafe(indexKey: string, index: LocalProgressIndex): Promise<void> {
    await storage
      .setItem(indexKey, JSON.stringify({ __v: INDEX_VERSION, data: index }))
      .catch(() => {});
  }

  async function bootstrapFromLegacyKeysUnsafe(scope: string): Promise<LocalProgressIndex> {
    const localPrefix = `${progressPrefix}:${scope}:`;
    const pendingPrefixScope = `${pendingPrefix}:${scope}:`;
    const titleIds: string[] = [];
    const pendingIds: string[] = [];

    try {
      const allKeys = await storage.getAllKeys();
      const relevantKeys = allKeys.filter(
        (key) => key.startsWith(localPrefix) || key.startsWith(pendingPrefixScope),
      );
      if (relevantKeys.length > 0) {
        const entries = await storage.multiGet(relevantKeys);
        for (const [key, raw] of entries) {
          if (key.startsWith(pendingPrefixScope)) {
            if (raw === '1') {
              const titleId = key.slice(pendingPrefixScope.length);
              if (titleId && !pendingIds.includes(titleId)) {
                pendingIds.push(titleId);
              }
            }
          } else if (key.startsWith(localPrefix)) {
            const titleId = key.slice(localPrefix.length);
            if (!titleId) continue;
            const parsed = parseProgress(raw);
            if (Object.keys(parsed).length > 0 && !titleIds.includes(titleId)) {
              titleIds.push(titleId);
            }
          }
        }
      }
    } catch {
      return { bootstrapped: false, titleIds: [], pendingIds: [] };
    }

    const bootstrappedIndex: LocalProgressIndex = {
      bootstrapped: true,
      titleIds,
      pendingIds,
    };
    await writeIndexUnsafe(buildIndexKey(scope), bootstrappedIndex);
    return bootstrappedIndex;
  }

  async function ensureIndexUnsafe(scope: string): Promise<LocalProgressIndex> {
    const indexKey = buildIndexKey(scope);
    const raw = await storage.getItem(indexKey).catch(() => null);
    const parsed = parseIndexPayload(raw);
    if (parsed.bootstrapped) {
      return parsed;
    }
    return bootstrapFromLegacyKeysUnsafe(scope);
  }

  async function readIndex(scope: string): Promise<LocalProgressIndex> {
    const indexKey = buildIndexKey(scope);
    return enqueueIndexTask(indexKey, () => ensureIndexUnsafe(scope));
  }

  async function recordTitleState(
    scope: string,
    titleId: string,
    state: { hasProgress: boolean; isPending?: boolean },
  ): Promise<LocalProgressIndex> {
    const indexKey = buildIndexKey(scope);
    return enqueueIndexTask(indexKey, async () => {
      const current = await ensureIndexUnsafe(scope);
      const nextTitleIds = state.hasProgress
        ? moveToFront(current.titleIds, titleId)
        : current.titleIds.filter((id) => id !== titleId);

      let nextPendingIds = current.pendingIds;
      if (state.isPending !== undefined) {
        nextPendingIds = state.isPending
          ? moveToFront(current.pendingIds, titleId)
          : current.pendingIds.filter((id) => id !== titleId);
      }

      const nextIndex: LocalProgressIndex = {
        bootstrapped: true,
        titleIds: nextTitleIds,
        pendingIds: nextPendingIds,
      };
      await writeIndexUnsafe(indexKey, nextIndex);
      return nextIndex;
    });
  }

  async function setPendingState(
    scope: string,
    titleId: string,
    isPending: boolean,
  ): Promise<LocalProgressIndex> {
    const indexKey = buildIndexKey(scope);
    return enqueueIndexTask(indexKey, async () => {
      const current = await ensureIndexUnsafe(scope);
      const nextPendingIds = isPending
        ? moveToFront(current.pendingIds, titleId)
        : current.pendingIds.filter((id) => id !== titleId);

      if (arraysEqual(current.pendingIds, nextPendingIds) && current.bootstrapped) {
        return current;
      }

      const nextIndex: LocalProgressIndex = {
        bootstrapped: true,
        titleIds: current.titleIds,
        pendingIds: nextPendingIds,
      };
      await writeIndexUnsafe(indexKey, nextIndex);
      return nextIndex;
    });
  }

  async function hasPending(scope: string): Promise<boolean> {
    const index = await readIndex(scope);
    return index.pendingIds.length > 0;
  }

  async function readIndexedProgressMaps(scope: string): Promise<{
    localById: Record<string, SeriesProgressMap>;
    pendingIds: Set<string>;
    titleIds: string[];
  }> {
    const index = await readIndex(scope);
    const pendingIds = new Set(index.pendingIds);
    const idsToLoad = sanitizeIdList([...index.titleIds, ...index.pendingIds]);
    const localById: Record<string, SeriesProgressMap> = {};

    if (idsToLoad.length > 0) {
      const keys = idsToLoad.map((titleId) => buildProgressKey(scope, titleId));
      try {
        const entries = await storage.multiGet(keys);
        const keyPrefix = `${progressPrefix}:${scope}:`;
        for (const [key, raw] of entries) {
          if (!key.startsWith(keyPrefix)) continue;
          const titleId = key.slice(keyPrefix.length);
          if (!titleId) continue;
          localById[titleId] = parseProgress(raw);
        }
      } catch {
        // ignora falha de leitura local
      }
    }

    return {
      localById,
      pendingIds,
      titleIds: index.titleIds,
    };
  }

  async function reconcileRemoteIds(
    scope: string,
    remoteTitleIds: readonly string[],
    reconcileOptions: { complete: boolean },
  ): Promise<LocalProgressIndex> {
    const indexKey = buildIndexKey(scope);
    return enqueueIndexTask(indexKey, async () => {
      const current = await ensureIndexUnsafe(scope);
      const localSet = new Set(current.titleIds);
      const seen = new Set<string>();
      const nextTitleIds: string[] = [];

      for (const id of current.pendingIds) {
        seen.add(id);
        if (localSet.has(id)) {
          nextTitleIds.push(id);
        }
      }

      for (const id of remoteTitleIds) {
        if (!id || seen.has(id)) continue;
        seen.add(id);
        nextTitleIds.push(id);
      }

      if (!reconcileOptions.complete) {
        for (const id of current.titleIds) {
          if (!id || seen.has(id)) continue;
          seen.add(id);
          nextTitleIds.push(id);
        }
      }

      const nextIndex: LocalProgressIndex = {
        bootstrapped: true,
        titleIds: nextTitleIds,
        pendingIds: current.pendingIds,
      };

      if (!current.bootstrapped || !arraysEqual(current.titleIds, nextTitleIds)) {
        await writeIndexUnsafe(indexKey, nextIndex);
      }

      return nextIndex;
    });
  }

  return {
    readIndex,
    recordTitleState,
    setPendingState,
    hasPending,
    readIndexedProgressMaps,
    reconcileRemoteIds,
  };
}
