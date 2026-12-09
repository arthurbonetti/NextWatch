import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, TextInput, View } from 'react-native';

import { AnimatedModalShell, ModalSheetScrollView } from '@/components/organisms/AnimatedModalShell';
import { AppText } from '@/components/atoms/AppText';
import { FloatingDropdown } from '@/components/atoms/FloatingDropdown';
import { SERVICE_LOGO_SIZES, ServiceLogo } from '@/components/atoms/ServiceLogo';
import { SwitchToggle } from '@/components/atoms/SwitchToggle';
import { SUBSCRIPTION_PROVIDERS, getDefaultPlanForProvider } from '@/constants/subscriptions';
import { Theme, withAlpha } from '@/constants/theme';
import { useRenewalReminders } from '@/contexts/RenewalRemindersContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useStreamingPlans } from '@/hooks/useStreamingPlans';
import type {
  StreamingPlan,
  Subscription,
  SubscriptionPriceMode,
  SubscriptionProvider,
} from '@/types/subscription';
import { formatCurrency } from '@/utils/format';
import { triggerSelectionHaptic } from '@/utils/haptics';
import { selectionKeyboardProps } from '@/utils/selectionKeyboard';
import {
  buildValidatedSubscription,
  formatAnnualBillingDate,
  formatAnnualBillingDateInput,
  RENEWAL_ALERT_DAY_OPTIONS,
  sanitizeBillingDayInput,
  type SubscriptionFormField,
} from '@/utils/subscriptionForm';

type SubscriptionEditorModalProps = {
  visible?: boolean;
  initialSubscription?: Subscription;
  onClose: () => void;
  onSave: (subscription: Subscription) => Promise<void>;
};

export function SubscriptionEditorModal({
  visible = true,
  initialSubscription,
  onClose,
  onSave,
}: SubscriptionEditorModalProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { supported, permission } = useRenewalReminders();
  const { plans, plansByProvider } = useStreamingPlans();

  const initialProvider = initialSubscription?.provider ?? SUBSCRIPTION_PROVIDERS[0].name;
  const initialDefaultPlan = getDefaultPlanForProvider(initialProvider, plans);
  const initialMode: SubscriptionPriceMode = initialSubscription
    ? (initialSubscription.priceMode ?? (initialSubscription.planId ? 'plan' : 'custom'))
    : 'plan';

  const [selectedProvider, setProvider] = useState(initialProvider);
  const provider = initialSubscription?.provider ?? selectedProvider;
  const [priceMode, setPriceMode] = useState<SubscriptionPriceMode>(initialMode);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(
    initialSubscription?.planId ?? (initialMode === 'plan' ? initialDefaultPlan?.id ?? null : null),
  );
  const [planMenuOpen, setPlanMenuOpen] = useState(false);
  const initialIsAnnual = Boolean(
    initialSubscription &&
    initialMode === 'plan' &&
    initialSubscription.billingCycle === 'annual',
  );
  const [monthlyPrice, setMonthlyPrice] = useState(
    initialSubscription?.monthlyPrice.toFixed(2).replace('.', ',') ?? '',
  );
  const [billingDay, setBillingDay] = useState(
    initialSubscription && !initialIsAnnual ? initialSubscription.billingDay.toString() : '',
  );
  const [annualBillingDate, setAnnualBillingDate] = useState(
    initialIsAnnual && typeof initialSubscription?.billingMonth === 'number'
      ? formatAnnualBillingDate(initialSubscription.billingDay, initialSubscription.billingMonth)
      : '',
  );
  const [renewalAlert, setRenewalAlert] = useState(initialSubscription?.renewalAlert ?? false);
  const [alertDays, setAlertDays] = useState<1 | 3 | 7>(initialSubscription?.alertDays ?? 3);
  const [focusedField, setFocusedField] = useState<'price' | 'day' | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [errorField, setErrorField] = useState<SubscriptionFormField | null>(null);
  const formIdPrefix = `nw-sub-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const priceLabelId = `${formIdPrefix}-price-label`;
  const dayLabelId = `${formIdPrefix}-day-label`;
  const daySuffixId = `${formIdPrefix}-day-suffix`;
  const errorId = `${formIdPrefix}-error`;
  const planTriggerRef = useRef<View>(null);
  const closePlanMenu = useCallback(() => setPlanMenuOpen(false), []);
  const priceInputRef = useRef<TextInput>(null);
  const dayInputRef = useRef<TextInput>(null);
  const providersScrollRef = useRef<ScrollView>(null);
  const providersViewportWidthRef = useRef(0);
  const providerLayoutsRef = useRef<Record<string, { x: number; width: number }>>({});
  const hasInitialScrolledRef = useRef(false);
  const prevVisibleRef = useRef(false);
  const prevInitialIdRef = useRef<string | undefined>(initialSubscription?.id);
  const saveLabel = saving ? 'Salvando…' : initialSubscription ? 'Salvar alterações' : 'Adicionar assinatura';

  const providerPlans = useMemo(
    () => plansByProvider.get(provider) ?? [],
    [plansByProvider, provider],
  );

  const selectedPlan: StreamingPlan | undefined = useMemo(
    () => providerPlans.find((plan) => plan.id === selectedPlanId) ?? getDefaultPlanForProvider(provider, plans),
    [plans, provider, providerPlans, selectedPlanId],
  );
  const isAnnualPlan = priceMode === 'plan' && selectedPlan?.billingCycle === 'annual';

  const scrollToProvider = useCallback((providerName: string, animated: boolean) => {
    const layout = providerLayoutsRef.current[providerName];
    const scrollView = providersScrollRef.current;
    if (!layout || !scrollView) return;
    const viewportWidth = providersViewportWidthRef.current;
    const targetX = viewportWidth > 0
      ? Math.max(0, layout.x - (viewportWidth - layout.width) / 2)
      : Math.max(0, layout.x - 16);
    scrollView.scrollTo({ x: targetX, animated });
  }, []);

  useEffect(() => {
    const justOpened = visible && !prevVisibleRef.current;
    const switchedTarget = visible && prevInitialIdRef.current !== initialSubscription?.id;
    prevVisibleRef.current = visible;
    prevInitialIdRef.current = initialSubscription?.id;

    if (!visible) return;

    if (justOpened || switchedTarget) {
      const nextProvider = initialSubscription?.provider ?? SUBSCRIPTION_PROVIDERS[0].name;
      const nextDefaultPlan = getDefaultPlanForProvider(nextProvider, plans);
      const nextMode: SubscriptionPriceMode = initialSubscription
        ? (initialSubscription.priceMode ?? (initialSubscription.planId ? 'plan' : 'custom'))
        : 'plan';

      setProvider(nextProvider);
      setPriceMode(nextMode);
      setSelectedPlanId(
        initialSubscription?.planId ?? (nextMode === 'plan' ? nextDefaultPlan?.id ?? null : null),
      );
      const nextIsAnnual = Boolean(
        initialSubscription &&
        nextMode === 'plan' &&
        initialSubscription.billingCycle === 'annual',
      );
      setMonthlyPrice(initialSubscription?.monthlyPrice.toFixed(2).replace('.', ',') ?? '');
      setBillingDay(initialSubscription && !nextIsAnnual ? initialSubscription.billingDay.toString() : '');
      setAnnualBillingDate(
        nextIsAnnual && typeof initialSubscription?.billingMonth === 'number'
          ? formatAnnualBillingDate(initialSubscription.billingDay, initialSubscription.billingMonth)
          : '',
      );
      setRenewalAlert(initialSubscription?.renewalAlert ?? false);
      setAlertDays(initialSubscription?.alertDays ?? 3);
      setFocusedField(null);
      setPlanMenuOpen(false);
      setError('');
      setErrorField(null);
      hasInitialScrolledRef.current = false;
    }

    const timer = setTimeout(() => {
      if (!hasInitialScrolledRef.current) {
        scrollToProvider(initialSubscription?.provider ?? SUBSCRIPTION_PROVIDERS[0].name, false);
        hasInitialScrolledRef.current = true;
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [initialSubscription, plans, scrollToProvider, visible]);

  const handleSelectProvider = (nextProvider: string) => {
    triggerSelectionHaptic();
    setProvider(nextProvider);
    scrollToProvider(nextProvider, true);
    const nextDefault = getDefaultPlanForProvider(nextProvider, plans);
    setSelectedPlanId(nextDefault?.id ?? null);
    setPlanMenuOpen(false);
    setError('');
    setErrorField(null);
  };

  const handleSelectPlan = (plan: StreamingPlan) => {
    triggerSelectionHaptic();
    setPriceMode('plan');
    setSelectedPlanId(plan.id);
    setPlanMenuOpen(false);
    setError('');
    setErrorField(null);
  };

  const handleSelectCustomMode = () => {
    triggerSelectionHaptic();
    setPriceMode('custom');
    setPlanMenuOpen(false);
    if (!monthlyPrice.trim() && selectedPlan) {
      setMonthlyPrice(selectedPlan.monthlyPrice.toFixed(2).replace('.', ','));
    }
    setError('');
    setErrorField(null);
  };

  const save = async () => {
    if (savingRef.current) return;
    const activePlan = priceMode === 'plan' ? selectedPlan : undefined;
    const result = buildValidatedSubscription({
      id: initialSubscription?.id,
      provider,
      planId: priceMode === 'plan' ? activePlan?.id ?? null : null,
      planName: priceMode === 'plan' ? activePlan?.name ?? null : null,
      priceMode,
      billingCycle: isAnnualPlan ? 'annual' : 'monthly',
      planMonthlyPrice: activePlan?.monthlyPrice,
      monthlyPriceInput: monthlyPrice,
      billingDayInput: billingDay,
      annualBillingDateInput: annualBillingDate,
      active: initialSubscription?.active ?? true,
      renewalAlert,
      alertDays,
    });
    if (!result.ok) {
      setError(result.error);
      setErrorField(result.field);
      if (result.field === 'monthlyPrice') {
        priceInputRef.current?.focus();
      } else if (result.field === 'billingDay') {
        dayInputRef.current?.focus();
      }
      return;
    }

    setError('');
    setErrorField(null);
    savingRef.current = true;
    setSaving(true);
    try {
      await onSave(result.subscription);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar a assinatura.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <AnimatedModalShell
      dialogLabel={initialSubscription ? 'Editar assinatura' : 'Adicionar streaming'}
      visible={visible}
      onClose={() => { if (!savingRef.current) onClose(); }}
      backdropDismissible={!saving}
      enableSheetDrag={!saving}
      variant="sheet"
      expandableSheet
      keyboardAvoiding
      backdropAccessibilityLabel="Fechar formulário">
      <ModalSheetScrollView
        style={styles.formScroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        bounces={false}>
        <View style={styles.header}>
          <AppText headingLevel={2} tipo="subtitulo" peso="forte" style={styles.title}>
            {initialSubscription ? 'Editar assinatura' : 'Adicionar streaming'}
          </AppText>
        </View>

        <AppText tipo="legenda" peso="forte" style={styles.label}>SERVIÇO DE STREAMING</AppText>
        {initialSubscription ? (
          <View style={[styles.providerChip, styles.fixedProvider]}>
            <ServiceLogo name={provider} size={SERVICE_LOGO_SIZES.control} />
            <AppText tipo="legenda" peso="forte" style={styles.providerName}>{provider}</AppText>
          </View>
        ) : (
          <ScrollView
            ref={providersScrollRef}
            horizontal
            accessibilityRole="radiogroup"
            accessibilityLabel="Serviço de streaming"
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.providers}
            onLayout={(event) => {
              providersViewportWidthRef.current = event.nativeEvent.layout.width;
              if (!hasInitialScrolledRef.current && providerLayoutsRef.current[provider]) {
                hasInitialScrolledRef.current = true;
                scrollToProvider(provider, false);
              }
            }}>
            {SUBSCRIPTION_PROVIDERS.map((item: SubscriptionProvider) => {
              const selected = provider === item.name;
              return (
                <Pressable
                  key={item.name}
                  {...selectionKeyboardProps(selected)}
                  onLayout={(event) => {
                    const { x, width } = event.nativeEvent.layout;
                    providerLayoutsRef.current[item.name] = { x, width };
                    if (selected && !hasInitialScrolledRef.current && providersViewportWidthRef.current > 0) {
                      hasInitialScrolledRef.current = true;
                      scrollToProvider(item.name, false);
                    }
                  }}
                  onPress={() => handleSelectProvider(item.name)}
                  style={({ pressed }) => [
                    styles.providerChip,
                    selected && styles.providerChipSelected,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="radio"
                  accessibilityLabel={item.name}
                  aria-checked={selected}>
                  <ServiceLogo name={item.name} size={SERVICE_LOGO_SIZES.control} />
                  <AppText tipo="legenda" peso="forte" style={[styles.providerName, selected && styles.providerNameSelected]}>
                    {item.name}
                  </AppText>
                  {selected && <MaterialIcons name="check-circle" size={15} color={colors.chipSelectedIcon} />}
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        <AppText tipo="legenda" peso="forte" style={styles.label}>PLANO DA ASSINATURA</AppText>
        <View style={styles.planSelectWrap}>
          <Pressable
            ref={planTriggerRef}
            onPress={() => {
              triggerSelectionHaptic();
              setPlanMenuOpen((prev) => !prev);
            }}
            accessibilityRole="button"
            accessibilityState={{ expanded: planMenuOpen }}
            accessibilityLabel={
              priceMode === 'plan' && selectedPlan
                ? `Plano selecionado: ${selectedPlan.name}, ${formatCurrency(selectedPlan.monthlyPrice)} por mês. Toque para alterar.`
                : 'Plano selecionado: Outro valor personalizado. Toque para alterar.'
            }
            style={({ pressed }) => [
              styles.planSelectTrigger,
              planMenuOpen && styles.planSelectTriggerOpen,
              errorField === 'planId' && styles.planOptionError,
              pressed && styles.pressed,
            ]}>
            <View style={styles.planInfo}>
              {priceMode === 'plan' && selectedPlan ? (
                <>
                  <View style={styles.planTitleRow}>
                    <AppText tipo="legenda" peso="forte" style={styles.planName}>
                      {selectedPlan.name}
                    </AppText>
                    {selectedPlan.isDefault && (
                      <View style={styles.defaultBadge}>
                        <AppText tipo="legenda" peso="forte" style={styles.defaultBadgeText}>
                          Padrão
                        </AppText>
                      </View>
                    )}
                  </View>
                  <AppText tipo="legenda" style={styles.planMeta}>
                    Atualiza automaticamente se o preço mudar
                  </AppText>
                </>
              ) : (
                <>
                  <AppText tipo="legenda" peso="forte" style={styles.planName}>
                    Outro valor (combo, operadora ou divisão)
                  </AppText>
                  <AppText tipo="legenda" style={styles.planMeta}>
                    Você informa quanto paga por mês
                  </AppText>
                </>
              )}
            </View>
            {priceMode === 'plan' && selectedPlan ? (
              <View style={styles.planPriceCol}>
                <AppText peso="forte" tabular style={styles.planPrice}>
                  {formatCurrency(selectedPlan.monthlyPrice)}
                </AppText>
                <AppText tipo="legenda" style={styles.planCycle}>/mês</AppText>
              </View>
            ) : null}
            <MaterialIcons
              name={planMenuOpen ? 'keyboard-arrow-up' : 'keyboard-arrow-down'}
              size={22}
              color={colors.textSecondary}
            />
          </Pressable>
        </View>

        <View style={styles.fieldsRow}>
          {priceMode === 'custom' ? (
            <View style={styles.priceField}>
              <AppText nativeID={priceLabelId} tipo="legenda" peso="forte" style={styles.label}>
                VALOR MENSAL
              </AppText>
              <View
                style={[
                  styles.inputWrap,
                  focusedField === 'price' && styles.inputWrapFocused,
                  errorField === 'monthlyPrice' && styles.inputWrapError,
                ]}>
                <AppText tipo="legenda" peso="forte" style={styles.currency} accessible={false}>
                  R$
                </AppText>
                <TextInput
                  ref={priceInputRef}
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
                  accessibilityLabel={Platform.OS === 'web' ? undefined : 'Valor mensal em reais'}
                  aria-labelledby={Platform.OS === 'web' ? priceLabelId : undefined}
                  accessibilityHint="Exemplo: 39,90"
                  aria-invalid={errorField === 'monthlyPrice'}
                  {...(errorField === 'monthlyPrice' ? ({ 'aria-describedby': errorId } as object) : undefined)}
                  style={styles.input}
                  selectionColor={colors.accentLink}
                />
              </View>
            </View>
          ) : (
            <View style={styles.priceField}>
              <AppText tipo="legenda" peso="forte" style={styles.label}>
                VALOR AUTOMÁTICO
              </AppText>
              <View style={styles.autoPriceBox}>
                <MaterialIcons name="autorenew" size={17} color={colors.accentLink} />
                <AppText peso="forte" tabular style={styles.autoPriceValue}>
                  {selectedPlan ? `${formatCurrency(selectedPlan.monthlyPrice)}/mês` : '—'}
                </AppText>
              </View>
            </View>
          )}

          <View style={styles.dayField}>
            <AppText nativeID={dayLabelId} tipo="legenda" peso="forte" style={styles.label}>
              {isAnnualPlan ? 'DATA DA RENOVAÇÃO' : 'DIA DA COBRANÇA'}
            </AppText>
            <View
              style={[
                styles.inputWrap,
                focusedField === 'day' && styles.inputWrapFocused,
                errorField === 'billingDay' && styles.inputWrapError,
              ]}>
              <TextInput
                ref={dayInputRef}
                value={isAnnualPlan ? annualBillingDate : billingDay}
                onChangeText={(value) => {
                  if (isAnnualPlan) {
                    setAnnualBillingDate(formatAnnualBillingDateInput(value));
                  } else {
                    setBillingDay(sanitizeBillingDayInput(value));
                  }
                  setError('');
                  setErrorField(null);
                }}
                onFocus={() => setFocusedField('day')}
                onBlur={() => setFocusedField((prev) => (prev === 'day' ? null : prev))}
                keyboardType="number-pad"
                placeholder={isAnnualPlan ? '18/03' : '18'}
                placeholderTextColor={colors.textMuted}
                accessibilityLabel={
                  Platform.OS === 'web'
                    ? undefined
                    : isAnnualPlan
                      ? 'Data da renovação anual'
                      : 'Dia da cobrança'
                }
                aria-labelledby={Platform.OS === 'web' ? dayLabelId : undefined}
                accessibilityHint={
                  isAnnualPlan
                    ? 'Dia e mês da renovação, no formato DD/MM'
                    : 'Dia de cada mês, entre 1 e 31'
                }
                aria-invalid={errorField === 'billingDay'}
                {...({
                  'aria-describedby':
                    [daySuffixId, errorField === 'billingDay' ? errorId : null]
                      .filter(Boolean)
                      .join(' ') || undefined,
                } as object)}
                style={styles.input}
                selectionColor={colors.accentLink}
                maxLength={isAnnualPlan ? 5 : 2}
              />
              <AppText nativeID={daySuffixId} tipo="legenda" style={styles.daySuffix}>
                {isAnnualPlan ? 'todo ano' : 'de cada mês'}
              </AppText>
            </View>
          </View>
        </View>

        <View style={styles.alertCard}>
          <View style={styles.alertHeader}>
            <View style={styles.alertIcon}>
              <MaterialIcons name="event-note" size={19} color={colors.accentLink} />
            </View>
            <View style={styles.alertCopy}>
              <AppText tipo="legenda" peso="forte" style={styles.alertTitle}>Lembrete de renovação</AppText>
              <AppText tipo="legenda" style={styles.helper}>
                {supported
                  ? permission === 'granted'
                    ? isAnnualPlan
                      ? 'Receba uma notificação às 9h, antes da renovação anual de uma assinatura ativa.'
                      : 'Receba uma notificação às 9h, antes da cobrança de uma assinatura ativa.'
                    : 'Para receber o aviso às 9h, salve esta preferência e permita as notificações no painel Assinaturas.'
                  : 'Salve a preferência para receber o lembrete no app instalado para Android ou iOS.'}
              </AppText>
            </View>
            <SwitchToggle
              value={renewalAlert}
              onToggle={() => setRenewalAlert((prev) => !prev)}
              accessibilityLabel="Ativar lembrete de renovação"
              style={styles.switchToggle}
            />
          </View>
          {renewalAlert && (
            <View accessibilityRole="radiogroup" accessibilityLabel="Antecedência do lembrete de renovação" style={styles.reminderOptions}>
              {RENEWAL_ALERT_DAY_OPTIONS.map((days) => (
                <Pressable
                  key={days}
                  {...selectionKeyboardProps(alertDays === days)}
                  accessibilityRole="radio"
                  aria-checked={alertDays === days}
                  onPress={() => {
                    triggerSelectionHaptic();
                    setAlertDays(days);
                  }}
                  style={({ pressed }) => [
                    styles.reminderChip,
                    alertDays === days && styles.reminderSelected,
                    pressed && styles.pressed,
                  ]}>
                  <AppText tipo="legenda" peso="forte" style={alertDays === days ? styles.reminderSelectedText : styles.reminderText}>
                    {days} {days === 1 ? 'dia' : 'dias'}
                  </AppText>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {error ? (
          <AppText
            nativeID={errorId}
            tipo="legenda"
            peso="medio"
            accessibilityRole="alert"
            accessibilityLiveRegion="assertive"
            style={styles.error}>
            {error}
          </AppText>
        ) : null}
        <Pressable
          style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]}
          onPress={() => { void save(); }}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel={saveLabel}>
          <AppText peso="forte" style={styles.saveText}>
            {saveLabel}
          </AppText>
          <MaterialIcons name="check" size={19} color={colors.textOnAccent} />
        </Pressable>
      </ModalSheetScrollView>
      <FloatingDropdown
        open={visible && planMenuOpen}
        triggerRef={planTriggerRef}
        onClose={closePlanMenu}
        dialogLabel="Selecionar plano da assinatura"
        closeLabel="Fechar lista de planos da assinatura"
        estimatedHeight={18 + (providerPlans.length + 1) * 66}>
        <View accessibilityRole="radiogroup" accessibilityLabel="Plano da assinatura" style={styles.planDropdown}>
          {providerPlans.map((plan) => {
            const selected = priceMode === 'plan' && selectedPlan?.id === plan.id;
            return (
              <Pressable
                key={plan.id}
                {...selectionKeyboardProps(selected)}
                accessibilityRole="radio"
                aria-checked={selected}
                accessibilityLabel={`${plan.name}, ${formatCurrency(plan.monthlyPrice)} por mês`}
                onPress={() => handleSelectPlan(plan)}
                style={({ pressed }) => [
                  styles.planOption,
                  selected && styles.planOptionSelected,
                  errorField === 'planId' && styles.planOptionError,
                  pressed && styles.pressed,
                ]}>
                <View style={styles.planInfo}>
                  <View style={styles.planTitleRow}>
                    <AppText tipo="legenda" peso="forte" style={[styles.planName, selected && styles.planNameSelected]}>
                      {plan.name}
                    </AppText>
                    {plan.isDefault && (
                      <View style={[styles.defaultBadge, selected && styles.defaultBadgeSelected]}>
                        <AppText tipo="legenda" peso="forte" style={[styles.defaultBadgeText, selected && styles.defaultBadgeTextSelected]}>
                          Padrão
                        </AppText>
                      </View>
                    )}
                  </View>
                  <AppText tipo="legenda" style={[styles.planMeta, selected && styles.planMetaSelected]}>
                    Atualiza automaticamente se o preço mudar
                  </AppText>
                </View>
                <View style={styles.planPriceCol}>
                  <AppText peso="forte" tabular style={[styles.planPrice, selected && styles.planPriceSelected]}>
                    {formatCurrency(plan.monthlyPrice)}
                  </AppText>
                  <AppText tipo="legenda" style={[styles.planCycle, selected && styles.planCycleSelected]}>/mês</AppText>
                </View>
                <MaterialIcons
                  name={selected ? 'radio-button-checked' : 'radio-button-unchecked'}
                  size={19}
                  color={selected ? colors.chipSelectedIcon : colors.textMuted}
                />
              </Pressable>
            );
          })}

          <Pressable
            {...selectionKeyboardProps(priceMode === 'custom' || !selectedPlan)}
            accessibilityRole="radio"
            aria-checked={priceMode === 'custom'}
            accessibilityLabel="Valor personalizado, ideal para combos ou descontos"
            onPress={handleSelectCustomMode}
            style={({ pressed }) => [
              styles.planOption,
              priceMode === 'custom' && styles.planOptionSelected,
              pressed && styles.pressed,
            ]}>
            <View style={styles.planInfo}>
              <AppText tipo="legenda" peso="forte" style={[styles.planName, priceMode === 'custom' && styles.planNameSelected]}>
                Outro valor (combo, operadora ou divisão)
              </AppText>
              <AppText tipo="legenda" style={[styles.planMeta, priceMode === 'custom' && styles.planMetaSelected]}>
                Você informa quanto paga por mês
              </AppText>
            </View>
            <MaterialIcons
              name={priceMode === 'custom' ? 'radio-button-checked' : 'radio-button-unchecked'}
              size={19}
              color={priceMode === 'custom' ? colors.chipSelectedIcon : colors.textMuted}
            />
          </Pressable>
        </View>
      </FloatingDropdown>
    </AnimatedModalShell>
  );
}

const createStyles = (theme: Theme) => ({
  formScroll: { flexShrink: 1 },
  pressed: { opacity: 0.86, transform: [{ scale: 0.985 }] },
  header: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, marginBottom: theme.spacing.s20 },
  title: { color: theme.colors.textPrimary, fontSize: theme.fontSizes.title, lineHeight: theme.lineHeights.title, letterSpacing: -0.35 },
  label: { color: theme.colors.textSecondary, letterSpacing: 0.8, marginBottom: theme.spacing.base },
  providers: { gap: theme.spacing.md, paddingBottom: theme.spacing.s18 },
  fixedProvider: { alignSelf: 'flex-start' as const, marginBottom: theme.spacing.s18 },
  providerChip: { minHeight: theme.touchTarget.min, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 7, borderWidth: 1, borderColor: theme.colors.borderSubtle, borderRadius: theme.radius.lg, backgroundColor: theme.colors.bgSurface, paddingHorizontal: 11, paddingVertical: 9 },
  providerChipSelected: { borderColor: theme.colors.chipSelectedBorder, backgroundColor: theme.colors.chipSelectedBg },
  providerName: { color: theme.colors.textPrimary, fontSize: 12.5 },
  providerNameSelected: { color: theme.colors.chipSelectedText },
  planSelectWrap: { marginBottom: theme.spacing.s18 },
  planSelectTrigger: {
    minHeight: theme.touchTarget.button,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.bgSurfaceAlt,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  planSelectTriggerOpen: {
    borderColor: theme.colors.borderFocused,
    backgroundColor: theme.colors.bgSurface,
  },
  planDropdown: { gap: 6, padding: 8 },
  planOption: {
    minHeight: theme.touchTarget.min,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.bgSurfaceAlt,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  planOptionSelected: {
    borderColor: theme.colors.chipSelectedBorder,
    backgroundColor: theme.colors.chipSelectedBg,
  },
  planOptionError: {
    borderColor: theme.colors.dangerText,
  },
  planInfo: { flex: 1, minWidth: 0, gap: 2 },
  planTitleRow: { flexDirection: 'row' as const, alignItems: 'center' as const, flexWrap: 'wrap' as const, gap: 6 },
  planName: { color: theme.colors.textPrimary, fontSize: 13.5 },
  planNameSelected: { color: theme.colors.chipSelectedText },
  defaultBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: theme.colors.bgSurface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  defaultBadgeSelected: {
    backgroundColor: theme.colors.savedActiveBg,
    borderColor: theme.colors.savedActiveBorder,
  },
  defaultBadgeText: { color: theme.colors.textSecondary, fontSize: 10.5 },
  defaultBadgeTextSelected: { color: theme.colors.savedActiveText },
  planMeta: { color: theme.colors.textSecondary, fontSize: 11.5, lineHeight: 15 },
  planMetaSelected: { color: withAlpha(theme.colors.chipSelectedText, 0.82) },
  planPriceCol: { alignItems: 'flex-end' as const },
  planPrice: { color: theme.colors.textPrimary, fontSize: 14 },
  planPriceSelected: { color: theme.colors.chipSelectedText },
  planCycle: { color: theme.colors.textSecondary, fontSize: 11 },
  planCycleSelected: { color: withAlpha(theme.colors.chipSelectedText, 0.82) },
  fieldsRow: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: theme.spacing.lg, marginBottom: theme.spacing.s18 },
  priceField: { flex: 1.15, minWidth: 140 },
  dayField: { flex: 0.85, minWidth: 140 },
  autoPriceBox: {
    minHeight: theme.touchTarget.button,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.bgSurfaceAlt,
    paddingHorizontal: theme.spacing.lg,
  },
  autoPriceValue: { color: theme.colors.textPrimary, fontSize: 15.5 },
  inputWrap: { minHeight: theme.touchTarget.button, flexDirection: 'row' as const, alignItems: 'center' as const, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.colors.borderSubtle, backgroundColor: theme.colors.bgSurfaceAlt, paddingHorizontal: theme.spacing.lg },
  inputWrapFocused: { borderColor: theme.colors.borderFocused, backgroundColor: theme.colors.bgSurface },
  inputWrapError: { borderColor: theme.colors.dangerText, backgroundColor: theme.colors.dangerIconBg },
  currency: { color: theme.colors.accentLink, marginRight: 7 },
  input: { flex: 1, color: theme.colors.textPrimary, fontFamily: theme.fonts.medium, fontSize: 16, lineHeight: 22, fontVariant: ['tabular-nums' as const], paddingVertical: 9 },
  daySuffix: { color: theme.colors.textMuted, fontSize: theme.fontSizes.caption },
  alertCard: { borderRadius: theme.radius.xl, borderWidth: 1, borderColor: theme.colors.borderSubtle, backgroundColor: theme.colors.bgSurfaceAlt, padding: 13, marginBottom: 17 },
  alertHeader: { flexDirection: 'row' as const, alignItems: 'center' as const },
  alertIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: theme.colors.savedActiveBg, alignItems: 'center' as const, justifyContent: 'center' as const, marginRight: theme.spacing.lg },
  alertCopy: { flex: 1 },
  alertTitle: { color: theme.colors.textPrimary, fontSize: theme.fontSizes.bodySm },
  helper: { color: theme.colors.textSecondary, fontSize: theme.fontSizes.caption, lineHeight: 16, marginTop: 2 },
  switchToggle: { marginLeft: theme.spacing.md },
  reminderOptions: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 7, marginTop: theme.spacing.lg, paddingLeft: 46 },
  reminderChip: { minHeight: theme.touchTarget.min, borderRadius: 11, borderWidth: 1, borderColor: theme.colors.borderSubtle, backgroundColor: theme.colors.bgSurface, paddingHorizontal: theme.spacing.lg, paddingVertical: 8, justifyContent: 'center' as const },
  reminderSelected: { borderColor: theme.colors.savedActiveBorder, backgroundColor: theme.colors.savedActiveBg },
  reminderText: { color: theme.colors.textSecondary, fontSize: theme.fontSizes.caption },
  reminderSelectedText: { color: theme.colors.savedActiveText, fontSize: theme.fontSizes.caption },
  error: { color: theme.colors.dangerText, marginBottom: 9 },
  saveButton: { minHeight: theme.touchTarget.cta, flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: theme.spacing.md, borderRadius: theme.radius.lg, backgroundColor: theme.colors.accentPrimary },
  saveText: { color: theme.colors.textOnAccent },
});
