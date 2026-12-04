import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import type { DrawPhase } from '@/hooks/useRouletteFlow';
import type { Subscription } from '@/types/subscription';
import { triggerSelectionHaptic, triggerSuccessHaptic } from '@/utils/haptics';
import {
  computeIdealScrollOffset,
  getHomeTourStep,
  getNextHomeTourStage,
  getPreviousHomeTourStage,
  type HomeTourStage,
  type HomeTourStepDefinition,
  type HomeTourTargetId,
  type SpotlightRect,
} from '@/utils/welcomeTour';

export type TourSectionLayout = {
  y: number;
  height: number;
};

type UseHomeWelcomeTourParams = {
  isScreenFocused: boolean;
  needsHomeWelcomeTour: boolean;
  completeHomeWelcomeTour: () => Promise<void>;
  scrollViewRef: RefObject<ScrollView | null>;
  targetRefs: Record<HomeTourTargetId, RefObject<View | null>>;
  sectionLayoutsRef: RefObject<Partial<Record<HomeTourTargetId, TourSectionLayout>>>;
  scrollOffsetYRef: RefObject<number>;
  scrollViewportHeightRef: RefObject<number>;
  activeSubscriptionsCount: number;
  availableTitlesCount: number;
  featuredSampleId: string | null;
  drawModalVisible: boolean;
  drawPhase: DrawPhase;
  personalRatingOpen: boolean;
  openDrawModal: () => void;
  saveSubscription: (subscription: Subscription) => Promise<void>;
};

const MAX_MEASURE_ATTEMPTS = 3;
const RETRY_DELAY_MS = 100;

/**
 * Controla o tour guiado de boas-vindas na Home: sincroniza scroll e medição de alvos,
 * coordena as etapas interativas (adicionar streaming e primeiro sorteio) e persiste conclusão/pulo.
 */
export function useHomeWelcomeTour({
  isScreenFocused,
  needsHomeWelcomeTour,
  completeHomeWelcomeTour,
  scrollViewRef,
  targetRefs,
  sectionLayoutsRef,
  scrollOffsetYRef,
  scrollViewportHeightRef,
  activeSubscriptionsCount,
  availableTitlesCount,
  featuredSampleId,
  drawModalVisible,
  drawPhase,
  personalRatingOpen,
  openDrawModal,
  saveSubscription,
}: UseHomeWelcomeTourParams) {
  const reducedMotion = useReducedMotion();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  const overlayContainerRef = useRef<View | null>(null);
  const targetRefsMapRef = useRef(targetRefs);
  const hasSpunDuringTourRef = useRef(false);
  const sawDrawModalOpenRef = useRef(false);
  const measureSessionRef = useRef(0);

  const [stage, setStage] = useState<HomeTourStage>('idle');
  const [targetRect, setTargetRect] = useState<SpotlightRect | null>(null);
  const [subscriptionModalOpen, setSubscriptionModalOpen] = useState(false);
  const [awaitingFirstDraw, setAwaitingFirstDraw] = useState(false);

  useEffect(() => {
    targetRefsMapRef.current = targetRefs;
  }, [targetRefs]);

  useEffect(() => {
    if (needsHomeWelcomeTour && isScreenFocused && stage === 'idle') {
      setTargetRect(null);
      setStage('welcome');
    } else if (!needsHomeWelcomeTour && stage !== 'idle' && stage !== 'completed') {
      setStage('idle');
      setTargetRect(null);
      setSubscriptionModalOpen(false);
      setAwaitingFirstDraw(false);
    }
  }, [isScreenFocused, needsHomeWelcomeTour, stage]);

  useEffect(() => {
    if (!awaitingFirstDraw || !drawModalVisible) return;
    sawDrawModalOpenRef.current = true;
    if (drawPhase === 'sorteando' || drawPhase === 'resultado') {
      hasSpunDuringTourRef.current = true;
    }
  }, [awaitingFirstDraw, drawModalVisible, drawPhase]);

  useEffect(() => {
    if (
      !awaitingFirstDraw ||
      !sawDrawModalOpenRef.current ||
      drawModalVisible ||
      personalRatingOpen
    ) {
      return;
    }

    setAwaitingFirstDraw(false);
    sawDrawModalOpenRef.current = false;

    if (hasSpunDuringTourRef.current) {
      hasSpunDuringTourRef.current = false;
      triggerSuccessHaptic();
      setTargetRect(null);
      setStage('completed');
      void completeHomeWelcomeTour();
    }
  }, [awaitingFirstDraw, completeHomeWelcomeTour, drawModalVisible, personalRatingOpen]);

  const paused =
    !isScreenFocused ||
    subscriptionModalOpen ||
    awaitingFirstDraw ||
    drawModalVisible ||
    personalRatingOpen;

  const activeStep: HomeTourStepDefinition | null = getHomeTourStep(stage);
  const overlayVisible = stage !== 'idle' && !paused;
  const hasAvailableTitles = availableTitlesCount > 0;

  useEffect(() => {
    if (!overlayVisible || !activeStep) return;

    let cancelled = false;
    let rafId: number | null = null;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const sessionId = ++measureSessionRef.current;

    const scheduleTimer = (fn: () => void, delayMs: number) => {
      const id = setTimeout(fn, delayMs);
      timers.push(id);
    };

    const runMeasure = (attempt: number) => {
      if (cancelled || measureSessionRef.current !== sessionId) return;
      const overlayView = overlayContainerRef.current;
      const targetView = targetRefsMapRef.current[activeStep.targetId]?.current ?? null;

      if (!overlayView || !targetView) {
        if (attempt < MAX_MEASURE_ATTEMPTS) {
          scheduleTimer(() => runMeasure(attempt + 1), RETRY_DELAY_MS);
        }
        return;
      }

      overlayView.measureInWindow((ox, oy) => {
        if (cancelled || measureSessionRef.current !== sessionId) return;
        targetView.measureInWindow((tx, ty, tw, th) => {
          if (cancelled || measureSessionRef.current !== sessionId) return;
          if (tw > 0 && th > 0) {
            setTargetRect({
              x: tx - ox,
              y: ty - oy,
              width: tw,
              height: th,
            });
          } else if (attempt < MAX_MEASURE_ATTEMPTS) {
            scheduleTimer(() => runMeasure(attempt + 1), RETRY_DELAY_MS);
          }
        });
      });
    };

    const isFixedOutsideScroll =
      activeStep.targetId === 'topbar-actions' || activeStep.targetId === 'tab-bar';

    if (isFixedOutsideScroll) {
      rafId = requestAnimationFrame(() => {
        scheduleTimer(() => runMeasure(0), 40);
      });
    } else {
      const sectionLayout = sectionLayoutsRef.current[activeStep.targetId];
      const viewportHeight = scrollViewportHeightRef.current;
      if (sectionLayout && viewportHeight > 0) {
        const desiredScrollY = computeIdealScrollOffset({
          targetId: activeStep.targetId,
          sectionY: sectionLayout.y,
          sectionHeight: sectionLayout.height,
          scrollViewportHeight: viewportHeight,
          preferredPlacement: activeStep.preferredPlacement,
        });

        if (Math.abs(desiredScrollY - scrollOffsetYRef.current) > 4) {
          scrollViewRef.current?.scrollTo({
            y: desiredScrollY,
            animated: !reducedMotion,
          });
          const settleDelay = reducedMotion ? 60 : 320;
          scheduleTimer(() => runMeasure(0), settleDelay);
          scheduleTimer(() => runMeasure(0), settleDelay + 120);
        } else {
          rafId = requestAnimationFrame(() => {
            scheduleTimer(() => runMeasure(0), 50);
          });
        }
      } else {
        rafId = requestAnimationFrame(() => {
          scheduleTimer(() => runMeasure(0), 50);
        });
      }
    }

    return () => {
      cancelled = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      for (const timer of timers) {
        clearTimeout(timer);
      }
    };
  }, [
    activeStep,
    activeSubscriptionsCount,
    featuredSampleId,
    hasAvailableTitles,
    overlayVisible,
    reducedMotion,
    scrollOffsetYRef,
    scrollViewRef,
    scrollViewportHeightRef,
    sectionLayoutsRef,
    windowHeight,
    windowWidth,
  ]);

  const startTour = useCallback(() => {
    triggerSelectionHaptic();
    setTargetRect(null);
    setStage((current) => getNextHomeTourStage(current === 'idle' ? 'welcome' : current));
  }, []);

  const goNext = useCallback(() => {
    triggerSelectionHaptic();
    setStage((current) => {
      const next = getNextHomeTourStage(current);
      if (next === 'completed' || next === 'idle') {
        setTargetRect(null);
      }
      return next;
    });
  }, []);

  const goPrev = useCallback(() => {
    triggerSelectionHaptic();
    setStage((current) => {
      const prev = getPreviousHomeTourStage(current);
      if (prev === 'welcome' || prev === 'idle') {
        setTargetRect(null);
      }
      return prev;
    });
  }, []);

  const skipStep = useCallback(() => {
    triggerSelectionHaptic();
    setStage((current) => {
      const next = getNextHomeTourStage(current);
      if (next === 'completed' || next === 'idle') {
        setTargetRect(null);
      }
      return next;
    });
  }, []);

  const skipAll = useCallback(() => {
    triggerSelectionHaptic();
    hasSpunDuringTourRef.current = false;
    sawDrawModalOpenRef.current = false;
    setAwaitingFirstDraw(false);
    setSubscriptionModalOpen(false);
    setTargetRect(null);
    setStage('idle');
    void completeHomeWelcomeTour();
  }, [completeHomeWelcomeTour]);

  const finishCompleted = useCallback(() => {
    triggerSelectionHaptic();
    setTargetRect(null);
    setStage('idle');
    void completeHomeWelcomeTour();
  }, [completeHomeWelcomeTour]);

  const openAddStreaming = useCallback(() => {
    triggerSelectionHaptic();
    setSubscriptionModalOpen(true);
  }, []);

  const closeAddStreaming = useCallback(() => {
    setSubscriptionModalOpen(false);
  }, []);

  const handleSaveStreaming = useCallback(
    async (subscription: Subscription) => {
      await saveSubscription(subscription);
      triggerSuccessHaptic();
      setSubscriptionModalOpen(false);
      setStage((current) => (current === 'streaming' ? 'first-draw' : current));
    },
    [saveSubscription],
  );

  const openFirstDraw = useCallback(() => {
    triggerSelectionHaptic();
    hasSpunDuringTourRef.current = false;
    sawDrawModalOpenRef.current = false;
    setAwaitingFirstDraw(true);
    openDrawModal();
  }, [openDrawModal]);

  return {
    stage,
    activeStep,
    overlayVisible,
    overlayContainerRef,
    targetRect,
    subscriptionModalOpen,
    startTour,
    goNext,
    goPrev,
    skipStep,
    skipAll,
    finishCompleted,
    openAddStreaming,
    closeAddStreaming,
    handleSaveStreaming,
    openFirstDraw,
  };
}
