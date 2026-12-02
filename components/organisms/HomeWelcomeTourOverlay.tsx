import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCenterEntranceStyle } from '@/components/atoms/AnimatedModalShell';
import { AppIcon, type MaterialIconName } from '@/components/atoms/AppIcon';
import { AppText } from '@/components/atoms/AppText';
import { GoldConfettiBurst } from '@/components/atoms/ConfettiBurst';
import { ModalPortal } from '@/components/atoms/ModalPortal';
import { NextWatchLogo } from '@/components/atoms/NextWatchLogo';
import { SpinningIcon } from '@/components/atoms/SpinningIcon';
import { Theme, withAlpha } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { extractFirstName } from '@/utils/onboarding';
import {
  clampSpotlightRect,
  computeTooltipLayout,
  HOME_TOUR_STEPS,
  type HomeTourStage,
  type HomeTourStepDefinition,
  type SpotlightRect,
} from '@/utils/welcomeTour';

type HomeWelcomeTourOverlayProps = {
  visible: boolean;
  stage: HomeTourStage;
  activeStep: HomeTourStepDefinition | null;
  targetRect: SpotlightRect | null;
  overlayContainerRef: RefObject<View | null>;
  userName?: string | null;
  activeSubscriptionsCount: number;
  availableTitlesCount: number;
  isCatalogLoading: boolean;
  onStartTour: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSkipStep: () => void;
  onSkipAll: () => void;
  onFinishCompleted: () => void;
  onOpenAddStreaming: () => void;
  onOpenFirstDraw: () => void;
};

type WelcomePreviewItem = {
  icon: MaterialIconName;
  title: string;
  subtitle: string;
};

const WELCOME_PREVIEW_ITEMS: readonly WelcomePreviewItem[] = [
  {
    icon: 'explore',
    title: 'Conheça a tela inicial',
    subtitle: 'Veja seus atalhos, painel e curadoria diária',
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

const SPOTLIGHT_MOVE_MS = 240;
const CARD_FADE_MS = 180;

/**
 * Sobreposição interativa de boas-vindas e primeiros passos na Home,
 * com cartão inicial, máscara spotlight em 4 quadrantes, tooltip direcional e conclusão.
 */
export function HomeWelcomeTourOverlay({
  visible,
  stage,
  activeStep,
  targetRect,
  overlayContainerRef,
  userName,
  activeSubscriptionsCount,
  availableTitlesCount,
  isCatalogLoading,
  onStartTour,
  onNext,
  onPrev,
  onSkipStep,
  onSkipAll,
  onFinishCompleted,
  onOpenAddStreaming,
  onOpenFirstDraw,
}: HomeWelcomeTourOverlayProps) {
  const { colors, isDark } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  const [overlaySize, setOverlaySize] = useState({ width: windowWidth, height: windowHeight });
  const [tooltipHeight, setTooltipHeight] = useState(220);

  const hasMeasuredHoleRef = useRef(false);

  const backdropOpacity = useSharedValue(0);
  const holeX = useSharedValue(0);
  const holeY = useSharedValue(0);
  const holeW = useSharedValue(0);
  const holeH = useSharedValue(0);
  const holeR = useSharedValue(0);
  const haloOpacity = useSharedValue(0.6);
  const confettiProgress = useSharedValue(0);

  const centerCardEntrance = useCenterEntranceStyle(
    visible && (stage === 'welcome' || stage === 'completed'),
  );

  const viewportWidth = overlaySize.width > 0 ? overlaySize.width : windowWidth;
  const viewportHeight = overlaySize.height > 0 ? overlaySize.height : windowHeight;

  const clampedCutout =
    activeStep && targetRect
      ? clampSpotlightRect(targetRect, activeStep.padding, activeStep.borderRadius, {
          width: viewportWidth,
          height: viewportHeight,
        })
      : null;

  useEffect(() => {
    if (!visible) {
      cancelAnimation(backdropOpacity);
      backdropOpacity.set(0);
      return;
    }

    if (reducedMotion) {
      backdropOpacity.set(1);
      return;
    }

    backdropOpacity.set(0);
    backdropOpacity.set(
      withTiming(1, { duration: CARD_FADE_MS, easing: Easing.out(Easing.cubic) }),
    );
  }, [backdropOpacity, reducedMotion, visible]);

  useEffect(() => {
    if (!visible || !activeStep || !clampedCutout) {
      if (!visible || !activeStep) {
        hasMeasuredHoleRef.current = false;
      }
      return;
    }

    const shouldSnap = !hasMeasuredHoleRef.current || Boolean(reducedMotion);
    hasMeasuredHoleRef.current = true;

    cancelAnimation(holeX);
    cancelAnimation(holeY);
    cancelAnimation(holeW);
    cancelAnimation(holeH);
    cancelAnimation(holeR);

    if (shouldSnap) {
      holeX.set(clampedCutout.x);
      holeY.set(clampedCutout.y);
      holeW.set(clampedCutout.width);
      holeH.set(clampedCutout.height);
      holeR.set(clampedCutout.radius);
      return;
    }

    const timingConfig = { duration: SPOTLIGHT_MOVE_MS, easing: Easing.out(Easing.cubic) };
    holeX.set(withTiming(clampedCutout.x, timingConfig));
    holeY.set(withTiming(clampedCutout.y, timingConfig));
    holeW.set(withTiming(clampedCutout.width, timingConfig));
    holeH.set(withTiming(clampedCutout.height, timingConfig));
    holeR.set(withTiming(clampedCutout.radius, timingConfig));
  }, [
    activeStep,
    clampedCutout,
    holeH,
    holeR,
    holeW,
    holeX,
    holeY,
    reducedMotion,
    visible,
  ]);

  useEffect(() => {
    cancelAnimation(haloOpacity);
    if (!visible || !activeStep?.interactive || reducedMotion) {
      haloOpacity.set(0.55);
      return;
    }

    haloOpacity.set(0.35);
    haloOpacity.set(
      withRepeat(
        withSequence(
          withTiming(0.95, { duration: 900, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.35, { duration: 900, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        true,
      ),
    );
  }, [activeStep?.interactive, haloOpacity, reducedMotion, visible]);

  useEffect(() => {
    cancelAnimation(confettiProgress);
    if (!visible || stage !== 'completed' || reducedMotion) {
      confettiProgress.set(0);
      return;
    }

    confettiProgress.set(0);
    confettiProgress.set(withTiming(1, { duration: 1200, easing: Easing.out(Easing.cubic) }));
  }, [confettiProgress, reducedMotion, stage, visible]);

  const backdropFadeStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const topScrimStyle = useAnimatedStyle(() => ({
    top: 0,
    left: 0,
    right: 0,
    height: Math.max(0, Math.round(holeY.get())),
  }));

  const bottomScrimStyle = useAnimatedStyle(() => ({
    top: Math.max(0, Math.round(holeY.get()) + Math.round(holeH.get())),
    left: 0,
    right: 0,
    bottom: 0,
  }));

  const leftScrimStyle = useAnimatedStyle(() => ({
    top: Math.max(0, Math.round(holeY.get())),
    left: 0,
    width: Math.max(0, Math.round(holeX.get())),
    height: Math.max(0, Math.round(holeH.get())),
  }));

  const rightScrimStyle = useAnimatedStyle(() => ({
    top: Math.max(0, Math.round(holeY.get())),
    left: Math.max(0, Math.round(holeX.get()) + Math.round(holeW.get())),
    right: 0,
    height: Math.max(0, Math.round(holeH.get())),
  }));

  const spotlightRingStyle = useAnimatedStyle(() => ({
    left: Math.round(holeX.get()) - 2,
    top: Math.round(holeY.get()) - 2,
    width: Math.round(holeW.get()) + 4,
    height: Math.round(holeH.get()) + 4,
    borderRadius: Math.max(0, Math.round(holeR.get()) + 2),
  }));

  const spotlightHaloStyle = useAnimatedStyle(() => ({
    opacity: haloOpacity.get(),
    left: Math.round(holeX.get()) - 7,
    top: Math.round(holeY.get()) - 7,
    width: Math.round(holeW.get()) + 14,
    height: Math.round(holeH.get()) + 14,
    borderRadius: Math.max(0, Math.round(holeR.get()) + 7),
  }));

  const handleRootLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setOverlaySize((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height },
      );
    }
  }, []);

  const handleTooltipLayout = useCallback((event: LayoutChangeEvent) => {
    const measuredHeight = Math.round(event.nativeEvent.layout.height);
    if (measuredHeight > 0) {
      setTooltipHeight((prev) => (Math.abs(prev - measuredHeight) > 2 ? measuredHeight : prev));
    }
  }, []);

  const handleBackPress = useCallback(() => {
    if (stage === 'welcome') {
      onSkipAll();
      return;
    }
    if (stage === 'completed') {
      onFinishCompleted();
      return;
    }
    if (activeStep) {
      onPrev();
    }
  }, [activeStep, onFinishCompleted, onPrev, onSkipAll, stage]);

  if (!visible || stage === 'idle') {
    return null;
  }

  const firstName = extractFirstName(userName);
  const tooltipCardWidth = Math.max(260, Math.min(viewportWidth - 32, 392));
  const tooltipLayout = clampedCutout
    ? computeTooltipLayout({
        cutout: clampedCutout,
        viewport: { width: viewportWidth, height: viewportHeight },
        insets: { top: insets.top, bottom: insets.bottom },
        cardWidth: tooltipCardWidth,
        cardHeight: tooltipHeight,
        preferredPlacement: activeStep?.preferredPlacement ?? 'below',
      })
    : null;

  const handleCutoutPress = () => {
    if (!activeStep) return;
    if (activeStep.id === 'streaming') {
      if (activeSubscriptionsCount === 0) {
        onOpenAddStreaming();
      }
      return;
    }
    if (activeStep.id === 'first-draw') {
      if (activeSubscriptionsCount === 0) {
        onOpenAddStreaming();
      } else if (availableTitlesCount > 0) {
        onOpenFirstDraw();
      }
    }
  };

  const renderSpotlightDescription = (step: HomeTourStepDefinition): string => {
    if (step.id === 'first-draw') {
      if (activeSubscriptionsCount === 0) {
        return 'Ative pelo menos um serviço de streaming para liberar a Roleta de Curadoria, ou conclua o guia para explorar o app.';
      }
      if (!isCatalogLoading && availableTitlesCount === 0) {
        return 'Não encontramos títulos carregados para os streamings atuais no momento. Você pode adicionar outro serviço ou concluir o guia.';
      }
    }
    return step.description;
  };

  const renderStepActions = (step: HomeTourStepDefinition) => {
    if (step.id === 'streaming') {
      if (activeSubscriptionsCount > 0) {
        return (
          <View style={styles.interactiveActions}>
            <View style={styles.successPill}>
              <MaterialIcons name="check-circle" size={16} color={colors.badgeSuccessText} />
              <AppText tipo="legenda" peso="forte" style={styles.successPillText}>
                {activeSubscriptionsCount === 1
                  ? '1 streaming ativo'
                  : `${activeSubscriptionsCount} streamings ativos`}
              </AppText>
            </View>

            <View style={styles.footerRow}>
              <Pressable
                onPress={onPrev}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Voltar para o passo anterior"
                style={({ pressed }) => [styles.ghostBtn, pressed && styles.pressed]}>
                <MaterialIcons name="arrow-back" size={16} color={colors.textSecondary} />
                <AppText tipo="legenda" peso="forte" style={styles.ghostBtnText}>
                  Voltar
                </AppText>
              </Pressable>

              <Pressable
                onPress={onNext}
                accessibilityRole="button"
                accessibilityLabel="Próximo: sortear"
                style={({ pressed }) => [styles.accentBtn, pressed && styles.pressed]}>
                <AppText tipo="legenda" peso="forte" style={styles.accentBtnText}>
                  Próximo: sortear
                </AppText>
                <MaterialIcons name="arrow-forward" size={16} color={colors.textOnAccent} />
              </Pressable>
            </View>

            <Pressable
              onPress={onOpenAddStreaming}
              hitSlop={6}
              accessibilityRole="button"
              style={({ pressed }) => [styles.secondaryLinkBtn, pressed && styles.pressed]}>
              <AppText tipo="legenda" peso="forte" style={styles.secondaryLinkText}>
                Adicionar outro streaming
              </AppText>
            </Pressable>
          </View>
        );
      }

      return (
        <View style={styles.interactiveActions}>
          <View style={styles.footerRow}>
            <Pressable
              onPress={onPrev}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Voltar para o passo anterior"
              style={({ pressed }) => [styles.ghostBtn, pressed && styles.pressed]}>
              <MaterialIcons name="arrow-back" size={16} color={colors.textSecondary} />
              <AppText tipo="legenda" peso="forte" style={styles.ghostBtnText}>
                Voltar
              </AppText>
            </Pressable>

            <Pressable
              onPress={onOpenAddStreaming}
              accessibilityRole="button"
              accessibilityLabel="Adicionar streaming"
              style={({ pressed }) => [styles.accentBtn, pressed && styles.pressed]}>
              <MaterialIcons name="add-circle-outline" size={16} color={colors.textOnAccent} />
              <AppText tipo="legenda" peso="forte" style={styles.accentBtnText}>
                Adicionar streaming
              </AppText>
            </Pressable>
          </View>

          <Pressable
            onPress={onSkipStep}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Pular etapa de adicionar streaming"
            style={({ pressed }) => [styles.secondaryLinkBtn, pressed && styles.pressed]}>
            <AppText tipo="legenda" peso="forte" style={styles.secondaryLinkText}>
              Pular etapa
            </AppText>
          </Pressable>
        </View>
      );
    }

    if (step.id === 'first-draw') {
      const canSpinNow = activeSubscriptionsCount > 0 && availableTitlesCount > 0;
      const isLoadingCatalog =
        activeSubscriptionsCount > 0 && isCatalogLoading && availableTitlesCount === 0;

      return (
        <View style={styles.interactiveActions}>
          <View style={styles.footerRow}>
            <Pressable
              onPress={onPrev}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Voltar para o passo anterior"
              style={({ pressed }) => [styles.ghostBtn, pressed && styles.pressed]}>
              <MaterialIcons name="arrow-back" size={16} color={colors.textSecondary} />
              <AppText tipo="legenda" peso="forte" style={styles.ghostBtnText}>
                Voltar
              </AppText>
            </Pressable>

            {canSpinNow ? (
              <Pressable
                onPress={onOpenFirstDraw}
                accessibilityRole="button"
                accessibilityLabel="Fazer primeiro sorteio"
                style={({ pressed }) => [styles.accentBtn, pressed && styles.pressed]}>
                <MaterialIcons name="casino" size={16} color={colors.textOnAccent} />
                <AppText tipo="legenda" peso="forte" style={styles.accentBtnText}>
                  Fazer 1º sorteio
                </AppText>
              </Pressable>
            ) : isLoadingCatalog ? (
              <View style={styles.disabledActionBtn}>
                <SpinningIcon name="autorenew" size={15} color={colors.buttonDisabledText} />
                <AppText tipo="legenda" peso="forte" style={styles.disabledActionText}>
                  Carregando catálogo…
                </AppText>
              </View>
            ) : (
              <Pressable
                onPress={onOpenAddStreaming}
                accessibilityRole="button"
                accessibilityLabel={
                  activeSubscriptionsCount === 0
                    ? 'Adicionar streaming'
                    : 'Adicionar outro streaming'
                }
                style={({ pressed }) => [styles.accentBtn, pressed && styles.pressed]}>
                <MaterialIcons name="add-circle-outline" size={16} color={colors.textOnAccent} />
                <AppText tipo="legenda" peso="forte" style={styles.accentBtnText}>
                  {activeSubscriptionsCount === 0
                    ? 'Adicionar streaming'
                    : 'Adicionar outro streaming'}
                </AppText>
              </Pressable>
            )}
          </View>

          <Pressable
            onPress={onSkipAll}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={canSpinNow ? 'Concluir sem sortear' : 'Concluir guia'}
            style={({ pressed }) => [styles.secondaryLinkBtn, pressed && styles.pressed]}>
            <AppText tipo="legenda" peso="forte" style={styles.secondaryLinkText}>
              {canSpinNow ? 'Concluir sem sortear' : 'Concluir guia'}
            </AppText>
          </Pressable>
        </View>
      );
    }

    return (
      <View style={styles.footerRow}>
        <Pressable
          onPress={onPrev}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Voltar para o passo anterior"
          style={({ pressed }) => [styles.ghostBtn, pressed && styles.pressed]}>
          <MaterialIcons name="arrow-back" size={16} color={colors.textSecondary} />
          <AppText tipo="legenda" peso="forte" style={styles.ghostBtnText}>
            Voltar
          </AppText>
        </Pressable>

        <Pressable
          onPress={onNext}
          accessibilityRole="button"
          accessibilityLabel="Próximo passo"
          style={({ pressed }) => [styles.accentBtn, pressed && styles.pressed]}>
          <AppText tipo="legenda" peso="forte" style={styles.accentBtnText}>
            Próximo
          </AppText>
          <MaterialIcons name="arrow-forward" size={16} color={colors.textOnAccent} />
        </Pressable>
      </View>
    );
  };

  return (
    <ModalPortal dialogLabel="Tour do NextWatch" onBackPress={handleBackPress}>
      <View
        ref={overlayContainerRef}
        collapsable={false}
        onLayout={handleRootLayout}
        style={[styles.root, { pointerEvents: 'auto' }]}>
        {stage === 'welcome' && (
          <View style={styles.centerStage}>
            <Animated.View
              style={[styles.fullScrim, backdropFadeStyle, { pointerEvents: 'auto' }]}
            />
            <ScrollView
              contentContainerStyle={[
                styles.centerScrollContent,
                {
                  paddingTop: Math.max(20, insets.top + 12),
                  paddingBottom: Math.max(20, insets.bottom + 12),
                },
              ]}
              showsVerticalScrollIndicator={false}
              bounces={false}>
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
                  Preparamos um tour rápido pela tela inicial para você configurar seu primeiro
                  streaming e fazer o seu primeiro sorteio.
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
            </ScrollView>
          </View>
        )}

        {activeStep && !clampedCutout && (
          <Animated.View style={[styles.fullScrim, backdropFadeStyle, { pointerEvents: 'auto' }]} />
        )}

        {activeStep && clampedCutout && tooltipLayout && (
          <View style={styles.spotlightLayer}>
            <Animated.View
              style={[styles.scrimQuadrant, backdropFadeStyle, topScrimStyle, { pointerEvents: 'auto' }]}
            />
            <Animated.View
              style={[styles.scrimQuadrant, backdropFadeStyle, bottomScrimStyle, { pointerEvents: 'auto' }]}
            />
            <Animated.View
              style={[styles.scrimQuadrant, backdropFadeStyle, leftScrimStyle, { pointerEvents: 'auto' }]}
            />
            <Animated.View
              style={[styles.scrimQuadrant, backdropFadeStyle, rightScrimStyle, { pointerEvents: 'auto' }]}
            />

            {activeStep.interactive ? (
              <Animated.View
                style={[styles.spotlightHalo, spotlightHaloStyle, { pointerEvents: 'none' }]}
              />
            ) : null}

            <Animated.View
              style={[styles.spotlightRing, spotlightRingStyle, { pointerEvents: 'none' }]}
            />

            <Pressable
              onPress={handleCutoutPress}
              accessibilityRole="button"
              accessibilityLabel={
                activeStep.id === 'streaming' && activeSubscriptionsCount === 0
                  ? 'Abrir formulário para adicionar streaming'
                  : activeStep.id === 'first-draw' &&
                      activeSubscriptionsCount > 0 &&
                      availableTitlesCount > 0
                    ? 'Abrir roleta para primeiro sorteio'
                    : activeStep.title
              }
              style={[
                styles.cutoutHitbox,
                {
                  left: clampedCutout.x,
                  top: clampedCutout.y,
                  width: clampedCutout.width,
                  height: clampedCutout.height,
                  borderRadius: clampedCutout.radius,
                },
              ]}
            />

            <View
              onLayout={handleTooltipLayout}
              style={[
                styles.tooltipCard,
                {
                  width: tooltipCardWidth,
                  top: tooltipLayout.top,
                  left: tooltipLayout.left,
                },
              ]}>
              {tooltipLayout.showArrow && tooltipLayout.placement === 'below' ? (
                <View
                  style={[
                    styles.tooltipArrowTop,
                    { left: tooltipLayout.arrowLeft, pointerEvents: 'none' },
                  ]}
                />
              ) : null}

              <View style={styles.tooltipTopRow}>
                <View
                  style={styles.progressTrack}
                  accessibilityRole="progressbar"
                  accessibilityValue={{
                    min: 1,
                    max: HOME_TOUR_STEPS.length,
                    now: activeStep.stepNumber,
                  }}>
                  {HOME_TOUR_STEPS.map((item) => {
                    const active = item.stepNumber <= activeStep.stepNumber;
                    return (
                      <View
                        key={item.id}
                        style={[
                          styles.progressSegment,
                          active ? styles.progressSegmentActive : styles.progressSegmentIdle,
                        ]}
                      />
                    );
                  })}
                </View>

                <Pressable
                  onPress={onSkipAll}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Pular tutorial"
                  style={({ pressed }) => [styles.skipTopBtn, pressed && styles.pressed]}>
                  <AppText tipo="legenda" peso="forte" style={styles.skipTopText}>
                    Pular
                  </AppText>
                </Pressable>
              </View>

              <View style={styles.tooltipEyebrowRow}>
                <AppIcon name={activeStep.icon} size={15} color={colors.accentLink} />
                <AppText tipo="legenda" peso="forte" style={styles.tooltipEyebrow}>
                  {activeStep.eyebrow}
                </AppText>
              </View>

              <AppText tipo="subtitulo" familia="editorial" peso="forte" style={styles.tooltipTitle}>
                {activeStep.title}
              </AppText>

              <AppText tipo="legenda" style={styles.tooltipDescription}>
                {renderSpotlightDescription(activeStep)}
              </AppText>

              {renderStepActions(activeStep)}

              {tooltipLayout.showArrow && tooltipLayout.placement === 'above' ? (
                <View
                  style={[
                    styles.tooltipArrowBottom,
                    { left: tooltipLayout.arrowLeft, pointerEvents: 'none' },
                  ]}
                />
              ) : null}
            </View>
          </View>
        )}

        {stage === 'completed' && (
          <View style={styles.centerStage}>
            <Animated.View
              style={[styles.fullScrim, backdropFadeStyle, { pointerEvents: 'auto' }]}
            />
            <ScrollView
              contentContainerStyle={[
                styles.centerScrollContent,
                {
                  paddingTop: Math.max(20, insets.top + 12),
                  paddingBottom: Math.max(20, insets.bottom + 12),
                },
              ]}
              showsVerticalScrollIndicator={false}
              bounces={false}>
              <Animated.View style={[styles.completedCard, centerCardEntrance]}>
                <GoldConfettiBurst progress={confettiProgress} />

                <View
                  style={[
                    styles.completedIconCircle,
                    {
                      backgroundColor: isDark
                        ? withAlpha(colors.accentPrimary, 0.16)
                        : colors.savedActiveBg,
                    },
                  ]}>
                  <MaterialIcons name="auto-awesome" size={28} color={colors.accentLink} />
                </View>

                <AppText tipo="legenda" peso="forte" style={styles.completedEyebrow}>
                  PRIMEIROS PASSOS CONCLUÍDOS
                </AppText>

                <AppText tipo="titulo" familia="editorial" peso="forte" style={styles.completedTitle}>
                  Tudo pronto para assistir!
                </AppText>

                <AppText tipo="texto" style={styles.completedSubtitle}>
                  Você já conhece os atalhos principais da Home e fez seu primeiro sorteio. Bom
                  entretenimento!
                </AppText>

                <Pressable
                  onPress={onFinishCompleted}
                  accessibilityRole="button"
                  accessibilityLabel="Explorar o NextWatch"
                  style={({ pressed }) => [styles.primaryCtaBtn, pressed && styles.pressed]}>
                  <AppText peso="forte" style={styles.primaryCtaText}>
                    Explorar o NextWatch
                  </AppText>
                  <MaterialIcons name="check" size={18} color={colors.textOnAccent} />
                </Pressable>
              </Animated.View>
            </ScrollView>
          </View>
        )}
      </View>
    </ModalPortal>
  );
}

const createStyles = (theme: Theme) => {
  const scrimColor = theme.isDark
    ? withAlpha('#06090E', 0.84)
    : withAlpha('#111926', 0.72);

  return {
    root: {
      ...StyleSheet.absoluteFill,
    },
    centerStage: {
      flex: 1,
    },
    centerScrollContent: {
      flexGrow: 1,
      justifyContent: 'center' as const,
      alignItems: 'center' as const,
      paddingHorizontal: 18,
    },
    fullScrim: {
      ...StyleSheet.absoluteFill,
      backgroundColor: scrimColor,
    },
    spotlightLayer: {
      ...StyleSheet.absoluteFill,
    },
    scrimQuadrant: {
      position: 'absolute' as const,
      backgroundColor: scrimColor,
    },
    spotlightRing: {
      position: 'absolute' as const,
      borderWidth: 2,
      borderColor: theme.colors.accentPrimary,
    },
    spotlightHalo: {
      position: 'absolute' as const,
      borderWidth: 2,
      borderColor: withAlpha(theme.colors.accentPrimary, 0.48),
    },
    cutoutHitbox: {
      position: 'absolute' as const,
      backgroundColor: theme.colors.transparent,
    },
    welcomeCard: {
      width: '100%' as const,
      maxWidth: 420,
      backgroundColor: theme.colors.bgSurface,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
      padding: 22,
    },
    welcomeHeader: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      justifyContent: 'space-between' as const,
      gap: 10,
      marginBottom: 16,
    },
    welcomeBrandCluster: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: 10,
      flex: 1,
    },
    welcomePill: {
      borderRadius: theme.radius.full,
      backgroundColor: theme.colors.badgeAccentBg,
      borderWidth: 1,
      borderColor: theme.colors.badgeAccentBorder,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    welcomePillText: {
      color: theme.colors.badgeAccentText,
      fontSize: 10.5,
      letterSpacing: 1.1,
    },
    skipTopBtn: {
      minHeight: 34,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: theme.radius.md,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
    },
    skipTopText: {
      color: theme.colors.accentLink,
      fontSize: 13,
    },
    welcomeTitle: {
      color: theme.colors.textPrimary,
      fontSize: 24,
      lineHeight: 29,
      letterSpacing: -0.45,
      marginBottom: 8,
    },
    welcomeSubtitle: {
      color: theme.colors.textSecondary,
      fontSize: 14.5,
      lineHeight: 21,
      marginBottom: 16,
    },
    previewCard: {
      borderRadius: 18,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
      backgroundColor: theme.colors.bgSurfaceAlt,
      paddingHorizontal: 14,
      paddingVertical: 4,
      marginBottom: 18,
    },
    previewItem: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: 12,
      paddingVertical: 11,
    },
    previewItemBorder: {
      borderTopWidth: 1,
      borderTopColor: theme.colors.borderSubtle,
    },
    previewIconBox: {
      width: 34,
      height: 34,
      borderRadius: 11,
      backgroundColor: theme.colors.bgSurface,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
    },
    previewCopy: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    previewTitle: {
      color: theme.colors.textPrimary,
      fontSize: 13.5,
      lineHeight: 18,
    },
    previewSubtitle: {
      color: theme.colors.textSecondary,
      fontSize: 12,
      lineHeight: 16,
    },
    welcomeActions: {
      gap: 8,
    },
    primaryCtaBtn: {
      minHeight: 50,
      borderRadius: 14,
      backgroundColor: theme.colors.accentPrimary,
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      gap: 8,
      paddingHorizontal: 18,
      paddingVertical: 12,
    },
    primaryCtaText: {
      color: theme.colors.textOnAccent,
      fontSize: 15,
      lineHeight: 20,
    },
    secondaryLinkBtn: {
      minHeight: 38,
      borderRadius: 10,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    secondaryLinkText: {
      color: theme.colors.accentLink,
      fontSize: 13,
    },
    tooltipCard: {
      position: 'absolute' as const,
      backgroundColor: theme.colors.bgSurface,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
      paddingHorizontal: 16,
      paddingTop: 14,
      paddingBottom: 15,
    },
    tooltipArrowTop: {
      position: 'absolute' as const,
      top: -8,
      width: 16,
      height: 16,
      backgroundColor: theme.colors.bgSurface,
      borderTopWidth: 1,
      borderLeftWidth: 1,
      borderColor: theme.colors.borderSubtle,
      transform: [{ rotate: '45deg' }],
    },
    tooltipArrowBottom: {
      position: 'absolute' as const,
      bottom: -8,
      width: 16,
      height: 16,
      backgroundColor: theme.colors.bgSurface,
      borderBottomWidth: 1,
      borderRightWidth: 1,
      borderColor: theme.colors.borderSubtle,
      transform: [{ rotate: '45deg' }],
    },
    tooltipTopRow: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      justifyContent: 'space-between' as const,
      gap: 10,
      marginBottom: 10,
    },
    progressTrack: {
      flex: 1,
      maxWidth: 160,
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: 5,
    },
    progressSegment: {
      flex: 1,
      height: 5,
      borderRadius: theme.radius.full,
    },
    progressSegmentActive: {
      backgroundColor: theme.colors.accentPrimary,
    },
    progressSegmentIdle: {
      backgroundColor: theme.colors.borderSubtle,
    },
    tooltipEyebrowRow: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: 6,
      marginBottom: 4,
    },
    tooltipEyebrow: {
      color: theme.colors.accentLink,
      fontSize: 11,
      letterSpacing: 1.1,
    },
    tooltipTitle: {
      color: theme.colors.textPrimary,
      fontSize: 19,
      lineHeight: 24,
      letterSpacing: -0.3,
      marginBottom: 5,
    },
    tooltipDescription: {
      color: theme.colors.textSecondary,
      fontSize: 13.5,
      lineHeight: 19,
      marginBottom: 14,
    },
    interactiveActions: {
      gap: 6,
    },
    successPill: {
      alignSelf: 'flex-start' as const,
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: 6,
      backgroundColor: theme.colors.badgeSuccessBg,
      borderWidth: 1,
      borderColor: theme.colors.badgeSuccessBorder,
      borderRadius: theme.radius.full,
      paddingHorizontal: 10,
      paddingVertical: 5,
      marginBottom: 4,
    },
    successPillText: {
      color: theme.colors.badgeSuccessText,
      fontSize: 12,
    },
    footerRow: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      justifyContent: 'space-between' as const,
      gap: 10,
    },
    ghostBtn: {
      minHeight: 40,
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: 5,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
      backgroundColor: theme.colors.bgSurfaceAlt,
      paddingHorizontal: 13,
      paddingVertical: 8,
    },
    ghostBtnText: {
      color: theme.colors.textSecondary,
      fontSize: 13,
    },
    accentBtn: {
      minHeight: 40,
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: 6,
      borderRadius: 12,
      backgroundColor: theme.colors.accentPrimary,
      paddingHorizontal: 15,
      paddingVertical: 8,
    },
    accentBtnText: {
      color: theme.colors.textOnAccent,
      fontSize: 13,
    },
    disabledActionBtn: {
      minHeight: 40,
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: 6,
      borderRadius: 12,
      backgroundColor: theme.colors.buttonDisabledBg,
      borderWidth: 1,
      borderColor: theme.colors.buttonDisabledBorder,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    disabledActionText: {
      color: theme.colors.buttonDisabledText,
      fontSize: 13,
    },
    completedCard: {
      width: '100%' as const,
      maxWidth: 400,
      backgroundColor: theme.colors.bgSurface,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
      padding: 24,
      alignItems: 'center' as const,
      overflow: 'hidden' as const,
    },
    completedIconCircle: {
      width: 56,
      height: 56,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: theme.colors.badgeAccentBorder,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      marginBottom: 14,
    },
    completedEyebrow: {
      color: theme.colors.accentLink,
      fontSize: 11,
      letterSpacing: 1.2,
      textAlign: 'center' as const,
      marginBottom: 6,
    },
    completedTitle: {
      color: theme.colors.textPrimary,
      fontSize: 23,
      lineHeight: 28,
      letterSpacing: -0.4,
      textAlign: 'center' as const,
      marginBottom: 8,
    },
    completedSubtitle: {
      color: theme.colors.textSecondary,
      fontSize: 14,
      lineHeight: 20,
      textAlign: 'center' as const,
      marginBottom: 20,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
  };
};
