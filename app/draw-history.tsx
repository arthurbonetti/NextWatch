import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/atoms/AppText';
import { FadeInBlock } from '@/components/atoms/FadeInBlock';
import { ConfirmDialog } from '@/components/organisms/ConfirmDialog';
import { DRAW_ACTION_LABELS, DrawHistoryCard } from '@/components/organisms/DrawHistoryCard';
import { EmptyStateCard } from '@/components/organisms/EmptyStateCard';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { Theme } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useVisibleCatalogTitles } from '@/hooks/catalog/useVisibleCatalogTitles';
import { useCatalog, useTitlesByIds } from '@/hooks/useCatalog';
import { DrawAction, DrawHistoryEntry, useDrawHistory } from '@/hooks/useDrawHistory';
import { useMyList } from '@/hooks/useMyList';
import { formatCount } from '@/utils/format';
import { selectionKeyboardProps } from '@/utils/selectionKeyboard';

type HistoryFilter = 'all' | DrawAction;

export default function DrawHistoryScreen() {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const { user, token, authReady, isPasswordRecovery } = useAuth();
  const { findTitle } = useCatalog();
  const { findSavedTitle } = useMyList();
  const {
    history: allHistory,
    storageReady,
    syncError,
    clearDrawHistory,
    refreshDrawHistory,
  } = useDrawHistory();
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const isScrolled = event.nativeEvent.contentOffset.y > 6;
    setScrolled((prev) => (prev === isScrolled ? prev : isScrolled));
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshDrawHistory();
    }, [refreshDrawHistory]),
  );

  const historyIds = useMemo(() => allHistory.map((entry) => entry.tmdbId), [allHistory]);
  const { unrestricted, visibleById } = useVisibleCatalogTitles(historyIds);
  const history = useMemo(
    () => unrestricted ? allHistory : allHistory.filter((entry) => visibleById?.has(entry.tmdbId)),
    [allHistory, unrestricted, visibleById],
  );

  const counts = useMemo(() => {
    const byAction: Record<DrawAction, number> = {
      assistiu: 0,
      salvou: 0,
      'sorteou outro': 0,
      ignorou: 0,
      'sem ação': 0,
    };
    for (const entry of history) {
      byAction[entry.acao] += 1;
    }
    return byAction;
  }, [history]);

  const filteredHistory = useMemo(
    () => (filter === 'all' ? history : history.filter(
      (entry) => entry.acao === filter || (filter === 'sem ação' && entry.acao === 'ignorou'),
    )),
    [filter, history],
  );

  const resolveKnownHistoryTitle = useCallback(
    (tmdbId: string) => findTitle(tmdbId) ?? findSavedTitle(tmdbId),
    [findSavedTitle, findTitle],
  );

  const unresolvedHistoryIds = useMemo(
    () =>
      Array.from(
        new Set(
          history
            .filter((entry) => !entry.title && !resolveKnownHistoryTitle(entry.tmdbId))
            .map((entry) => entry.tmdbId),
        ),
      ),
    [history, resolveKnownHistoryTitle],
  );

  const { resolveTitle: resolveBatchHistoryTitle } = useTitlesByIds(unresolvedHistoryIds, {
    enabled: Boolean(unrestricted && user && token && unresolvedHistoryIds.length > 0),
    resolveKnown: resolveKnownHistoryTitle,
  });

  const resolveHistoryTitle = useCallback(
    (tmdbId: string) => visibleById?.get(tmdbId) ?? resolveKnownHistoryTitle(tmdbId) ?? resolveBatchHistoryTitle(tmdbId),
    [resolveBatchHistoryTitle, resolveKnownHistoryTitle, visibleById],
  );

  const openTitleById = useCallback((tmdbId: string) => {
    router.push({ pathname: '/title/[id]', params: { id: tmdbId } });
  }, []);

  const keyExtractor = useCallback((entry: DrawHistoryEntry) => entry.id, []);

  const renderHistoryItem = useCallback(
    ({ item, index }: { item: DrawHistoryEntry; index: number }) => (
      <FadeInBlock delay={Math.min(index + 1, 7) * 30}>
        <DrawHistoryCard
          entry={item}
          resolvedTitle={resolveHistoryTitle(item.tmdbId)}
          onPress={openTitleById}
        />
      </FadeInBlock>
    ),
    [openTitleById, resolveHistoryTitle],
  );

  const renderItemSeparator = useCallback(
    () => <View style={styles.itemSeparator} />,
    [styles.itemSeparator],
  );

  if (!authReady) return null;
  if (isPasswordRecovery) return <Redirect href="/(auth)/reset-password" />;
  if (!user) return <Redirect href="/(auth)/login" />;

  const filterRowNode = history.length > 0 ? (
    <ScrollView
      horizontal
      accessibilityRole="radiogroup"
      accessibilityLabel="Situação do sorteio"
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.filterRow}>
      {(
        [
          { id: 'all', label: `Todos (${history.length})` },
          { id: 'assistiu', label: `${DRAW_ACTION_LABELS.assistiu} (${counts.assistiu})` },
          { id: 'salvou', label: `${DRAW_ACTION_LABELS.salvou} (${counts.salvou})` },
          { id: 'sorteou outro', label: `${DRAW_ACTION_LABELS['sorteou outro']} (${counts['sorteou outro']})` },
          { id: 'sem ação', label: `${DRAW_ACTION_LABELS['sem ação']} (${counts['sem ação'] + counts.ignorou})` },
        ] as const
      ).map((chip) => {
        const selected = filter === chip.id;
        return (
          <Pressable
            key={chip.id}
            {...selectionKeyboardProps(selected)}
            accessibilityRole="radio"
            aria-checked={selected}
            onPress={() => setFilter(chip.id)}
            style={({ pressed }) => [
              styles.filterChip,
              selected && styles.filterChipActive,
              pressed && styles.pressed,
            ]}>
            <AppText tipo="legenda" peso="forte" style={selected ? styles.filterChipTextActive : styles.filterChipText}>
              {chip.label}
            </AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  ) : undefined;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScreenHeader
        title="Histórico de sorteios"
        showBack
        fallbackHref="/(tabs)/profile"
        scrolled={scrolled}
        bottomSlot={filterRowNode}
      />

      <FlatList
        data={filteredHistory}
        keyExtractor={keyExtractor}
        renderItem={renderHistoryItem}
        ItemSeparatorComponent={renderItemSeparator}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.container,
          { paddingBottom: Math.max(36, insets.bottom + 16) },
        ]}
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        ListHeaderComponent={
          allHistory.length > 0 || syncError ? (
            <FadeInBlock delay={0}>
              {syncError && (
                <View style={styles.syncErrorBanner} accessibilityLiveRegion="polite">
                  <MaterialIcons name="error-outline" size={16} color={colors.dangerText} />
                  <AppText tipo="legenda" style={styles.syncErrorText}>
                    {syncError}
                  </AppText>
                </View>
              )}
              {allHistory.length > 0 && (
                <View style={styles.summaryRow}>
                  <AppText tipo="legenda" tabular style={styles.summaryText}>
                    {history.length > 0
                      ? `${formatCount(history.length)} ${history.length === 1 ? 'sorteio disponível' : 'sorteios disponíveis'}`
                      : 'Nenhum sorteio disponível'}
                  </AppText>
                  <Pressable
                    style={({ pressed }) => [styles.deleteHistoryButton, pressed && styles.pressed]}
                    onPress={() => setClearConfirmOpen(true)}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel="Apagar histórico de sorteios">
                    <MaterialIcons name="delete-outline" size={16} color={colors.dangerText} />
                    <AppText tipo="legenda" peso="forte" style={styles.deleteHistoryText}>
                      Apagar histórico
                    </AppText>
                  </Pressable>
                </View>
              )}
            </FadeInBlock>
          ) : null
        }
        ListEmptyComponent={
          storageReady || history.length > 0 ? (
            <FadeInBlock delay={40}>
              <EmptyStateCard
                icon="casino"
                title={history.length === 0 ? 'Nenhum sorteio registrado' : 'Nada com esse filtro'}
                description={
                  history.length === 0
                    ? 'Gire a Roleta na tela inicial para ver seus sorteios aqui.'
                    : 'Escolha outro filtro acima ou veja todos os sorteios.'
                }
                actionLabel={history.length === 0 ? 'Ir para a Roleta' : 'Ver todos'}
                actionIcon={history.length === 0 ? 'casino' : undefined}
                onAction={history.length === 0 ? () => router.replace('/(tabs)') : () => setFilter('all')}
              />
            </FadeInBlock>
          ) : (
            <EmptyStateCard
              icon="autorenew"
              spinIcon
              title="Carregando histórico…"
              description="Buscando seus sorteios registrados."
            />
          )
        }
      />

      <ConfirmDialog
        visible={clearConfirmOpen}
        icon="delete-outline"
        title="Apagar histórico?"
        message="Todos os registros de sorteios serão removidos da sua conta. Esta ação não pode ser desfeita."
        confirmLabel="Apagar histórico"
        cancelAccessibilityLabel="Cancelar exclusão"
        onConfirm={() => {
          setClearConfirmOpen(false);
          void clearDrawHistory();
        }}
        onCancel={() => setClearConfirmOpen(false)}
      />
    </SafeAreaView>
  );
}

const createStyles = (theme: Theme) => ({
  safeArea: { flex: 1, backgroundColor: theme.colors.bgPrimary },
  container: { width: '100%' as const, maxWidth: 640, alignSelf: 'center' as const, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 36 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
  summaryRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    flexWrap: 'wrap' as const,
    gap: 10,
    marginBottom: 12,
  },
  syncErrorBanner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.dangerBorder,
    backgroundColor: theme.colors.dangerIconBg,
    marginBottom: 12,
  },
  syncErrorText: {
    flex: 1,
    color: theme.colors.dangerText,
    fontSize: 12.5,
  },
  summaryText: { color: theme.colors.textSecondary, fontSize: 13 },
  deleteHistoryButton: {
    minHeight: 40,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: theme.colors.dangerBorder,
    backgroundColor: theme.colors.dangerIconBg,
  },
  deleteHistoryText: { color: theme.colors.dangerText, fontSize: 12.5 },
  filterRow: { flexDirection: 'row' as const, gap: 7, paddingBottom: 2 },
  filterChip: { minHeight: 40, justifyContent: 'center' as const, borderWidth: 1, borderColor: theme.colors.chipBorder, borderRadius: 14, paddingHorizontal: 13, paddingVertical: 8, backgroundColor: theme.colors.chipBg },
  filterChipActive: { borderColor: theme.colors.chipSelectedBorder, backgroundColor: theme.colors.chipSelectedBg },
  filterChipText: { color: theme.colors.chipText, fontSize: 12.5 },
  filterChipTextActive: { color: theme.colors.chipSelectedText, fontSize: 12.5 },
  itemSeparator: { height: 8 },
});
