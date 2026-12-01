import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/atoms/AppButton';
import { AppIcon, type MaterialIconName } from '@/components/atoms/AppIcon';
import { AppText } from '@/components/atoms/AppText';
import { FadeInBlock } from '@/components/atoms/FadeInBlock';
import { UserAvatar } from '@/components/atoms/UserAvatar';
import { OnboardingStepHeader } from '@/components/organisms/OnboardingStepHeader';
import {
  darkColors,
  lightColors,
  Theme,
  type ThemeColors,
  type ThemeMode,
  withAlpha,
} from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useProfile } from '@/hooks/useProfile';
import { triggerSelectionHaptic } from '@/utils/haptics';

type ThemeOptionConfig = {
  id: ThemeMode;
  label: string;
  icon: MaterialIconName;
  getDescription: (currentMode: ThemeMode, resolvedMode: 'light' | 'dark') => string;
};

const THEME_OPTION_CONFIGS: readonly ThemeOptionConfig[] = [
  {
    id: 'light',
    label: 'Claro',
    icon: 'light-mode',
    getDescription: () => 'Tons quentes de marfim, ideal para ambientes iluminados.',
  },
  {
    id: 'dark',
    label: 'Escuro',
    icon: 'dark-mode',
    getDescription: () => 'Fundo noturno de alto conforto visual para sessões de cinema.',
  },
  {
    id: 'system',
    label: 'Sistema',
    icon: 'brightness-auto',
    getDescription: (currentMode, resolvedMode) =>
      currentMode === 'system'
        ? `Acompanha o aparelho (agora: ${resolvedMode === 'dark' ? 'Escuro' : 'Claro'}).`
        : 'Acompanha automaticamente o tema configurado no seu aparelho.',
  },
];

function ThemeMiniPreviewColumn({ palette }: { palette: ThemeColors }) {
  return (
    <View style={{ flex: 1, backgroundColor: palette.bgPrimary, padding: 5, justifyContent: 'space-between' }}>
      <View
        style={{
          height: 5,
          borderRadius: 999,
          backgroundColor: palette.accentPrimary,
          width: '62%',
        }}
      />
      <View
        style={{
          backgroundColor: palette.bgSurface,
          borderColor: palette.borderSubtle,
          borderWidth: 1,
          borderRadius: 5,
          padding: 4,
          gap: 3,
        }}>
        <View
          style={{
            height: 3.5,
            borderRadius: 999,
            backgroundColor: palette.textPrimary,
            opacity: 0.78,
            width: '84%',
          }}
        />
        <View
          style={{
            height: 3.5,
            borderRadius: 999,
            backgroundColor: palette.textMuted,
            opacity: 0.55,
            width: '56%',
          }}
        />
      </View>
    </View>
  );
}

function ThemePreviewThumbnail({ mode }: { mode: ThemeMode }) {
  const styles = useThemedStyles(createStyles);

  if (mode === 'system') {
    return (
      <View style={styles.previewFrame} accessible={false}>
        <View style={styles.previewSplitRow}>
          <ThemeMiniPreviewColumn palette={lightColors} />
          <View style={styles.previewSplitDivider} />
          <ThemeMiniPreviewColumn palette={darkColors} />
        </View>
      </View>
    );
  }

  const palette = mode === 'dark' ? darkColors : lightColors;

  return (
    <View style={[styles.previewFrame, { backgroundColor: palette.bgPrimary }]} accessible={false}>
      <View
        style={[
          styles.previewSingleTopBar,
          {
            backgroundColor: palette.bgSurface,
            borderBottomColor: palette.borderSubtle,
          },
        ]}>
        <View style={[styles.previewTopDot, { backgroundColor: palette.accentPrimary }]} />
        <View style={[styles.previewTopBarLine, { backgroundColor: palette.textPrimary }]} />
      </View>
      <View style={styles.previewSingleBody}>
        <View
          style={[
            styles.previewSingleCard,
            {
              backgroundColor: palette.bgSurface,
              borderColor: palette.borderSubtle,
            },
          ]}>
          <View style={[styles.previewCardLineStrong, { backgroundColor: palette.textPrimary }]} />
          <View style={[styles.previewCardLineAccent, { backgroundColor: palette.accentPrimary }]} />
        </View>
      </View>
    </View>
  );
}

export default function OnboardingThemeScreen() {
  const { user, completePostSignupOnboarding } = useAuth();
  const { profile } = useProfile();
  const { colors, isDark, themeMode, resolvedMode, setThemeMode } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [isFinishing, setIsFinishing] = useState(false);

  const displayName = profile?.name ?? user?.name ?? 'Usuário';
  const activeModeBadge =
    themeMode === 'system'
      ? `Modo ${resolvedMode === 'dark' ? 'escuro' : 'claro'} · Automático`
      : resolvedMode === 'dark'
        ? 'Modo escuro ativo'
        : 'Modo claro ativo';

  const handleSelectTheme = (mode: ThemeMode) => {
    if (isFinishing) return;
    if (mode !== themeMode) {
      triggerSelectionHaptic();
      setThemeMode(mode);
    }
  };

  const handleContinue = async () => {
    if (isFinishing) return;
    setIsFinishing(true);
    try {
      setThemeMode(themeMode);
      await completePostSignupOnboarding();
      router.replace('/(tabs)');
    } catch {
      setIsFinishing(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        <View style={styles.container}>
          <OnboardingStepHeader
            currentStep={2}
            totalSteps={2}
            showBack
            backFallbackHref="/onboarding/avatar"
            eyebrow="PASSO 2 DE 2 · APARÊNCIA"
            title="Escolha o tema do app"
            subtitle="A aparência muda na hora. Você pode ajustar novamente quando quiser no seu perfil."
          />

          <FadeInBlock delay={20}>
            <View style={styles.identityCard}>
              <UserAvatar
                size={48}
                name={displayName}
                avatarType={profile?.avatarType}
                avatarPreset={profile?.avatarPreset}
                avatarUrl={profile?.avatarUrl}
                borderWidth={2}
              />
              <View style={styles.identityCopy}>
                <AppText tipo="texto" peso="forte" numberOfLines={1} style={styles.identityName}>
                  {displayName}
                </AppText>
                <View style={styles.modeBadge}>
                  <AppIcon
                    name={resolvedMode === 'dark' ? 'dark-mode' : 'light-mode'}
                    size={13}
                    color={colors.accentLink}
                  />
                  <AppText tipo="legenda" peso="semiforte" style={styles.modeBadgeText}>
                    {activeModeBadge}
                  </AppText>
                </View>
              </View>
            </View>
          </FadeInBlock>

          <FadeInBlock delay={45}>
            <View
              style={styles.optionsList}
              accessibilityRole="radiogroup"
              accessibilityLabel="Selecionar tema do aplicativo">
              {THEME_OPTION_CONFIGS.map((option) => {
                const selected = themeMode === option.id;
                const description = option.getDescription(themeMode, resolvedMode);

                return (
                  <Pressable
                    key={option.id}
                    onPress={() => handleSelectTheme(option.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected, selected }}
                    accessibilityLabel={`Tema ${option.label}. ${description}`}
                    style={({ pressed }) => [
                      styles.optionCard,
                      {
                        borderColor: selected ? colors.accentPrimary : colors.borderSubtle,
                        borderWidth: selected ? 2 : 1,
                        backgroundColor: selected
                          ? withAlpha(colors.accentPrimary, isDark ? 0.12 : 0.1)
                          : colors.bgSurface,
                      },
                      pressed && styles.pressed,
                    ]}>
                    <ThemePreviewThumbnail mode={option.id} />

                    <View style={styles.optionCopy}>
                      <View style={styles.optionTitleRow}>
                        <AppIcon
                          name={option.icon}
                          size={17}
                          color={selected ? colors.accentLink : colors.textSecondary}
                        />
                        <AppText tipo="texto" peso="forte" style={styles.optionTitle}>
                          {option.label}
                        </AppText>
                      </View>
                      <AppText tipo="legenda" style={styles.optionDescription}>
                        {description}
                      </AppText>
                    </View>

                    <View
                      style={[
                        styles.radioIndicator,
                        selected ? styles.radioIndicatorSelected : styles.radioIndicatorIdle,
                      ]}>
                      {selected ? (
                        <AppIcon name="check" size={14} color={colors.textOnAccent} />
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </FadeInBlock>

          <View style={styles.actionsBlock}>
            <AppButton
              titulo={isFinishing ? 'Entrando no NextWatch…' : 'Concluir e começar'}
              onPress={() => {
                void handleContinue();
              }}
              disabled={isFinishing}
              estilo={styles.finishButton}
            />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (theme: Theme) => ({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.bgPrimary,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center' as const,
  },
  container: {
    width: '100%' as const,
    maxWidth: 480,
    alignSelf: 'center' as const,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 28,
  },
  identityCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    backgroundColor: theme.colors.bgSurface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: 14,
    marginBottom: 16,
  },
  identityCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  identityName: {
    color: theme.colors.textPrimary,
    fontSize: 15.5,
    lineHeight: 20,
  },
  modeBadge: {
    alignSelf: 'flex-start' as const,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    backgroundColor: theme.colors.bgSurfaceAlt,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  modeBadgeText: {
    color: theme.colors.accentLink,
    fontSize: 11.5,
    lineHeight: 15,
  },
  optionsList: {
    gap: 12,
  },
  optionCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 14,
    borderRadius: 18,
    padding: 14,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.985 }],
  },
  previewFrame: {
    width: 72,
    height: 54,
    borderRadius: 12,
    overflow: 'hidden' as const,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    flexShrink: 0,
  },
  previewSplitRow: {
    flex: 1,
    flexDirection: 'row' as const,
  },
  previewSplitDivider: {
    width: 1,
    backgroundColor: theme.colors.borderSubtle,
  },
  previewSingleTopBar: {
    height: 13,
    borderBottomWidth: 1,
    paddingHorizontal: 6,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
  },
  previewTopDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  previewTopBarLine: {
    height: 3,
    width: 24,
    borderRadius: 999,
    opacity: 0.45,
  },
  previewSingleBody: {
    flex: 1,
    padding: 6,
    justifyContent: 'center' as const,
  },
  previewSingleCard: {
    borderRadius: 6,
    borderWidth: 1,
    padding: 5,
    gap: 4,
  },
  previewCardLineStrong: {
    height: 4,
    width: '78%' as const,
    borderRadius: 999,
    opacity: 0.78,
  },
  previewCardLineAccent: {
    height: 4,
    width: '48%' as const,
    borderRadius: 999,
  },
  optionCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  optionTitleRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
  },
  optionTitle: {
    color: theme.colors.textPrimary,
    fontSize: 15.5,
    lineHeight: 20,
  },
  optionDescription: {
    color: theme.colors.textSecondary,
    fontSize: 12.5,
    lineHeight: 17,
  },
  radioIndicator: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    flexShrink: 0,
  },
  radioIndicatorSelected: {
    backgroundColor: theme.colors.accentPrimary,
    borderWidth: 1,
    borderColor: theme.colors.accentPrimary,
  },
  radioIndicatorIdle: {
    backgroundColor: theme.colors.transparent,
    borderWidth: 1.5,
    borderColor: theme.colors.borderMedium,
  },
  actionsBlock: {
    marginTop: 20,
  },
  finishButton: {
    borderRadius: 14,
  },
});
