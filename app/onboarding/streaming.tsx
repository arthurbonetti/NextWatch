import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/atoms/AppButton';
import { AppText } from '@/components/atoms/AppText';
import { FadeInBlock } from '@/components/atoms/FadeInBlock';
import { ServiceLogo } from '@/components/atoms/ServiceLogo';
import { SwitchToggle } from '@/components/atoms/SwitchToggle';
import { StatusFeedbackBanner } from '@/components/organisms/AuthStatusBanners';
import { OnboardingStepHeader } from '@/components/organisms/OnboardingStepHeader';
import { SUBSCRIPTION_PROVIDERS } from '@/constants/subscriptions';
import { Theme } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useSubscriptions } from '@/hooks/useSubscriptions';
import type { SubscriptionProvider } from '@/types/subscription';
import { triggerSelectionHaptic, triggerSuccessHaptic } from '@/utils/haptics';
import {
  buildValidatedSubscription,
  RENEWAL_ALERT_DAY_OPTIONS,
  sanitizeBillingDayInput,
  type SubscriptionFormField,
} from '@/utils/subscriptionForm';

export default function OnboardingStreamingScreen() {
  const { isConnected, completePostSignupOnboarding } = useAuth();
  const { subscriptions, saveSubscription } = useSubscriptions();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const [provider, setProvider] = useState<string>(SUBSCRIPTION_PROVIDERS[0].name);
  const [monthlyPrice, setMonthlyPrice] = useState('');
  const [billingDay, setBillingDay] = useState('');
  const [renewalAlert, setRenewalAlert] = useState(true);
  const [alertDays, setAlertDays] = useState<1 | 3 | 7>(3);
  const [focusedField, setFocusedField] = useState<'price' | 'day' | null>(null);
  const [error, setError] = useState('');
  const [errorField, setErrorField] = useState<SubscriptionFormField | null>(null);
  const [isFinishing, setIsFinishing] = useState(false);

  const billingDayInputRef = useRef<TextInput>(null);

  const canFinishWithoutAdding =
    subscriptions.length > 0 && monthlyPrice.trim() === '' && billingDay.trim() === '';

  const finishOnboarding = async () => {
    await completePostSignupOnboarding();
    router.replace('/(tabs)');
  };

  const handleSkip = async () => {
    if (isFinishing) return;
    setIsFinishing(true);
    try {
      await finishOnboarding();
    } catch {
      setIsFinishing(false);
    }
  };

  const handleSaveAndFinish = async () => {
    if (isFinishing) return;
    setError('');
    setErrorField(null);

    if (canFinishWithoutAdding) {
      setIsFinishing(true);
      try {
        await finishOnboarding();
      } catch {
        setIsFinishing(false);
      }
      return;
    }

    const result = buildValidatedSubscription({
      provider,
      monthlyPriceInput: monthlyPrice,
      billingDayInput: billingDay,
      active: true,
      renewalAlert,
      alertDays,
    });

    if (!result.ok) {
      setError(result.error);
      setErrorField(result.field);
      return;
    }

    setIsFinishing(true);
    try {
      saveSubscription(result.subscription);
      triggerSuccessHaptic();
      await finishOnboarding();
    } catch {
      setError('Não foi possível salvar sua assinatura agora. Tente novamente ou adicione depois.');
      setIsFinishing(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}>
          <View style={styles.container}>
            <OnboardingStepHeader
              currentStep={3}
              totalSteps={3}
              showBack
              backFallbackHref="/onboarding/theme"
              eyebrow="PASSO 3 DE 3 · STREAMINGS"
              title="Adicione seu primeiro streaming"
              subtitle="Escolha um serviço que você assina para liberar o catálogo na Roleta e acompanhar seus gastos."
              rightActionLabel="Pular"
              onRightActionPress={() => {
                void handleSkip();
              }}
              rightActionDisabled={isFinishing}
            />

            {isConnected === false ? (
              <FadeInBlock delay={15}>
                <StatusFeedbackBanner
                  tone="warning"
                  message="Você está sem internet. A assinatura será salva neste aparelho e sincronizada quando você voltar a ficar online."
                  style={styles.bannerSpacing}
                />
              </FadeInBlock>
            ) : null}

            {subscriptions.length > 0 ? (
              <FadeInBlock delay={20}>
                <StatusFeedbackBanner
                  tone="success"
                  message={
                    subscriptions.length === 1
                      ? `Você já adicionou ${subscriptions[0]!.provider}. Adicione outro serviço abaixo ou conclua para entrar.`
                      : `Você já tem ${subscriptions.length} assinaturas salvas. Adicione outra abaixo ou conclua para entrar.`
                  }
                  style={styles.bannerSpacing}
                />
              </FadeInBlock>
            ) : null}

            <FadeInBlock delay={35}>
              <View style={styles.card}>
                <View style={styles.sectionHeaderRow}>
                  <AppText tipo="legenda" peso="forte" style={styles.label}>
                    SERVIÇO DE STREAMING
                  </AppText>
                  <AppText tipo="legenda" peso="semiforte" style={styles.selectedProviderLabel}>
                    {provider}
                  </AppText>
                </View>

                <View
                  style={styles.providersGrid}
                  accessibilityRole="radiogroup"
                  accessibilityLabel="Escolher serviço de streaming">
                  {SUBSCRIPTION_PROVIDERS.map((item: SubscriptionProvider) => {
                    const selected = provider === item.name;
                    return (
                      <Pressable
                        key={item.name}
                        onPress={() => {
                          if (isFinishing) return;
                          triggerSelectionHaptic();
                          setProvider(item.name);
                          setError('');
                          setErrorField(null);
                        }}
                        disabled={isFinishing}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: selected, selected, disabled: isFinishing }}
                        accessibilityLabel={item.name}
                        style={({ pressed }) => [
                          styles.providerChip,
                          selected && styles.providerChipSelected,
                          pressed && !isFinishing && styles.pressed,
                        ]}>
                        <ServiceLogo name={item.name} size={24} />
                        <AppText
                          tipo="legenda"
                          peso="forte"
                          numberOfLines={1}
                          style={[styles.providerName, selected && styles.providerNameSelected]}>
                          {item.name}
                        </AppText>
                        {selected ? (
                          <MaterialIcons name="check-circle" size={15} color={colors.chipSelectedIcon} />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.fieldsRow}>
                  <View style={styles.priceField}>
                    <AppText tipo="legenda" peso="forte" style={styles.label}>
                      VALOR MENSAL
                    </AppText>
                    <View
                      style={[
                        styles.inputWrap,
                        focusedField === 'price' && styles.inputWrapFocused,
                        errorField === 'monthlyPrice' && styles.inputWrapError,
                      ]}>
                      <AppText tipo="legenda" peso="forte" style={styles.currency}>
                        R$
                      </AppText>
                      <TextInput
                        value={monthlyPrice}
                        onChangeText={(value) => {
                          setMonthlyPrice(value);
                          setError('');
                          setErrorField(null);
                        }}
                        onFocus={() => setFocusedField('price')}
                        onBlur={() => setFocusedField((prev) => (prev === 'price' ? null : prev))}
                        keyboardType="decimal-pad"
                        placeholder="39,90"
                        placeholderTextColor={colors.textMuted}
                        returnKeyType="next"
                        onSubmitEditing={() => billingDayInputRef.current?.focus()}
                        editable={!isFinishing}
                        style={styles.input}
                        selectionColor={colors.accentLink}
                        accessibilityLabel="Valor mensal da assinatura"
                      />
                    </View>
                  </View>

                  <View style={styles.dayField}>
                    <AppText tipo="legenda" peso="forte" style={styles.label}>
                      DIA DA COBRANÇA
                    </AppText>
                    <View
                      style={[
                        styles.inputWrap,
                        focusedField === 'day' && styles.inputWrapFocused,
                        errorField === 'billingDay' && styles.inputWrapError,
                      ]}>
                      <TextInput
                        ref={billingDayInputRef}
                        value={billingDay}
                        onChangeText={(value) => {
                          setBillingDay(sanitizeBillingDayInput(value));
                          setError('');
                          setErrorField(null);
                        }}
                        onFocus={() => setFocusedField('day')}
                        onBlur={() => setFocusedField((prev) => (prev === 'day' ? null : prev))}
                        keyboardType="number-pad"
                        placeholder="18"
                        placeholderTextColor={colors.textMuted}
                        returnKeyType="done"
                        onSubmitEditing={() => {
                          void handleSaveAndFinish();
                        }}
                        editable={!isFinishing}
                        style={styles.input}
                        selectionColor={colors.accentLink}
                        maxLength={2}
                        accessibilityLabel="Dia da cobrança mensal"
                      />
                      <AppText tipo="legenda" style={styles.daySuffix}>
                        todo mês
                      </AppText>
                    </View>
                  </View>
                </View>

                <AppText tipo="legenda" style={styles.helperHint}>
                  Você poderá editar valores, pausar ou adicionar outros serviços depois em Assinaturas.
                </AppText>

                <View style={styles.alertCard}>
                  <View style={styles.alertHeader}>
                    <View style={styles.alertIcon}>
                      <MaterialIcons name="notifications-active" size={19} color={colors.accentLink} />
                    </View>
                    <View style={styles.alertCopy}>
                      <AppText tipo="legenda" peso="forte" style={styles.alertTitle}>
                        Avisar antes de renovar
                      </AppText>
                      <AppText tipo="legenda" style={styles.alertHelper}>
                        Receba um lembrete antes da cobrança
                      </AppText>
                    </View>
                    <SwitchToggle
                      value={renewalAlert}
                      onToggle={() => {
                        if (!isFinishing) {
                          setRenewalAlert((prev) => !prev);
                        }
                      }}
                      accessibilityLabel="Alternar lembrete de renovação"
                      style={styles.switchToggle}
                    />
                  </View>

                  {renewalAlert ? (
                    <View style={styles.reminderOptions}>
                      {RENEWAL_ALERT_DAY_OPTIONS.map((days) => {
                        const selected = alertDays === days;
                        return (
                          <Pressable
                            key={days}
                            onPress={() => {
                              if (isFinishing) return;
                              triggerSelectionHaptic();
                              setAlertDays(days);
                            }}
                            disabled={isFinishing}
                            accessibilityRole="button"
                            accessibilityState={{ selected, disabled: isFinishing }}
                            style={({ pressed }) => [
                              styles.reminderChip,
                              selected && styles.reminderSelected,
                              pressed && !isFinishing && styles.pressed,
                            ]}>
                            <AppText
                              tipo="legenda"
                              peso="forte"
                              style={selected ? styles.reminderSelectedText : styles.reminderText}>
                              {days} {days === 1 ? 'dia' : 'dias'}
                            </AppText>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                </View>

                {error ? (
                  <AppText tipo="legenda" peso="medio" style={styles.errorText}>
                    {error}
                  </AppText>
                ) : null}
              </View>
            </FadeInBlock>

            <View style={styles.actionsBlock}>
              <AppButton
                titulo={
                  isFinishing
                    ? 'Entrando no NextWatch…'
                    : canFinishWithoutAdding
                      ? 'Concluir e começar'
                      : 'Adicionar e começar'
                }
                onPress={() => {
                  void handleSaveAndFinish();
                }}
                disabled={isFinishing}
                estilo={styles.primaryButton}
              />

              {!canFinishWithoutAdding ? (
                <Pressable
                  onPress={() => {
                    void handleSkip();
                  }}
                  disabled={isFinishing}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Adicionar streaming depois"
                  accessibilityState={{ disabled: isFinishing }}
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    isFinishing && styles.disabledAction,
                    pressed && !isFinishing && styles.pressed,
                  ]}>
                  <AppText tipo="legenda" peso="forte" style={styles.secondaryButtonText}>
                    Adicionar depois
                  </AppText>
                </Pressable>
              ) : null}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (theme: Theme) => ({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.bgPrimary,
  },
  keyboardView: {
    flex: 1,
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
  bannerSpacing: {
    marginBottom: 14,
  },
  card: {
    backgroundColor: theme.colors.bgSurface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: 20,
  },
  sectionHeaderRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: 8,
    marginBottom: 10,
  },
  label: {
    color: theme.colors.textSecondary,
    letterSpacing: 0.8,
  },
  selectedProviderLabel: {
    color: theme.colors.accentLink,
    fontSize: 12,
  },
  providersGrid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: 8,
    marginBottom: 18,
  },
  providerChip: {
    minHeight: theme.touchTarget.min,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.bgSurfaceAlt,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  providerChipSelected: {
    borderColor: theme.colors.chipSelectedBorder,
    backgroundColor: theme.colors.chipSelectedBg,
  },
  providerName: {
    color: theme.colors.textPrimary,
    fontSize: 12.5,
  },
  providerNameSelected: {
    color: theme.colors.chipSelectedText,
  },
  fieldsRow: {
    flexDirection: 'row' as const,
    gap: 12,
    marginBottom: 10,
  },
  priceField: {
    flex: 1.15,
    gap: 8,
  },
  dayField: {
    flex: 0.85,
    gap: 8,
  },
  inputWrap: {
    minHeight: theme.touchTarget.button,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.bgSurfaceAlt,
    paddingHorizontal: theme.spacing.lg,
  },
  inputWrapFocused: {
    borderColor: theme.colors.borderFocused,
    backgroundColor: theme.colors.bgSurface,
  },
  inputWrapError: {
    borderColor: theme.colors.dangerText,
  },
  currency: {
    color: theme.colors.accentLink,
    marginRight: 7,
  },
  input: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.textPrimary,
    fontFamily: theme.fonts.sans.semibold,
    fontSize: 16,
    lineHeight: 22,
    fontVariant: ['tabular-nums' as const],
    paddingVertical: 9,
  },
  daySuffix: {
    color: theme.colors.textMuted,
    fontSize: theme.fontSizes.caption,
  },
  helperHint: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 14,
  },
  alertCard: {
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.bgSurfaceAlt,
    padding: 13,
  },
  alertHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
  },
  alertIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: theme.colors.savedActiveBg,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginRight: theme.spacing.lg,
  },
  alertCopy: {
    flex: 1,
  },
  alertTitle: {
    color: theme.colors.textPrimary,
    fontSize: theme.fontSizes.bodySm,
  },
  alertHelper: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSizes.caption,
    lineHeight: 16,
    marginTop: 2,
  },
  switchToggle: {
    marginLeft: theme.spacing.md,
  },
  reminderOptions: {
    flexDirection: 'row' as const,
    gap: 7,
    marginTop: theme.spacing.lg,
    paddingLeft: 46,
  },
  reminderChip: {
    minHeight: theme.touchTarget.min - 4,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.bgSurface,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 7,
    justifyContent: 'center' as const,
  },
  reminderSelected: {
    borderColor: theme.colors.savedActiveBorder,
    backgroundColor: theme.colors.savedActiveBg,
  },
  reminderText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSizes.caption,
  },
  reminderSelectedText: {
    color: theme.colors.savedActiveText,
    fontSize: theme.fontSizes.caption,
  },
  errorText: {
    color: theme.colors.dangerText,
    marginTop: 12,
  },
  actionsBlock: {
    marginTop: 18,
    gap: 8,
  },
  primaryButton: {
    borderRadius: 14,
  },
  secondaryButton: {
    minHeight: 42,
    borderRadius: 12,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  secondaryButtonText: {
    color: theme.colors.accentLink,
    fontSize: 13.5,
  },
  disabledAction: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.985 }],
  },
});
