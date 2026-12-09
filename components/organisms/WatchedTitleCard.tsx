import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { memo, useCallback } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText } from '@/components/atoms/AppText';
import { TitleArtwork } from '@/components/atoms/TitleArtwork';
import { Theme } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useTitleSeriesMetadata } from '@/hooks/useCatalog';
import type { DrawHistoryEntry } from '@/types/drawHistory';
import type { MediaTitle } from '@/types/media';
import { areWatchedTitleCardPropsEqual } from '@/utils/cardMemo';
import {
  formatUserRatingOutOfFive,
  hasCommunityRating,
  type TitleRatingSummary,
} from '@/utils/titleRating';
import { TMDB_CARD_POSTER_SIZE } from '@/utils/tmdbImage';
import {
  countWatchedSeriesEpisodes,
  isWatchedEntrySerial,
  SeriesProgressMap,
  summarizeWatchedProgress,
} from '@/utils/watchedProgress';

export type WatchedTitleCardProps = {
  id: string;
  title?: MediaTitle;
  drawEntry?: DrawHistoryEntry;
  progressMap?: SeriesProgressMap;
  userRatingSummary?: TitleRatingSummary | null;
  personalRating?: number | null;
  onOpen: (id: string) => void;
  onRate?: (id: string, titleName: string) => void;
};

function formatShortDrawDate(isoDate?: string): string | null {
  if (!isoDate) return null;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;
  const day = String(parsed.getDate()).padStart(2, '0');
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}

/** Card de obra assistida ou em andamento com nota pessoal, badges e barra de progresso. */
export const WatchedTitleCard = memo(function WatchedTitleCard({
  id,
  title,
  drawEntry,
  progressMap,
  userRatingSummary,
  personalRating,
  onOpen,
  onRate,
}: WatchedTitleCardProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const isSerial = isWatchedEntrySerial({ id, title, drawEntry, progressMap });

  const seriesMetadata = useTitleSeriesMetadata(title?.id ?? id, isSerial);
  const totalEpisodes = seriesMetadata?.totalEpisodes ?? null;
  const isOngoing = seriesMetadata?.isOngoing ?? null;

  const summary = summarizeWatchedProgress({ isSerial, progressMap, totalEpisodes, isOngoing });
  const watchedEpisodesCount = countWatchedSeriesEpisodes(progressMap);
  const isFromRoulette = Boolean(drawEntry && drawEntry.acao === 'assistiu');
  const displayTitle = title?.title ?? drawEntry?.title ?? 'Título indisponível';
  const displayKind = title?.kind ?? drawEntry?.kind;
  const baseMeta = title
    ? (title.year > 0 ? `${title.year} · ${title.kind}` : title.kind)
    : (displayKind ?? '');
  const posterPath = title?.tmdbPosterPath ?? drawEntry?.tmdbPosterPath;
  const backdropPath = title?.tmdbBackdropPath;
  const cardColor = title?.color ?? drawEntry?.color ?? colors.navyMuted;

  const completedEpisodesLabel =
    isSerial && watchedEpisodesCount > 0
      ? `${totalEpisodes && totalEpisodes > 0 ? `${Math.min(watchedEpisodesCount, totalEpisodes)}/${totalEpisodes}` : watchedEpisodesCount} ep.`
      : null;
  const completedMeta = summary.completed
    ? [baseMeta, completedEpisodesLabel].filter(Boolean).join(' · ')
    : baseMeta;

  const showRouletteTag = isFromRoulette && (!isSerial || watchedEpisodesCount === 0);
  const rouletteDate = showRouletteTag ? formatShortDrawDate(drawEntry?.sorteadoEm) : null;
  const hasCommunityRatings = hasCommunityRating(userRatingSummary);
  const communityRatingText = formatUserRatingOutOfFive(userRatingSummary);
  const hasPersonalRating = personalRating !== null && personalRating !== undefined;

  const handleOpen = useCallback(() => {
    onOpen(id);
  }, [id, onOpen]);

  const handleRate = useCallback(() => {
    onRate?.(id, displayTitle);
  }, [displayTitle, id, onRate]);

  return (
    <View style={styles.watchedCard}>
      <Pressable
        style={({ pressed }) => [styles.posterPress, pressed && styles.pressed]}
        onPress={handleOpen}
        accessibilityRole="button"
        accessibilityLabel={`Abrir detalhes de ${displayTitle}, ${summary.completed ? 'Concluído' : `Em andamento, ${summary.label}`}${!summary.completed && summary.percent !== null ? `, ${summary.percent}%` : ''}`}>
        <View style={[styles.watchedPoster, { backgroundColor: cardColor }]}>
          <Animated.View sharedTransitionTag={`title-poster-${id}`} style={StyleSheet.absoluteFill}>
            <TitleArtwork
              id={id}
              variant="poster"
              size={TMDB_CARD_POSTER_SIZE}
              posterPath={posterPath}
              backdropPath={backdropPath}
              fallback={
                <MaterialIcons
                  name={title?.icon ?? (isSerial ? 'live-tv' : 'movie')}
                  size={22}
                  color={colors.textOnNavy}
                />
              }
            />
          </Animated.View>
        </View>
      </Pressable>

      <View style={styles.watchedCopy}>
        <Pressable
          onPress={handleOpen}
          style={({ pressed }) => [pressed && styles.pressedText]}
          accessibilityRole="button"
          accessibilityLabel={`Abrir ${displayTitle}`}>
          <AppText peso="forte" style={styles.watchedTitle} numberOfLines={2}>
            {displayTitle}
          </AppText>
          {Boolean(completedMeta) && (
            <AppText tipo="legenda" tabular style={styles.watchedMeta} numberOfLines={1}>
              {completedMeta}
            </AppText>
          )}
        </Pressable>

        {summary.completed ? (
          <View style={styles.completedBadgesRow}>
            {onRate && (
              <Pressable
                onPress={handleRate}
                hitSlop={6}
                style={({ pressed }) => [
                  hasPersonalRating ? styles.personalRatingBadge : styles.rateActionBadge,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={
                  hasPersonalRating
                    ? `Alterar sua nota ${personalRating} de 5 para ${displayTitle}`
                    : `Avaliar ${displayTitle}`
                }>
                <MaterialIcons
                  name={hasPersonalRating ? 'star' : 'star-border'}
                  size={12}
                  color={hasPersonalRating ? colors.badgeAccentText : colors.textSecondary}
                />
                <AppText
                  tipo="legenda"
                  peso="forte"
                  tabular
                  style={hasPersonalRating ? styles.personalRatingText : styles.rateActionText}>
                  {hasPersonalRating ? `Sua nota ${personalRating}/5` : 'Avaliar'}
                </AppText>
              </Pressable>
            )}
            {showRouletteTag && (
              <Pressable onPress={handleOpen} style={styles.rouletteBadge} accessible={false}>
                <MaterialIcons name="casino" size={12} color={colors.badgeAccentText} />
                <AppText tipo="legenda" peso="forte" tabular style={styles.rouletteBadgeText}>
                  {rouletteDate ? `Roleta · ${rouletteDate}` : 'Roleta'}
                </AppText>
              </Pressable>
            )}
            {hasCommunityRatings && (
              <Pressable
                onPress={handleOpen}
                style={[styles.communityBadge, styles.communityBadgeFilled]}
                accessible={false}>
                <MaterialIcons
                  name="people"
                  size={12}
                  color={colors.badgeAccentText}
                />
                <AppText
                  tipo="legenda"
                  peso="forte"
                  tabular
                  style={styles.communityBadgeTextFilled}>
                  {communityRatingText}
                </AppText>
              </Pressable>
            )}
          </View>
        ) : (
          <Pressable
            onPress={handleOpen}
            style={styles.progressBlock}
            accessible={false}>
            <View style={styles.progressHeader}>
              <View style={styles.progressLabelRow}>
                <View style={styles.inProgressBadge}>
                  <MaterialIcons
                    name="play-circle-outline"
                    size={12}
                    color={colors.badgeAccentText}
                  />
                  <AppText tipo="legenda" peso="forte" style={styles.inProgressBadgeText}>
                    Em andamento
                  </AppText>
                </View>
                <AppText
                  tipo="legenda"
                  peso="medio"
                  tabular
                  numberOfLines={1}
                  style={styles.progressLabel}>
                  {summary.label}
                </AppText>
              </View>
              {summary.percent !== null && (
                <AppText
                  tipo="legenda"
                  peso="forte"
                  tabular
                  style={styles.progressPercent}>
                  {summary.percent}%
                </AppText>
              )}
            </View>

            {summary.percent !== null && (
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${summary.percent}%`,
                      backgroundColor: colors.accentPrimary,
                    },
                  ]}
                />
              </View>
            )}
          </Pressable>
        )}
      </View>

      <Pressable
        onPress={handleOpen}
        hitSlop={8}
        style={({ pressed }) => [styles.chevronButton, pressed && styles.pressed]}
        accessible={false}>
        <MaterialIcons name="chevron-right" size={20} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}, areWatchedTitleCardPropsEqual);

const createStyles = (theme: Theme) => ({
  pressed: { opacity: 0.86, transform: [{ scale: 0.985 }] },
  pressedText: { opacity: 0.78 },
  watchedCard: {
    minHeight: 104,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    padding: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.bgSurface,
    marginBottom: 10,
    gap: 12,
  },
  posterPress: {
    borderRadius: 10,
  },
  watchedPoster: {
    width: 56,
    height: 84,
    borderRadius: 10,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    overflow: 'hidden' as const,
  },
  watchedCopy: { flex: 1, minWidth: 0, paddingVertical: 2 },
  watchedTitle: {
    color: theme.colors.textPrimary,
    fontSize: 15.5,
    lineHeight: 20,
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  watchedMeta: { color: theme.colors.textSecondary, fontSize: 12.5, lineHeight: 17 },
  completedBadgesRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    alignItems: 'center' as const,
    gap: 6,
    marginTop: 8,
  },
  personalRatingBadge: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.badgeAccentBorder,
    backgroundColor: theme.colors.badgeAccentBg,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
  },
  personalRatingText: {
    color: theme.colors.badgeAccentText,
    fontSize: 11.5,
  },
  rateActionBadge: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.bgSurfaceAlt,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
  },
  rateActionText: {
    color: theme.colors.textSecondary,
    fontSize: 11.5,
  },
  rouletteBadge: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    borderRadius: 8,
    backgroundColor: theme.colors.badgeAccentBg,
    paddingHorizontal: 7,
    paddingVertical: 3.5,
  },
  rouletteBadgeText: {
    color: theme.colors.badgeAccentText,
    fontSize: 11.5,
  },
  communityBadge: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 3.5,
  },
  communityBadgeFilled: {
    backgroundColor: theme.colors.badgeAccentBg,
  },
  communityBadgeTextFilled: {
    color: theme.colors.badgeAccentText,
    fontSize: 11.5,
  },
  chevronButton: {
    width: 28,
    height: 44,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  progressBlock: { marginTop: 9, gap: 5 },
  progressHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: 8,
  },
  progressLabelRow: { flexDirection: 'row' as const, alignItems: 'center' as const, flexWrap: 'wrap' as const, gap: 6, flex: 1 },
  inProgressBadge: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.badgeAccentBorder,
    backgroundColor: theme.colors.badgeAccentBg,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
  },
  inProgressBadgeText: {
    color: theme.colors.badgeAccentText,
    fontSize: 11,
  },
  progressLabel: { color: theme.colors.textSecondary, fontSize: 12 },
  progressPercent: { color: theme.colors.textPrimary, fontSize: 12 },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.colors.bgSurfaceAlt,
    overflow: 'hidden' as const,
  },
  progressFill: { height: '100%' as const, borderRadius: 3 },
});
