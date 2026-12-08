import { useCallback, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppButton } from '@/components/atoms/AppButton';
import { AppIcon } from '@/components/atoms/AppIcon';
import { AppText } from '@/components/atoms/AppText';
import { ContentRatingBadge } from '@/components/atoms/ContentRatingBadge';
import { FloatingDropdown } from '@/components/atoms/FloatingDropdown';
import { StatusFeedbackBanner } from '@/components/organisms/AuthStatusBanners';
import type { Theme } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useContentRating, useSaveContentRating } from '@/hooks/useContentRating';
import { CONTENT_RATINGS, type ContentRating } from '@/utils/contentRating';
import { triggerSelectionHaptic } from '@/utils/haptics';
import { selectionKeyboardProps } from '@/utils/selectionKeyboard';

function formatRatingLabel(rating: ContentRating): string {
  return rating === 0 ? 'Livre' : `Até ${rating} anos`;
}

function formatRatingSummary(rating: ContentRating): string {
  return rating === 0 ? 'Livre' : `até ${rating} anos`;
}

function estimateDropdownHeight(ageLimit: ContentRating): number {
  const lockedCount = CONTENT_RATINGS.filter((rating) => rating > ageLimit).length;
  const unlockedCount = CONTENT_RATINGS.length - lockedCount;
  return 56 + 1 + unlockedCount * 44 + lockedCount * 54 + 6 + 38 + 2;
}

export function ContentRatingSection({ isConnected }: { isConnected: boolean | null }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const { ageLimit, selectedRating, isError, retry } = useContentRating();
  const save = useSaveContentRating(ageLimit);

  const [open, setOpen] = useState(false);
  const triggerRef = useRef<View>(null);
  const handleClose = useCallback(() => setOpen(false), []);
  const disabled = save.isPending || isConnected === false;
  const isDropdownOpen = open && !disabled && ageLimit !== undefined;

  if (open && (disabled || ageLimit === undefined)) {
    setOpen(false);
  }

  const handleToggle = () => {
    triggerSelectionHaptic();
    setOpen((previous) => !previous);
  };

  const activeBadgeRating: ContentRating | undefined = ageLimit === undefined
    ? undefined
    : selectedRating === null || selectedRating > ageLimit
      ? ageLimit
      : selectedRating;
  const selectedLabel = selectedRating === null
    ? 'Limite da minha idade'
    : formatRatingLabel(selectedRating);

  const headerSubtitle = save.isPending
    ? 'Salvando preferência…'
    : ageLimit === undefined
      ? isError
        ? 'Não foi possível carregar'
        : 'Carregando opções…'
      : selectedRating === null
        ? `Seguindo sua idade (${formatRatingSummary(ageLimit)})`
        : selectedRating === 0
          ? 'Exibindo apenas títulos livres'
          : `Exibindo títulos até ${selectedRating} anos`;

  const handleSelect = (rating: ContentRating | null) => {
    handleClose();
    if (rating === selectedRating) return;
    triggerSelectionHaptic();
    save.mutate(rating);
  };

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.iconBox}>
          <AppIcon name="shield" size={19} color={colors.accentLink} accessible={false} />
        </View>
        <View style={styles.headerCopy}>
          <AppText peso="forte" style={styles.title}>Classificação indicativa</AppText>
          <AppText
            tipo="legenda"
            accessibilityLiveRegion={save.isPending ? 'polite' : undefined}
            style={styles.muted}>
            {headerSubtitle}
          </AppText>
        </View>
      </View>

      {ageLimit === undefined ? (
        isError ? (
          <View style={styles.errorStack}>
            <StatusFeedbackBanner tone="error" message="Não foi possível carregar sua classificação indicativa." />
            <AppButton titulo="Tentar novamente" onPress={() => { void retry(); }} disabled={disabled} />
          </View>
        ) : null
      ) : (
        <View style={styles.selectorWrap}>
          <Pressable
            ref={triggerRef}
            collapsable={false}
            onPress={handleToggle}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityState={{ expanded: isDropdownOpen, disabled }}
            accessibilityLabel={`Classificação máxima: ${selectedLabel}. Toque para alterar`}
            style={({ pressed }) => [
              styles.selectTrigger,
              isDropdownOpen && styles.selectTriggerOpen,
              disabled && styles.disabled,
              pressed && !disabled && styles.pressed,
            ]}>
            {activeBadgeRating !== undefined && (
              <ContentRatingBadge rating={activeBadgeRating} size={28} accessible={false} />
            )}
            <View style={styles.selectValueCopy}>
              <AppText peso="forte" numberOfLines={1} style={styles.selectValueText}>
                {selectedLabel}
              </AppText>
              {selectedRating === null && (
                <AppText tipo="legenda" numberOfLines={1} style={styles.selectValueSub}>
                  {`Automático · ${formatRatingLabel(ageLimit)}`}
                </AppText>
              )}
            </View>
            <AppIcon
              name={isDropdownOpen ? 'expand-less' : 'expand-more'}
              size={22}
              color={colors.textSecondary}
              accessible={false}
            />
          </Pressable>

          {save.isError && (
            <StatusFeedbackBanner tone="error" message="Não foi possível salvar o limite. Tente novamente." />
          )}
        </View>
      )}

      {ageLimit !== undefined && (
        <FloatingDropdown
          open={isDropdownOpen}
          triggerRef={triggerRef}
          onClose={handleClose}
          dialogLabel="Selecionar classificação indicativa"
          closeLabel="Fechar lista de classificação indicativa"
          estimatedHeight={estimateDropdownHeight(ageLimit)}>
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel="Classificação máxima">
            <Pressable
              {...selectionKeyboardProps(selectedRating === null && !disabled)}
              accessibilityRole="radio"
              accessibilityLabel={`Limite da minha idade, automático, ${formatRatingLabel(ageLimit)}`}
              aria-checked={selectedRating === null}
              aria-disabled={disabled || undefined}
              disabled={disabled}
              onPress={() => handleSelect(null)}
              style={({ pressed }) => [
                styles.optionRow,
                selectedRating === null && styles.optionRowSelected,
                pressed && !disabled && styles.optionRowPressed,
              ]}>
              <ContentRatingBadge rating={ageLimit} size={26} accessible={false} />
              <View style={styles.optionCopy}>
                <AppText
                  peso="forte"
                  style={[
                    styles.optionTitle,
                    selectedRating === null && styles.optionTitleSelected,
                  ]}>
                  Limite da minha idade
                </AppText>
                <AppText tipo="legenda" style={styles.optionSub}>
                  {`Automático (${formatRatingSummary(ageLimit)})`}
                </AppText>
              </View>
              {selectedRating === null && (
                <AppIcon name="check" size={18} color={colors.accentLink} accessible={false} />
              )}
            </Pressable>

            <View style={styles.divider} />

            {CONTENT_RATINGS.map((rating, index) => {
              const selected = selectedRating === rating;
              const locked = rating > ageLimit;
              const unavailable = disabled || locked;
              return (
                <View key={rating}>
                  {index > 0 && <View style={styles.itemDivider} />}
                  <Pressable
                    {...selectionKeyboardProps(selected && !unavailable)}
                    accessibilityRole="radio"
                    accessibilityLabel={
                      locked
                        ? `${formatRatingLabel(rating)}, indisponível para sua idade`
                        : formatRatingLabel(rating)
                    }
                    aria-checked={selected}
                    aria-disabled={unavailable || undefined}
                    disabled={unavailable}
                    onPress={() => handleSelect(rating)}
                    style={({ pressed }) => [
                      styles.optionRow,
                      selected && styles.optionRowSelected,
                      locked && styles.optionRowLocked,
                      pressed && !unavailable && styles.optionRowPressed,
                    ]}>
                    <ContentRatingBadge rating={rating} size={26} accessible={false} />
                    <View style={styles.optionCopy}>
                      <AppText
                        peso={selected ? 'forte' : 'medio'}
                        style={[
                          styles.optionTitle,
                          selected && styles.optionTitleSelected,
                        ]}>
                        {formatRatingLabel(rating)}
                      </AppText>
                      {locked && (
                        <AppText tipo="legenda" style={styles.optionSub}>
                          Acima da sua idade
                        </AppText>
                      )}
                    </View>
                    {selected ? (
                      <AppIcon name="check" size={18} color={colors.accentLink} accessible={false} />
                    ) : locked ? (
                      <AppIcon name="lock" size={16} color={colors.textMuted} accessible={false} />
                    ) : null}
                  </Pressable>
                </View>
              );
            })}
          </View>
          <View style={styles.helperFooter}>
            <AppText tipo="legenda" style={styles.helperNote}>
              As opções disponíveis seguem a sua idade cadastrada.
            </AppText>
          </View>
        </FloatingDropdown>
      )}
    </View>
  );
}

const createStyles = (theme: Theme) => ({
  card: {
    backgroundColor: theme.colors.bgSurface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    borderRadius: theme.radius.xl,
    padding: theme.spacing.xl,
    gap: theme.spacing.lg,
  },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: theme.spacing.lg,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: theme.colors.bgSurfaceAlt,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  headerCopy: {
    flex: 1,
    gap: 1,
  },
  title: {
    color: theme.colors.textPrimary,
    fontSize: 15,
    lineHeight: 20,
  },
  muted: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  errorStack: {
    gap: theme.spacing.md,
  },
  selectorWrap: {
    gap: theme.spacing.md,
  },
  selectTrigger: {
    minHeight: 52,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: theme.spacing.base,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.bgSurfaceAlt,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  selectTriggerOpen: {
    borderColor: theme.colors.borderFocused,
  },
  selectValueCopy: {
    flex: 1,
    gap: 1,
  },
  selectValueText: {
    color: theme.colors.textPrimary,
    fontSize: 14,
    lineHeight: 19,
  },
  selectValueSub: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
  },
  pressed: {
    opacity: 0.85,
  },
  disabled: {
    opacity: 0.6,
  },
  optionRow: {
    minHeight: theme.touchTarget.min,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: theme.spacing.base,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
  },
  optionRowSelected: {
    backgroundColor: theme.colors.badgeAccentBg,
  },
  optionRowPressed: {
    opacity: 0.8,
  },
  optionRowLocked: {
    opacity: 0.48,
  },
  optionCopy: {
    flex: 1,
    gap: 1,
  },
  optionTitle: {
    color: theme.colors.textPrimary,
    fontSize: 14,
    lineHeight: 19,
  },
  optionTitleSelected: {
    color: theme.colors.accentLink,
  },
  optionSub: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
  },
  divider: {
    height: 1,
    backgroundColor: theme.colors.borderSubtle,
  },
  itemDivider: {
    height: 1,
    marginLeft: 48,
    backgroundColor: theme.colors.borderSubtle,
  },
  helperFooter: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    backgroundColor: theme.isDark ? theme.colors.bgSurface : theme.colors.bgSurfaceAlt,
  },
  helperNote: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
  },
});
