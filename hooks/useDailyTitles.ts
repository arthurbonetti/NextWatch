import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/contexts/AuthContext';
import { useContentRating } from '@/hooks/useContentRating';
import { queryKeys } from '@/services/queryKeys';
import { fetchDailyCatalogTitles } from '@/services/repositories/catalogRepo';
import { hasCatalogBackend } from '@/services/tmdb/client';
import type { MediaTitle } from '@/types/media';
import { getLocalDayNumber, selectDailyTitles } from '@/utils/dailyTitles';

import { EMPTY_TITLES } from './catalog/emptyValues';

export function useDailyTitles(activeServices: ReadonlySet<string>, fallbackTitles: readonly MediaTitle[]) {
  const { token } = useAuth();
  const { ratingScope } = useContentRating();
  const [day, setDay] = useState(() => getLocalDayNumber(new Date()));
  const providers = useMemo(() => [...activeServices].sort(), [activeServices]);
  const enabled = Boolean(token && ratingScope && hasCatalogBackend() && providers.length);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const updateDay = () => {
      clearTimeout(timer);
      const now = new Date();
      setDay(getLocalDayNumber(now));
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(updateDay, midnight.getTime() - now.getTime() + 100);
    };
    updateDay();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') updateDay();
    });
    return () => {
      subscription.remove();
      clearTimeout(timer);
    };
  }, []);

  const { data, isError, isPaused } = useQuery({
    queryKey: queryKeys.dailyCatalogTitles(providers, day, ratingScope),
    enabled,
    staleTime: 1000 * 60 * 15,
    queryFn: ({ signal }) => fetchDailyCatalogTitles(providers, day, signal),
  });
  const fallback = useMemo(() => selectDailyTitles(
    fallbackTitles.filter((title) => Number(title.imdbRating.replace(',', '.')) >= 7),
    day,
  ), [fallbackTitles, day]);

  if (!enabled) return fallback;
  return data ?? (isError || isPaused ? fallback : EMPTY_TITLES);
}
