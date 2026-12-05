import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useContentRating } from '@/hooks/useContentRating';
import { queryKeys } from '@/services/queryKeys';
import { fetchCatalogTitlesByIds } from '@/services/repositories/catalogRepo';
import type { MediaTitle } from '@/types/media';

export function useVisibleCatalogTitles(ids: readonly string[], enabled = true) {
  const { effectiveRating, ratingScope } = useContentRating();
  const unrestricted = effectiveRating === 18;
  const sortedIds = useMemo(() => [...new Set(ids)].sort(), [ids]);
  const { data } = useQuery<Record<string, MediaTitle>>({
    queryKey: queryKeys.visibleCatalogTitles(sortedIds, ratingScope),
    enabled: Boolean(enabled && ratingScope && !unrestricted && sortedIds.length),
    queryFn: ({ signal }) => fetchCatalogTitlesByIds(sortedIds, signal),
  });

  const visibleById = useMemo(() => data ? new Map(Object.entries(data)) : undefined, [data]);
  return { unrestricted, visibleById };
}
