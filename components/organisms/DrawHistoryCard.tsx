import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { memo, useCallback, useMemo } from 'react';
import { Pressable, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { type MaterialIconName } from '@/components/atoms/AppIcon';
import { AppText } from '@/components/atoms/AppText';
import { TitleArtwork } from '@/components/atoms/TitleArtwork';
import { Theme, ThemeColors } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { type DrawAction, type DrawHistoryEntry } from '@/types/drawHistory';
import type { MediaTitle } from '@/types/media';
import { areDrawHistoryCardPropsEqual } from '@/utils/cardMemo';
import { formatShortDateTime } from '@/utils/format';
import { TMDB_CARD_POSTER_SIZE } from '@/utils/tmdbImage';

export const DRAW_ACTION_LABELS: Record<DrawAction, string> = {
  assistiu: 'Assistiu',
  salvou: 'Salvou',
  'sorteou outro': 'Sorteou outro',
  ignorou: 'Sem ação',
  'sem ação': 'Sem ação',
};

function getActionMeta(
  colors: ThemeColors,
): Record<DrawAction, { label: string; icon: MaterialIconName; bg: string; color: string }> {
  // Versões anteriores também gravavam "ignorou" ao fechar o resultado.
  const noAction = { label: DRAW_ACTION_LABELS['sem ação'], icon: 'remove' as const, bg: colors.bgSurfaceAlt, color: colors.textSecondary };
  return {
    assistiu: { label: DRAW_ACTION_LABELS.assistiu, icon: 'check-circle', bg: colors.bgSuccess, color: colors.successText },
    salvou: { label: DRAW_ACTION_LABELS.salvou, icon: 'bookmark', bg: colors.savedActiveBg, color: colors.savedActiveText },
    'sorteou outro': { label: DRAW_ACTION_LABELS['sorteou outro'], icon: 'casino', bg: colors.bgWarning, color: colors.accentLink },
    ignorou: noAction,
    'sem ação': noAction,
  };
}

type DrawHistoryCardProps = {
  entry: DrawHistoryEntry;
  resolvedTitle?: MediaTitle;
  onPress?: (tmdbId: string) => void;
};

/** Card compacto para exibir um sorteio do histórico com sua ação e data. */
export const DrawHistoryCard = memo(function DrawHistoryCard({
  entry,
  resolvedTitle,
  onPress,
}: DrawHistoryCardProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const actionMetaMap = useMemo(() => getActionMeta(colors), [colors]);

  const displayTitle = resolvedTitle?.title ?? entry.title ?? 'Título indisponível';
  const displayKind = resolvedTitle?.kind ?? entry.kind;
  const posterPath = resolvedTitle?.tmdbPosterPath ?? entry.tmdbPosterPath;
  const backdropPath = resolvedTitle?.tmdbBackdropPath;
  const cardColor = resolvedTitle?.color ?? entry.color ?? colors.navyMuted;
  const actionMeta = actionMetaMap[entry.acao];

  const handlePress = useCallback(() => {
    onPress?.(entry.tmdbId);
  }, [entry.tmdbId, onPress]);

  return (
    <Pressable
      disabled={!onPress}
      style={({ pressed }) => [styles.card, onPress && pressed && styles.pressed]}
      onPress={onPress ? handlePress : undefined}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${displayTitle}, ${actionMeta.label}`}>
      <Animated.View
        sharedTransitionTag={`title-poster-${entry.tmdbId}`}
        style={[styles.poster, { backgroundColor: cardColor }]}>
        <TitleArtwork
          id={entry.tmdbId}
          variant="poster"
          size={TMDB_CARD_POSTER_SIZE}
          posterPath={posterPath}
          backdropPath={backdropPath}
          fallback={<MaterialIcons name={resolvedTitle?.icon ?? 'movie'} size={18} color={colors.textOnNavy} />}
        />
      </Animated.View>
      <View style={styles.copy}>
        <AppText familia="editorial" peso="forte" style={styles.title} numberOfLines={1}>
          {displayTitle}
        </AppText>
        <AppText tipo="legenda" tabular style={styles.meta} numberOfLines={1}>
          {displayKind ? `${displayKind} · ` : ''}
          {formatShortDateTime(entry.sorteadoEm)}
        </AppText>
      </View>
      <View style={[styles.actionBadge, { backgroundColor: actionMeta.bg }]}>
        <MaterialIcons name={actionMeta.icon} size={13} color={actionMeta.color} />
        <AppText tipo="legenda" peso="forte" style={[styles.actionBadgeText, { color: actionMeta.color }]}>
          {actionMeta.label}
        </AppText>
      </View>
    </Pressable>
  );
}, areDrawHistoryCardPropsEqual);

const createStyles = (theme: Theme) => ({
  pressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
  card: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 11,
    padding: 10,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.bgSurface,
  },
  poster: {
    width: 38,
    height: 50,
    borderRadius: 9,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    overflow: 'hidden' as const,
  },
  copy: { flex: 1 },
  title: { color: theme.colors.textPrimary, fontSize: 15, lineHeight: 20, letterSpacing: -0.2, marginBottom: 2 },
  meta: { color: theme.colors.textSecondary, fontSize: 12.5, lineHeight: 17 },
  actionBadge: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  actionBadgeText: { fontSize: 11.5 },
});
