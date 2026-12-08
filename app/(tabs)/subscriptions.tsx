import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useCallback, useMemo, useRef, useState } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AnimatedModalShell } from '@/components/organisms/AnimatedModalShell';
import { AppIcon } from '@/components/atoms/AppIcon';
import { AppText } from '@/components/atoms/AppText';
import { FadeInBlock } from '@/components/atoms/FadeInBlock';
import { SERVICE_LOGO_SIZES, ServiceLogo } from '@/components/atoms/ServiceLogo';
import { SwitchToggle } from '@/components/atoms/SwitchToggle';
import { ConfirmDialog } from '@/components/organisms/ConfirmDialog';
import { EmptyStateCard } from '@/components/organisms/EmptyStateCard';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { SubscriptionEditorModal } from '@/components/organisms/SubscriptionEditorModal';
import type { Subscription } from '@/types/subscription';
import { darkColors, Theme, withAlpha } from '@/constants/theme';
import { useRenewalReminders } from '@/contexts/RenewalRemindersContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useSubscriptions } from '@/hooks/useSubscriptions';
import { useTabBarClearance } from '@/hooks/useTabBarClearance';
import { useTabRepress } from '@/hooks/useTabRepress';
import { formatCurrency } from '@/utils/format';

export default function SubscriptionsScreen() {
  const { colors } = useTheme();
  const reminders = useRenewalReminders();
  const styles = useThemedStyles(createStyles);
  const paddingBottom = useTabBarClearance();
  const {
    subscriptions, source, isLoading, isFetching, errorMessage, changeNotice, refreshSubscriptions,
    saveSubscription, toggleSubscription, removeSubscription,
  } = useSubscriptions();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSubscription, setEditingSubscription] = useState<Subscription | undefined>();
  const [actionSubscription, setActionSubscription] = useState<Subscription | null>(null);
  const [deletingSubscription, setDeletingSubscription] = useState<Subscription | null>(null);
  const [showAnnualCost, setShowAnnualCost] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const isScrolled = event.nativeEvent.contentOffset.y > 6;
    setScrolled((prev) => (prev === isScrolled ? prev : isScrolled));
  }, []);

  useTabRepress(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    void refreshSubscriptions();
  });

  const activeSubscriptions = useMemo(() => subscriptions.filter((subscription) => subscription.active), [subscriptions]);
  const sortedSubscriptions = [...activeSubscriptions, ...subscriptions.filter((subscription) => !subscription.active)];
  const monthlyTotal = useMemo(
    () =>
      activeSubscriptions.reduce(
        (total, subscription) =>
          total + (Number.isFinite(subscription.monthlyPrice) && subscription.monthlyPrice > 0 ? subscription.monthlyPrice : 0),
        0,
      ),
    [activeSubscriptions],
  );
  const averagePerService = activeSubscriptions.length > 0 ? monthlyTotal / activeSubscriptions.length : 0;

  if (!source) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScreenHeader title="Assinaturas" />
        <View style={styles.container} accessibilityLiveRegion="polite">
          {isLoading ? (
            <EmptyStateCard
              icon="autorenew"
              spinIcon
              title="Carregando assinaturas…"
              description="Buscando os serviços do seu painel."
            />
          ) : (
            <EmptyStateCard
              icon="error-outline"
              title="Não foi possível carregar suas assinaturas"
              description="Verifique sua conexão e tente novamente."
              actionLabel="Tentar novamente"
              onAction={() => { void refreshSubscriptions(); }}
            />
          )}
        </View>
      </SafeAreaView>
    );
  }

  const addSubscription = () => {
    setEditingSubscription(undefined);
    setEditorOpen(true);
  };

  const editSubscription = (subscription: Subscription) => {
    setEditingSubscription(subscription);
    setEditorOpen(true);
  };

  const handleSaveSubscription = async (subscription: Subscription) => {
    await saveSubscription(subscription);
    setEditorOpen(false);
  };

  const requestedReminders = activeSubscriptions.filter(({ renewalAlert }) => renewalAlert);
  const hasUnscheduledReminders = requestedReminders.some(({ id }) => !reminders.scheduledIds.includes(id));
  let reminderNotice: string | null = null;
  let reminderAction: { label: string; run: () => void } | undefined;
  if (reminders.error) {
    reminderNotice = reminders.error;
    reminderAction = { label: 'Tentar agendar novamente', run: reminders.refresh };
  } else if (!reminders.supported) {
    if (requestedReminders.length > 0) {
      reminderNotice = 'Os lembretes de renovação estão disponíveis no app instalado para Android ou iOS.';
    }
  } else if (requestedReminders.length > 0) {
    switch (reminders.permission) {
      case 'granted':
        reminderNotice = reminders.checking ? 'Atualizando os lembretes de renovação…'
          : hasUnscheduledReminders ? 'Alguns lembretes aguardam espaço no limite de notificações do aparelho.'
            : 'Lembretes de renovação ativos neste aparelho.';
        break;
      case 'request':
      case 'denied':
        reminderNotice = reminders.permission === 'denied'
          ? 'Permissão não concedida. Permita as notificações para receber os lembretes deste aparelho.'
          : 'Permita as notificações para ativar seus lembretes neste aparelho.';
        reminderAction = { label: 'Permitir notificações', run: reminders.requestPermission };
        break;
      case 'settings':
        reminderNotice = 'As notificações de renovação estão bloqueadas. Ative-as nos Ajustes do aparelho.';
        reminderAction = { label: 'Abrir Ajustes', run: reminders.openSettings };
        break;
      default:
        reminderNotice = 'Verificando lembretes de renovação…';
    }
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScreenHeader
        title="Assinaturas"
        scrolled={scrolled}
        rightSlot={
          subscriptions.length > 0 ? (
            <Pressable
              style={({ pressed }) => [styles.headerActionBtn, pressed && styles.pressed]}
              onPress={addSubscription}
              accessibilityRole="button"
              accessibilityLabel="Adicionar streaming">
              <MaterialIcons name="add" size={18} color={colors.textOnAccent} />
              <AppText tipo="legenda" peso="forte" style={styles.headerActionText}>Adicionar</AppText>
            </Pressable>
          ) : undefined
        }
      />
      <ScrollView
        ref={scrollRef}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[styles.container, { paddingBottom }]}
        showsVerticalScrollIndicator={false}>

        {(errorMessage || isFetching || source === 'local') && (
          <View style={styles.loadNotice} accessibilityLiveRegion="polite">
            <AppText tipo="legenda" style={styles.loadNoticeText}>
              {errorMessage
                ? 'Mostrando os dados salvos. A atualização falhou.'
                : isFetching
                  ? 'Atualizando assinaturas…'
                  : 'Mostrando os dados salvos no app.'}
            </AppText>
            {errorMessage && (
              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [styles.reminderAction, pressed && styles.pressed]}
                onPress={() => { void refreshSubscriptions(); }}>
                <AppText tipo="legenda" peso="forte" style={styles.noticeLinkText}>Tentar novamente</AppText>
              </Pressable>
            )}
          </View>
        )}

        {changeNotice && (
          <View style={styles.loadNotice} accessibilityLiveRegion="polite">
            <AppText tipo="legenda" style={styles.loadNoticeText}>{changeNotice}</AppText>
          </View>
        )}

        {reminderNotice && (
          <View style={styles.loadNotice} accessibilityLiveRegion="polite">
            <AppText tipo="legenda" style={styles.loadNoticeText}>{reminderNotice}</AppText>
            {reminderAction && (
              <Pressable
                accessibilityRole="button"
                onPress={reminderAction.run}
                style={({ pressed }) => [styles.reminderAction, pressed && styles.pressed]}>
                <AppText tipo="legenda" peso="forte" style={styles.noticeLinkText}>{reminderAction.label}</AppText>
              </Pressable>
            )}
          </View>
        )}

        {subscriptions.length === 0 ? (
          <FadeInBlock delay={70}>
            <EmptyStateCard
              icon="subscriptions"
              iconColor={colors.accentLink}
              title="Nenhuma assinatura cadastrada"
              description="Adicione os streamings que você assina para acompanhar gastos e liberar o catálogo na Roleta."
              actionLabel="Adicionar streaming"
              actionIcon="add"
              onAction={addSubscription}
            />
          </FadeInBlock>
        ) : (
          <>
            <FadeInBlock delay={35}>
              <View style={styles.totalCard}>
                <View style={styles.totalGlow} />
                <View style={styles.totalTopline}>
                  <View style={styles.totalIcon}><AppIcon name="account-balance-wallet" size={20} color={colors.accentPrimary} /></View>
                  <AppText tipo="legenda" peso="forte" style={styles.totalLabel}>GASTO MENSAL ATIVO</AppText>
                  <View style={styles.activeBadge}>
                    <View style={styles.activeDot} />
                    <AppText tipo="legenda" peso="forte" tabular style={styles.activeText}>
                      {activeSubscriptions.length} {activeSubscriptions.length === 1 ? 'ativa' : 'ativas'}
                    </AppText>
                  </View>
                </View>
                <View style={styles.totalValueRow}>
                  <AppText tipo="subtitulo" peso="medio" style={styles.totalCurrency}>
                    R$
                  </AppText>
                  <AppText tipo="destaque" peso="extraforte" tabular style={styles.totalValue}>
                    {monthlyTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </AppText>
                </View>
                <View style={styles.totalFooter}>
                  {activeSubscriptions.length > 0 ? (
                    <>
                      <AppText tipo="legenda" style={styles.totalHint}>Projeções e média</AppText>
                      <Pressable
                        onPress={() => setShowAnnualCost((value) => !value)}
                        hitSlop={10}
                        style={({ pressed }) => [styles.costLink, pressed && styles.pressed]}
                        accessibilityRole="button"
                        accessibilityState={{ expanded: showAnnualCost }}>
                        <AppText tipo="legenda" peso="forte" style={styles.costLinkText}>
                          {showAnnualCost ? 'Ocultar projeções' : 'Ver projeções'}
                        </AppText>
                        <MaterialIcons name={showAnnualCost ? 'expand-less' : 'expand-more'} size={16} color={colors.accentPrimary} />
                      </Pressable>
                    </>
                  ) : (
                    <AppText tipo="legenda" style={styles.totalHint}>Nenhuma assinatura ativa no momento</AppText>
                  )}
                </View>
                {activeSubscriptions.length > 0 && showAnnualCost && (
                  <View style={styles.annualBreakdown}>
                    <View style={styles.breakdownRow}>
                      <AppText tipo="legenda" style={styles.annualText}>Média por serviço ativo</AppText>
                      <AppText tipo="legenda" peso="forte" tabular style={styles.annualValue}>{formatCurrency(averagePerService)}</AppText>
                    </View>
                    <View style={styles.breakdownRow}>
                      <AppText tipo="legenda" style={styles.annualText}>Em 6 meses</AppText>
                      <AppText tipo="legenda" peso="forte" tabular style={styles.annualValue}>{formatCurrency(monthlyTotal * 6)}</AppText>
                    </View>
                    <View style={styles.breakdownRow}>
                      <AppText tipo="legenda" style={styles.annualText}>Em 12 meses</AppText>
                      <AppText tipo="legenda" peso="forte" tabular style={styles.annualValue}>{formatCurrency(monthlyTotal * 12)}</AppText>
                    </View>
                  </View>
                )}
              </View>
            </FadeInBlock>

            <FadeInBlock delay={70}>
              <View style={styles.sectionHeader}>
                <AppText headingLevel={2} tipo="subtitulo" peso="forte" style={styles.sectionTitle}>Seus serviços</AppText>
                <AppText tipo="legenda" peso="medio" tabular numberOfLines={1} style={styles.countText}>
                  {subscriptions.length} {subscriptions.length === 1 ? 'serviço' : 'serviços'}
                </AppText>
              </View>
            </FadeInBlock>

            {sortedSubscriptions.map((subscription, index) => {
              const hasPrice = Number.isFinite(subscription.monthlyPrice) && subscription.monthlyPrice > 0;
              const hasBillingDay =
                Number.isInteger(subscription.billingDay) &&
                subscription.billingDay >= 1 &&
                subscription.billingDay <= 31;
              const planLabel = subscription.priceMode === 'custom'
                ? 'Valor personalizado'
                : subscription.priceMode === 'plan' && subscription.planName
                  ? `Plano ${subscription.planName}`
                  : null;
              return (
                <FadeInBlock key={subscription.id} delay={Math.min(index + 3, 8) * 30}>
                  <View style={[styles.subscriptionCard, !subscription.active && styles.subscriptionInactive]}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.cardTopRow,
                        !subscription.active && styles.cardTopRowInactive,
                        pressed && styles.pressed,
                      ]}
                      onPress={() => setActionSubscription(subscription)}
                      accessibilityRole="button"
                      accessibilityLabel={`Opções da assinatura ${subscription.provider}`}>
                      <ServiceLogo name={subscription.provider} size={SERVICE_LOGO_SIZES.card} />
                      <View style={styles.serviceInfo}>
                        <View style={styles.cardTextRow}>
                          <AppText peso="forte" style={[styles.cardTitle, styles.cardLeftText]} numberOfLines={1}>
                            {subscription.provider}
                          </AppText>
                          {hasPrice && (
                            <AppText peso="forte" tabular style={styles.cardTitle}>
                              {formatCurrency(subscription.monthlyPrice)}
                            </AppText>
                          )}
                        </View>
                        {(planLabel || hasPrice) && (
                          <View style={[styles.cardTextRow, styles.cardCaptionRow]}>
                            {planLabel && (
                              <AppText tipo="legenda" tabular style={[styles.cardCaption, styles.cardLeftText]} numberOfLines={1}>
                                {planLabel}
                              </AppText>
                            )}
                            {hasPrice && (
                              <AppText tipo="legenda" style={styles.cardCaption} numberOfLines={1}>por mês</AppText>
                            )}
                          </View>
                        )}
                      </View>
                      <MaterialIcons name="more-horiz" size={20} color={colors.textMuted} />
                    </Pressable>

                    <View style={styles.cardDivider} />

                    <View style={styles.cardBottomRow}>
                      <View style={styles.badgesRow}>
                        <View style={[styles.statusPill, subscription.active ? styles.statusPillActive : styles.statusPillPaused]}>
                          <View style={[styles.statusDot, subscription.active ? styles.statusDotActive : styles.statusDotPaused]} />
                          <AppText tipo="legenda" peso="forte" style={subscription.active ? styles.statusTextActive : styles.statusTextPaused}>
                            {subscription.active ? 'Ativa' : 'Pausada'}
                          </AppText>
                        </View>

                        {subscription.active && hasBillingDay && (
                          <View style={[styles.infoBadge, styles.billingBadge]}>
                            <MaterialIcons name="calendar-today" size={14} color={colors.badgeNeutralText} />
                            <AppText tipo="legenda" peso="forte" tabular style={[styles.infoBadgeText, styles.billingBadgeText]}>
                              Cobrança dia {subscription.billingDay}
                            </AppText>
                          </View>
                        )}

                        {subscription.active && subscription.renewalAlert && (
                          <View style={[styles.infoBadge, styles.reminderBadge]}>
                            <MaterialIcons name="notifications-none" size={14} color={colors.savedActiveText} />
                            <AppText tipo="legenda" peso="forte" tabular style={[styles.infoBadgeText, styles.reminderText]}>
                              {subscription.alertDays} {subscription.alertDays === 1 ? 'dia' : 'dias'} antes
                            </AppText>
                          </View>
                        )}
                      </View>

                      <SwitchToggle
                        value={subscription.active}
                        onToggle={() => toggleSubscription(subscription.id)}
                        accessibilityLabel={subscription.active ? 'Pausar assinatura' : 'Ativar assinatura'}
                        style={styles.switchHitArea}
                      />
                    </View>
                  </View>
                </FadeInBlock>
              );
            })}
          </>
        )}
      </ScrollView>

      <AnimatedModalShell
        dialogLabel={actionSubscription?.provider ?? 'Opções da assinatura'}
        visible={actionSubscription !== null}
        onClose={() => setActionSubscription(null)}
        variant="sheet"
        dragEntireSheet
        backdropAccessibilityLabel="Fechar opções da assinatura">
        {actionSubscription && (
          <View style={styles.actionSheetBody}>
            <View style={styles.actionSheetHeader}>
              <ServiceLogo name={actionSubscription.provider} size={SERVICE_LOGO_SIZES.card} />
              <View style={styles.actionSheetCopy}>
                <AppText tipo="subtitulo" peso="forte" style={styles.actionSheetTitle}>
                  {actionSubscription.provider}
                </AppText>
                <AppText tipo="legenda" tabular style={styles.actionSheetSubtitle}>
                  {[
                    actionSubscription.priceMode === 'plan' && actionSubscription.planName
                      ? `Plano ${actionSubscription.planName}`
                      : null,
                    Number.isFinite(actionSubscription.monthlyPrice) && actionSubscription.monthlyPrice > 0
                      ? `${formatCurrency(actionSubscription.monthlyPrice)}/mês`
                      : null,
                    Number.isInteger(actionSubscription.billingDay) && actionSubscription.billingDay >= 1 && actionSubscription.billingDay <= 31
                      ? `Cobrança dia ${actionSubscription.billingDay}`
                      : null,
                    actionSubscription.active ? 'Ativa' : 'Pausada',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </AppText>
              </View>
            </View>

            <View style={styles.actionSheetList}>
              <Pressable
                style={({ pressed }) => [styles.actionSheetItem, pressed && styles.pressed]}
                onPress={() => {
                  const target = actionSubscription;
                  setActionSubscription(null);
                  editSubscription(target);
                }}
                accessibilityRole="button">
                <View style={styles.actionSheetIconBox}>
                  <AppIcon name="edit" size={19} color={colors.textPrimary} />
                </View>
                <AppText peso="forte" style={styles.actionSheetItemText}>
                  Editar assinatura
                </AppText>
                <MaterialIcons name="chevron-right" size={20} color={colors.textMuted} />
              </Pressable>

              <Pressable
                style={({ pressed }) => [styles.actionSheetItem, styles.actionSheetItemDanger, pressed && styles.pressed]}
                onPress={() => {
                  const target = actionSubscription;
                  setActionSubscription(null);
                  setDeletingSubscription(target);
                }}
                accessibilityRole="button">
                <View style={[styles.actionSheetIconBox, styles.actionSheetIconBoxDanger]}>
                  <AppIcon name="delete-outline" size={19} color={colors.dangerText} />
                </View>
                <AppText peso="forte" style={styles.actionSheetItemDangerText}>
                  Excluir assinatura
                </AppText>
                <MaterialIcons name="chevron-right" size={20} color={colors.dangerText} />
              </Pressable>
            </View>
          </View>
        )}
      </AnimatedModalShell>

      <SubscriptionEditorModal
        visible={editorOpen}
        initialSubscription={editingSubscription}
        onClose={() => setEditorOpen(false)}
        onSave={handleSaveSubscription}
      />

      <ConfirmDialog
        visible={deletingSubscription !== null}
        icon="delete-outline"
        title={`Remover ${deletingSubscription?.provider ?? ''}?`}
        message="Os títulos exclusivos desse streaming deixarão de aparecer na Roleta e em Explorar."
        confirmLabel="Sim, remover"
        cancelAccessibilityLabel="Cancelar exclusão"
        onConfirm={() => {
          if (deletingSubscription) {
            removeSubscription(deletingSubscription.id);
            setDeletingSubscription(null);
          }
        }}
        onCancel={() => setDeletingSubscription(null)}
      />
    </SafeAreaView>
  );
}

const createStyles = (theme: Theme) => ({
  safeArea: { flex: 1, backgroundColor: theme.colors.bgPrimary },
  container: { width: '100%' as const, maxWidth: 640, alignSelf: 'center' as const, paddingHorizontal: 20, paddingTop: 10 },
  loadNotice: { marginBottom: 12, gap: 4 },
  loadNoticeText: { color: theme.colors.textSecondary },
  reminderAction: { minHeight: theme.touchTarget.min, justifyContent: 'center' as const, alignSelf: 'flex-start' as const },
  noticeLinkText: { color: theme.colors.accentLink, fontSize: 13 },
  pressed: { opacity: 0.86, transform: [{ scale: 0.985 }] },
  headerActionBtn: { minHeight: theme.touchTarget.min, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 5, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 13, backgroundColor: theme.colors.accentPrimary },
  headerActionText: { color: theme.colors.textOnAccent, fontSize: 13 },
  totalCard: { overflow: 'hidden' as const, borderRadius: 20, borderWidth: 1, borderColor: theme.colors.heroBorder, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 16, backgroundColor: theme.colors.heroBg, marginBottom: 26 },
  totalGlow: { position: 'absolute' as const, width: 190, height: 190, borderRadius: 95, top: -120, right: -40, backgroundColor: withAlpha(theme.colors.accentPrimary, 0.12) },
  totalTopline: { flexDirection: 'row' as const, alignItems: 'center' as const },
  totalIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: theme.colors.navyMuted, alignItems: 'center' as const, justifyContent: 'center' as const, marginRight: 10 },
  totalLabel: { color: theme.colors.accentPrimary, letterSpacing: 1, flex: 1 },
  activeBadge: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: withAlpha(darkColors.successText, 0.18) },
  activeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: darkColors.successText },
  activeText: { color: darkColors.successText, fontSize: 11 },
  totalValueRow: { flexDirection: 'row' as const, alignItems: 'baseline' as const, gap: 6, marginTop: 12, marginBottom: 12 },
  totalValue: { color: theme.colors.textOnNavy, fontSize: 32, lineHeight: 44, includeFontPadding: false },
  totalCurrency: { color: withAlpha(theme.colors.textOnNavy, 0.75), fontSize: 19, lineHeight: 26, includeFontPadding: false },
  totalFooter: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, borderTopWidth: 1, borderTopColor: theme.colors.cardBorderOverlay, paddingTop: 12 },
  totalHint: { color: theme.colors.textOnNavyMuted, fontSize: 12 },
  costLink: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4, paddingVertical: 2 },
  costLinkText: { color: theme.colors.accentPrimary, fontSize: 12 },
  annualBreakdown: { gap: 8, marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: theme.colors.cardOverlaySubtle },
  breakdownRow: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, alignItems: 'center' as const },
  annualText: { color: theme.colors.textOnNavyMuted, fontSize: 12 },
  annualValue: { color: theme.colors.textOnNavy, fontSize: 13 },
  sectionHeader: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, gap: 10, marginBottom: 13 },
  sectionTitle: { color: theme.colors.textPrimary, fontSize: 18, lineHeight: 23 },
  countText: { flexShrink: 0, color: theme.colors.textSecondary, fontSize: 13 },
  subscriptionCard: { borderRadius: 18, borderWidth: 1, borderColor: theme.colors.borderSubtle, backgroundColor: theme.colors.bgSurface, paddingHorizontal: 14, paddingTop: 16, paddingBottom: 7, marginBottom: 12 },
  subscriptionInactive: { backgroundColor: theme.colors.bgSurfaceAlt },
  cardTopRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, minHeight: 58, paddingVertical: 7 },
  cardTopRowInactive: { opacity: 0.78 },
  serviceInfo: { flex: 1, minWidth: 0, gap: 2 },
  cardTextRow: { flexDirection: 'row' as const, alignItems: 'baseline' as const, justifyContent: 'flex-end' as const, gap: 12 },
  cardCaptionRow: { alignItems: 'flex-start' as const },
  cardLeftText: { flex: 1, minWidth: 0 },
  cardTitle: { color: theme.colors.textPrimary, fontSize: 16, lineHeight: 21 },
  cardCaption: { color: theme.colors.textSecondary, fontSize: 12.5, lineHeight: 17, includeFontPadding: false },
  cardDivider: { height: 1, backgroundColor: theme.colors.borderSubtle, marginTop: 13, marginBottom: 3 },
  cardBottomRow: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, gap: 8, minHeight: 44 },
  badgesRow: { flexDirection: 'row' as const, alignItems: 'center' as const, flexWrap: 'wrap' as const, gap: 6, flex: 1, minWidth: 0, paddingVertical: 6 },
  statusPill: { flexDirection: 'row' as const, alignItems: 'center' as const, flexShrink: 0, gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
  statusPillActive: { backgroundColor: theme.colors.badgeSuccessBg, borderWidth: 1, borderColor: theme.colors.badgeSuccessBorder },
  statusPillPaused: { backgroundColor: theme.colors.badgeNeutralBg, borderWidth: 1, borderColor: theme.colors.badgeNeutralBorder },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusDotActive: { backgroundColor: theme.colors.badgeSuccessText },
  statusDotPaused: { backgroundColor: theme.colors.badgeNeutralDot },
  statusTextActive: { color: theme.colors.badgeSuccessText, fontSize: 12 },
  statusTextPaused: { color: theme.colors.badgeNeutralText, fontSize: 12 },
  infoBadge: { flexDirection: 'row' as const, alignItems: 'center' as const, flexShrink: 1, minWidth: 0, gap: 4, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  infoBadgeText: { fontSize: 12, flexShrink: 1 },
  reminderBadge: { backgroundColor: theme.colors.savedActiveBg },
  reminderText: { color: theme.colors.savedActiveText },
  billingBadge: { backgroundColor: theme.colors.badgeNeutralBg },
  billingBadgeText: { color: theme.colors.badgeNeutralText },
  switchHitArea: { minWidth: 44, minHeight: 44, alignItems: 'center' as const, justifyContent: 'center' as const, paddingLeft: 2 },
  actionSheetBody: { gap: 16 },
  actionSheetHeader: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12 },
  actionSheetCopy: { flex: 1 },
  actionSheetTitle: { color: theme.colors.textPrimary, fontSize: 20, lineHeight: 25 },
  actionSheetSubtitle: { color: theme.colors.textSecondary, fontSize: 13, lineHeight: 18, marginTop: 2 },
  actionSheetList: { gap: 10 },
  actionSheetItem: {
    minHeight: 54,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.bgSurfaceAlt,
  },
  actionSheetItemDanger: {
    borderColor: theme.colors.dangerBorder,
    backgroundColor: theme.colors.bgSurface,
  },
  actionSheetIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: theme.colors.bgSurface,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  actionSheetIconBoxDanger: {
    backgroundColor: theme.colors.dangerIconBg,
  },
  actionSheetItemText: { flex: 1, color: theme.colors.textPrimary, fontSize: 14.5 },
  actionSheetItemDangerText: { flex: 1, color: theme.colors.dangerText, fontSize: 14.5 },
});
