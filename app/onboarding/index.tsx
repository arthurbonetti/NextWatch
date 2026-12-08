import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/atoms/AppButton';
import { AppText } from '@/components/atoms/AppText';
import { SERVICE_LOGO_SIZES, ServiceLogo } from '@/components/atoms/ServiceLogo';
import { UserAvatar } from '@/components/atoms/UserAvatar';
import { StatusFeedbackBanner } from '@/components/organisms/AuthStatusBanners';
import { SubscriptionEditorModal } from '@/components/organisms/SubscriptionEditorModal';
import type { Theme } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useThemedStyles } from '@/contexts/ThemeContext';
import { useSubscriptions } from '@/hooks/useSubscriptions';
import { extractFirstName } from '@/utils/onboarding';

export default function OnboardingIndexScreen() {
  const { user, completePostSignupOnboarding } = useAuth();
  const { subscriptions, isLoading, errorMessage, refreshSubscriptions, saveSubscription } = useSubscriptions();
  const styles = useThemedStyles(createStyles);
  const [editorOpen, setEditorOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const firstName = extractFirstName(user?.name);
  const activeSubscriptions = subscriptions.filter(({ active }) => active);
  const hasActiveStreaming = activeSubscriptions.length > 0;
  const finish = () => {
    setFinishing(true);
    void completePostSignupOnboarding();
  };

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <UserAvatar name={user?.name} size={52} />
          {firstName ? <AppText peso="forte" style={styles.greeting}>Olá, {firstName}!</AppText> : null}
        </View>
        <AppText headingLevel={1} tipo="titulo" peso="forte" style={styles.title}>
          Quais streamings você usa?
        </AppText>
        <AppText style={styles.description}>
          Adicione seus serviços para ver o que está disponível e sortear o que assistir.
        </AppText>
        {activeSubscriptions.length > 0 && (
          <View style={styles.services}>
            {activeSubscriptions.map(({ id, provider }) => (
              <View key={id} style={styles.service}>
                <ServiceLogo name={provider} size={SERVICE_LOGO_SIZES.control} />
                <AppText tipo="legenda" peso="forte">{provider}</AppText>
              </View>
            ))}
          </View>
        )}
        <View style={styles.actions}>
          {errorMessage && subscriptions.length === 0 ? (
            <>
              <StatusFeedbackBanner tone="error" message={errorMessage} />
              <AppButton titulo="Tentar novamente" disabled={finishing} onPress={() => { void refreshSubscriptions(); }} />
            </>
          ) : (
            <AppButton
              titulo={hasActiveStreaming ? 'Ir para o início' : isLoading ? 'Carregando assinaturas…' : 'Adicionar streaming'}
              disabled={isLoading || finishing}
              onPress={hasActiveStreaming ? finish : () => setEditorOpen(true)}
            />
          )}
          <Pressable
            accessibilityRole="button"
            disabled={finishing}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
            onPress={hasActiveStreaming ? () => setEditorOpen(true) : finish}>
            <AppText peso="forte" style={styles.link}>
              {hasActiveStreaming ? 'Adicionar outro streaming' : 'Adicionar depois'}
            </AppText>
          </Pressable>
        </View>
      </ScrollView>
      <SubscriptionEditorModal
        visible={editorOpen}
        onClose={() => setEditorOpen(false)}
        onSave={async (subscription) => {
          await saveSubscription(subscription);
          setEditorOpen(false);
        }}
      />
    </SafeAreaView>
  );
}

const createStyles = (theme: Theme) => ({
  screen: { flex: 1, backgroundColor: theme.colors.bgPrimary },
  content: {
    flexGrow: 1,
    width: '100%' as const,
    maxWidth: 460,
    alignSelf: 'center' as const,
    justifyContent: 'center' as const,
    padding: theme.spacing.s32,
    gap: theme.spacing.lg,
  },
  header: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: theme.spacing.lg },
  greeting: { color: theme.colors.accentLink },
  title: {
    color: theme.colors.textPrimary,
    fontSize: theme.fontSizes.titleLg,
    lineHeight: theme.lineHeights.titleLg,
  },
  description: { color: theme.colors.textSecondary },
  services: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: theme.spacing.md },
  service: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: theme.spacing.md,
    backgroundColor: theme.colors.bgSurfaceAlt,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.md,
  },
  actions: { gap: theme.spacing.md, marginTop: theme.spacing.md },
  pressed: { opacity: 0.84 },
  secondaryButton: {
    minHeight: theme.touchTarget.min,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  link: { color: theme.colors.accentLink },
});
