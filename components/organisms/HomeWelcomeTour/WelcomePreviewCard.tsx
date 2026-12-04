import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { type useCenterEntranceStyle } from '@/components/organisms/AnimatedModalShell';
import { AppIcon, type MaterialIconName } from '@/components/atoms/AppIcon';
import { AppText } from '@/components/atoms/AppText';
import { NextWatchLogo } from '@/components/atoms/NextWatchLogo';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { extractFirstName } from '@/utils/onboarding';

import { createStyles } from './styles';

type WelcomePreviewItem = {
  icon: MaterialIconName;
  title: string;
  subtitle: string;
};

const WELCOME_PREVIEW_ITEMS: readonly WelcomePreviewItem[] = [
  {
    icon: 'explore',
    title: 'Conheça a navegação',
    subtitle: 'Encontre suas assinaturas e listas na barra inferior',
  },
  {
    icon: 'subscriptions',
    title: 'Adicione um streaming',
    subtitle: 'Libere o catálogo dos serviços que você assina',
  },
  {
    icon: 'casino',
    title: 'Faça o primeiro sorteio',
    subtitle: 'Descubra algo nota 6,0+ em poucos segundos',
  },
];

type WelcomePreviewCardProps = {
  userName?: string | null;
  centerCardEntrance: ReturnType<typeof useCenterEntranceStyle>;
  onStartTour: () => void;
  onSkipAll: () => void;
};

export function WelcomePreviewCard({
  userName,
  centerCardEntrance,
  onStartTour,
  onSkipAll,
}: WelcomePreviewCardProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const firstName = extractFirstName(userName);

  return (
    <Animated.View style={[styles.welcomeCard, centerCardEntrance]}>
      <View style={styles.welcomeHeader}>
        <View style={styles.welcomeBrandCluster}>
          <NextWatchLogo size={38} />
          <View style={styles.welcomePill}>
            <AppText tipo="legenda" peso="forte" style={styles.welcomePillText}>
              PRIMEIROS PASSOS
            </AppText>
          </View>
        </View>
      </View>

      <AppText tipo="titulo" familia="editorial" peso="forte" style={styles.welcomeTitle}>
        {firstName ? `Olá, ${firstName}! Bem-vindo ao NextWatch` : 'Bem-vindo ao NextWatch'}
      </AppText>

      <AppText tipo="texto" style={styles.welcomeSubtitle}>
        Conheça as abas do NextWatch, adicione seu primeiro streaming e faça seu primeiro
        sorteio.
      </AppText>

      <View style={styles.previewCard}>
        {WELCOME_PREVIEW_ITEMS.map((item, index) => (
          <View
            key={item.title}
            style={[
              styles.previewItem,
              index > 0 && styles.previewItemBorder,
            ]}>
            <View style={styles.previewIconBox}>
              <AppIcon name={item.icon} size={18} color={colors.accentLink} />
            </View>
            <View style={styles.previewCopy}>
              <AppText tipo="legenda" peso="forte" style={styles.previewTitle}>
                {item.title}
              </AppText>
              <AppText tipo="legenda" style={styles.previewSubtitle}>
                {item.subtitle}
              </AppText>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.welcomeActions}>
        <Pressable
          onPress={onStartTour}
          accessibilityRole="button"
          accessibilityLabel="Começar guia de primeiros passos"
          style={({ pressed }) => [styles.primaryCtaBtn, pressed && styles.pressed]}>
          <AppText peso="forte" style={styles.primaryCtaText}>
            Começar guia
          </AppText>
          <MaterialIcons name="arrow-forward" size={18} color={colors.textOnAccent} />
        </Pressable>

        <Pressable
          onPress={onSkipAll}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Pular tutorial"
          style={({ pressed }) => [styles.secondaryLinkBtn, pressed && styles.pressed]}>
          <AppText tipo="legenda" peso="forte" style={styles.secondaryLinkText}>
            Pular tutorial
          </AppText>
        </Pressable>
      </View>
    </Animated.View>
  );
}
