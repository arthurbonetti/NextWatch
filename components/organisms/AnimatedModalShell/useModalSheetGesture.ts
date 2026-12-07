import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { Gesture, PointerType, State } from 'react-native-gesture-handler';
import {
  cancelAnimation,
  Easing,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { THEME } from '@/constants/theme';
import { resolveSheetPanActivation, resolveSheetPanEndAction } from '@/utils/sheetDragGesture';

import type { SheetScrollContextValue } from './SheetScrollContext';

const SHEET_ENTER_OFFSET = 72;
const CENTER_ENTER_OFFSET = 14;
const SHEET_ENTER_MS = 240;
const CENTER_ENTER_MS = 200;
const SHEET_SNAP_MS = 200;
const SHEET_LAYOUT_MS = 220;
const IS_ANDROID = Platform.OS === 'android';
const IS_WEB = Platform.OS === 'web';
const POINTER_TYPE_MOUSE = PointerType.MOUSE;
const STATE_UNDETERMINED = State.UNDETERMINED;
const STATE_BEGAN = State.BEGAN;
const STATE_ACTIVE = State.ACTIVE;

export type ModalShellVariant = 'center' | 'sheet';

/**
 * Hook global de entrada sutil para cards centralizados (usado pelo AnimatedModalShell e ConfirmDialog inline).
 */
export function useCenterEntranceStyle(active: boolean) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const translateY = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (!active) return;
    if (reducedMotion) {
      scale.set(1);
      translateY.set(0);
      opacity.set(1);
      return;
    }

    scale.set(0.94);
    translateY.set(10);
    opacity.set(0);

    scale.set(withTiming(1, { duration: CENTER_ENTER_MS, easing: Easing.out(Easing.cubic) }));
    translateY.set(withTiming(0, { duration: CENTER_ENTER_MS, easing: Easing.out(Easing.cubic) }));
    opacity.set(withTiming(1, { duration: THEME.motion.backdropFadeMs, easing: Easing.out(Easing.cubic) }));
  }, [active, opacity, reducedMotion, scale, translateY]);

  return useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: translateY.get() }, { scale: scale.get() }],
  }));
}

type ModalSheetGestureOptions = {
  visible: boolean;
  variant: ModalShellVariant;
  windowHeight: number;
  onClose: () => void;
  onSheetDismiss?: () => void;
  enableSheetDrag: boolean;
  expandableSheet: boolean;
  dragEntireSheet: boolean;
  onSwipeExpandChange?: (expanded: boolean) => void;
  isExpanded: boolean;
  onToggleExpand?: () => void;
  layoutAnimated: boolean;
};

export function useModalSheetGesture({
  visible,
  variant,
  windowHeight,
  onClose,
  onSheetDismiss,
  enableSheetDrag,
  expandableSheet,
  dragEntireSheet,
  onSwipeExpandChange,
  isExpanded,
  onToggleExpand,
  layoutAnimated,
}: ModalSheetGestureOptions) {
  const reducedMotion = useReducedMotion();
  const [internalExpanded, setInternalExpanded] = useState(false);

  const [rendered, setRendered] = useState(visible);
  const [settledVariant, setSettledVariant] = useState<ModalShellVariant | null>(
    visible && reducedMotion ? variant : null,
  );
  const [isDraggingSheet, setIsDraggingSheet] = useState(false);

  if (visible && !rendered) {
    setRendered(true);
  } else if (!visible && rendered && reducedMotion) {
    setRendered(false);
  }
  if (!visible && settledVariant !== null) {
    setSettledVariant(null);
  } else if (visible && reducedMotion && settledVariant !== variant) {
    setSettledVariant(variant);
  }
  if (!visible && isDraggingSheet) {
    setIsDraggingSheet(false);
  }
  if (!visible && internalExpanded) {
    setInternalExpanded(false);
  }

  const effectiveExpanded = onSwipeExpandChange ? isExpanded : expandableSheet && internalExpanded;
  const effectiveSwipeExpandChange =
    onSwipeExpandChange ?? (expandableSheet ? setInternalExpanded : undefined);
  const hasSwipeExpand = Boolean(effectiveSwipeExpandChange);
  const effectiveToggleExpand =
    onToggleExpand ??
    (expandableSheet ? () => setInternalExpanded((prev) => !prev) : undefined);
  const effectiveLayoutAnimated = layoutAnimated || expandableSheet;

  const backdropOpacity = useSharedValue(0);
  const cardScale = useSharedValue(reducedMotion ? 1 : variant === 'center' ? 0.92 : 1);
  const cardOpacity = useSharedValue(reducedMotion ? 1 : 0);
  const translateY = useSharedValue(
    reducedMotion ? 0 : variant === 'sheet' ? SHEET_ENTER_OFFSET : CENTER_ENTER_OFFSET,
  );
  const dismissedBySwipe = useSharedValue(false);
  const hasDragged = useSharedValue(false);
  const didStartDrag = useSharedValue(false);
  const suppressNextWebClick = useSharedValue(false);
  const scrollOffsetY = useSharedValue(0);
  const scrollLayoutHeight = useSharedValue(0);
  const scrollContentHeight = useSharedValue(0);
  const touchStartedInScroll = useSharedValue(false);
  const touchStartX = useSharedValue(0);
  const touchStartY = useSharedValue(0);
  const effectiveExpandedSV = useSharedValue(effectiveExpanded);
  const hasSwipeExpandSV = useSharedValue(hasSwipeExpand);

  useEffect(() => {
    effectiveExpandedSV.set(effectiveExpanded);
  }, [effectiveExpanded, effectiveExpandedSV]);

  useEffect(() => {
    hasSwipeExpandSV.set(hasSwipeExpand);
  }, [hasSwipeExpand, hasSwipeExpandSV]);

  const [swipeDismissCount, setSwipeDismissCount] = useState(0);
  const [swipeExpandRequest, setSwipeExpandRequest] = useState<{
    expanded: boolean;
    token: number;
  } | null>(null);

  const wasVisibleRef = useRef(false);
  const prevVariantRef = useRef(variant);
  const variantRef = useRef(variant);
  const windowHeightRef = useRef(windowHeight);
  const enterTokenRef = useRef(0);
  const closeTokenRef = useRef(0);
  const isVisibleRef = useRef(visible);
  const onCloseRef = useRef(onClose);
  const onSheetDismissRef = useRef(onSheetDismiss);
  const swipeExpandChangeRef = useRef(effectiveSwipeExpandChange);
  const handledDismissCountRef = useRef(0);
  const handledExpandTokenRef = useRef(0);
  const sheetCardRef = useRef<View>(null);

  useEffect(() => {
    isVisibleRef.current = visible;
    variantRef.current = variant;
    windowHeightRef.current = windowHeight;
    onCloseRef.current = onClose;
    onSheetDismissRef.current = onSheetDismiss;
    swipeExpandChangeRef.current = effectiveSwipeExpandChange;
  }, [effectiveSwipeExpandChange, onClose, onSheetDismiss, variant, visible, windowHeight]);

  useEffect(() => {
    if (swipeDismissCount > handledDismissCountRef.current) {
      handledDismissCountRef.current = swipeDismissCount;
      const dismissAction = onSheetDismissRef.current ?? onCloseRef.current;
      dismissAction();
    }
  }, [swipeDismissCount]);

  useEffect(() => {
    if (swipeExpandRequest && swipeExpandRequest.token > handledExpandTokenRef.current) {
      handledExpandTokenRef.current = swipeExpandRequest.token;
      swipeExpandChangeRef.current?.(swipeExpandRequest.expanded);
    }
  }, [swipeExpandRequest]);

  const handleEnterComplete = useCallback((token: number, completedVariant: ModalShellVariant) => {
    if (token !== enterTokenRef.current || !isVisibleRef.current) return;
    setSettledVariant(completedVariant);
  }, []);

  const handleExitComplete = useCallback((token: number) => {
    if (token !== closeTokenRef.current || isVisibleRef.current) return;
    setRendered(false);
  }, []);

  const setDraggingSheet = useCallback((dragging: boolean) => {
    setIsDraggingSheet(dragging);
  }, []);

  const handleSwipeDismiss = useCallback(() => {
    setRendered(false);
    setSwipeDismissCount((count) => count + 1);
  }, []);

  const handleSwipeExpandChange = useCallback((expanded: boolean) => {
    setSwipeExpandRequest((prev) => ({ expanded, token: (prev?.token ?? 0) + 1 }));
  }, []);

  useEffect(() => {
    if (!visible) {
      wasVisibleRef.current = false;
      prevVariantRef.current = variant;
    }
    if (!rendered) return;

    let enterTimer: ReturnType<typeof setTimeout> | null = null;
    let exitTimer: ReturnType<typeof setTimeout> | null = null;

    if (visible) {
      const justOpened = !wasVisibleRef.current;
      const variantChanged = prevVariantRef.current !== variant;
      wasVisibleRef.current = true;
      prevVariantRef.current = variant;
      const enterToken = ++enterTokenRef.current;
      closeTokenRef.current += 1;
      dismissedBySwipe.set(false);
      hasDragged.set(false);

      cancelAnimation(backdropOpacity);
      cancelAnimation(cardOpacity);
      cancelAnimation(cardScale);
      cancelAnimation(translateY);

      if (reducedMotion) {
        backdropOpacity.set(1);
        cardScale.set(1);
        cardOpacity.set(1);
        translateY.set(0);
        handleEnterComplete(enterToken, variant);
        return;
      }

      if (justOpened) {
        const enterDuration = variant === 'sheet' ? SHEET_ENTER_MS : CENTER_ENTER_MS;
        backdropOpacity.set(0);
        backdropOpacity.set(
          withTiming(1, { duration: THEME.motion.backdropFadeMs, easing: Easing.out(Easing.cubic) }),
        );

        if (variant === 'sheet') {
          cardScale.set(1);
          cardOpacity.set(0);
          translateY.set(SHEET_ENTER_OFFSET);
          cardOpacity.set(withTiming(1, { duration: 120, easing: Easing.out(Easing.cubic) }));
          translateY.set(
            withTiming(0, { duration: SHEET_ENTER_MS, easing: Easing.out(Easing.cubic) }, (finished) => {
              if (finished) {
                scheduleOnRN(handleEnterComplete, enterToken, 'sheet');
              }
            }),
          );
        } else {
          translateY.set(CENTER_ENTER_OFFSET);
          cardScale.set(0.92);
          cardOpacity.set(0);
          translateY.set(withTiming(0, { duration: CENTER_ENTER_MS, easing: Easing.out(Easing.cubic) }));
          cardScale.set(
            withTiming(1, { duration: CENTER_ENTER_MS, easing: Easing.out(Easing.cubic) }, (finished) => {
              if (finished) {
                scheduleOnRN(handleEnterComplete, enterToken, 'center');
              }
            }),
          );
          cardOpacity.set(
            withTiming(1, { duration: THEME.motion.backdropFadeMs, easing: Easing.out(Easing.cubic) }),
          );
        }

        enterTimer = setTimeout(() => {
          handleEnterComplete(enterToken, variant);
        }, enterDuration + 60);
        return () => {
          if (enterTimer) clearTimeout(enterTimer);
        };
      }

      if (variantChanged) {
        translateY.set(0);
        cardOpacity.set(1);
        cardScale.set(0.96);
        cardScale.set(
          withTiming(1, { duration: CENTER_ENTER_MS, easing: Easing.out(Easing.cubic) }, (finished) => {
            if (finished) {
              scheduleOnRN(handleEnterComplete, enterToken, variant);
            }
          }),
        );
        enterTimer = setTimeout(() => {
          handleEnterComplete(enterToken, variant);
        }, CENTER_ENTER_MS + 60);
        return () => {
          if (enterTimer) clearTimeout(enterTimer);
        };
      }

      backdropOpacity.set(1);
      cardOpacity.set(1);
      cardScale.set(1);
      translateY.set(0);
      handleEnterComplete(enterToken, variant);
      return;
    }

    wasVisibleRef.current = false;
    prevVariantRef.current = variant;
    enterTokenRef.current += 1;

    if (reducedMotion) {
      return;
    }

    const token = ++closeTokenRef.current;

    if (dismissedBySwipe.get()) {
      dismissedBySwipe.set(false);
      backdropOpacity.set(
        withTiming(0, { duration: 1 }, (finished) => {
          if (finished) {
            scheduleOnRN(handleExitComplete, token);
          }
        }),
      );
      exitTimer = setTimeout(() => {
        handleExitComplete(token);
      }, 80);
      return () => {
        if (exitTimer) clearTimeout(exitTimer);
      };
    }

    const exitDuration = THEME.motion.modalExitMs;

    cancelAnimation(backdropOpacity);
    cancelAnimation(cardOpacity);
    cancelAnimation(cardScale);
    cancelAnimation(translateY);

    backdropOpacity.set(withTiming(0, { duration: exitDuration, easing: Easing.in(Easing.cubic) }));

    if (variant === 'sheet') {
      const exitOffset = Math.max(140, Math.round(windowHeightRef.current * 0.28));
      translateY.set(withTiming(exitOffset, { duration: exitDuration, easing: Easing.in(Easing.cubic) }));
      cardOpacity.set(
        withTiming(0, { duration: exitDuration, easing: Easing.in(Easing.cubic) }, (finished) => {
          if (finished) {
            scheduleOnRN(handleExitComplete, token);
          }
        }),
      );
    } else {
      translateY.set(withTiming(10, { duration: exitDuration, easing: Easing.in(Easing.cubic) }));
      cardScale.set(withTiming(0.94, { duration: exitDuration, easing: Easing.in(Easing.cubic) }));
      cardOpacity.set(
        withTiming(0, { duration: exitDuration, easing: Easing.in(Easing.cubic) }, (finished) => {
          if (finished) {
            scheduleOnRN(handleExitComplete, token);
          }
        }),
      );
    }

    exitTimer = setTimeout(() => {
      handleExitComplete(token);
    }, exitDuration + 80);
    return () => {
      if (exitTimer) clearTimeout(exitTimer);
    };
  }, [
    backdropOpacity,
    cardOpacity,
    cardScale,
    dismissedBySwipe,
    handleEnterComplete,
    handleExitComplete,
    hasDragged,
    reducedMotion,
    rendered,
    translateY,
    variant,
    visible,
  ]);

  useEffect(() => {
    if (IS_WEB || !rendered) return;
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') return;
      if (isVisibleRef.current) {
        hasDragged.set(false);
        didStartDrag.set(false);
        setIsDraggingSheet(false);
        cancelAnimation(backdropOpacity);
        cancelAnimation(cardOpacity);
        cancelAnimation(cardScale);
        cancelAnimation(translateY);
        backdropOpacity.set(1);
        cardOpacity.set(1);
        cardScale.set(1);
        translateY.set(0);
        setSettledVariant(variantRef.current);
      } else {
        handleExitComplete(closeTokenRef.current);
      }
    });
    return () => subscription.remove();
  }, [
    backdropOpacity,
    cardOpacity,
    cardScale,
    didStartDrag,
    handleExitComplete,
    hasDragged,
    rendered,
    translateY,
  ]);

  const sheetGestureOnCard = variant === 'sheet' && enableSheetDrag && dragEntireSheet;
  const sheetGestureOnHandle = variant === 'sheet' && enableSheetDrag && !dragEntireSheet;
  const sheetDragEnabled = variant === 'sheet' && enableSheetDrag && visible;

  useEffect(() => {
    if (Platform.OS !== 'web' || !rendered || !sheetGestureOnCard) return;
    const node = sheetCardRef.current as unknown as HTMLElement | null;
    if (!node?.addEventListener) return;

    const resetSuppression = () => {
      suppressNextWebClick.set(false);
    };
    const handleClickCapture = (event: MouseEvent) => {
      if (!suppressNextWebClick.get()) return;
      suppressNextWebClick.set(false);
      event.stopPropagation();
      event.preventDefault();
    };

    node.addEventListener('pointerdown', resetSuppression, true);
    node.addEventListener('keydown', resetSuppression, true);
    node.addEventListener('click', handleClickCapture, true);
    return () => {
      node.removeEventListener('pointerdown', resetSuppression, true);
      node.removeEventListener('keydown', resetSuppression, true);
      node.removeEventListener('click', handleClickCapture, true);
    };
  }, [rendered, sheetGestureOnCard, suppressNextWebClick]);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(sheetDragEnabled)
        .manualActivation(true)
        .hitSlop(dragEntireSheet ? 0 : { top: 16, bottom: 36 })
        .onTouchesDown((event) => {
          'worklet';
          const touch = event.changedTouches[0] ?? event.allTouches[0];
          if (touch) {
            touchStartX.set(touch.absoluteX);
            touchStartY.set(touch.absoluteY);
          }
        })
        .onTouchesMove((event, stateManager) => {
          'worklet';
          if (event.state !== STATE_BEGAN && event.state !== STATE_UNDETERMINED) {
            return;
          }
          if (event.numberOfTouches !== 1) {
            return;
          }
          const touch = event.allTouches[0] ?? event.changedTouches[0];
          if (!touch) return;

          const decision = resolveSheetPanActivation({
            dx: touch.absoluteX - touchStartX.get(),
            dy: touch.absoluteY - touchStartY.get(),
            touchStartedInScroll: touchStartedInScroll.get(),
            scrollOffsetY: scrollOffsetY.get(),
            scrollLayoutHeight: scrollLayoutHeight.get(),
            scrollContentHeight: scrollContentHeight.get(),
            hasSwipeExpand: hasSwipeExpandSV.get(),
            isExpanded: effectiveExpandedSV.get(),
          });

          if (decision === 'activate') {
            stateManager.activate();
          } else if (decision === 'fail') {
            stateManager.fail();
          }
        })
        .onBegin(() => {
          'worklet';
          hasDragged.set(false);
        })
        .onStart(() => {
          'worklet';
          if (dismissedBySwipe.get()) return;
          didStartDrag.set(true);
          scheduleOnRN(setDraggingSheet, true);
          cancelAnimation(translateY);
          cancelAnimation(backdropOpacity);
          if (IS_WEB) {
            suppressNextWebClick.set(true);
          }
        })
        .onUpdate((event) => {
          'worklet';
          if (dismissedBySwipe.get()) return;
          hasDragged.set(true);
          const isExpandedNow = effectiveExpandedSV.get();
          if (event.translationY > 0) {
            translateY.set(event.translationY);
            if (!isExpandedNow) {
              backdropOpacity.set(Math.max(0.2, 1 - event.translationY / 420));
            } else if (event.translationY > 140) {
              backdropOpacity.set(Math.max(0.2, 1 - (event.translationY - 140) / 360));
            } else {
              backdropOpacity.set(1);
            }
          } else {
            translateY.set(0);
            if (!isExpandedNow) {
              backdropOpacity.set(1);
            }
          }
        })
        .onTouchesUp((event, stateManager) => {
          'worklet';
          if (event.numberOfTouches > 0) {
            return;
          }
          if (event.state === STATE_BEGAN || event.state === STATE_UNDETERMINED) {
            stateManager.fail();
            return;
          }
          // Workaround para bug do react-native-gesture-handler no Android com mouse (ex.: Waydroid):
          // GestureHandler.shouldActivateWithMouse ignora ACTION_UP para TOOL_TYPE_MOUSE esperando
          // ACTION_BUTTON_RELEASE, mas RNGestureHandlerRootView só encaminha hover em
          // dispatchGenericMotionEvent, deixando o gesto preso em STATE_ACTIVE ao soltar o mouse.
          if (IS_ANDROID && event.pointerType === POINTER_TYPE_MOUSE && event.state === STATE_ACTIVE) {
            stateManager.end();
          }
        })
        .onEnd((event, success) => {
          'worklet';
          hasDragged.set(false);
          if (dismissedBySwipe.get()) return;

          const action = resolveSheetPanEndAction({
            success,
            translationY: event.translationY,
            velocityY: event.velocityY,
            windowHeight,
            hasSwipeExpand: hasSwipeExpandSV.get(),
            isExpanded: effectiveExpandedSV.get(),
          });

          if (action === 'expand') {
            backdropOpacity.set(withTiming(1, { duration: 120 }));
            translateY.set(withTiming(0, { duration: SHEET_SNAP_MS, easing: Easing.out(Easing.cubic) }));
            scheduleOnRN(handleSwipeExpandChange, true);
            return;
          }

          if (action === 'collapse') {
            backdropOpacity.set(withTiming(1, { duration: 120 }));
            translateY.set(withTiming(0, { duration: SHEET_SNAP_MS, easing: Easing.out(Easing.cubic) }));
            scheduleOnRN(handleSwipeExpandChange, false);
            return;
          }

          if (action === 'dismiss') {
            dismissedBySwipe.set(true);
            const dismissDistance = Math.max(480, Math.round(windowHeight * 0.65));
            backdropOpacity.set(
              withTiming(0, { duration: THEME.motion.modalExitMs, easing: Easing.in(Easing.cubic) }),
            );
            translateY.set(
              withTiming(
                dismissDistance,
                { duration: THEME.motion.modalExitMs, easing: Easing.in(Easing.cubic) },
                (finished) => {
                  if (finished) {
                    scheduleOnRN(handleSwipeDismiss);
                  }
                },
              ),
            );
            return;
          }

          backdropOpacity.set(withTiming(1, { duration: 120 }));
          translateY.set(withTiming(0, { duration: SHEET_SNAP_MS, easing: Easing.out(Easing.cubic) }));
        })
        .onFinalize(() => {
          'worklet';
          if (IS_WEB) {
            touchStartedInScroll.set(false);
          }
          if (didStartDrag.get()) {
            didStartDrag.set(false);
            scheduleOnRN(setDraggingSheet, false);
          }
          if (hasDragged.get() && !dismissedBySwipe.get()) {
            hasDragged.set(false);
            backdropOpacity.set(withTiming(1, { duration: 120 }));
            translateY.set(withTiming(0, { duration: SHEET_SNAP_MS, easing: Easing.out(Easing.cubic) }));
          }
        }),
    [
      backdropOpacity,
      didStartDrag,
      dismissedBySwipe,
      dragEntireSheet,
      effectiveExpandedSV,
      handleSwipeDismiss,
      handleSwipeExpandChange,
      hasDragged,
      hasSwipeExpandSV,
      scrollContentHeight,
      scrollLayoutHeight,
      scrollOffsetY,
      setDraggingSheet,
      sheetDragEnabled,
      suppressNextWebClick,
      touchStartX,
      touchStartY,
      touchStartedInScroll,
      translateY,
      windowHeight,
    ],
  );

  const sheetScrollContextValue = useMemo<SheetScrollContextValue>(
    () => ({
      panGesture,
      sheetDragEnabled: sheetGestureOnCard && visible,
      scrollOffsetY,
      scrollLayoutHeight,
      scrollContentHeight,
      touchStartedInScroll,
    }),
    [
      panGesture,
      scrollContentHeight,
      scrollLayoutHeight,
      scrollOffsetY,
      sheetGestureOnCard,
      touchStartedInScroll,
      visible,
    ],
  );

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const motionStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.get(),
    transform: [{ translateY: translateY.get() }, { scale: cardScale.get() }],
  }));

  const layoutTransition =
    effectiveLayoutAnimated && !reducedMotion
      ? LinearTransition.duration(SHEET_LAYOUT_MS).easing(Easing.out(Easing.cubic))
      : undefined;

  const useSettledStaticStyle = visible && settledVariant === variant && !isDraggingSheet;

  return {
    rendered,
    useSettledStaticStyle,
    effectiveExpanded,
    effectiveToggleExpand,
    layoutTransition,
    sheetCardRef,
    sheetGestureOnCard,
    sheetGestureOnHandle,
    panGesture,
    sheetScrollContextValue,
    backdropStyle,
    motionStyle,
  };
}
