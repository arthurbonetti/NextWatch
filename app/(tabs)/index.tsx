import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/atoms/AppText';
import { FadeInBlock } from '@/components/atoms/FadeInBlock';
import { FilterCountBadge } from '@/components/atoms/FilterCountBadge';
import { NextWatchLogo } from '@/components/atoms/NextWatchLogo';
import { NextWatchWordmark } from '@/components/atoms/NextWatchWordmark';
import { SERVICE_LOGO_SIZES, ServiceLogo, ServiceLogoList } from '@/components/atoms/ServiceLogo';
import { SpinningIcon } from '@/components/atoms/SpinningIcon';
import { getArtworkUri, TitleArtwork } from '@/components/atoms/TitleArtwork';
import { DrawFlowModal } from '@/components/organisms/DrawModal/DrawFlowModal';
import { EmptyStateCard } from '@/components/organisms/EmptyStateCard';
import { PersonalRatingModal } from '@/components/organisms/PersonalRatingModal';
import { SubscriptionEditorModal } from '@/components/organisms/SubscriptionEditorModal';
import { TitleDetailsModal } from '@/components/organisms/TitleDetailsModal';
import {
  formatAverageRating,
  getConfirmedTitleServices,
} from '@/constants/catalog';
import { Theme, withAlpha } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useTitleQuickDetails } from '@/hooks/useCatalog';
import { useDailyTitles } from '@/hooks/useDailyTitles';
import { usePersonalRating } from '@/hooks/usePersonalRating';
import { useRouletteFlow } from '@/hooks/useRouletteFlow';
import { useSeriesProgress } from '@/hooks/useSeriesProgress';
import { useSubscriptions } from '@/hooks/useSubscriptions';
import { useTabBarClearance } from '@/hooks/useTabBarClearance';
import { useTabRepress } from '@/hooks/useTabRepress';
import { useTitleRatingSummary } from '@/hooks/useTitleRatingSummary';
import type { MediaTitle } from '@/types/media';
import { formatCurrency } from '@/utils/format';
import { TMDB_CARD_POSTER_SIZE } from '@/utils/tmdbImage';

export default function HomeScreen() {
  const paddingBottom = useTabBarClearance();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { drawGenre, drawKind, autoSpin, drawNonce } = useLocalSearchParams<{
    drawGenre?: string;
    drawKind?: string;
    autoSpin?: string;
    drawNonce?: string;
  }>();

  const roulette = useRouletteFlow({ drawGenre, drawKind, autoSpin, drawNonce });
  const {
    activeSubscriptions,
    activeServiceSet,
    availableTitles,
    availableCount,
    featuredSample,
    catalogStatus,
    isFetchingCatalog,
    catalogError,
    refreshCatalog,
    refreshProgressIds,
    isTitleSaved,
    toggleSavedTitle,
  } = roulette;

  const { user, token } = useAuth();
  const { subscriptions, isLoading: subscriptionsLoading, saveSubscription } = useSubscriptions();
  const [selectedTitle, setSelectedTitle] = useState<MediaTitle | null>(null);
  const [detailsVisible, setDetailsVisible] = useState(false);
  const [detailsRatingTitle, setDetailsRatingTitle] = useState<MediaTitle | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  const activeWinnerId = roulette.spinSession?.winner.id ?? '';
  const winnerRatingSummary = useTitleRatingSummary(activeWinnerId);
  const winnerPersonalRating = usePersonalRating(user?.id ?? null, activeWinnerId);

  const selectedRatingSummary = useTitleRatingSummary(selectedTitle?.id ?? '');
  const selectedPersonalRating = usePersonalRating(user?.id ?? null, selectedTitle?.id ?? '');

  const activeRatingTarget = roulette.personalRatingWinner ?? detailsRatingTitle;
  const activeRatingModalSummary = useTitleRatingSummary(activeRatingTarget?.id ?? '');
  const activeModalPersonalRating = usePersonalRating(
    user?.id ?? null,
    activeRatingTarget?.id ?? '',
  );

  useFocusEffect(
    useCallback(() => {
      void refreshProgressIds({ minIntervalMs: 3000 });
    }, [refreshProgressIds]),
  );

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const isScrolled = event.nativeEvent.contentOffset.y > 6;
    setScrolled((prev) => (prev === isScrolled ? prev : isScrolled));
  }, []);

  useTabRepress(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    void refreshCatalog();
    void refreshProgressIds();
  });

  const openDetails = (title: MediaTitle) => {
    setSelectedTitle(title);
    setDetailsVisible(true);
  };

  const { duration: selectedDuration, trailerUrl: selectedTrailerUrl } =
    useTitleQuickDetails(selectedTitle);
  const isSelectedSaved = selectedTitle ? isTitleSaved(selectedTitle.id) : false;
  const selectedProgress = useSeriesProgress(user?.id ?? null, selectedTitle?.id ?? '', token);
  const canRateSelected = Boolean(selectedTitle && (
    selectedProgress.isTitleMarkedWatched || selectedProgress.totalWatchedEpisodes > 0 ||
    roulette.watchedTitleIds.has(selectedTitle.id)
  ));
  const handleMarkSelectedWatched = () => {
    if (!selectedTitle || !selectedProgress.ready) return;
    const nextWatched = !selectedProgress.isTitleMarkedWatched;
    selectedProgress.setTitleWatched(nextWatched);
  };
  const todayTitles = useDailyTitles(activeServiceSet, availableTitles);
  const hasCatalog = activeSubscriptions.length > 0 && availableCount > 0;
  const isInitialCatalogLoading = subscriptionsLoading ||
    (activeSubscriptions.length > 0 && (catalogStatus === 'loading' || isFetchingCatalog));
  const hasActiveFilters = roulette.activeFilterCount > 0;
  const featuredArtwork = featuredSample && getArtworkUri(featuredSample.id, 'backdrop', {
    posterPath: featuredSample.tmdbPosterPath,
    backdropPath: featuredSample.tmdbBackdropPath,
  });

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={[styles.stickyTopbar, scrolled && styles.stickyTopbarScrolled]}>
        <View style={styles.topbar}>
          <NextWatchLogo size={38} />
          <NextWatchWordmark />
        </View>
        {scrolled && (
          <LinearGradient
            colors={[withAlpha(colors.bgPrimary, 0.9), withAlpha(colors.bgPrimary, 0)]}
            locations={[0, 1]}
            style={[styles.stickyEdgeScrim, { pointerEvents: 'none' }]}
          />
        )}
      </View>

      <ScrollView
        ref={scrollRef}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[styles.container, { paddingBottom }]}
        showsVerticalScrollIndicator={false}>

        {!hasCatalog ? (
          <View accessibilityLiveRegion="polite" style={styles.statusCard}>
            {isInitialCatalogLoading ? (
              <EmptyStateCard
                icon="autorenew"
                spinIcon
                title={subscriptionsLoading ? 'Carregando assinaturas' : 'Carregando catálogo'}
                description={subscriptionsLoading ? 'Buscando seus serviços.' : 'Buscando títulos nos seus streamings ativos.'}
              />
            ) : catalogError ? (
              <EmptyStateCard
                icon="cloud-off"
                title={catalogError}
                description="Atualize para tentar carregar os títulos dos seus streamings."
                actionLabel="Tentar novamente"
                actionIcon="refresh"
                onAction={() => { void refreshCatalog(); }}
              />
            ) : activeSubscriptions.length === 0 ? (
              <View style={[styles.hero, styles.setupHero]}>
                <View style={styles.heroGlow} />
                <ServiceLogoList services={['Netflix', 'Prime Video', 'Disney+', 'Max']} size={SERVICE_LOGO_SIZES.row} gap={8} maxVisible={4} />
                <AppText headingLevel={1} tipo="destaque" peso="extraforte" style={styles.heroTitle}>
                  {subscriptions.length ? 'Seus streamings estão pausados' : 'Adicione seus streamings'}
                </AppText>
                <AppText style={styles.heroDescription}>
                  {subscriptions.length
                    ? 'Reative um serviço ou adicione outro para ver o que assistir.'
                    : 'Reúna os catálogos dos serviços que você usa e descubra o que assistir.'}
                </AppText>
                <Pressable
                  style={({ pressed }) => [styles.drawButton, pressed && styles.pressed]}
                  onPress={() => setEditorOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Adicionar streaming">
                  <MaterialIcons name="add" size={18} color={colors.textOnAccent} />
                  <AppText peso="forte" style={styles.drawButtonText}>Adicionar streaming</AppText>
                </Pressable>
              </View>
            ) : (
              <EmptyStateCard
                icon="movie"
                title="Ainda não há títulos disponíveis"
                description="O catálogo dos seus streamings ativos está vazio no momento."
                actionLabel="Atualizar catálogo"
                actionIcon="refresh"
                onAction={() => { void refreshCatalog(); }}
              />
            )}
          </View>
        ) : (
          <>
            {catalogError ? (
              <View style={styles.syncNotice} accessibilityLiveRegion="polite">
                <AppText tipo="legenda" style={[styles.muted, styles.statusText]}>{catalogError}</AppText>
                <Pressable
                  accessibilityRole="button"
                  style={styles.sectionLinkBtn}
                  onPress={() => { void refreshCatalog(); }}>
                  <AppText tipo="legenda" peso="forte" style={styles.link}>Tentar novamente</AppText>
                </Pressable>
              </View>
            ) : isFetchingCatalog && (
              <View style={styles.syncNotice} accessibilityLiveRegion="polite">
                <SpinningIcon name="autorenew" size={14} color={colors.accentLink} />
                <AppText tipo="legenda" style={styles.muted}>Atualizando catálogo…</AppText>
              </View>
            )}
            <FadeInBlock delay={35}>
              <View style={[styles.hero, styles.heroMain]}>
                <View style={styles.heroGlow} />
                {featuredSample && featuredArtwork && (
                  <View style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]} aria-hidden>
                    <TitleArtwork
                      id={featuredSample.id}
                      variant="backdrop"
                      posterPath={featuredSample.tmdbPosterPath}
                      backdropPath={featuredSample.tmdbBackdropPath}
                      priority="high"
                      transition={0}
                    />
                    <LinearGradient
                      colors={[colors.heroBg, withAlpha(colors.heroBg, 0.78), withAlpha(colors.heroBg, 0.28)]}
                      locations={[0, 0.57, 1]}
                      start={{ x: 0, y: 1 }}
                      end={{ x: 1, y: 0 }}
                      style={StyleSheet.absoluteFill}
                    />
                  </View>
                )}
                <AppText headingLevel={1} tipo="destaque" peso="extraforte" style={[styles.heroTitle, styles.heroMainTitle]}>
                  O que vamos assistir?
                </AppText>
                <View style={styles.heroActions}>
                  <View style={[
                    styles.drawButtonGroup,
                    (!roulette.drawPreferencesReady || roulette.isDrawing) && styles.drawButtonDisabled,
                  ]}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.drawButton,
                        styles.drawButtonSegment,
                        pressed && styles.pressed,
                      ]}
                      onPress={roulette.drawNow}
                      disabled={!roulette.drawPreferencesReady || roulette.isDrawing}
                      accessibilityRole="button"
                      accessibilityLabel="Sortear agora"
                      accessibilityState={{ busy: roulette.isDrawing }}>
                      <MaterialIcons name="casino" size={18} color={colors.textOnAccent} />
                      <AppText peso="forte" style={[styles.drawButtonText, styles.drawButtonSegmentText]}>Sortear agora</AppText>
                    </Pressable>
                    <Pressable
                      style={({ pressed }) => [
                        styles.filterButton,
                        pressed && styles.pressed,
                      ]}
                      onPress={roulette.openDrawModal}
                      disabled={!roulette.drawPreferencesReady || roulette.isDrawing}
                      accessibilityRole="button"
                      accessibilityLabel={
                        hasActiveFilters
                          ? `Ajustar filtros (${roulette.activeFilterCount} ${roulette.activeFilterCount === 1 ? 'ativo' : 'ativos'})`
                          : 'Ajustar filtros'
                      }>
                      <MaterialIcons
                        name="tune"
                        size={20}
                        color={colors.textOnAccent}
                      />
                      <FilterCountBadge
                        count={roulette.activeFilterCount}
                        borderColor={colors.heroBg}
                      />
                    </Pressable>
                  </View>
                  {featuredSample && (
                    <Pressable
                      style={({ pressed }) => [styles.heroShowcase, pressed && styles.pressed]}
                      onPress={() => openDetails(featuredSample)}
                      accessibilityRole="button"
                      accessibilityLabel={`Ver destaque ${featuredSample.title}`}>
                      <View style={styles.featureIcon}>
                        <MaterialIcons name={featuredSample.icon} size={16} color={colors.textOnNavy} />
                      </View>
                      <View style={styles.featureCopy}>
                        <AppText tipo="legenda" style={styles.featureMeta}>Destaque do seu catálogo</AppText>
                        <AppText peso="forte" style={styles.featureTitle} numberOfLines={1}>{featuredSample.title}</AppText>
                      </View>
                      <MaterialIcons name="chevron-right" size={18} color={colors.textOnNavy} />
                    </Pressable>
                  )}
                </View>
              </View>
            </FadeInBlock>
          </>
        )}

        {hasCatalog && todayTitles.length > 0 && (
          <FadeInBlock delay={70} style={styles.todaySectionWrap}>
            <View style={styles.sectionHeader}>
              <AppText headingLevel={2} tipo="subtitulo" peso="forte" style={styles.sectionTitle}>Para assistir hoje</AppText>
              <Pressable
                style={({ pressed }) => [styles.sectionLinkBtn, pressed && styles.pressed]}
                onPress={() => router.navigate('/explore')}
                accessibilityRole="button">
                <AppText tipo="legenda" peso="forte" style={styles.link}>Explorar catálogo</AppText>
                <MaterialIcons name="chevron-right" size={18} color={colors.accentLink} style={styles.sectionLinkIconExplore} />
              </Pressable>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.titleList}>
              {todayTitles.map((title, index) => {
                const hasArtwork = getArtworkUri(title.id, 'poster', {
                  posterPath: title.tmdbPosterPath,
                  backdropPath: title.tmdbBackdropPath,
                }) !== null;
                const verifiedServices = getConfirmedTitleServices(title);
                const titleActiveServices = verifiedServices.filter((service) =>
                  activeServiceSet.has(service),
                );
                const badgeServices = titleActiveServices.length > 0 ? titleActiveServices : verifiedServices;
                return (
                  <Pressable
                    style={({ pressed }) => [styles.titleCard, pressed && styles.pressed]}
                    key={title.id}
                    onPress={() => openDetails(title)}
                    accessibilityRole="button">
                    <View style={[styles.poster, { backgroundColor: title.color }]}>
                      <TitleArtwork
                        id={title.id}
                        variant="poster"
                        size={TMDB_CARD_POSTER_SIZE}
                        posterPath={title.tmdbPosterPath}
                        backdropPath={title.tmdbBackdropPath}
                        priority={index < 2 ? 'high' : 'normal'}
                        transition={index < 2 ? 0 : 200}
                      />
                      {!hasArtwork && <MaterialIcons name={title.icon} size={34} color={colors.textOnNavy} />}
                      {hasArtwork && (
                        <LinearGradient
                          colors={['rgba(9, 15, 23, 0)', 'rgba(9, 15, 23, 0.34)', 'rgba(9, 15, 23, 0.78)']}
                          locations={[0, 0.5, 1]}
                          style={[styles.posterBottomGradient, { pointerEvents: 'none' }]}
                        />
                      )}
                      {badgeServices.length > 0 && (
                        <View style={styles.posterServicesCorner}>
                          <ServiceLogoList
                            services={badgeServices}
                            size={SERVICE_LOGO_SIZES.badge}
                            maxVisible={2}
                            gap={3}
                            overflowGap={3}
                          />
                        </View>
                      )}
                      <View style={[styles.posterRating, hasArtwork && styles.posterRatingCorner]}>
                        <MaterialIcons name="star" size={12} color={colors.accentPrimary} />
                        <AppText tipo="legenda" peso="forte" tabular style={styles.posterRatingText}>{formatAverageRating(title)}</AppText>
                      </View>
                      {!hasArtwork && <AppText tipo="legenda" peso="forte" style={styles.posterLabel}>{title.title.toUpperCase()}</AppText>}
                    </View>
                    <AppText peso="forte" style={styles.titleName} numberOfLines={1}>{title.title}</AppText>
                    <AppText tipo="legenda" tabular style={styles.muted}>{title.kind} · {title.year}</AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          </FadeInBlock>
        )}

        {activeSubscriptions.length > 0 && (
          <FadeInBlock delay={105}>
            <View style={styles.servicesSectionWrap}>
              <View style={styles.sectionHeader}>
                <View>
                  <AppText headingLevel={2} tipo="subtitulo" peso="forte" style={styles.sectionTitle}>Seus streamings</AppText>
                </View>
                <Pressable
                  style={({ pressed }) => [styles.sectionLinkBtn, pressed && styles.pressed]}
                  onPress={() => router.navigate('/subscriptions')}
                  accessibilityRole="button">
                  <AppText tipo="legenda" peso="forte" style={styles.link}>Gerenciar</AppText>
                  <MaterialIcons name="chevron-right" size={18} color={colors.accentLink} style={styles.sectionLinkIcon} />
                </Pressable>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.serviceList}>
                {activeSubscriptions.map((subscription) => (
                  <Pressable
                    style={({ pressed }) => [styles.serviceCard, pressed && styles.pressed]}
                    key={subscription.id}
                    onPress={() => router.navigate('/subscriptions')}
                    accessibilityRole="button">
                    <ServiceLogo name={subscription.provider} size={SERVICE_LOGO_SIZES.card} />
                    <View style={styles.serviceCopy}>
                      <AppText peso="forte" style={styles.serviceName} numberOfLines={1}>{subscription.provider}</AppText>
                      {Number.isFinite(subscription.monthlyPrice) && subscription.monthlyPrice > 0 && (
                        <AppText tipo="legenda" peso="forte" tabular style={styles.servicePrice} numberOfLines={1}>{formatCurrency(subscription.monthlyPrice)}/mês</AppText>
                      )}
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          </FadeInBlock>
        )}
      </ScrollView>

      <DrawFlowModal
        visible={roulette.drawModalVisible}
        phase={roulette.phase}
        spinSession={roulette.spinSession}
        incompleteConfirmVisible={roulette.incompleteConfirmVisible}
        activeSubscriptions={roulette.activeSubscriptions}
        availableGenres={roulette.availableGenres}
        eligibleCount={roulette.drawCandidatesCount}
        drawCandidatesLoading={roulette.drawCandidatesLoading}
        drawMessage={roulette.drawMessage}
        isDrawing={roulette.isDrawing}
        watchedCount={roulette.watchedCount}
        filters={roulette.filters}
        enabledServices={roulette.enabledServices}
        winnerDuration={roulette.winnerDuration}
        winnerTrailerUrl={roulette.winnerTrailerUrl}
        isWinnerSaved={roulette.isWinnerSaved}
        isWinnerWatched={roulette.isWinnerWatched}
        canRateWinner={roulette.canRateWinner}
        winnerUserRatingSummary={winnerRatingSummary.summary}
        winnerPersonalRating={winnerPersonalRating.rating}
        onClose={roulette.handleClose}
        onSelectKind={roulette.setKind}
        onToggleGenre={roulette.toggleGenre}
        onClearGenres={roulette.clearGenres}
        onToggleService={roulette.toggleService}
        onToggleHideWatched={roulette.setHideWatched}
        onResetFilters={roulette.resetFilters}
        onDrawPress={roulette.handleDrawPress}
        onConfirmIncompleteDraw={roulette.confirmIncompleteDraw}
        onCancelIncompleteDraw={roulette.cancelIncompleteDraw}
        onRouletteDone={roulette.handleRouletteDone}
        onDrawAnother={roulette.handleDrawAnother}
        onMarkWinnerWatched={roulette.winnerProgressReady ? roulette.handleMarkWinnerWatched : undefined}
        onRateWinner={roulette.openWinnerRating}
        onToggleWinnerSaved={roulette.handleToggleWinnerSaved}
      />

      <TitleDetailsModal
        title={selectedTitle}
        visible={detailsVisible}
        activeSubscriptions={activeSubscriptions}
        duration={selectedDuration}
        trailerUrl={selectedTrailerUrl}
        saved={isSelectedSaved}
        watched={selectedProgress.isTitleMarkedWatched}
        userRatingSummary={selectedRatingSummary.summary}
        personalRating={selectedPersonalRating.rating}
        canRate={canRateSelected}
        eyebrow="PARA ASSISTIR HOJE"
        onClose={() => setDetailsVisible(false)}
        onMarkWatched={selectedProgress.ready ? handleMarkSelectedWatched : undefined}
        onToggleSave={() => {
          if (selectedTitle) toggleSavedTitle(selectedTitle);
        }}
        onPressRate={() => {
          if (selectedTitle && canRateSelected) {
            setDetailsRatingTitle(selectedTitle);
          }
        }}
      />

      <PersonalRatingModal
        visible={Boolean(activeRatingTarget)}
        titleName={activeRatingTarget?.title ?? ''}
        initialRating={activeModalPersonalRating.rating}
        communitySummary={activeRatingModalSummary.summary}
        canRate={
          roulette.personalRatingWinner ? roulette.canRateWinner : canRateSelected
        }
        onSave={activeModalPersonalRating.saveRating}
        onClose={() => {
          if (roulette.personalRatingWinner) {
            roulette.closePersonalRating();
          } else {
            setDetailsRatingTitle(null);
          }
        }}
      />

      <SubscriptionEditorModal
        visible={editorOpen}
        onClose={() => setEditorOpen(false)}
        onSave={async (subscription) => {
          await saveSubscription(subscription);
          setEditorOpen(false);
        }}
      />
    </SafeAreaView>
  );
}

const createStyles = (theme: Theme) => ({
  safeArea: { flex: 1, backgroundColor: theme.colors.bgPrimary },
  stickyTopbar: {
    position: 'relative' as const,
    zIndex: 10,
    backgroundColor: theme.colors.bgPrimary,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.transparent,
  },
  stickyTopbarScrolled: {
    borderBottomColor: theme.colors.borderSubtle,
  },
  stickyEdgeScrim: {
    position: 'absolute' as const,
    left: 0,
    right: 0,
    bottom: -11,
    height: 10,
  },
  container: { width: '100%' as const, maxWidth: 640, alignSelf: 'center' as const, paddingHorizontal: 20, paddingTop: 10 },
  topbar: { width: '100%' as const, maxWidth: 640, alignSelf: 'center' as const, minHeight: theme.touchTarget.min + 22, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 11, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12 },
  pressed: { opacity: 0.86, transform: [{ scale: 0.98 }] },
  statusCard: { marginBottom: 22 },
  statusText: { flexShrink: 1 },
  syncNotice: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 6, marginBottom: 10 },
  muted: { color: theme.colors.textSecondary, fontSize: 13, lineHeight: 18 },
  hero: { overflow: 'hidden' as const, borderRadius: 24, backgroundColor: theme.colors.heroBg, borderWidth: 1, borderColor: theme.colors.heroBorder, marginBottom: 26 },
  heroGlow: { position: 'absolute' as const, width: 340, height: 340, borderRadius: 170, right: -70, top: -148, backgroundColor: theme.colors.heroGlow },
  heroMain: { minHeight: 250, justifyContent: 'space-between' as const, paddingHorizontal: theme.spacing.s22, paddingTop: theme.spacing.s22, paddingBottom: theme.spacing.s18 },
  heroActions: { gap: theme.spacing.lg },
  setupHero: { padding: 24, gap: 10, marginBottom: 0 },
  heroTitle: { color: '#FFFFFF', lineHeight: 36, marginTop: 4, marginBottom: 12, maxWidth: 320 },
  heroMainTitle: { fontSize: 30, lineHeight: 35, marginTop: 0, marginBottom: theme.spacing.s20 },
  heroDescription: { color: '#D1D5DB', maxWidth: 290, fontSize: 13, lineHeight: 13 * 1.5, marginBottom: 12 },
  drawButton: { alignSelf: 'flex-start' as const, minHeight: 44, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, borderRadius: 12, backgroundColor: theme.colors.accentPrimary, paddingHorizontal: 16, paddingVertical: 11 },
  drawButtonGroup: { alignSelf: 'flex-start' as const, flexDirection: 'row' as const, borderRadius: 12, backgroundColor: theme.colors.accentPrimary, overflow: 'visible' as const },
  drawButtonSegment: { minHeight: 61, paddingHorizontal: 24, flexShrink: 1, alignSelf: 'stretch' as const, backgroundColor: 'transparent' },
  filterButton: { minWidth: 63, minHeight: 61, borderLeftWidth: 1, borderLeftColor: withAlpha(theme.colors.textOnAccent, 0.24), borderTopRightRadius: 12, borderBottomRightRadius: 12, alignItems: 'center' as const, justifyContent: 'center' as const, overflow: 'visible' as const },
  drawButtonSegmentText: { fontSize: 17 },
  drawButtonDisabled: { opacity: 0.55 },
  drawButtonText: { color: theme.colors.textOnAccent, fontSize: 14 },
  heroShowcase: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, paddingVertical: 9, paddingHorizontal: 11, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.cardBorderOverlay, backgroundColor: withAlpha(theme.colors.heroBg, 0.94) },
  featureIcon: { width: 32, height: 32, alignItems: 'center' as const, justifyContent: 'center' as const, borderRadius: 9, backgroundColor: theme.colors.heroGlow },
  featureCopy: { flex: 1 },
  featureTitle: { color: theme.colors.textOnNavy, fontSize: 13.5, lineHeight: 18 },
  featureMeta: { color: theme.colors.textOnNavyMuted, fontSize: 11.5, lineHeight: 15 },
  posterBottomGradient: { position: 'absolute' as const, left: 0, right: 0, bottom: 0, height: '44%' as const },
  sectionHeader: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, marginBottom: 13 },
  sectionTitle: { color: theme.colors.textPrimary, fontSize: 21, lineHeight: 25, includeFontPadding: false, textAlignVertical: 'center' as const },
  sectionLinkBtn: { minHeight: theme.touchTarget.min, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 2, paddingLeft: 8 },
  sectionLinkIcon: { marginTop: 0.85 },
  sectionLinkIconExplore: { marginTop: 2.65 },
  link: { color: theme.colors.accentLink, fontSize: 15, lineHeight: 19, includeFontPadding: false, textAlignVertical: 'center' as const },
  servicesSectionWrap: { marginBottom: 21 },
  todaySectionWrap: { marginBottom: 22 },
  serviceList: { gap: 10, paddingBottom: 6 },
  serviceCard: { width: 154, height: 70, paddingHorizontal: 10, paddingVertical: 11, borderRadius: 16, backgroundColor: theme.colors.bgSurface, borderWidth: 1, borderColor: theme.colors.borderSubtle, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 9 },
  serviceCopy: { flex: 1, minWidth: 0 },
  serviceName: { color: theme.colors.textPrimary, fontSize: 14, lineHeight: 19, marginBottom: 1 },
  servicePrice: { color: theme.colors.textSecondary, fontSize: 12.5, lineHeight: 17 },
  titleList: { gap: 13, paddingBottom: 6 },
  titleCard: { width: 144 },
  poster: { height: 194, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.borderSubtle, justifyContent: 'center' as const, alignItems: 'center' as const, gap: 10, padding: 11, marginBottom: 9, overflow: 'hidden' as const },
  posterRating: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 2, backgroundColor: 'rgba(15, 20, 28, 0.85)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.14)', borderRadius: 9, paddingHorizontal: 6, paddingVertical: 3 },
  posterRatingCorner: { position: 'absolute' as const, bottom: 8, left: 8 },
  posterServicesCorner: { position: 'absolute' as const, top: 8, right: 8, backgroundColor: withAlpha(theme.colors.heroBg, 0.78), borderRadius: 9, padding: 3 },
  posterRatingText: { color: theme.colors.textOnNavy, fontSize: 10 },
  posterLabel: { color: theme.colors.textOnNavy, textAlign: 'center' as const, letterSpacing: 0.8 },
  titleName: { color: theme.colors.textPrimary, fontSize: 14, lineHeight: 19, letterSpacing: -0.15 },
});
