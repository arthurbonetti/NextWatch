import { Href } from 'expo-router';
import { Pressable, View } from 'react-native';

import { AppText } from '@/components/atoms/AppText';
import { BackButton } from '@/components/atoms/BackButton';
import { NextWatchLogo } from '@/components/atoms/NextWatchLogo';
import { Theme } from '@/constants/theme';
import { useThemedStyles } from '@/contexts/ThemeContext';

type OnboardingStepHeaderProps = {
  currentStep: 1 | 2 | 3;
  totalSteps?: number;
  eyebrow: string;
  title: string;
  subtitle: string;
  showBack?: boolean;
  backFallbackHref?: Href;
  onBackPress?: () => void;
  rightActionLabel?: string;
  onRightActionPress?: () => void;
  rightActionDisabled?: boolean;
};

/**
 * Cabeçalho editorial compartilhado pelas etapas do onboarding pós-cadastro,
 * com barra de progresso em segmentos, retorno opcional e atalho de avanço.
 */
export function OnboardingStepHeader({
  currentStep,
  totalSteps = 3,
  eyebrow,
  title,
  subtitle,
  showBack = false,
  backFallbackHref = '/onboarding/avatar',
  onBackPress,
  rightActionLabel,
  onRightActionPress,
  rightActionDisabled = false,
}: OnboardingStepHeaderProps) {
  const styles = useThemedStyles(createStyles);
  const clampedTotal = Math.max(1, totalSteps);

  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <View style={styles.leftCluster}>
          {showBack ? (
            <BackButton
              onPress={onBackPress}
              fallbackHref={backFallbackHref}
              accessibilityLabel="Voltar para a etapa anterior"
            />
          ) : (
            <NextWatchLogo size={36} />
          )}

          <View
            style={styles.progressTrack}
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 1, max: clampedTotal, now: currentStep }}
            accessibilityLabel={`Etapa ${currentStep} de ${clampedTotal}`}>
            {Array.from({ length: clampedTotal }, (_, index) => {
              const stepNumber = index + 1;
              const isCompletedOrCurrent = stepNumber <= currentStep;
              return (
                <View
                  key={stepNumber}
                  style={[
                    styles.progressSegment,
                    isCompletedOrCurrent ? styles.progressSegmentActive : styles.progressSegmentIdle,
                  ]}
                />
              );
            })}
          </View>
        </View>

        {rightActionLabel && onRightActionPress ? (
          <Pressable
            onPress={onRightActionPress}
            disabled={rightActionDisabled}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={rightActionLabel}
            accessibilityState={{ disabled: rightActionDisabled }}
            style={({ pressed }) => [
              styles.rightActionButton,
              rightActionDisabled && styles.rightActionDisabled,
              pressed && !rightActionDisabled && styles.pressed,
            ]}>
            <AppText tipo="legenda" peso="forte" style={styles.rightActionText}>
              {rightActionLabel}
            </AppText>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.copyBlock}>
        <AppText tipo="legenda" peso="forte" style={styles.eyebrow}>
          {eyebrow}
        </AppText>
        <AppText tipo="titulo" peso="forte" style={styles.title}>
          {title}
        </AppText>
        <AppText tipo="texto" style={styles.subtitle}>
          {subtitle}
        </AppText>
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) => ({
  container: {
    marginBottom: 18,
  },
  topRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: 12,
    minHeight: 44,
    marginBottom: 16,
  },
  leftCluster: {
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
  },
  progressTrack: {
    flex: 1,
    maxWidth: 132,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
  },
  progressSegment: {
    flex: 1,
    height: 6,
    borderRadius: theme.radius.full,
  },
  progressSegmentActive: {
    backgroundColor: theme.colors.accentPrimary,
  },
  progressSegmentIdle: {
    backgroundColor: theme.colors.borderSubtle,
  },
  rightActionButton: {
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.radius.md,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  rightActionDisabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.97 }],
  },
  rightActionText: {
    color: theme.colors.accentLink,
    fontSize: 13.5,
  },
  copyBlock: {
    gap: 4,
  },
  eyebrow: {
    color: theme.colors.accentLink,
    letterSpacing: 1.4,
    marginBottom: 2,
  },
  title: {
    color: theme.colors.textPrimary,
    fontSize: 25,
    lineHeight: 30,
    letterSpacing: -0.45,
  },
  subtitle: {
    color: theme.colors.textSecondary,
    fontSize: 14.5,
    lineHeight: 21,
    marginTop: 2,
  },
});
