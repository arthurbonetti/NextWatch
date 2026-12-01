import type { TitleRatingSummary } from './titleRating.ts';

export type VisibleIndexRange = {
  start: number;
  end: number;
};

export type WindowSliceOptions = {
  initialCount?: number;
  lookaheadBefore?: number;
  lookaheadAfter?: number;
};

export type RatingSummaryBatchCoordinatorDeps = {
  isFreshOrInFlightExternally: (id: string) => boolean;
  writeSummary: (id: string, summary: TitleRatingSummary) => void;
  fetchBatch: (
    ids: readonly string[],
    signal: AbortSignal,
  ) => Promise<Record<string, TitleRatingSummary> | null>;
  onBatchStart?: () => void;
  onBatchEnd?: (activeCount: number) => void;
  onBatchWriteStart?: () => void;
  onBatchWriteEnd?: (appliedCount: number) => void;
};

type ActiveBatch = {
  ids: Set<string>;
  controller: AbortController;
};

/** Filtra IDs válidos de títulos e remove duplicatas preservando a ordem da janela. */
export function normalizeRatingTitleIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const id of ids) {
    if (id.length > 0 && id.length <= 128 && !seen.has(id)) {
      seen.add(id);
      normalized.push(id);
    }
  }
  return normalized;
}

/** Extrai o menor e o maior índice numérico válido entre os itens visíveis. */
export function extractVisibleIndexRange(
  viewableItems: readonly { index: number | null }[],
): VisibleIndexRange | null {
  let start = Number.POSITIVE_INFINITY;
  let end = -1;

  for (const entry of viewableItems) {
    if (typeof entry.index === 'number' && entry.index >= 0) {
      if (entry.index < start) start = entry.index;
      if (entry.index > end) end = entry.index;
    }
  }

  return end >= 0 && Number.isFinite(start) ? { start, end } : null;
}

/** Recorta a fatia de itens visíveis somada a uma janela de antecipação antes e depois. */
export function computeWindowedSlice<T>(
  items: readonly T[],
  visibleRange: VisibleIndexRange | null,
  options?: WindowSliceOptions,
): T[] {
  if (items.length === 0) return [];

  const initialCount = options?.initialCount ?? 12;
  const lookaheadBefore = options?.lookaheadBefore ?? 2;
  const lookaheadAfter = options?.lookaheadAfter ?? 8;

  if (visibleRange === null || visibleRange.start >= items.length) {
    return items.slice(0, initialCount + lookaheadAfter);
  }

  const start = Math.max(0, visibleRange.start - lookaheadBefore);
  const end = Math.min(items.length, visibleRange.end + 1 + lookaheadAfter);
  return items.slice(start, end);
}

/**
 * Coordena consultas de médias por janela visível, deduplicando IDs em voo
 * e cancelando lotes obsoletos que perderam interseção com a janela atual.
 */
export function createRatingSummaryBatchCoordinator(deps: RatingSummaryBatchCoordinatorDeps) {
  const activeBatches = new Set<ActiveBatch>();

  const hasOverlap = (batchIds: ReadonlySet<string>, windowSet: ReadonlySet<string>): boolean => {
    for (const id of batchIds) {
      if (windowSet.has(id)) return true;
    }
    return false;
  };

  const isInRemainingActiveBatch = (id: string): boolean => {
    for (const batch of activeBatches) {
      if (batch.ids.has(id)) return true;
    }
    return false;
  };

  const requestWindow = async (windowIds: readonly string[]): Promise<void> => {
    const normalized = normalizeRatingTitleIds(windowIds);
    const windowSet = new Set(normalized);

    for (const batch of Array.from(activeBatches)) {
      if (!hasOverlap(batch.ids, windowSet)) {
        batch.controller.abort();
        activeBatches.delete(batch);
      }
    }

    const missingIds = normalized.filter(
      (id) => !deps.isFreshOrInFlightExternally(id) && !isInRemainingActiveBatch(id),
    );
    if (missingIds.length === 0) return;

    const controller = new AbortController();
    const entry: ActiveBatch = {
      ids: new Set(missingIds),
      controller,
    };
    activeBatches.add(entry);
    deps.onBatchStart?.();

    try {
      const batch = await deps.fetchBatch(missingIds, controller.signal);
      if (controller.signal.aborted || !batch) return;

      let appliedCount = 0;
      deps.onBatchWriteStart?.();
      try {
        for (const [id, summary] of Object.entries(batch)) {
          deps.writeSummary(id, summary);
          appliedCount += 1;
        }
      } finally {
        deps.onBatchWriteEnd?.(appliedCount);
      }
    } finally {
      activeBatches.delete(entry);
      deps.onBatchEnd?.(activeBatches.size);
    }
  };

  const abortAll = (): void => {
    for (const batch of activeBatches) {
      batch.controller.abort();
    }
    activeBatches.clear();
    deps.onBatchEnd?.(0);
  };

  const getActiveCount = (): number => activeBatches.size;

  return {
    requestWindow,
    abortAll,
    getActiveCount,
  };
}
