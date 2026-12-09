import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { memo, useCallback } from 'react';
import { Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppIcon, type MaterialIconName } from '@/components/atoms/AppIcon';
import { AppText } from '@/components/atoms/AppText';
import { BookmarkIcon } from '@/components/atoms/BookmarkIcon';
import { SERVICE_LOGO_SIZES, ServiceLogoList } from '@/components/atoms/ServiceLogo';
import { TitleArtwork } from '@/components/atoms/TitleArtwork';
import { formatAverageRating, getConfirmedTitleServices } from '@/constants/catalog';
import { Theme } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import type { MediaTitle } from '@/types/media';
import { areMediaTitleCardPropsEqual } from '@/utils/cardMemo';
import {
  formatUserRatingOutOfFive,
  hasCommunityRating,
  type TitleRatingSummary,
} from '@/utils/titleRating';
import { TMDB_CARD_POSTER_SIZE } from '@/utils/tmdbImage';

type MediaTitleCardProps = {
  title: MediaTitle;
  duration?: string;
  userRatingSummary?: TitleRatingSummary | null;
  showUserRating?: boolean;
  onOpen: (title: MediaTitle) => void;
  actionIcon: MaterialIconName;
  actionLabel: string;
  onAction: (title: MediaTitle) => void;
  actionButtonStyle?: StyleProp<ViewStyle>;
  actionIconColor?: string;
  imagePriority?: 'low' | 'normal' | 'high';
};

export const MediaTitleCard = memo(function MediaTitleCard({
  title,
  duration: _duration,
  userRatingSummary,
  showUserRating = true,
  onOpen,
  actionIcon,
  actionLabel,
  onAction,
  actionButtonStyle,
  actionIconColor,
  imagePriority = 'normal',
}: MediaTitleCardProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const resolvedActionIconColor = actionIconColor ?? colors.textSecondary;
  const averageRating = formatAverageRating(title);
  const hasCommunityRatings = hasCommunityRating(userRatingSummary);
  const communityRatingText = formatUserRatingOutOfFive(userRatingSummary);
  const metaText = title.year > 0 ? `${title.year} · ${title.kind}` : title.kind;
  const isBookmarkAction = actionIcon === 'bookmark' || actionIcon === 'bookmark-add';
  const confirmedServices = getConfirmedTitleServices(title);
  const displayServices =
    confirmedServices.length > 0
      ? confirmedServices
      : title.services?.length
        ? title.services
        : title.service
          ? [title.service]
          : [];

  const handleOpen = useCallback(() => {
    onOpen(title);
  }, [onOpen, title]);

  const handleAction = useCallback(() => {
    onAction(title);
  }, [onAction, title]);

  return (
    <View style={styles.resultCard}>
      <Pressable
        style={({ pressed }) => [styles.mainPressArea, pressed && styles.pressed]}
        onPress={handleOpen}
        accessibilityRole="button"
        accessibilityLabel={`Abrir ${title.title}`}>
        <View style={[styles.poster, { backgroundColor: title.color }]}>
          <Animated.View sharedTransitionTag={`title-poster-${title.id}`} style={StyleSheet.absoluteFill}>
            <TitleArtwork
              id={title.id}
              variant="poster"
              size={TMDB_CARD_POSTER_SIZE}
              posterPath={title.tmdbPosterPath}
              backdropPath={title.tmdbBackdropPath}
              priority={imagePriority}
              transition={imagePriority === 'high' ? 0 : 200}
              fallback={<AppIcon name={title.icon} size={25} color={colors.textOnNavy} />}
            />
          </Animated.View>
        </View>
        <View style={styles.resultCopy}>
          <AppText peso="forte" style={styles.resultTitle} numberOfLines={2}>
            {title.title}
          </AppText>
          <AppText tipo="legenda" tabular style={styles.resultMeta} numberOfLines={1}>
            {metaText}
          </AppText>
          {(displayServices.length > 0 || averageRating !== '—' || (showUserRating && hasCommunityRatings)) && (
            <View style={styles.serviceLine}>
              <ServiceLogoList services={displayServices} size={SERVICE_LOGO_SIZES.badge} maxVisible={3} gap={5} overflowGap={4} />
              {averageRating !== '—' && (
                <View style={styles.ratingBadge} accessibilityLabel={`Nota ${averageRating} de 10`}>
                  <MaterialIcons name="star" size={12} color={colors.accentLink} />
                  <AppText tipo="legenda" peso="forte" tabular style={styles.scoreMeta}>
                    {averageRating}
                  </AppText>
                </View>
              )}
              {showUserRating && hasCommunityRatings && (
                <View
                  style={styles.communityRatingBadge}
                  accessibilityLabel={`Comunidade NextWatch: ${communityRatingText}`}>
                  <MaterialIcons
                    name="people"
                    size={12}
                    color={colors.badgeAccentText}
                  />
                  <AppText
                    tipo="legenda"
                    peso="forte"
                    tabular
                    style={styles.communityRatingTextFilled}>
                    {communityRatingText}
                  </AppText>
                </View>
              )}
            </View>
          )}
        </View>
      </Pressable>
      <Pressable
        style={({ pressed }) => [styles.actionButton, actionButtonStyle, pressed && styles.pressed]}
        onPress={handleAction}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityState={isBookmarkAction ? { selected: actionIcon === 'bookmark' } : undefined}
        accessibilityLabel={actionLabel}>
        {isBookmarkAction ? (
          <BookmarkIcon
            saved={actionIcon === 'bookmark'}
            itemKey={title.id}
            size={18}
            color={resolvedActionIconColor}
          />
        ) : (
          <AppIcon name={actionIcon} size={20} color={resolvedActionIconColor} />
        )}
      </Pressable>
    </View>
  );
}, areMediaTitleCardPropsEqual);

const createStyles = (theme: Theme) => ({
  pressed: { opacity: 0.86, transform: [{ scale: 0.985 }] },
  resultCard: {
    minHeight: 104,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    padding: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.bgSurface,
    marginBottom: 10,
  },
  mainPressArea: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    borderRadius: 12,
  },
  poster: {
    width: 56,
    height: 84,
    borderRadius: 10,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 7,
    overflow: 'hidden' as const,
  },
  resultCopy: { flex: 1, minWidth: 0, paddingHorizontal: 12, paddingVertical: 4 },
  resultTitle: { color: theme.colors.textPrimary, fontSize: 15.5, lineHeight: 20, letterSpacing: -0.2, marginBottom: 3 },
  resultMeta: { color: theme.colors.textSecondary, fontSize: 12.5, lineHeight: 17 },
  serviceLine: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    alignItems: 'center' as const,
    gap: 6,
    marginTop: 8,
  },
  ratingBadge: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: theme.colors.bgSurfaceAlt,
  },
  scoreMeta: { color: theme.colors.textPrimary, fontSize: 11.5, lineHeight: 15 },
  communityRatingBadge: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: theme.colors.badgeAccentBg,
  },
  communityRatingTextFilled: {
    color: theme.colors.badgeAccentText,
    fontSize: 11.5,
    lineHeight: 15,
  },
  actionButton: {
    width: theme.touchTarget.min,
    height: theme.touchTarget.min,
    borderRadius: theme.touchTarget.min / 2,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: theme.colors.bgSurfaceAlt,
  },
});
