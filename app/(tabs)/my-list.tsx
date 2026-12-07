import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  View,
  type ViewToken,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/atoms/AppText';
import { FadeInBlock } from '@/components/atoms/FadeInBlock';
import { EmptyStateCard } from '@/components/organisms/EmptyStateCard';
import { MediaTitleCard } from '@/components/organisms/MediaTitleCard';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { WatchedTitleCard } from '@/components/organisms/WatchedTitleCard';
import { Theme, withAlpha } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useVisibleCatalogTitles } from '@/hooks/catalog/useVisibleCatalogTitles';
import { useTitlesByIds, useTitlesDurations } from '@/hooks/useCatalog';
import { useTabBarClearance } from '@/hooks/useTabBarClearance';
import { useTabRepress } from '@/hooks/useTabRepress';
import { DrawHistoryEntry, useDrawHistory } from '@/hooks/useDrawHistory';
import { useMyList } from '@/hooks/useMyList';
import {
  useReconcileLegacyRouletteWatched,
  useWatchedProgressIds,
} from '@/hooks/useSeriesProgress';
import { useTitleRatingSummaries } from '@/hooks/useTitleRatingSummary';
import type { MediaTitle } from '@/types/media';
import { triggerSelectionHaptic } from '@/utils/haptics';
import {
  computeWindowedSlice,
  extractVisibleIndexRange,
  type VisibleIndexRange,
} from '@/utils/ratingSummaryWindow';

type ListsTab = 'fila' | 'assistidos';

const EMPTY_SAVED_TITLES: MediaTitle[] = [];
const EMPTY_WATCHED_IDS: string[] = [];
const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 15 };
const WINDOW_SLICE_OPTIONS = {
  initialCount: 10,
  lookaheadBefore: 2,
  lookaheadAfter: 6,
} as const;

export default function MyListScreen() {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const paddingBottom = useTabBarClearance();
  const { user, token } = useAuth();
  const { savedTitles: allSavedTitles, storageReady, findSavedTitle, removeFromMyList, refreshMyList } = useMyList();
  const { history, storageReady: historyReady, refreshDrawHistory } = useDrawHistory();
  const { progressTitleIds, progressByTitleId, progressReady, refreshProgressIds } =
    useWatchedProgressIds(user?.id ?? null, token);
  useReconcileLegacyRouletteWatched(
    user?.id ?? null,
    token,
    history,
    progressTitleIds,
    Boolean(historyReady && progressReady),
  );

  const [activeTab, setActiveTab] = useState<ListsTab>('fila');
  const [visitedTabs, setVisitedTabs] = useState<Record<ListsTab, boolean>>({
    fila: true,
    assistidos: false,
  });
  const [scrolled, setScrolled] = useState(false);
  const [filaVisibleRange, setFilaVisibleRange] = useState<VisibleIndexRange | null>(null);
  const [watchedVisibleRange, setWatchedVisibleRange] = useState<VisibleIndexRange | null>(null);
  const filaListRef = useRef<FlatList<MediaTitle>>(null);
  const watchedListRef = useRef<FlatList<string>>(null);
  const scrollOffsetByTabRef = useRef<Record<ListsTab, number>>({ fila: 0, assistidos: 0 });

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
  const savedTitles = useMemo(
    () => unrestricted ? allSavedTitles : allSavedTitles.filter((item) => visibleById?.has(item.id)),
    [allSavedTitles, unrestricted, visibleById],
  );
  const watchedIds = useMemo(
    () => unrestricted ? progressTitleIds : progressTitleIds.filter((id) => visibleById?.has(id)),
    [progressTitleIds, unrestricted, visibleById],
  );

  const windowedSavedTitles = useMemo(
    () =>
      activeTab === 'fila'
        ? computeWindowedSlice(savedTitles, filaVisibleRange, WINDOW_SLICE_OPTIONS)
        : EMPTY_SAVED_TITLES,
    [activeTab, filaVisibleRange, savedTitles],
  );

  const windowedWatchedIds = useMemo(
    () =>
      activeTab === 'assistidos'
        ? computeWindowedSlice(watchedIds, watchedVisibleRange, WINDOW_SLICE_OPTIONS)
        : EMPTY_WATCHED_IDS,
    [activeTab, watchedIds, watchedVisibleRange],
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
    ({ viewableItems }: { viewableItems: ViewToken<string>[] }) => {
      const nextRange = extractVisibleIndexRange(viewableItems);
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
  const keyExtractorId = useCallback((id: string) => id, []);

  const handleOpenFilaTitle = useCallback(
    (title: MediaTitle) => openTitleById(title.id),
    [openTitleById],
  );

  const handleRemoveFilaTitle = useCallback(
    (title: MediaTitle) => removeFromMyList(title.id),
    [removeFromMyList],
  );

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
          onAction={handleRemoveFilaTitle}
          actionButtonStyle={styles.savedBadgeButton}
          actionIconColor={colors.savedActiveIcon}
        />
      </FadeInBlock>
    ),
    [
      colors.savedActiveIcon,
      getDuration,
      getSummary,
      handleOpenFilaTitle,
      handleRemoveFilaTitle,
      styles.savedBadgeButton,
    ],
  );

  const renderWatchedItem = useCallback(
    ({ item: id, index }: { item: string; index: number }) => {
      const resolved = visibleById?.get(id) ?? resolveWatchedTitle(id);
      return (
        <FadeInBlock delay={Math.min(index + 1, 7) * 30}>
          <WatchedTitleCard
            id={id}
            title={resolved}
            drawEntry={drawWatchedById.get(id)}
            progressMap={progressByTitleId[id]}
            userRatingSummary={getSummary(id)}
            onOpen={openTitleById}
          />
        </FadeInBlock>
      );
    },
    [drawWatchedById, getSummary, openTitleById, progressByTitleId, resolveWatchedTitle, visibleById],
  );

  const tabBarNode = (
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
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScreenHeader
        title="Listas"
        bottomSlot={tabBarNode}
        scrolled={scrolled}
      />

      <View style={[styles.listPane, activeTab !== 'fila' && styles.hiddenPane]}>
        <FlatList
          ref={filaListRef}
          data={savedTitles}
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
            storageReady ? (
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
            ) : (
              <EmptyStateCard
                icon="autorenew"
                spinIcon
                title="Carregando salvos…"
                description="Buscando os títulos que você salvou."
              />
            )
          }
        />
      </View>

      {visitedTabs.assistidos && (
        <View style={[styles.listPane, activeTab !== 'assistidos' && styles.hiddenPane]}>
          <FlatList
            ref={watchedListRef}
            data={watchedIds}
            keyExtractor={keyExtractorId}
            renderItem={renderWatchedItem}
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
              progressReady && historyReady ? (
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
              ) : (
                <EmptyStateCard
                  icon="autorenew"
                  spinIcon
                  title="Carregando progresso…"
                  description="Buscando títulos em andamento e concluídos."
                />
              )
            }
          />
        </View>
      )}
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
  savedBadgeButton: {
    backgroundColor: theme.colors.savedActiveBg,
    borderWidth: 1,
    borderColor: theme.colors.savedActiveBorder,
  },
});
