import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRef } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';

import { AnimatedModalShell } from '@/components/organisms/AnimatedModalShell';
import { AppIcon } from '@/components/atoms/AppIcon';
import { AppText } from '@/components/atoms/AppText';
import { formatAverageRating, formatCatalogSourceRating, getMetacriticScore } from '@/constants/catalog';
import type { MediaTitle } from '@/types/media';
import { Theme } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { formatCount } from '@/utils/format';
import {
  formatUserRatingCount,
  formatUserRatingOutOfFive,
  hasCommunityRating,
  type TitleRatingSummary,
} from '@/utils/titleRating';

const DIALOG_TITLE = 'Fontes das avaliações';

type RatingInfoSheetProps = {
  visible: boolean;
  title: MediaTitle;
  voteCount?: number | null;
  userRatingSummary?: TitleRatingSummary | null;
  onClose: () => void;
};

export function RatingInfoSheet({
  visible,
  title,
  voteCount,
  userRatingSummary,
  onClose,
}: RatingInfoSheetProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const titleRef = useRef<Text>(null);
  const metacriticScore = getMetacriticScore(title);
  const sourceRating = formatCatalogSourceRating(title);
  const sourceName = title.ratingSource === 'IMDb' ? 'IMDb' : 'TMDB (The Movie Database)';
  const formattedVotes = typeof voteCount === 'number' && voteCount > 0 ? formatCount(voteCount) : null;
  const hasUserRatings = hasCommunityRating(userRatingSummary);
  const userRatingText = formatUserRatingOutOfFive(userRatingSummary);

  return (
    <AnimatedModalShell
      visible={visible}
      variant="sheet"
      onClose={onClose}
      dialogLabel={DIALOG_TITLE}
      initialFocusRef={titleRef}
      backdropAccessibilityLabel="Fechar fontes das avaliações"
      keyboardAvoiding
      scrollable
      scrollContentStyle={styles.content}
      sheetStyle={styles.card}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <MaterialIcons name="star" size={18} color={colors.accentPrimary} />
          <AppText
            ref={titleRef}
            headingLevel={2}
            tabIndex={Platform.OS === 'web' ? -1 : undefined}
            tipo="subtitulo"
            familia="editorial"
            peso="forte"
            style={styles.title}>
            {DIALOG_TITLE}
          </AppText>
        </View>
        <Pressable
          onPress={onClose}
          hitSlop={6}
          style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Fechar fontes das avaliações">
          <AppIcon name="close" size={18} color={colors.textSecondary} />
        </Pressable>
      </View>

      <View style={styles.scoreHero}>
        <View style={styles.scoreBadge}>
          <MaterialIcons name="star" size={15} color={colors.accentPrimary} />
          <AppText tipo="subtitulo" peso="forte" style={styles.scoreText}>
            {formatAverageRating(title)}/10
          </AppText>
        </View>
        <View style={styles.scoreMeta}>
          <AppText tipo="texto" peso="forte" style={styles.scoreSource}>
            {metacriticScore !== null ? 'Média combinada (escala 0 a 10)' : `Nota ${title.ratingSource ?? 'TMDB'} (escala 0 a 10)`}
          </AppText>
          <AppText tipo="legenda" style={styles.votesText}>
            {formattedVotes
              ? `${formattedVotes} ${voteCount === 1 ? 'avaliação registrada' : 'avaliações registradas'}`
              : 'Média usada nas listas e na roleta'}
          </AppText>
        </View>
      </View>

      <View style={styles.rows}>
        {sourceRating !== null && (
          <View style={styles.infoRow}>
            <View style={styles.dot} />
            <AppText tipo="legenda" style={styles.infoText}>
              {sourceName}: nota do público de 0 a 10 ({sourceRating}/10).
            </AppText>
          </View>
        )}
        {metacriticScore !== null && (
          <View style={styles.infoRow}>
            <View style={styles.dot} />
            <AppText tipo="legenda" style={styles.infoText}>
              Metacritic: consenso da crítica especializada de 0 a 100 ({metacriticScore}/100).
            </AppText>
          </View>
        )}
        <View style={styles.infoRow}>
          <View style={styles.dot} />
          <AppText tipo="legenda" style={styles.infoText}>
            Comunidade NextWatch:{' '}
            {hasUserRatings && userRatingSummary
              ? `${userRatingText} (${formatUserRatingCount(userRatingSummary.count)}) em escala de 0 a 5 estrelas.`
              : 'ainda não há avaliações de usuários para esta obra (escala de 0 a 5 estrelas).'}
          </AppText>
        </View>
        <View style={styles.infoRow}>
          <View style={styles.dot} />
          <AppText tipo="legenda" style={styles.infoText}>
            A roleta considera apenas obras com nota mínima de 6,0 e volume consistente de votos.
          </AppText>
        </View>
      </View>
    </AnimatedModalShell>
  );
}

const createStyles = (theme: Theme) => ({
  card: {
    backgroundColor: theme.colors.bgSurface,
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    paddingHorizontal: theme.spacing.lg,
  },
  content: {
    gap: theme.spacing.md,
  },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: theme.spacing.md,
  },
  pressed: { opacity: 0.84 },
  titleRow: {
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: theme.spacing.sm,
  },
  title: {
    flexShrink: 1,
    color: theme.colors.textPrimary,
    fontSize: 19,
    lineHeight: 24,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: theme.colors.bgSurfaceAlt,
  },
  scoreHero: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: theme.spacing.md,
    backgroundColor: theme.colors.bgSurfaceAlt,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  scoreBadge: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    backgroundColor: theme.colors.heroBg,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  scoreText: {
    color: theme.colors.textOnNavy,
    fontSize: 16,
  },
  scoreMeta: {
    flex: 1,
    gap: 2,
  },
  scoreSource: {
    color: theme.colors.textPrimary,
    fontSize: 14,
  },
  votesText: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  rows: {
    gap: theme.spacing.sm,
  },
  infoRow: {
    flexDirection: 'row' as const,
    alignItems: 'flex-start' as const,
    gap: theme.spacing.sm,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.colors.accentPrimary,
    marginTop: 6,
  },
  infoText: {
    flex: 1,
    color: theme.colors.textStrongBody,
    fontSize: 13,
    lineHeight: 19,
  },
});
