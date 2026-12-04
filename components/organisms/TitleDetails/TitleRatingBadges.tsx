import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable } from 'react-native';

import { AppText } from '@/components/atoms/AppText';
import type { Theme } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { formatUserRatingCount } from '@/utils/titleRating';

type RatingBadgeProps = {
  onPress: () => void;
  presentation: 'card' | 'page';
};

export function TitleMetacriticBadge({
  score,
  onPress,
  presentation,
}: RatingBadgeProps & { score: number | null }) {
  const styles = useThemedStyles(createStyles);
  const isCard = presentation === 'card';

  if (score === null) return null;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        isCard ? styles.metacriticBadge : styles.pageMetacriticBadge,
        score >= 61 ? styles.mcGreen : score >= 40 ? styles.mcYellow : styles.mcRed,
        pressed && (isCard ? styles.pressed : styles.pagePressed),
      ]}
      accessibilityRole="button"
      accessibilityLabel={isCard ? `Nota ${score} de 100 no Metacritic` : `Metacritic ${score} de 100`}>
      <AppText peso="forte" tabular style={isCard ? styles.metacriticScore : styles.pageMetacriticScore}>
        {score}
      </AppText>
      <AppText
        tipo={isCard ? undefined : 'legenda'}
        peso="forte"
        style={isCard ? styles.metacriticLabel : styles.pageMetacriticLabel}>
        MC
      </AppText>
    </Pressable>
  );
}

type TitleCommunityRatingBadgeProps = RatingBadgeProps & {
  hasRatings: boolean;
  averageLabel: string;
  ratingCount: number;
};

export function TitleCommunityRatingBadge({
  hasRatings,
  averageLabel,
  ratingCount,
  onPress,
  presentation,
}: TitleCommunityRatingBadgeProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const isCard = presentation === 'card';
  const emptyStyle = isCard ? styles.communityBadgeEmpty : styles.pageCommunityBadgeEmpty;
  const valueStyle = isCard
    ? (hasRatings ? styles.communityValueFilled : styles.communityValueEmpty)
    : [styles.pageCommunityBadgeValue, !hasRatings && styles.pageCommunityBadgeValueEmpty];
  const communityLabel = hasRatings
    ? `Média dos usuários: ${averageLabel}`
    : 'Média dos usuários: N/A';

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        isCard ? styles.communityBadge : styles.pageCommunityBadge,
        hasRatings ? styles.communityBadgeFilled : emptyStyle,
        pressed && (isCard ? styles.pressed : styles.pagePressed),
      ]}
      accessibilityRole="button"
      accessibilityLabel={
        hasRatings && !isCard
          ? `${communityLabel}, ${formatUserRatingCount(ratingCount)}`
          : communityLabel
      }>
      <MaterialIcons
        name={hasRatings ? 'people' : 'people-outline'}
        size={15}
        color={hasRatings ? colors.badgeAccentText : colors.textMuted}
      />
      <AppText peso="forte" tabular style={valueStyle}>
        {averageLabel}
      </AppText>
      {!isCard && (
        <AppText
          tipo="legenda"
          peso="semiforte"
          style={[styles.pageCommunityBadgeLabel, !hasRatings && styles.pageCommunityBadgeLabelEmpty]}>
          Usuários
        </AppText>
      )}
    </Pressable>
  );
}

const createStyles = (theme: Theme) => ({
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
  metacriticBadge: {
    minHeight: theme.touchTarget.min - theme.spacing.xs,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: theme.spacing.xs,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.radius.md,
  },
  mcGreen: { backgroundColor: theme.colors.mcGreen },
  mcYellow: { backgroundColor: theme.colors.mcYellow },
  mcRed: { backgroundColor: theme.colors.mcRed },
  metacriticScore: {
    color: theme.colors.textOnNavy,
    fontSize: theme.fontSizes.body,
    lineHeight: theme.lineHeights.bodySm,
  },
  metacriticLabel: {
    color: theme.colors.textOnNavy,
    fontSize: theme.fontSizes.xs,
    lineHeight: theme.lineHeights.xs,
  },
  communityBadge: {
    minHeight: theme.touchTarget.min - theme.spacing.xs,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: theme.spacing.xs,
    paddingHorizontal: theme.spacing.base,
    borderRadius: theme.radius.md,
    borderWidth: 1,
  },
  communityBadgeFilled: {
    backgroundColor: theme.colors.badgeAccentBg,
    borderColor: theme.colors.badgeAccentBorder,
  },
  communityBadgeEmpty: {
    backgroundColor: theme.colors.bgSurfaceAlt,
    borderColor: theme.colors.borderSubtle,
  },
  communityValueFilled: {
    color: theme.colors.badgeAccentText,
    fontSize: theme.fontSizes.bodySm,
  },
  communityValueEmpty: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSizes.bodySm,
  },
  pagePressed: {
    opacity: 0.82,
    transform: [{ scale: 0.985 }],
  },
  pageMetacriticBadge: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  pageMetacriticScore: {
    color: theme.colors.textOnNavy,
    fontSize: 14,
  },
  pageMetacriticLabel: {
    color: theme.colors.textOnNavy,
    fontSize: 10,
    opacity: 0.9,
  },
  pageCommunityBadge: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  pageCommunityBadgeEmpty: {
    backgroundColor: theme.colors.bgSurface,
    borderColor: theme.colors.borderSubtle,
  },
  pageCommunityBadgeValue: {
    color: theme.colors.badgeAccentText,
    fontSize: 13.5,
  },
  pageCommunityBadgeValueEmpty: {
    color: theme.colors.textSecondary,
  },
  pageCommunityBadgeLabel: {
    color: theme.colors.badgeAccentText,
    fontSize: 11,
    opacity: 0.85,
  },
  pageCommunityBadgeLabelEmpty: {
    color: theme.colors.textMuted,
  },
});
