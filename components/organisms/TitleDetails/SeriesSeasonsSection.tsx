import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { memo, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { AppText } from '@/components/atoms/AppText';
import { CollapsibleSection } from '@/components/atoms/CollapsibleSection';
import { SkeletonBox } from '@/components/atoms/SkeletonBox';
import { Theme, type ThemeColors, THEME, withAlpha } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import type { EpisodeSummary, SeasonSummary } from '@/types/media';
import { triggerSelectionHaptic, triggerSuccessHaptic } from '@/utils/haptics';
import {
  SEASONS_COLLAPSE_THRESHOLD,
  selectVisibleSeasons,
  shouldCloseExpandedSeasonOnCollapse,
} from '@/utils/seasonsWindow';

const EMPTY_EPISODE_NUMBERS: number[] = [];
const EPISODES_PAGE_SIZE = 30;

type EpisodeRowProps = {
  seasonNumber: number;
  episode: EpisodeSummary;
  watched: boolean;
  onToggleEpisode: (seasonNumber: number, episodeNumber: number) => void;
  styles: ReturnType<typeof createStyles>;
  colors: ThemeColors;
};

const EpisodeRow = memo(function EpisodeRow({
  seasonNumber,
  episode,
  watched,
  onToggleEpisode,
  styles,
  colors,
}: EpisodeRowProps) {
  const epRating =
    typeof episode.voteAverage === 'number' && episode.voteAverage > 0
      ? episode.voteAverage.toFixed(1).replace('.', ',')
      : null;

  return (
    <Pressable
      onPress={() => {
        triggerSelectionHaptic();
        onToggleEpisode(seasonNumber, episode.episodeNumber);
      }}
      style={({ pressed }) => [
        styles.episodeRow,
        watched && styles.episodeRowWatched,
        pressed && styles.pressed,
      ]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: watched }}
      accessibilityLabel={`Episódio ${episode.episodeNumber}: ${episode.name}`}>
      <MaterialIcons
        name={watched ? 'check-circle' : 'radio-button-unchecked'}
        size={19}
        color={watched ? colors.successText : colors.textMuted}
      />
      <View style={styles.episodeTextCol}>
        <AppText
          tipo="legenda"
          peso="forte"
          style={[styles.episodeName, watched && styles.episodeNameWatched]}
          numberOfLines={1}>
          {episode.episodeNumber}. {episode.name}
        </AppText>
        {(episode.runtime || epRating) && (
          <AppText tipo="legenda" style={styles.episodeSub}>
            {[
              episode.runtime ? `${episode.runtime}min` : null,
              epRating ? `★ ${epRating}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
        )}
      </View>
    </Pressable>
  );
});

type SeriesSeasonsSectionProps = {
  seasons: SeasonSummary[];
  expandedSeason: number | null;
  episodesBySeason: Partial<Record<number, EpisodeSummary[]>>;
  loadingSeasonNumber: number | null;
  seasonEpisodesError?: string | null;
  onToggleExpandSeason: (seasonNumber: number) => void;
  onRetrySeasonEpisodes?: (seasonNumber: number) => void;
  totalWatchedEpisodes: number;
  directWatched?: boolean;
  directWatchedDisabled?: boolean;
  onToggleDirectWatched?: () => void;
  isEpisodeWatched: (seasonNumber: number, episodeNumber: number) => boolean;
  getSeasonWatchedCount: (seasonNumber: number) => number;
  isSeasonCompleted: (seasonNumber: number, episodeCount: number) => boolean;
  onToggleEpisode: (seasonNumber: number, episodeNumber: number) => void;
  onToggleSeason: (seasonNumber: number, episodeCount: number, episodeNumbers?: number[]) => void;
};

type SeasonAccordionProps = {
  season: SeasonSummary;
  expanded: boolean;
  watchedCount: number;
  completed: boolean;
  episodes: EpisodeSummary[] | undefined;
  loadingEpisodes: boolean;
  episodesError: string | null;
  isEpisodeWatched: (seasonNumber: number, episodeNumber: number) => boolean;
  onToggleExpand: () => void;
  onRetryEpisodes?: () => void;
  onToggleEpisode: (seasonNumber: number, episodeNumber: number) => void;
  onToggleSeason: (seasonNumber: number, episodeCount: number, episodeNumbers?: number[]) => void;
};

function SeasonAccordion({
  season,
  expanded,
  watchedCount,
  completed,
  episodes,
  loadingEpisodes,
  episodesError,
  isEpisodeWatched,
  onToggleExpand,
  onRetryEpisodes,
  onToggleEpisode,
  onToggleSeason,
}: SeasonAccordionProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const reducedMotion = useReducedMotion();
  const [prevExpanded, setPrevExpanded] = useState(expanded);
  const [visibleCount, setVisibleCount] = useState(EPISODES_PAGE_SIZE);

  if (expanded !== prevExpanded) {
    setPrevExpanded(expanded);
    if (!expanded) {
      setVisibleCount(EPISODES_PAGE_SIZE);
    }
  }

  const chevronRotation = useSharedValue(expanded ? 180 : 0);

  useEffect(() => {
    chevronRotation.set(
      reducedMotion
        ? expanded
          ? 180
          : 0
        : withTiming(expanded ? 180 : 0, {
            duration: 240,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
          }),
    );
  }, [chevronRotation, expanded, reducedMotion]);

  const chevronAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${chevronRotation.get()}deg` }],
  }));

  const fallbackEpisodeNumbers = useMemo(
    () =>
      expanded && (!episodes || episodes.length === 0)
        ? Array.from({ length: Math.max(0, season.episodeCount) }, (_, idx) => idx + 1)
        : EMPTY_EPISODE_NUMBERS,
    [episodes, expanded, season.episodeCount],
  );

  const visibleEpisodes = useMemo(
    () => (episodes && episodes.length > 0 ? episodes.slice(0, visibleCount) : undefined),
    [episodes, visibleCount],
  );
  const visibleFallbackEpisodes = useMemo(
    () => fallbackEpisodeNumbers.slice(0, visibleCount),
    [fallbackEpisodeNumbers, visibleCount],
  );

  const handleToggleSeason = () => {
    if (completed) {
      triggerSelectionHaptic();
    } else {
      triggerSuccessHaptic();
    }
    const knownEpisodeNumbers =
      episodes && episodes.length > 0 ? episodes.map((ep) => ep.episodeNumber) : undefined;
    onToggleSeason(season.seasonNumber, season.episodeCount, knownEpisodeNumbers);
  };

  const seasonLabel =
    season.name && season.name.trim().length > 0
      ? season.name
      : `Temporada ${season.seasonNumber}`;
  const clampedWatched = Math.min(watchedCount, season.episodeCount);
  const inProgress = !completed && clampedWatched > 0 && season.episodeCount > 0;
  const ratingText =
    typeof season.voteAverage === 'number' && season.voteAverage > 0
      ? season.voteAverage.toFixed(1).replace('.', ',')
      : null;

  return (
    <View
      style={[
        styles.seasonCard,
        completed && { borderColor: withAlpha(colors.successText, 0.42) },
        inProgress && { borderColor: withAlpha(colors.accentLink, 0.45) },
      ]}>
      <View style={styles.seasonHeader}>
        <Pressable
          onPress={() => {
            triggerSelectionHaptic();
            onToggleExpand();
          }}
          style={({ pressed }) => [styles.seasonToggleArea, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={`${seasonLabel}, ${season.episodeCount} ${season.episodeCount === 1 ? 'episódio' : 'episódios'}`}>
          <Animated.View style={chevronAnimatedStyle}>
            <MaterialIcons name="expand-more" size={20} color={colors.textSecondary} />
          </Animated.View>
          <View style={styles.seasonInfo}>
            <View style={styles.seasonTitleRow}>
              <AppText tipo="texto" peso="forte" style={styles.seasonTitle} numberOfLines={1}>
                {seasonLabel}
              </AppText>
              {ratingText && (
                <View style={styles.seasonRatingPill}>
                  <MaterialIcons name="star" size={11} color={colors.accentPrimary} />
                  <AppText tipo="legenda" peso="forte" style={styles.seasonRatingText}>
                    {ratingText}
                  </AppText>
                </View>
              )}
            </View>
            <AppText tipo="legenda" style={styles.seasonMeta}>
              {season.episodeCount} {season.episodeCount === 1 ? 'episódio' : 'episódios'} ·{' '}
              <AppText
                tipo="legenda"
                peso={inProgress ? 'forte' : 'normal'}
                style={[styles.seasonMeta, inProgress && styles.seasonMetaInProgress]}>
                {clampedWatched}/{season.episodeCount}{' '}
                {season.episodeCount === 1 ? 'assistido' : 'assistidos'}
              </AppText>
            </AppText>
          </View>
        </Pressable>

        <Pressable
          onPress={handleToggleSeason}
          style={({ pressed }) => [
            styles.seasonMarkBtn,
            completed ? styles.seasonMarkBtnDone : styles.seasonMarkBtnDefault,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityState={{ checked: completed }}
          accessibilityLabel={
            completed
              ? `Desmarcar ${seasonLabel} como assistida`
              : `Marcar ${seasonLabel} como assistida`
          }>
          <MaterialIcons
            name={completed ? 'check-circle' : 'radio-button-unchecked'}
            size={15}
            color={completed ? colors.successText : colors.textPrimary}
          />
          <AppText
            tipo="legenda"
            peso="forte"
            style={[styles.seasonMarkText, completed && styles.seasonMarkTextDone]}>
            {completed ? 'Assistida' : 'Marcar'}
          </AppText>
        </Pressable>
      </View>

      <CollapsibleSection
        expanded={expanded}
        slideOffset={-6}
        openDuration={250}
        closeDuration={200}>
        <View style={styles.episodesList}>
          {loadingEpisodes ? (
            <View style={styles.episodesSkeleton}>
              <SkeletonBox width="100%" height={36} borderRadius={THEME.radius.sm} />
              <SkeletonBox width="100%" height={36} borderRadius={THEME.radius.sm} />
              <SkeletonBox width="85%" height={36} borderRadius={THEME.radius.sm} />
            </View>
          ) : episodesError && (!episodes || episodes.length === 0) ? (
            <View style={styles.episodesErrorBox}>
              <AppText tipo="legenda" style={styles.episodesErrorText}>
                {episodesError}
              </AppText>
              {onRetryEpisodes && (
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    onRetryEpisodes();
                  }}
                  style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel={`Tentar carregar episódios da ${seasonLabel} novamente`}>
                  <MaterialIcons name="refresh" size={14} color={colors.savedActiveText} />
                  <AppText tipo="legenda" peso="forte" style={styles.retryButtonText}>
                    Tentar novamente
                  </AppText>
                </Pressable>
              )}
            </View>
          ) : visibleEpisodes && episodes && episodes.length > 0 ? (
            <Animated.View
              entering={reducedMotion ? undefined : FadeIn.duration(200)}
              style={styles.episodesItems}>
              {visibleEpisodes.map((ep) => (
                <EpisodeRow
                  key={ep.episodeNumber}
                  seasonNumber={season.seasonNumber}
                  episode={ep}
                  watched={isEpisodeWatched(season.seasonNumber, ep.episodeNumber)}
                  onToggleEpisode={onToggleEpisode}
                  styles={styles}
                  colors={colors}
                />
              ))}
              {episodes.length > visibleEpisodes.length && (
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    setVisibleCount((current) => current + EPISODES_PAGE_SIZE);
                  }}
                  style={({ pressed }) => [styles.showMoreEpisodesBtn, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel={`Mostrar mais episódios, exibindo ${visibleEpisodes.length} de ${episodes.length}`}>
                  <AppText tipo="legenda" peso="forte" style={styles.showMoreEpisodesText}>
                    Mostrar mais episódios ({visibleEpisodes.length} de {episodes.length})
                  </AppText>
                </Pressable>
              )}
            </Animated.View>
          ) : (
            <Animated.View
              entering={reducedMotion ? undefined : FadeIn.duration(200)}
              style={styles.episodesItems}>
              <View style={styles.fallbackEpisodesWrap}>
                {visibleFallbackEpisodes.map((epNum) => {
                  const watched = isEpisodeWatched(season.seasonNumber, epNum);
                  return (
                    <Pressable
                      key={epNum}
                      onPress={() => {
                        triggerSelectionHaptic();
                        onToggleEpisode(season.seasonNumber, epNum);
                      }}
                      style={({ pressed }) => [
                        styles.fallbackEpisodePill,
                        watched && styles.fallbackEpisodePillWatched,
                        pressed && styles.pressed,
                      ]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: watched }}
                      accessibilityLabel={`Episódio ${epNum}`}>
                      <AppText
                        tipo="legenda"
                        peso="forte"
                        style={[
                          styles.fallbackEpisodeText,
                          watched && styles.fallbackEpisodeTextWatched,
                        ]}>
                        Ep. {epNum}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
              {fallbackEpisodeNumbers.length > visibleFallbackEpisodes.length && (
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    setVisibleCount((current) => current + EPISODES_PAGE_SIZE);
                  }}
                  style={({ pressed }) => [styles.showMoreEpisodesBtn, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel={`Mostrar mais episódios, exibindo ${visibleFallbackEpisodes.length} de ${fallbackEpisodeNumbers.length}`}>
                  <AppText tipo="legenda" peso="forte" style={styles.showMoreEpisodesText}>
                    Mostrar mais episódios ({visibleFallbackEpisodes.length} de {fallbackEpisodeNumbers.length})
                  </AppText>
                </Pressable>
              )}
            </Animated.View>
          )}
        </View>
      </CollapsibleSection>
    </View>
  );
}

export function SeriesSeasonsSection({
  seasons,
  expandedSeason,
  episodesBySeason,
  loadingSeasonNumber,
  seasonEpisodesError = null,
  onToggleExpandSeason,
  onRetrySeasonEpisodes,
  totalWatchedEpisodes,
  directWatched = false,
  directWatchedDisabled = false,
  onToggleDirectWatched,
  isEpisodeWatched,
  getSeasonWatchedCount,
  isSeasonCompleted,
  onToggleEpisode,
  onToggleSeason,
}: SeriesSeasonsSectionProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const reducedMotion = useReducedMotion();
  const [showAllSeasons, setShowAllSeasons] = useState(false);

  const hasMoreSeasons = seasons.length > SEASONS_COLLAPSE_THRESHOLD;
  const visibleSeasons = useMemo(
    () =>
      selectVisibleSeasons(seasons, {
        showAll: showAllSeasons,
        getSeasonWatchedCount,
        isSeasonCompleted,
      }),
    [getSeasonWatchedCount, isSeasonCompleted, seasons, showAllSeasons],
  );

  const toggleAllChevronRotation = useSharedValue(showAllSeasons ? 180 : 0);
  useEffect(() => {
    toggleAllChevronRotation.set(
      reducedMotion
        ? showAllSeasons
          ? 180
          : 0
        : withTiming(showAllSeasons ? 180 : 0, {
            duration: 240,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
          }),
    );
  }, [reducedMotion, showAllSeasons, toggleAllChevronRotation]);

  const toggleAllChevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${toggleAllChevronRotation.get()}deg` }],
  }));

  const handleToggleAllSeasons = () => {
    triggerSelectionHaptic();
    if (showAllSeasons) {
      const collapsedSeasons = selectVisibleSeasons(seasons, {
        showAll: false,
        getSeasonWatchedCount,
        isSeasonCompleted,
      });
      if (
        expandedSeason !== null &&
        shouldCloseExpandedSeasonOnCollapse(expandedSeason, collapsedSeasons)
      ) {
        onToggleExpandSeason(expandedSeason);
      }
      setShowAllSeasons(false);
    } else {
      setShowAllSeasons(true);
    }
  };

  const totalEpisodes = useMemo(
    () => seasons.reduce((acc, item) => acc + Math.max(0, item.episodeCount), 0),
    [seasons],
  );
  const clampedWatchedTotal = Math.min(totalWatchedEpisodes, totalEpisodes);
  const progressRatio = totalEpisodes > 0 ? Math.min(1, clampedWatchedTotal / totalEpisodes) : 0;
  const progressPercent = Math.round(progressRatio * 100);

  const barProgress = useSharedValue(progressRatio);
  useEffect(() => {
    if (reducedMotion) {
      barProgress.set(progressRatio);
      return;
    }
    barProgress.set(
      withTiming(progressRatio, { duration: 260, easing: Easing.out(Easing.cubic) }),
    );
  }, [barProgress, progressRatio, reducedMotion]);

  const barFillStyle = useAnimatedStyle(() => ({
    width: `${Math.round(barProgress.get() * 1000) / 10}%`,
  }));

  if (seasons.length === 0) {
    return null;
  }

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <AppText headingLevel={2} tipo="subtitulo" peso="forte" style={styles.sectionTitle}>
          Temporadas e progresso
        </AppText>
        <AppText tipo="legenda" peso="forte" style={styles.progressSummaryText}>
          {clampedWatchedTotal}/{totalEpisodes} ep. ({progressPercent}%)
        </AppText>
      </View>

      <View style={styles.progressCard}>
        <View style={styles.progressTrack}>
          <Animated.View
            style={[
              styles.progressFill,
              {
                backgroundColor:
                  progressPercent === 100 ? colors.successText : colors.accentPrimary,
              },
              barFillStyle,
            ]}
          />
        </View>
        <AppText tipo="legenda" style={styles.progressHint}>
          {clampedWatchedTotal === 0
            ? (directWatched
                ? 'Obra marcada como assistida.'
                : 'Marque os episódios ou temporadas conforme for assistindo.')
            : progressPercent === 100
              ? 'Você concluiu todos os episódios disponíveis!'
              : totalEpisodes - clampedWatchedTotal === 1
                ? 'Falta 1 episódio para concluir.'
                : `Faltam ${totalEpisodes - clampedWatchedTotal} episódios para concluir.`}
        </AppText>
        {onToggleDirectWatched && (directWatched || clampedWatchedTotal === 0) && (
          <View style={styles.directWatchedRow}>
            <AppText tipo="legenda" style={styles.directWatchedHint}>
              {directWatched ? 'Deseja desfazer a marcação?' : 'Já assistiu toda a série?'}
            </AppText>
            <Pressable
              onPress={() => {
                if (directWatched) triggerSelectionHaptic();
                else triggerSuccessHaptic();
                onToggleDirectWatched();
              }}
              disabled={directWatchedDisabled}
              style={({ pressed }) => [
                styles.directWatchedBtn,
                directWatched && styles.directWatchedBtnDone,
                (pressed || directWatchedDisabled) && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ checked: directWatched, disabled: directWatchedDisabled }}>
              <MaterialIcons
                name={directWatched ? 'check-circle' : 'visibility'}
                size={14}
                color={directWatched ? colors.successText : colors.textPrimary}
              />
              <AppText
                tipo="legenda"
                peso="forte"
                style={[styles.directWatchedBtnText, directWatched && styles.directWatchedBtnTextDone]}>
                {directWatched ? 'Desmarcar' : 'Já assisti'}
              </AppText>
            </Pressable>
          </View>
        )}
      </View>

      <View style={styles.seasonsList}>
        {visibleSeasons.map((season) => {
          const isExpanded = expandedSeason === season.seasonNumber;
          return (
            <SeasonAccordion
              key={season.seasonNumber}
              season={season}
              expanded={isExpanded}
              watchedCount={getSeasonWatchedCount(season.seasonNumber)}
              completed={isSeasonCompleted(season.seasonNumber, season.episodeCount)}
              episodes={episodesBySeason[season.seasonNumber]}
              loadingEpisodes={isExpanded && loadingSeasonNumber === season.seasonNumber}
              episodesError={isExpanded ? seasonEpisodesError : null}
              isEpisodeWatched={isEpisodeWatched}
              onToggleExpand={() => onToggleExpandSeason(season.seasonNumber)}
              onRetryEpisodes={
                onRetrySeasonEpisodes
                  ? () => onRetrySeasonEpisodes(season.seasonNumber)
                  : undefined
              }
              onToggleEpisode={onToggleEpisode}
              onToggleSeason={onToggleSeason}
            />
          );
        })}

        {hasMoreSeasons && (
          <Pressable
            onPress={handleToggleAllSeasons}
            style={({ pressed }) => [styles.toggleAllSeasonsBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityState={{ expanded: showAllSeasons }}
            accessibilityLabel={
              showAllSeasons
                ? 'Mostrar menos temporadas'
                : `Ver todas as ${seasons.length} temporadas`
            }>
            <AppText tipo="legenda" peso="forte" style={styles.toggleAllSeasonsText}>
              {showAllSeasons ? 'Mostrar menos' : `Ver todas as ${seasons.length} temporadas`}
            </AppText>
            <Animated.View style={toggleAllChevronStyle}>
              <MaterialIcons name="expand-more" size={18} color={colors.accentLink} />
            </Animated.View>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) => ({
  section: {
    gap: theme.spacing.sm,
  },
  headerRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: theme.spacing.sm,
  },
  sectionTitle: {
    color: theme.colors.textPrimary,
    fontSize: 16,
  },
  progressSummaryText: {
    color: theme.colors.textSecondary,
    fontSize: 12.5,
  },
  progressCard: {
    backgroundColor: theme.colors.bgSurface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: theme.spacing.md,
    gap: 8,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.bgSurfaceAlt,
    overflow: 'hidden' as const,
  },
  progressFill: {
    height: '100%' as const,
    borderRadius: 4,
  },
  progressHint: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  directWatchedRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: theme.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    paddingTop: 8,
    marginTop: 2,
  },
  directWatchedHint: {
    flex: 1,
    color: theme.colors.textSecondary,
    fontSize: 12,
  },
  directWatchedBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.bgSurfaceAlt,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  directWatchedBtnDone: {
    backgroundColor: theme.colors.bgSuccess,
    borderColor: theme.colors.borderSuccess,
  },
  directWatchedBtnText: {
    color: theme.colors.textPrimary,
    fontSize: 12,
  },
  directWatchedBtnTextDone: {
    color: theme.colors.successText,
  },
  seasonsList: {
    gap: theme.spacing.sm,
  },
  seasonCard: {
    backgroundColor: theme.colors.bgSurface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    overflow: 'hidden' as const,
  },
  seasonHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: theme.spacing.sm,
    paddingVertical: 10,
    paddingHorizontal: theme.spacing.md,
  },
  seasonToggleArea: {
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
  },
  seasonInfo: {
    flex: 1,
    gap: 2,
  },
  seasonTitleRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
  },
  seasonTitle: {
    color: theme.colors.textPrimary,
    fontSize: 14,
    flexShrink: 1,
  },
  seasonRatingPill: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 3,
    backgroundColor: theme.colors.heroBg,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  seasonRatingText: {
    color: theme.colors.textOnNavy,
    fontSize: 10.5,
  },
  seasonMeta: {
    color: theme.colors.textSecondary,
    fontSize: 12,
  },
  seasonMetaInProgress: {
    color: theme.colors.accentLink,
  },
  seasonMarkBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  seasonMarkBtnDefault: {
    backgroundColor: theme.colors.bgSurfaceAlt,
    borderColor: theme.colors.borderSubtle,
  },
  seasonMarkBtnDone: {
    backgroundColor: theme.colors.bgSuccess,
    borderColor: theme.colors.borderSuccess,
  },
  seasonMarkText: {
    color: theme.colors.textPrimary,
    fontSize: 12,
  },
  seasonMarkTextDone: {
    color: theme.colors.successText,
  },
  pressed: {
    opacity: 0.74,
  },
  episodesList: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    gap: 6,
    backgroundColor: theme.colors.bgSurfaceAlt,
  },
  episodesItems: {
    gap: 6,
  },
  episodesSkeleton: {
    gap: 6,
  },
  episodesErrorBox: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: 10,
    backgroundColor: theme.colors.bgSurface,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  episodesErrorText: {
    flex: 1,
    color: theme.colors.textSecondary,
    fontSize: 12,
  },
  retryButton: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.savedActiveBg,
    borderWidth: 1,
    borderColor: theme.colors.savedActiveBorder,
  },
  retryButtonText: {
    color: theme.colors.savedActiveText,
    fontSize: 11.5,
  },
  episodeRow: {
    minHeight: theme.touchTarget.min,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    backgroundColor: theme.colors.bgSurface,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  episodeRowWatched: {
    backgroundColor: theme.isDark
      ? theme.colors.bgSuccess
      : withAlpha(theme.colors.bgSuccess, 0.55),
    borderColor: theme.colors.borderSuccess,
  },
  episodeTextCol: {
    flex: 1,
    gap: 1,
  },
  episodeName: {
    color: theme.colors.textPrimary,
    fontSize: 13,
  },
  episodeNameWatched: {
    color: theme.colors.successText,
  },
  episodeSub: {
    color: theme.colors.textMuted,
    fontSize: 11,
  },
  fallbackEpisodesWrap: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: 6,
  },
  fallbackEpisodePill: {
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.bgSurface,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  fallbackEpisodePillWatched: {
    backgroundColor: theme.colors.bgSuccess,
    borderColor: theme.colors.borderSuccess,
  },
  fallbackEpisodeText: {
    color: theme.colors.textPrimary,
    fontSize: 12,
  },
  fallbackEpisodeTextWatched: {
    color: theme.colors.successText,
  },
  showMoreEpisodesBtn: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.bgSurface,
    paddingVertical: 9,
    paddingHorizontal: 12,
    marginTop: 2,
  },
  showMoreEpisodesText: {
    color: theme.colors.accentLink,
    fontSize: 12,
  },
  toggleAllSeasonsBtn: {
    minHeight: theme.touchTarget.min,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 4,
    backgroundColor: theme.colors.bgSurface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 10,
  },
  toggleAllSeasonsText: {
    color: theme.colors.accentLink,
    fontSize: 13,
  },
});
