import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable, View } from 'react-native';

import { AppText } from '@/components/atoms/AppText';
import { formatCatalogSourceRating } from '@/constants/catalog';
import { Theme } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import type { MediaTitle } from '@/types/media';
import {
  formatUserRatingCount,
  formatUserRatingOutOfFive,
  hasCommunityRating,
  type TitleRatingSummary,
} from '@/utils/titleRating';

import { TitleMetacriticBadge } from './TitleRatingBadges';

type TitleRatingRowProps = {
  title: MediaTitle;
  metacritic: number | null;
  formattedVotes: string | null;
  onPressRating: () => void;
};

type TitleGenresSectionProps = {
  genres: string[];
  onPressGenre: (genre: string) => void;
};

type TitleCommunityRatingSectionProps = {
  userRatingSummary?: TitleRatingSummary | null;
  personalRating?: number | null;
  canRate?: boolean;
  watchRequirementHint?: string;
  onPressPersonalRating?: () => void;
};

function renderMiniStars(average: number | null, activeColor: string, mutedColor: string) {
  const stars = [];
  for (let i = 1; i <= 5; i += 1) {
    let iconName: 'star' | 'star-half' | 'star-outline' = 'star-outline';
    let color = mutedColor;
    if (average !== null) {
      if (average >= i - 0.25) {
        iconName = 'star';
        color = activeColor;
      } else if (average >= i - 0.75) {
        iconName = 'star-half';
        color = activeColor;
      }
    }
    stars.push(<MaterialIcons key={i} name={iconName} size={14} color={color} />);
  }
  return stars;
}

/** Exibe as notas públicas (TMDB/catálogo e Metacritic) logo abaixo do cabeçalho do título. */
export function TitleRatingRow({
  title,
  metacritic,
  formattedVotes,
  onPressRating,
}: TitleRatingRowProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const sourceRating = formatCatalogSourceRating(title);
  const ratingSourceName = title.ratingSource ?? 'TMDB';

  if (sourceRating === null && metacritic === null) {
    return null;
  }

  return (
    <View style={styles.ratingRow}>
      {sourceRating !== null && (
        <Pressable
          onPress={onPressRating}
          style={({ pressed }) => [styles.ratingBadge, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`Nota ${sourceRating} de 10 no ${ratingSourceName}${formattedVotes ? `, ${formattedVotes} ${formattedVotes === '1' ? 'voto' : 'votos'}` : ''}. Toque para ver fontes.`}>
          <MaterialIcons name="star" size={14} color={colors.accentPrimary} />
          <AppText peso="forte" tabular style={styles.ratingValue}>
            {sourceRating}/10
          </AppText>
          <AppText tipo="legenda" peso="forte" style={styles.ratingSource}>
            {ratingSourceName}
          </AppText>
          {formattedVotes && (
            <AppText tipo="legenda" tabular style={styles.votesInlineText}>
              · {formattedVotes} {formattedVotes === '1' ? 'voto' : 'votos'}
            </AppText>
          )}
          <MaterialIcons
            name="info-outline"
            size={13}
            color={colors.textOnNavyMuted}
            style={styles.ratingInfoIcon}
          />
        </Pressable>
      )}

      <TitleMetacriticBadge score={metacritic} onPress={onPressRating} presentation="page" />
    </View>
  );
}

/** Exibe os chips clicáveis de gêneros para sortear títulos semelhantes. */
export function TitleGenresSection({ genres, onPressGenre }: TitleGenresSectionProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  if (genres.length === 0) {
    return null;
  }

  return (
    <View style={styles.genresSection}>
      <AppText tipo="legenda" peso="forte" style={styles.genresLabel}>
        Sortear por gênero
      </AppText>
      <View style={styles.genresWrap}>
        {genres.map((genre) => (
          <Pressable
            key={genre}
            onPress={() => onPressGenre(genre)}
            style={({ pressed }) => [
              styles.genreChip,
              {
                borderColor: colors.chipBorder,
                backgroundColor: colors.bgSurface,
              },
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Sortear títulos de ${genre}`}>
            <MaterialIcons
              name="casino"
              size={13}
              color={colors.accentLink}
            />
            <AppText tipo="legenda" peso="forte" style={styles.genreChipText}>
              {genre}
            </AppText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/**
 * Exibe a avaliação da Comunidade NextWatch: faixa discreta quando não há avaliações e o usuário
 * ainda não pode avaliar, ou card completo quando há notas comunitárias, nota pessoal ou liberação para avaliar.
 */
export function TitleCommunityRatingSection({
  userRatingSummary,
  personalRating = null,
  canRate = false,
  watchRequirementHint = 'Assista a qualquer parte da obra para avaliar.',
  onPressPersonalRating,
}: TitleCommunityRatingSectionProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const hasCommunityRatings = hasCommunityRating(userRatingSummary);
  const communityAverageLabel = formatUserRatingOutOfFive(userRatingSummary);
  const communityCount = userRatingSummary?.count ?? 0;
  const hasPersonalRating = typeof personalRating === 'number' && Number.isFinite(personalRating);
  const showCompactEmptyStrip = !hasCommunityRatings && !canRate && !hasPersonalRating;

  if (showCompactEmptyStrip) {
    return (
      <View style={styles.communityStrip}>
        <MaterialIcons name="star-outline" size={14} color={colors.textMuted} />
        <AppText tipo="legenda" style={styles.communityStripText}>
          <AppText tipo="legenda" peso="forte" style={styles.communityStripEmpty}>
            Sem avaliações
          </AppText>
          {' · '}
          <AppText tipo="legenda" style={styles.communityStripHint}>
            Marque como assistido para avaliar
          </AppText>
        </AppText>
      </View>
    );
  }

  return (
    <View style={styles.communityCard}>
      <View style={styles.communityCardCopy}>
        <View style={styles.communityCardTop}>
          <View style={styles.miniStarsRow}>
            {renderMiniStars(
              hasCommunityRatings ? (userRatingSummary?.average ?? null) : null,
              colors.accentPrimary,
              colors.textMuted,
            )}
          </View>
          <AppText
            tipo="texto"
            peso="forte"
            tabular
            style={[
              styles.communityCardScore,
              !hasCommunityRatings && styles.communityCardScoreEmpty,
            ]}>
            {hasCommunityRatings ? communityAverageLabel : 'Sem avaliações'}
          </AppText>
        </View>
        <AppText tipo="legenda" style={styles.communityCardCaption}>
          Comunidade NextWatch ·{' '}
          {hasCommunityRatings ? formatUserRatingCount(communityCount) : 'escala de 0 a 5'}
          {hasPersonalRating ? ` · Sua nota: ${personalRating}/5` : ''}
        </AppText>
        {!canRate && !hasPersonalRating && (
          <AppText tipo="legenda" style={styles.watchHintText}>
            {watchRequirementHint}
          </AppText>
        )}
      </View>

      {(canRate || hasPersonalRating) && onPressPersonalRating ? (
        <Pressable
          onPress={onPressPersonalRating}
          style={({ pressed }) => [
            styles.rateButton,
            hasPersonalRating ? styles.rateButtonEdit : styles.rateButtonPrimary,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={
            hasPersonalRating
              ? canRate ? `Alterar sua nota atual de ${personalRating} de 5` : 'Gerenciar minha nota'
              : 'Avaliar este título'
          }>
          <MaterialIcons
            name={hasPersonalRating ? 'edit' : 'star'}
            size={15}
            color={hasPersonalRating ? colors.badgeAccentText : colors.textOnAccent}
          />
          <AppText
            tipo="legenda"
            peso="forte"
            style={hasPersonalRating ? styles.rateButtonEditText : styles.rateButtonPrimaryText}>
            {hasPersonalRating ? (canRate ? 'Editar nota' : 'Gerenciar nota') : 'Avaliar'}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) => ({
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.985 }],
  },
  ratingRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    flexWrap: 'wrap' as const,
    gap: theme.spacing.sm,
  },
  ratingBadge: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    backgroundColor: theme.colors.heroBg,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  ratingValue: {
    color: theme.colors.textOnNavy,
    fontSize: 13,
  },
  ratingSource: {
    color: theme.colors.accentPrimary,
    fontSize: 9.5,
    letterSpacing: 0.4,
  },
  votesInlineText: {
    color: theme.colors.textOnNavyMuted,
    fontSize: 10,
  },
  ratingInfoIcon: {
    marginLeft: 2,
  },
  communityStrip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    backgroundColor: theme.colors.bgSurface,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    paddingHorizontal: theme.spacing.base,
    paddingVertical: theme.spacing.md,
  },
  communityStripText: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.textMuted,
    fontSize: 11.5,
    lineHeight: 16,
  },
  communityStripEmpty: {
    color: theme.colors.textSecondary,
    fontSize: 11.5,
    lineHeight: 16,
  },
  communityStripHint: {
    color: theme.colors.accentLink,
    fontSize: 11.5,
    lineHeight: 16,
  },
  communityCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: theme.spacing.md,
    backgroundColor: theme.colors.bgSurface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 11,
  },
  communityCardCopy: {
    flex: 1,
    gap: 3,
  },
  communityCardTop: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
  },
  miniStarsRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 1,
  },
  communityCardScore: {
    color: theme.colors.textPrimary,
    fontSize: 14,
  },
  communityCardScoreEmpty: {
    color: theme.colors.textSecondary,
  },
  communityCardCaption: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
  },
  watchHintText: {
    color: theme.colors.accentLink,
    fontSize: 11.5,
    lineHeight: 16,
  },
  rateButton: {
    minHeight: theme.touchTarget.min,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 5,
    borderRadius: theme.radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
  },
  rateButtonPrimary: {
    backgroundColor: theme.colors.accentPrimary,
    borderColor: theme.colors.accentPrimary,
  },
  rateButtonEdit: {
    backgroundColor: theme.colors.badgeAccentBg,
    borderColor: theme.colors.badgeAccentBorder,
  },
  rateButtonPrimaryText: {
    color: theme.colors.textOnAccent,
    fontSize: 12.5,
  },
  rateButtonEditText: {
    color: theme.colors.badgeAccentText,
    fontSize: 12.5,
  },
  genresSection: {
    gap: theme.spacing.xs,
  },
  genresLabel: {
    color: theme.colors.textSecondary,
    fontSize: 12,
  },
  genresWrap: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: theme.spacing.sm,
  },
  genreChip: {
    minHeight: 36,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  genreChipText: {
    color: theme.colors.textPrimary,
    fontSize: 11,
  },
});
