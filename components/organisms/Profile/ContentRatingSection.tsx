import { Pressable, View } from 'react-native';

import { AppButton } from '@/components/atoms/AppButton';
import { AppIcon } from '@/components/atoms/AppIcon';
import { AppText } from '@/components/atoms/AppText';
import { ContentRatingBadge } from '@/components/atoms/ContentRatingBadge';
import { FilterChip } from '@/components/atoms/FilterChip';
import { StatusFeedbackBanner } from '@/components/organisms/AuthStatusBanners';
import type { Theme } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useContentRating, useSaveContentRating } from '@/hooks/useContentRating';
import { CONTENT_RATINGS } from '@/utils/contentRating';
import { triggerSelectionHaptic } from '@/utils/haptics';
import { selectionKeyboardProps } from '@/utils/selectionKeyboard';

export function ContentRatingSection({ isConnected }: { isConnected: boolean | null }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { ageLimit, selectedRating, isError, retry } = useContentRating();
  const save = useSaveContentRating(ageLimit);
  const disabled = save.isPending || isConnected === false;

  return (
    <View style={styles.card}>
      <AppText headingLevel={2} tipo="subtitulo" peso="forte">Classificação indicativa</AppText>
      {ageLimit === undefined ? (
        isError ? (
          <>
            <StatusFeedbackBanner tone="error" message="Não foi possível carregar sua classificação indicativa." />
            <AppButton titulo="Tentar novamente" onPress={() => { void retry(); }} disabled={disabled} />
          </>
        ) : (
          <AppText tipo="legenda" style={styles.description}>Carregando opções…</AppText>
        )
      ) : (
        <>
          <AppText tipo="legenda" style={styles.description}>
            Escolha a classificação máxima dos títulos que aparecem no aplicativo. As opções disponíveis seguem sua idade.
          </AppText>
          <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="Classificação máxima">
            <View style={styles.automaticOption}>
              <FilterChip
                label="Limite da minha idade"
                accessibilityRole="radio"
                selected={selectedRating === null}
                disabled={disabled}
                onPress={() => { if (selectedRating !== null) save.mutate(null); }}
              />
            </View>
            {CONTENT_RATINGS.map((rating) => {
              const selected = selectedRating === rating;
              const locked = rating > ageLimit;
              const unavailable = disabled || locked;
              return (
                <Pressable
                  key={rating}
                  {...selectionKeyboardProps(selected && !unavailable)}
                  accessibilityRole="radio"
                  accessibilityLabel={rating === 0 ? 'Livre' : `${rating} anos`}
                  aria-checked={selected}
                  aria-disabled={unavailable || undefined}
                  disabled={unavailable}
                  onPress={() => {
                    if (selected) return;
                    triggerSelectionHaptic();
                    save.mutate(rating);
                  }}
                  style={({ pressed }) => [
                    styles.ratingOption,
                    (selected || pressed) && styles.ratingSelected,
                  ]}>
                  <ContentRatingBadge rating={rating} size={34} accessible={false} />
                  {locked && (
                    <View style={styles.lock}>
                      <AppIcon name="lock" size={10} color={colors.textSecondary} accessible={false} />
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
          {save.isPending && (
            <AppText tipo="legenda" accessibilityLiveRegion="polite" style={styles.description}>Salvando…</AppText>
          )}
          {save.isError && (
            <StatusFeedbackBanner tone="error" message="Não foi possível salvar o limite. Tente novamente." />
          )}
        </>
      )}
    </View>
  );
}

const createStyles = (theme: Theme) => ({
  card: {
    gap: theme.spacing.md,
    padding: theme.spacing.xl,
    borderRadius: theme.radius.xl,
    backgroundColor: theme.colors.bgSurface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  description: { color: theme.colors.textSecondary },
  options: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: theme.spacing.sm },
  automaticOption: { width: '100%' as const, alignItems: 'flex-start' as const },
  ratingOption: {
    width: theme.touchTarget.min,
    height: theme.touchTarget.min,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderWidth: 2,
    borderColor: 'transparent',
    borderRadius: theme.radius.sm,
  },
  ratingSelected: {
    backgroundColor: theme.colors.chipSelectedBg,
    borderColor: theme.colors.chipSelectedBorder,
  },
  lock: {
    position: 'absolute' as const,
    right: -2,
    bottom: -2,
    width: 14,
    height: 14,
    borderRadius: 7,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: theme.colors.bgSurface,
  },
});
