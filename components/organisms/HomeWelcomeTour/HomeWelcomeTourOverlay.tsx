import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { type RefObject, useCallback, useEffect, useState } from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/atoms/AppText';
import { GoldConfettiBurst } from '@/components/atoms/ConfettiBurst';
import { ModalPortal } from '@/components/atoms/ModalPortal';
import { useCenterEntranceStyle } from '@/components/organisms/AnimatedModalShell';
import { withAlpha } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import {
  clampSpotlightRect,
  computeTooltipLayout,
  type HomeTourStage,
  type HomeTourStepDefinition,
  type SpotlightRect,
} from '@/utils/welcomeTour';

import { SpotlightMask, useSpotlightMotion } from './SpotlightMask';
import { TourTooltipCard } from './TourTooltipCard';
import { WelcomePreviewCard } from './WelcomePreviewCard';
import { createStyles } from './styles';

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

  const backdropOpacity = useSharedValue(0);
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

  const spotlightMotion = useSpotlightMotion({ visible, activeStep, clampedCutout, reducedMotion });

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

              <WelcomePreviewCard
                userName={userName}
                centerCardEntrance={centerCardEntrance}
                onStartTour={onStartTour}
                onSkipAll={onSkipAll}
              />
            </ScrollView>
          </View>
        )}

        {activeStep && !clampedCutout && (
          <Animated.View style={[styles.fullScrim, backdropFadeStyle, { pointerEvents: 'auto' }]} />
        )}

        {activeStep && clampedCutout && tooltipLayout && (
          <SpotlightMask
            interactive={Boolean(activeStep.interactive)}
            clampedCutout={clampedCutout}
            backdropFadeStyle={backdropFadeStyle}
            motion={spotlightMotion}
            onCutoutPress={handleCutoutPress}
            cutoutLabel={
              activeStep.id === 'streaming' && activeSubscriptionsCount === 0
                ? 'Abrir formulário para adicionar streaming'
                : activeStep.id === 'first-draw' &&
                    activeSubscriptionsCount > 0 &&
                    availableTitlesCount > 0
                  ? 'Abrir roleta para primeiro sorteio'
                  : activeStep.title
            }>
            <TourTooltipCard
              activeStep={activeStep}
              tooltipLayout={tooltipLayout}
              tooltipCardWidth={tooltipCardWidth}
              activeSubscriptionsCount={activeSubscriptionsCount}
              availableTitlesCount={availableTitlesCount}
              isCatalogLoading={isCatalogLoading}
              onLayout={handleTooltipLayout}
              onNext={onNext}
              onPrev={onPrev}
              onSkipStep={onSkipStep}
              onSkipAll={onSkipAll}
              onOpenAddStreaming={onOpenAddStreaming}
              onOpenFirstDraw={onOpenFirstDraw}
            />
          </SpotlightMask>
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
                  Explore o catálogo, organize suas listas e volte à Roleta sempre que quiser
                  descobrir o que assistir.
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
