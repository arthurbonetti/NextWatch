import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  View,
  type ViewToken,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';

import { AppIcon } from '@/components/atoms/AppIcon';
import { AppText } from '@/components/atoms/AppText';
import { FadeInBlock } from '@/components/atoms/FadeInBlock';
import { TitleArtwork } from '@/components/atoms/TitleArtwork';
import { AnimatedModalShell } from '@/components/organisms/AnimatedModalShell';
import { DrawRoulettePhase } from '@/components/organisms/DrawModal/DrawRoulettePhase';
import { EmptyStateCard } from '@/components/organisms/EmptyStateCard';
import { MediaTitleCard } from '@/components/organisms/MediaTitleCard';
import { PersonalRatingModal } from '@/components/organisms/PersonalRatingModal';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { WatchedTitleCard } from '@/components/organisms/WatchedTitleCard';
import { formatAverageRating } from '@/constants/catalog';
import { Theme, withAlpha } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useVisibleCatalogTitles } from '@/hooks/catalog/useVisibleCatalogTitles';
import { useCatalog, useTitlesByIds, useTitlesDurations } from '@/hooks/useCatalog';
import { DrawHistoryEntry, useDrawHistory } from '@/hooks/useDrawHistory';
import { useMyList } from '@/hooks/useMyList';
import { usePersonalRating } from '@/hooks/usePersonalRating';
import {
  useReconcileLegacyRouletteWatched,
  useWatchedProgressIds,
} from '@/hooks/useSeriesProgress';
import { useTabBarClearance } from '@/hooks/useTabBarClearance';
import { useTabRepress } from '@/hooks/useTabRepress';
import { useTitleRatingSummaries } from '@/hooks/useTitleRatingSummary';
import {
  getPersonalRatingStorageKey,
  readCachedPersonalRating,
} from '@/services/personalRatingCache';
import { queryKeys } from '@/services/queryKeys';
import type { TvProgressMetadata } from '@/services/tmdb/mappers';
import type { MediaKindFilter, MediaTitle } from '@/types/media';
import { triggerSelectionHaptic } from '@/utils/haptics';
import {
  computeWindowedSlice,
  extractVisibleIndexRange,
  type VisibleIndexRange,
} from '@/utils/ratingSummaryWindow';
import { selectionKeyboardProps } from '@/utils/selectionKeyboard';
import { TMDB_CARD_POSTER_SIZE } from '@/utils/tmdbImage';
import {
  isWatchedEntrySerial,
  pickRandomSavedTitle,
  summarizeWatchedProgress,
} from '@/utils/watchedProgress';

type ListsTab = 'fila' | 'assistidos';
type ProgressFilter = 'Todos' | 'andamento' | 'concluidos';

type ProgressListRow =
  | {
      type: 'header';
      key: string;
      label: string;
      count: number;
      tone: 'progress' | 'completed';
      isFirst: boolean;
    }
  | {
      type: 'item';
      key: string;
      id: string;
      itemIndex: number;
    };

type SavedDrawSession = {
  winner: MediaTitle;
  candidates: MediaTitle[];
  eligibleCount: number;
  spinKey: number;
  phase: 'sorteando' | 'resultado';
};

const SAVED_KIND_OPTIONS: readonly { id: MediaKindFilter; label: string }[] = [
  { id: 'Todos', label: 'Todos' },
  { id: 'Filme', label: 'Filmes' },
  { id: 'Série', label: 'Séries' },
  { id: 'Anime', label: 'Animes' },
];

const PROGRESS_STATUS_OPTIONS: readonly { id: ProgressFilter; label: string }[] = [
  { id: 'Todos', label: 'Todos' },
  { id: 'andamento', label: 'Em andamento' },
  { id: 'concluidos', label: 'Concluídos' },
];

const EMPTY_SAVED_TITLES: MediaTitle[] = [];
const EMPTY_WATCHED_IDS: string[] = [];
const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 15 };
const WINDOW_SLICE_OPTIONS = {
  initialCount: 10,
  lookaheadBefore: 2,
  lookaheadAfter: 6,
} as const;

export default function MyListScreen() {
  const { colors, isDark } = useTheme();
  const styles = useThemedStyles(createStyles);
  const reducedMotion = useReducedMotion();
  const paddingBottom = useTabBarClearance();
  const queryClient = useQueryClient();
  const { user, token } = useAuth();
  const userId = user?.id ?? null;
  const { findTitle } = useCatalog();
  const {
    savedTitles: allSavedTitles,
    storageReady,
    findSavedTitle,
    toggleSavedTitle,
    removeFromMyList,
    refreshMyList,
  } = useMyList();
  const { history, storageReady: historyReady, refreshDrawHistory } = useDrawHistory();
  const { progressTitleIds, progressByTitleId, progressReady, refreshProgressIds } =
    useWatchedProgressIds(userId, token);
  useReconcileLegacyRouletteWatched(
    userId,
    token,
    history,
    progressTitleIds,
    Boolean(historyReady && progressReady),
  );

  const [activeTab, setActiveTab] = useState<ListsTab>('fila');
  const [savedKindFilter, setSavedKindFilter] = useState<MediaKindFilter>('Todos');
  const [progressFilter, setProgressFilter] = useState<ProgressFilter>('Todos');
  const [visitedTabs, setVisitedTabs] = useState<Record<ListsTab, boolean>>({
    fila: true,
    assistidos: false,
  });
  const [scrolled, setScrolled] = useState(false);
  const [filaVisibleRange, setFilaVisibleRange] = useState<VisibleIndexRange | null>(null);
  const [watchedVisibleRange, setWatchedVisibleRange] = useState<VisibleIndexRange | null>(null);
  const [cacheRevision, setCacheRevision] = useState(0);
  const [localPersonalRatings, setLocalPersonalRatings] = useState<{
    userId: string | null;
    map: Record<string, number | null>;
  }>({ userId: null, map: {} });
  const [savedDrawSession, setSavedDrawSession] = useState<SavedDrawSession | null>(null);
  const [ratingTarget, setRatingTarget] = useState<{ id: string; titleName: string } | null>(null);
  const [undoToastTitle, setUndoToastTitle] = useState<MediaTitle | null>(null);

  const filaListRef = useRef<FlatList<MediaTitle>>(null);
  const watchedListRef = useRef<FlatList<ProgressListRow>>(null);
  const scrollOffsetByTabRef = useRef<Record<ListsTab, number>>({ fila: 0, assistidos: 0 });
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextSpinKeyRef = useRef(0);

  const modalPersonalRating = usePersonalRating(userId, ratingTarget?.id ?? '');

  useEffect(() => {
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated') return;
      const key = event.query.queryKey;
      if (
        (key[0] === 'titleSeriesMetadata' ||
          key[0] === 'personalRating' ||
          key[0] === 'titleById') &&
        (event.action.type === 'success' || event.action.type === 'setState')
      ) {
        setCacheRevision((v) => v + 1);
      }
    });
  }, [queryClient]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const refreshLists = useCallback((minIntervalMs?: number) => {
    void refreshMyList({ minIntervalMs });
    void refreshProgressIds({ minIntervalMs });
    void refreshDrawHistory({ minIntervalMs });
  }, [refreshDrawHistory, refreshMyList, refreshProgressIds]);

  useFocusEffect(
    useCallback(() => {
      refreshLists(3000);
    }, [refreshLists]),
  );

  useTabRepress(() => {
    const activeList = activeTab === 'fila' ? filaListRef : watchedListRef;
    activeList.current?.scrollToOffset({ offset: 0, animated: true });
    refreshLists();
  });

  const drawWatchedById = useMemo(() => {
    const map = new Map<string, DrawHistoryEntry>();
    for (const entry of history) {
      if (entry.acao === 'assistiu' && !map.has(entry.tmdbId)) {
        map.set(entry.tmdbId, entry);
      }
    }
    return map;
  }, [history]);

  const listIds = useMemo(
    () => [...allSavedTitles.map((item) => item.id), ...progressTitleIds],
    [allSavedTitles, progressTitleIds],
  );
  const { unrestricted, visibleById } = useVisibleCatalogTitles(listIds);
  const savedTitles = useMemo(() => {
    const base = unrestricted
      ? allSavedTitles
      : allSavedTitles.filter((item) => visibleById?.has(item.id));
    return base.map((item) => {
      if (item.services?.length || item.service) return item;
      const catalogMatch = visibleById?.get(item.id) ?? findTitle(item.id);
      if (!catalogMatch?.services?.length && !catalogMatch?.service) return item;
      return {
        ...item,
        providerRegion: catalogMatch.providerRegion ?? item.providerRegion,
        service: catalogMatch.service ?? item.service,
        services: catalogMatch.services ?? item.services,
      };
    });
  }, [allSavedTitles, findTitle, unrestricted, visibleById]);
  const savedCounts = useMemo(() => {
    const counts: Record<MediaKindFilter, number> = {
      Todos: savedTitles.length,
      Filme: 0,
      Série: 0,
      Anime: 0,
    };
    for (const item of savedTitles) {
      counts[item.kind] += 1;
    }
    return counts;
  }, [savedTitles]);
  const filteredSavedTitles = useMemo(
    () =>
      savedKindFilter === 'Todos'
        ? savedTitles
        : savedTitles.filter((item) => item.kind === savedKindFilter),
    [savedKindFilter, savedTitles],
  );

  const watchedIds = useMemo(
    () => unrestricted ? progressTitleIds : progressTitleIds.filter((id) => visibleById?.has(id)),
    [progressTitleIds, unrestricted, visibleById],
  );

  const { inProgressIds, completedIds } = useMemo(() => {
    void cacheRevision;
    const inProgress: string[] = [];
    const completed: string[] = [];

    for (const id of watchedIds) {
      const resolved =
        visibleById?.get(id) ??
        findSavedTitle(id) ??
        queryClient.getQueryData<MediaTitle>(queryKeys.titleById(id)) ??
        queryClient.getQueryData<MediaTitle>(queryKeys.relatedTitle(id));
      const drawEntry = drawWatchedById.get(id);
      const progressMap = progressByTitleId[id];
      const isSerial = isWatchedEntrySerial({ id, title: resolved, drawEntry, progressMap });
      const seriesMeta = isSerial
        ? queryClient.getQueryData<TvProgressMetadata>(
            queryKeys.titleSeriesMetadata(resolved?.id ?? id),
          )
        : null;
      const summary = summarizeWatchedProgress({
        isSerial,
        progressMap,
        totalEpisodes: seriesMeta?.totalEpisodes ?? null,
        isOngoing: seriesMeta?.isOngoing ?? null,
      });

      if (summary.completed) {
        completed.push(id);
      } else {
        inProgress.push(id);
      }
    }

    return { inProgressIds: inProgress, completedIds: completed };
  }, [
    cacheRevision,
    drawWatchedById,
    findSavedTitle,
    progressByTitleId,
    queryClient,
    visibleById,
    watchedIds,
  ]);

  // Lê notas pessoais apenas do cache local (AsyncStorage) para itens concluídos sem gerar chamadas extras de rede.
  useEffect(() => {
    if (activeTab !== 'assistidos' || completedIds.length === 0) return;

    const currentMap = localPersonalRatings.userId === userId ? localPersonalRatings.map : {};
    const missingIds = completedIds.filter(
      (id) =>
        queryClient.getQueryData<number | null>(queryKeys.personalRating(userId, id)) === undefined &&
        !Object.hasOwn(currentMap, id),
    );
    if (missingIds.length === 0) return;

    let cancelled = false;
    void Promise.all(
      missingIds.map(async (id) => {
        const rating = await readCachedPersonalRating(getPersonalRatingStorageKey(userId, id));
        return [id, rating] as const;
      }),
    ).then((entries) => {
      if (cancelled) return;
      setLocalPersonalRatings((prev) => {
        const base = prev.userId === userId ? prev.map : {};
        const nextMap = { ...base };
        for (const [id, rating] of entries) {
          nextMap[id] = rating;
        }
        return { userId, map: nextMap };
      });
    });

    return () => {
      cancelled = true;
    };
  }, [activeTab, completedIds, localPersonalRatings.map, localPersonalRatings.userId, queryClient, userId]);

  const resolvePersonalRating = useCallback(
    (id: string): number | null => {
      void cacheRevision;
      const fromQuery = queryClient.getQueryData<number | null>(
        queryKeys.personalRating(userId, id),
      );
      if (fromQuery !== undefined) return fromQuery;
      if (localPersonalRatings.userId === userId) {
        return localPersonalRatings.map[id] ?? null;
      }
      return null;
    },
    [cacheRevision, localPersonalRatings.map, localPersonalRatings.userId, queryClient, userId],
  );

  const { progressRows, displayedWatchedIds } = useMemo(() => {
    const rows: ProgressListRow[] = [];
    const orderedIds: string[] = [];

    const pushItem = (id: string) => {
      const itemIndex = orderedIds.length;
      orderedIds.push(id);
      rows.push({ type: 'item', key: `item:${id}`, id, itemIndex });
    };

    if (progressFilter === 'Todos') {
      if (inProgressIds.length > 0) {
        rows.push({
          type: 'header',
          key: 'header:progress',
          label: 'Em andamento',
          count: inProgressIds.length,
          tone: 'progress',
          isFirst: true,
        });
        inProgressIds.forEach(pushItem);
      }
      if (completedIds.length > 0) {
        rows.push({
          type: 'header',
          key: 'header:completed',
          label: 'Concluídos',
          count: completedIds.length,
          tone: 'completed',
          isFirst: inProgressIds.length === 0,
        });
        completedIds.forEach(pushItem);
      }
    } else if (progressFilter === 'andamento') {
      inProgressIds.forEach(pushItem);
    } else {
      completedIds.forEach(pushItem);
    }

    return { progressRows: rows, displayedWatchedIds: orderedIds };
  }, [completedIds, inProgressIds, progressFilter]);

  const windowedSavedTitles = useMemo(
    () =>
      activeTab === 'fila'
        ? computeWindowedSlice(filteredSavedTitles, filaVisibleRange, WINDOW_SLICE_OPTIONS)
        : EMPTY_SAVED_TITLES,
    [activeTab, filaVisibleRange, filteredSavedTitles],
  );

  const windowedWatchedIds = useMemo(
    () =>
      activeTab === 'assistidos'
        ? computeWindowedSlice(displayedWatchedIds, watchedVisibleRange, WINDOW_SLICE_OPTIONS)
        : EMPTY_WATCHED_IDS,
    [activeTab, displayedWatchedIds, watchedVisibleRange],
  );

  const activeRatingIds = useMemo(
    () =>
      activeTab === 'fila'
        ? windowedSavedTitles.map((item) => item.id)
        : windowedWatchedIds,
    [activeTab, windowedSavedTitles, windowedWatchedIds],
  );

  const { getDuration } = useTitlesDurations(windowedSavedTitles);
  const { getSummary } = useTitleRatingSummaries(activeRatingIds);

  const { resolveTitle: resolveWatchedTitle } = useTitlesByIds(windowedWatchedIds, {
    enabled: unrestricted && activeTab === 'assistidos',
    resolveKnown: findSavedTitle,
  });

  const openTitleById = useCallback((id: string) => {
    router.push({ pathname: '/title/[id]', params: { id } });
  }, []);

  const handleFilaScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetY = event.nativeEvent.contentOffset.y;
    scrollOffsetByTabRef.current.fila = offsetY;
    if (activeTab === 'fila') setScrolled(offsetY > 6);
  }, [activeTab]);

  const handleWatchedScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetY = event.nativeEvent.contentOffset.y;
    scrollOffsetByTabRef.current.assistidos = offsetY;
    if (activeTab === 'assistidos') setScrolled(offsetY > 6);
  }, [activeTab]);

  const handleFilaViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<MediaTitle>[] }) => {
      const nextRange = extractVisibleIndexRange(viewableItems);
      setFilaVisibleRange((prev) =>
        prev?.start === nextRange?.start && prev?.end === nextRange?.end ? prev : nextRange,
      );
    },
    [],
  );

  const handleWatchedViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<ProgressListRow>[] }) => {
      const itemTokens = viewableItems
        .filter((entry) => entry.item?.type === 'item')
        .map((entry) => ({
          index: entry.item.type === 'item' ? entry.item.itemIndex : null,
        }));
      const nextRange = extractVisibleIndexRange(itemTokens);
      setWatchedVisibleRange((prev) =>
        prev?.start === nextRange?.start && prev?.end === nextRange?.end ? prev : nextRange,
      );
    },
    [],
  );

  const handleSelectTab = useCallback(
    (tab: ListsTab) => {
      if (tab === activeTab) return;
      triggerSelectionHaptic();
      setVisitedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
      setActiveTab(tab);
      setScrolled(scrollOffsetByTabRef.current[tab] > 6);
    },
    [activeTab],
  );

  const keyExtractorTitle = useCallback((item: MediaTitle) => item.id, []);
  const keyExtractorProgressRow = useCallback((row: ProgressListRow) => row.key, []);

  const handleOpenFilaTitle = useCallback(
    (title: MediaTitle) => openTitleById(title.id),
    [openTitleById],
  );

  const showUndoToast = useCallback((removed: MediaTitle) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setUndoToastTitle(removed);
    toastTimerRef.current = setTimeout(() => {
      setUndoToastTitle(null);
      toastTimerRef.current = null;
    }, 4000);
  }, []);

  const handleConfirmRemoveSaved = useCallback(
    (title: MediaTitle) => {
      triggerSelectionHaptic();
      void removeFromMyList(title.id);
      showUndoToast(title);
    },
    [removeFromMyList, showUndoToast],
  );

  const handleUndoRemoveSaved = useCallback(() => {
    if (!undoToastTitle) return;
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    const toRestore = undoToastTitle;
    setUndoToastTitle(null);
    void toggleSavedTitle(toRestore);
  }, [toggleSavedTitle, undoToastTitle]);

  const savedDrawPool = filteredSavedTitles.length > 0 ? filteredSavedTitles : savedTitles;
  const handleDrawFromSaved = useCallback(() => {
    triggerSelectionHaptic();
    const picked = pickRandomSavedTitle(savedDrawPool, savedDrawSession?.winner.id);
    if (!picked) return;
    nextSpinKeyRef.current += 1;
    setSavedDrawSession({
      winner: picked,
      candidates: savedDrawPool,
      eligibleCount: savedDrawPool.length,
      spinKey: nextSpinKeyRef.current,
      phase: reducedMotion ? 'resultado' : 'sorteando',
    });
  }, [reducedMotion, savedDrawPool, savedDrawSession?.winner.id]);

  const handleSavedRouletteDone = useCallback((completedSpinKey: number) => {
    setSavedDrawSession((prev) =>
      prev && prev.spinKey === completedSpinKey ? { ...prev, phase: 'resultado' } : prev,
    );
  }, []);

  const handleCloseSavedDraw = useCallback(() => {
    setSavedDrawSession(null);
  }, []);

  const handleSavedDrawRequestClose = useCallback(() => {
    if (savedDrawSession?.phase === 'sorteando') {
      handleSavedRouletteDone(savedDrawSession.spinKey);
      return;
    }
    setSavedDrawSession(null);
  }, [handleSavedRouletteDone, savedDrawSession]);

  const handleRateWatchedTitle = useCallback((id: string, titleName: string) => {
    triggerSelectionHaptic();
    setRatingTarget({ id, titleName });
  }, []);

  const renderFilaItem = useCallback(
    ({ item, index }: { item: MediaTitle; index: number }) => (
      <FadeInBlock delay={Math.min(index + 1, 7) * 30}>
        <MediaTitleCard
          title={item}
          duration={getDuration(item)}
          userRatingSummary={getSummary(item.id)}
          onOpen={handleOpenFilaTitle}
          actionIcon="bookmark"
          actionLabel={`Remover ${item.title} de Salvos`}
          onAction={handleConfirmRemoveSaved}
          actionButtonStyle={styles.savedBadgeButton}
          actionIconColor={colors.savedActiveIcon}
        />
      </FadeInBlock>
    ),
    [
      colors.savedActiveIcon,
      getDuration,
      getSummary,
      handleConfirmRemoveSaved,
      handleOpenFilaTitle,
      styles.savedBadgeButton,
    ],
  );

  const renderProgressRow = useCallback(
    ({ item: row, index }: { item: ProgressListRow; index: number }) => {
      if (row.type === 'header') {
        return (
          <View style={[styles.sectionHeader, !row.isFirst && styles.sectionHeaderSpacing]}>
            <View
              style={[
                styles.sectionDot,
                {
                  backgroundColor:
                    row.tone === 'progress' ? colors.accentPrimary : colors.badgeSuccessText,
                },
              ]}
            />
            <AppText tipo="legenda" peso="forte" style={styles.sectionTitle}>
              {row.label}
            </AppText>
            <View style={styles.sectionDivider} />
            <View style={styles.sectionCountPill}>
              <AppText tipo="legenda" peso="forte" tabular style={styles.sectionCountText}>
                {row.count}
              </AppText>
            </View>
          </View>
        );
      }

      const resolved = visibleById?.get(row.id) ?? resolveWatchedTitle(row.id);
      return (
        <FadeInBlock delay={Math.min(index + 1, 7) * 25}>
          <WatchedTitleCard
            id={row.id}
            title={resolved}
            drawEntry={drawWatchedById.get(row.id)}
            progressMap={progressByTitleId[row.id]}
            userRatingSummary={getSummary(row.id)}
            personalRating={resolvePersonalRating(row.id)}
            onOpen={openTitleById}
            onRate={handleRateWatchedTitle}
          />
        </FadeInBlock>
      );
    },
    [
      colors.accentPrimary,
      colors.badgeSuccessText,
      drawWatchedById,
      getSummary,
      handleRateWatchedTitle,
      openTitleById,
      progressByTitleId,
      resolvePersonalRating,
      resolveWatchedTitle,
      styles.sectionCountPill,
      styles.sectionCountText,
      styles.sectionDivider,
      styles.sectionDot,
      styles.sectionHeader,
      styles.sectionHeaderSpacing,
      styles.sectionTitle,
      visibleById,
    ],
  );

  const drawShortcutNode =
    activeTab === 'fila' && savedTitles.length > 0 ? (
      <Pressable
        onPress={handleDrawFromSaved}
        hitSlop={4}
        style={({ pressed }) => [
          styles.drawSavedButton,
          {
            backgroundColor: colors.badgeAccentBg,
            borderColor: colors.badgeAccentBorder,
          },
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel="Sortear um título dos salvos">
        <MaterialIcons name="casino" size={15} color={colors.badgeAccentText} />
        <AppText tipo="legenda" peso="forte" style={styles.drawSavedText}>
          Sortear dos salvos
        </AppText>
      </Pressable>
    ) : undefined;

  const filterBarNode =
    activeTab === 'fila' ? (
      <ScrollView
        horizontal
        accessibilityRole="radiogroup"
        accessibilityLabel="Filtrar salvos por tipo"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterChipsRow}>
        {SAVED_KIND_OPTIONS.map((option) => {
          const selected = savedKindFilter === option.id;
          return (
            <Pressable
              key={option.id}
              {...selectionKeyboardProps(selected)}
              accessibilityRole="radio"
              aria-checked={selected}
              onPress={() => {
                triggerSelectionHaptic();
                setSavedKindFilter(option.id);
              }}
              style={({ pressed }) => [
                styles.filterChip,
                selected && styles.filterChipActive,
                pressed && styles.pressed,
              ]}>
              <AppText
                tipo="legenda"
                peso="forte"
                style={selected ? styles.filterChipTextActive : styles.filterChipText}>
                {option.label}
              </AppText>
              <AppText
                tipo="legenda"
                peso="forte"
                tabular
                style={selected ? styles.filterChipCountActive : styles.filterChipCount}>
                {savedCounts[option.id]}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>
    ) : (
      <ScrollView
        horizontal
        accessibilityRole="radiogroup"
        accessibilityLabel="Filtrar progresso por status"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterChipsRow}>
        {PROGRESS_STATUS_OPTIONS.map((option) => {
          const selected = progressFilter === option.id;
          const count =
            option.id === 'Todos'
              ? watchedIds.length
              : option.id === 'andamento'
                ? inProgressIds.length
                : completedIds.length;
          return (
            <Pressable
              key={option.id}
              {...selectionKeyboardProps(selected)}
              accessibilityRole="radio"
              aria-checked={selected}
              onPress={() => {
                triggerSelectionHaptic();
                setProgressFilter(option.id);
              }}
              style={({ pressed }) => [
                styles.filterChip,
                selected && styles.filterChipActive,
                pressed && styles.pressed,
              ]}>
              <AppText
                tipo="legenda"
                peso="forte"
                style={selected ? styles.filterChipTextActive : styles.filterChipText}>
                {option.label}
              </AppText>
              <AppText
                tipo="legenda"
                peso="forte"
                tabular
                style={selected ? styles.filterChipCountActive : styles.filterChipCount}>
                {count}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>
    );

  const headerBottomNode = (
    <View>
      <View style={styles.tabBar} accessibilityRole="tablist">
        {(
          [
            { id: 'fila', label: 'Salvos', icon: 'bookmark', count: savedTitles.length },
            {
              id: 'assistidos',
              label: 'Progresso',
              icon: 'playlist-add-check',
              count: watchedIds.length,
            },
          ] as const
        ).map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <Pressable
              key={tab.id}
              style={({ pressed }) => [
                styles.tabButton,
                selected && styles.tabButtonActive,
                pressed && styles.pressed,
              ]}
              onPress={() => handleSelectTab(tab.id)}
              accessibilityRole="tab"
              aria-selected={selected}
              accessibilityLabel={`${tab.label}, ${tab.count} ${tab.count === 1 ? 'obra' : 'obras'}`}>
              <MaterialIcons
                name={tab.icon}
                size={16}
                color={selected ? colors.chipSelectedIcon : colors.chipText}
              />
              <AppText
                tipo="legenda"
                peso="forte"
                style={selected ? styles.tabTextActive : styles.tabText}>
                {tab.label}
              </AppText>
              <View style={[styles.tabCountPill, selected && styles.tabCountPillActive]}>
                <AppText
                  tipo="legenda"
                  peso="forte"
                  tabular
                  style={selected ? styles.tabCountTextActive : styles.tabCountText}>
                  {tab.count}
                </AppText>
              </View>
            </Pressable>
          );
        })}
      </View>
      {filterBarNode}
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScreenHeader
        title="Listas"
        rightSlot={drawShortcutNode}
        bottomSlot={headerBottomNode}
        scrolled={scrolled}
      />

      <View style={[styles.listPane, activeTab !== 'fila' && styles.hiddenPane]}>
        <FlatList
          ref={filaListRef}
          data={filteredSavedTitles}
          keyExtractor={keyExtractorTitle}
          renderItem={renderFilaItem}
          onScroll={handleFilaScroll}
          scrollEventThrottle={16}
          contentContainerStyle={[styles.container, { paddingBottom }]}
          showsVerticalScrollIndicator={false}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          viewabilityConfig={VIEWABILITY_CONFIG}
          onViewableItemsChanged={handleFilaViewableItemsChanged}
          ListEmptyComponent={
            !storageReady ? (
              <EmptyStateCard
                icon="autorenew"
                spinIcon
                title="Carregando salvos…"
                description="Buscando os títulos que você salvou."
              />
            ) : savedTitles.length > 0 ? (
              <FadeInBlock delay={80}>
                <EmptyStateCard
                  icon="filter-list-off"
                  iconColor={colors.accentLink}
                  title="Nenhum título neste filtro"
                  description="Você ainda não salvou obras desse tipo. Volte para Todos para ver sua lista completa."
                  actionLabel="Mostrar todos"
                  onAction={() => setSavedKindFilter('Todos')}
                />
              </FadeInBlock>
            ) : (
              <FadeInBlock delay={120}>
                <EmptyStateCard
                  icon="bookmark-border"
                  iconColor={colors.accentLink}
                  title="Nenhum título salvo"
                  description={'Toque em "Salvar" nos filmes, séries ou animes que você quiser guardar para depois.'}
                  actionLabel="Explorar títulos"
                  actionIcon="search"
                  onAction={() => router.navigate('/explore')}
                />
              </FadeInBlock>
            )
          }
        />
      </View>

      {visitedTabs.assistidos && (
        <View style={[styles.listPane, activeTab !== 'assistidos' && styles.hiddenPane]}>
          <FlatList
            ref={watchedListRef}
            data={progressRows}
            keyExtractor={keyExtractorProgressRow}
            renderItem={renderProgressRow}
            onScroll={handleWatchedScroll}
            scrollEventThrottle={16}
            contentContainerStyle={[styles.container, { paddingBottom }]}
            showsVerticalScrollIndicator={false}
            initialNumToRender={10}
            maxToRenderPerBatch={10}
            windowSize={5}
            removeClippedSubviews={Platform.OS === 'android'}
            viewabilityConfig={VIEWABILITY_CONFIG}
            onViewableItemsChanged={handleWatchedViewableItemsChanged}
            ListEmptyComponent={
              !(progressReady && historyReady) ? (
                <EmptyStateCard
                  icon="autorenew"
                  spinIcon
                  title="Carregando progresso…"
                  description="Buscando títulos em andamento e concluídos."
                />
              ) : watchedIds.length > 0 ? (
                <FadeInBlock delay={80}>
                  <EmptyStateCard
                    icon={progressFilter === 'andamento' ? 'done-all' : 'playlist-add-check'}
                    iconColor={colors.successText}
                    title={
                      progressFilter === 'andamento'
                        ? 'Nenhum título em andamento'
                        : 'Nenhum título concluído ainda'
                    }
                    description={
                      progressFilter === 'andamento'
                        ? 'Tudo em dia por aqui. Veja seus títulos finalizados em Concluídos ou Todos.'
                        : 'Continue assistindo ou marque um filme como assistido para vê-lo em Concluídos.'
                    }
                    actionLabel="Mostrar todos"
                    onAction={() => setProgressFilter('Todos')}
                  />
                </FadeInBlock>
              ) : (
                <FadeInBlock delay={120}>
                  <EmptyStateCard
                    icon="playlist-add-check"
                    iconColor={colors.successText}
                    title="Nenhum título em progresso"
                    description="Marque filmes como assistidos ou acompanhe episódios de séries para ver aqui o que está em andamento e o que já concluiu."
                    actionLabel="Explorar títulos"
                    actionIcon="search"
                    onAction={() => router.navigate('/explore')}
                  />
                </FadeInBlock>
              )
            }
          />
        </View>
      )}

      {undoToastTitle && (
        <View
          style={[
            styles.toastBanner,
            {
              bottom: Math.max(20, paddingBottom - 6),
              backgroundColor: colors.bgSurfaceAlt,
              borderColor: colors.borderMedium,
            },
          ]}
          accessibilityLiveRegion="polite">
          <AppText tipo="legenda" peso="medio" numberOfLines={1} style={styles.toastMessage}>
            {`"${undoToastTitle.title}" removido dos salvos`}
          </AppText>
          <Pressable
            onPress={handleUndoRemoveSaved}
            hitSlop={8}
            style={({ pressed }) => [styles.toastUndoButton, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`Desfazer remoção de ${undoToastTitle.title}`}>
            <AppText
              tipo="legenda"
              peso="forte"
              style={{
                color: isDark ? colors.accentPrimary : colors.accentLink,
                fontSize: 12.5,
              }}>
              Desfazer
            </AppText>
          </Pressable>
        </View>
      )}

      <AnimatedModalShell
        visible={Boolean(savedDrawSession)}
        variant="center"
        maxWidth={savedDrawSession?.phase === 'sorteando' ? 440 : 360}
        onClose={handleCloseSavedDraw}
        onRequestClose={handleSavedDrawRequestClose}
        dialogLabel={
          savedDrawSession?.phase === 'sorteando'
            ? 'Roleta dos salvos'
            : 'Título sorteado dos salvos'
        }
        backdropDismissible={savedDrawSession?.phase !== 'sorteando'}
        backdropAccessibilityLabel="Fechar sorteio">
        {savedDrawSession?.phase === 'sorteando' && (
          <Animated.View
            key={`saved-spin-${savedDrawSession.spinKey}`}
            entering={reducedMotion ? undefined : FadeIn.duration(150)}>
            <DrawRoulettePhase
              winner={savedDrawSession.winner}
              candidates={savedDrawSession.candidates}
              eligibleCount={savedDrawSession.eligibleCount}
              spinKey={savedDrawSession.spinKey}
              onFinish={handleSavedRouletteDone}
              onSkip={handleSavedRouletteDone}
            />
          </Animated.View>
        )}

        {savedDrawSession?.phase === 'resultado' && (
          <Animated.View
            key={`saved-result-${savedDrawSession.winner.id}-${savedDrawSession.spinKey}`}
            entering={reducedMotion ? undefined : FadeIn.duration(160)}
            style={styles.drawModalCard}>
            <View style={styles.drawModalTopRow}>
              <View
                style={[
                  styles.drawModalBadge,
                  {
                    backgroundColor: colors.badgeAccentBg,
                    borderColor: colors.badgeAccentBorder,
                  },
                ]}>
                <MaterialIcons name="casino" size={14} color={colors.badgeAccentText} />
                <AppText tipo="legenda" peso="forte" style={styles.drawModalBadgeText}>
                  {savedKindFilter === 'Todos'
                    ? 'Sorteado dos salvos'
                    : `Salvos · ${SAVED_KIND_OPTIONS.find((o) => o.id === savedKindFilter)?.label ?? savedKindFilter}`}
                </AppText>
              </View>
              <Pressable
                onPress={handleCloseSavedDraw}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Fechar sorteio">
                <MaterialIcons name="close" size={20} color={colors.textMuted} />
              </Pressable>
            </View>

            <View style={styles.drawModalContent}>
              <View
                style={[
                  styles.drawModalPoster,
                  { backgroundColor: savedDrawSession.winner.color },
                ]}>
                <TitleArtwork
                  id={savedDrawSession.winner.id}
                  variant="poster"
                  size={TMDB_CARD_POSTER_SIZE}
                  posterPath={savedDrawSession.winner.tmdbPosterPath}
                  backdropPath={savedDrawSession.winner.tmdbBackdropPath}
                  fallback={
                    <AppIcon
                      name={savedDrawSession.winner.icon}
                      size={24}
                      color={colors.textOnNavy}
                    />
                  }
                />
              </View>

              <View style={styles.drawModalCopy}>
                <AppText peso="forte" numberOfLines={2} style={styles.drawModalTitle}>
                  {savedDrawSession.winner.title}
                </AppText>
                <AppText tipo="legenda" tabular style={styles.drawModalMeta}>
                  {savedDrawSession.winner.year > 0
                    ? `${savedDrawSession.winner.year} · ${savedDrawSession.winner.kind}`
                    : savedDrawSession.winner.kind}
                </AppText>
                {formatAverageRating(savedDrawSession.winner) !== '—' && (
                  <View style={styles.drawModalRatingPill}>
                    <MaterialIcons name="star" size={12} color={colors.accentLink} />
                    <AppText tipo="legenda" peso="forte" tabular style={styles.drawModalRatingText}>
                      {formatAverageRating(savedDrawSession.winner)}
                    </AppText>
                  </View>
                )}
              </View>
            </View>

            <View style={styles.drawModalActions}>
              {savedDrawPool.length > 1 && (
                <Pressable
                  onPress={handleDrawFromSaved}
                  style={({ pressed }) => [
                    styles.drawSecondaryBtn,
                    {
                      backgroundColor: colors.badgeAccentBg,
                      borderColor: colors.badgeAccentBorder,
                    },
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Sortear outro dos salvos">
                  <MaterialIcons name="casino" size={16} color={colors.badgeAccentText} />
                  <AppText tipo="legenda" peso="forte" style={styles.drawModalBadgeText}>
                    Outro
                  </AppText>
                </Pressable>
              )}
              <Pressable
                onPress={() => {
                  const target = savedDrawSession.winner;
                  handleCloseSavedDraw();
                  openTitleById(target.id);
                }}
                style={({ pressed }) => [styles.drawPrimaryBtn, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`Abrir detalhes de ${savedDrawSession.winner.title}`}>
                <AppText tipo="legenda" peso="forte" style={styles.drawPrimaryBtnText}>
                  Abrir detalhes
                </AppText>
              </Pressable>
            </View>
          </Animated.View>
        )}
      </AnimatedModalShell>

      <PersonalRatingModal
        visible={Boolean(ratingTarget)}
        titleName={ratingTarget?.titleName ?? ''}
        initialRating={modalPersonalRating.rating}
        communitySummary={ratingTarget ? getSummary(ratingTarget.id) : undefined}
        canRate
        onSave={modalPersonalRating.saveRating}
        onClose={() => setRatingTarget(null)}
      />
    </SafeAreaView>
  );
}

const createStyles = (theme: Theme) => ({
  safeArea: { flex: 1, backgroundColor: theme.colors.bgPrimary },
  listPane: { flex: 1 },
  hiddenPane: { display: 'none' as const },
  container: {
    width: '100%' as const,
    maxWidth: 640,
    alignSelf: 'center' as const,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  pressed: { opacity: 0.86, transform: [{ scale: 0.985 }] },
  tabBar: {
    flexDirection: 'row' as const,
    gap: 4,
    padding: 4,
    borderRadius: 15,
    backgroundColor: theme.colors.bgSurfaceAlt,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  tabButton: {
    flex: 1,
    minHeight: theme.touchTarget.min,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 6,
    borderRadius: 11,
    paddingHorizontal: 10,
  },
  tabButtonActive: {
    backgroundColor: theme.colors.chipSelectedBg,
  },
  tabText: { color: theme.colors.chipText, fontSize: 13.5 },
  tabTextActive: { color: theme.colors.chipSelectedText, fontSize: 13.5 },
  tabCountPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 9,
    backgroundColor: theme.isDark
      ? withAlpha(theme.colors.textPrimary, 0.1)
      : withAlpha(theme.colors.navy, 0.08),
  },
  tabCountPillActive: {
    backgroundColor: theme.isDark
      ? withAlpha(theme.colors.textOnAccent, 0.16)
      : theme.colors.cardOverlaySubtle,
  },
  tabCountText: { color: theme.colors.chipText, fontSize: 11.5 },
  tabCountTextActive: {
    color: theme.isDark ? theme.colors.chipSelectedText : theme.colors.accentPrimary,
    fontSize: 11.5,
  },
  drawSavedButton: {
    minHeight: 36,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  drawSavedText: {
    color: theme.colors.badgeAccentText,
    fontSize: 12,
  },
  filterChipsRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    paddingTop: 10,
    paddingBottom: 2,
  },
  filterChip: {
    minHeight: 34,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    borderWidth: 1,
    borderColor: theme.colors.chipBorder,
    borderRadius: 16,
    paddingHorizontal: 11,
    paddingVertical: 6,
    backgroundColor: theme.colors.chipBg,
  },
  filterChipActive: {
    borderColor: theme.colors.chipSelectedBorder,
    backgroundColor: theme.colors.chipSelectedBg,
  },
  filterChipText: { color: theme.colors.chipText, fontSize: 12 },
  filterChipTextActive: { color: theme.colors.chipSelectedText, fontSize: 12 },
  filterChipCount: { color: theme.colors.textMuted, fontSize: 11 },
  filterChipCountActive: {
    color: theme.isDark ? withAlpha(theme.colors.chipSelectedText, 0.78) : theme.colors.accentPrimary,
    fontSize: 11,
  },
  savedBadgeButton: {
    backgroundColor: theme.colors.savedActiveBg,
    borderWidth: 1,
    borderColor: theme.colors.savedActiveBorder,
  },
  sectionHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  sectionHeaderSpacing: {
    marginTop: 14,
  },
  sectionDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  sectionTitle: {
    color: theme.colors.textMuted,
    fontSize: 12,
    textTransform: 'uppercase' as const,
    letterSpacing: 0.5,
  },
  sectionDivider: {
    flex: 1,
    height: 1,
    backgroundColor: theme.colors.borderSubtle,
  },
  sectionCountPill: {
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 9,
    backgroundColor: theme.colors.bgSurfaceAlt,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  sectionCountText: {
    color: theme.colors.textSecondary,
    fontSize: 11,
  },
  toastBanner: {
    position: 'absolute' as const,
    left: 20,
    right: 20,
    maxWidth: 600,
    alignSelf: 'center' as const,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
    boxShadow: theme.isDark
      ? '0px 8px 20px rgba(0, 0, 0, 0.45)'
      : '0px 8px 20px rgba(24, 34, 48, 0.14)',
  },
  toastMessage: {
    flex: 1,
    color: theme.colors.textPrimary,
    fontSize: 12.5,
  },
  toastUndoButton: {
    minHeight: 32,
    justifyContent: 'center' as const,
    paddingHorizontal: 6,
  },
  drawModalCard: {
    width: '100%' as const,
    backgroundColor: theme.colors.bgSurface,
    borderRadius: theme.radius.sheet,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: 18,
    gap: 14,
  },
  drawModalTopRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: 10,
  },
  drawModalBadge: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  drawModalBadgeText: {
    color: theme.colors.badgeAccentText,
    fontSize: 12,
  },
  drawModalContent: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 14,
  },
  drawModalPoster: {
    width: 68,
    height: 102,
    borderRadius: 11,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    overflow: 'hidden' as const,
  },
  drawModalCopy: { flex: 1, minWidth: 0, gap: 4 },
  drawModalTitle: { color: theme.colors.textPrimary, fontSize: 17, lineHeight: 22 },
  drawModalMeta: { color: theme.colors.textSecondary, fontSize: 12.5 },
  drawModalRatingPill: {
    alignSelf: 'flex-start' as const,
    marginTop: 4,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: theme.colors.bgSurfaceAlt,
  },
  drawModalRatingText: { color: theme.colors.textPrimary, fontSize: 12 },
  drawModalActions: {
    flexDirection: 'row' as const,
    gap: 8,
    marginTop: 2,
  },
  drawSecondaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 6,
  },
  drawPrimaryBtn: {
    flex: 1.3,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: theme.colors.primaryButtonBg,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: 12,
  },
  drawPrimaryBtnText: { color: theme.colors.primaryButtonText, fontSize: 13.5 },
});
