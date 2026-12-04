import { BlurView } from 'expo-blur';
import {
  createContext,
  forwardRef,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  KeyboardAvoidingView,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  ScrollViewProps,
  StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';
import {
  Gesture,
  GestureDetector,
  type GestureType,
  PointerType,
  ScrollView as GHScrollView,
  State,
} from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  LinearTransition,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { ModalPortal, type ModalFocusRef } from '@/components/atoms/ModalPortal';
import { Theme, THEME, withAlpha } from '@/constants/theme';
import { useThemedStyles } from '@/contexts/ThemeContext';
import { resolveSheetPanActivation, resolveSheetPanEndAction } from '@/utils/sheetDragGesture';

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

type AnimatedModalShellProps = {
  visible: boolean;
  onClose: () => void;
  dialogLabel: string;
  initialFocusRef?: ModalFocusRef;
  returnFocusRef?: ModalFocusRef;
  onSheetDismiss?: () => void;
  onRequestClose?: () => void;
  variant?: ModalShellVariant;
  children: ReactNode;
  overlayChildren?: ReactNode;
  maxWidth?: number;
  maxHeight?: number | `${number}%`;
  backdropDismissible?: boolean;
  backdropAccessibilityLabel?: string;
  keyboardAvoiding?: boolean;
  scrollable?: boolean;
  scrollContentStyle?: StyleProp<ViewStyle>;
  showSheetHandle?: boolean;
  enableSheetDrag?: boolean;
  expandableSheet?: boolean;
  dragEntireSheet?: boolean;
  onSwipeExpandChange?: (expanded: boolean) => void;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  handleAccessibilityLabel?: string;
  layoutAnimated?: boolean;
  sheetStyle?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
};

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

type SheetScrollContextValue = {
  panGesture: GestureType;
  sheetDragEnabled: boolean;
  scrollOffsetY: SharedValue<number>;
  scrollLayoutHeight: SharedValue<number>;
  scrollContentHeight: SharedValue<number>;
  touchStartedInScroll: SharedValue<boolean>;
};

const SheetScrollContext = createContext<SheetScrollContextValue | null>(null);
const scrollWrapperStyles = StyleSheet.create({
  wrapper: {
    flexShrink: 1,
    minHeight: 0,
  },
});

/**
 * ScrollView coordenada com o gesto de arrastar do AnimatedModalShell:
 * rola normalmente quando há conteúdo para cima/baixo e libera o arraste
 * do modal para baixo quando o scroll já está no topo ou sem overflow.
 */
export const ModalSheetScrollView = forwardRef<ScrollView, ScrollViewProps>(
  function ModalSheetScrollView(
    { onScroll, onLayout, onContentSizeChange, scrollEventThrottle, ...rest },
    ref,
  ) {
    const context = useContext(SheetScrollContext);
    const panGesture = context?.panGesture;
    const scrollOffsetY = context?.scrollOffsetY;
    const scrollLayoutHeight = context?.scrollLayoutHeight;
    const scrollContentHeight = context?.scrollContentHeight;
    const touchStartedInScroll = context?.touchStartedInScroll;
    const webWrapRef = useRef<View>(null);
    const localScrollRef = useRef<ScrollView | null>(null);

    const setScrollRef = useCallback(
      (instance: ScrollView | null) => {
        localScrollRef.current = instance;
        if (typeof ref === 'function') {
          ref(instance);
        } else if (ref) {
          ref.current = instance;
        }
      },
      [ref],
    );

    const syncWebTouchAction = useCallback(() => {
      if (Platform.OS !== 'web' || !context) return;
      const wrapEl = webWrapRef.current as unknown as HTMLElement | null;
      const scrollInstance = localScrollRef.current as unknown as {
        getScrollableNode?: () => unknown;
      } | null;
      const scrollEl =
        (scrollInstance?.getScrollableNode?.() as HTMLElement | undefined) ??
        (wrapEl?.firstElementChild as HTMLElement | null);
      if (!scrollEl?.style) return;

      scrollEl.style.overscrollBehaviorY = 'contain';
      if (!context.sheetDragEnabled) {
        scrollEl.style.touchAction = 'auto';
        return;
      }

      const layoutH = context.scrollLayoutHeight.get();
      const contentH = context.scrollContentHeight.get();
      const hasOverflow = layoutH > 0 && contentH > layoutH + 2;
      if (!hasOverflow) {
        scrollEl.style.touchAction = 'none';
        return;
      }
      if (context.scrollOffsetY.get() <= 2) {
        const supportsPanDown =
          typeof CSS !== 'undefined' &&
          typeof CSS.supports === 'function' &&
          CSS.supports('touch-action', 'pan-down');
        scrollEl.style.touchAction = supportsPanDown ? 'pan-down' : 'pan-y';
        return;
      }
      scrollEl.style.touchAction = 'pan-y';
    }, [context]);

    useEffect(() => {
      if (!scrollOffsetY || !scrollLayoutHeight || !scrollContentHeight || !touchStartedInScroll) {
        return;
      }
      return () => {
        scrollOffsetY.set(0);
        scrollLayoutHeight.set(0);
        scrollContentHeight.set(0);
        touchStartedInScroll.set(false);
      };
    }, [scrollContentHeight, scrollLayoutHeight, scrollOffsetY, touchStartedInScroll]);

    useEffect(() => {
      if (Platform.OS !== 'web' || !touchStartedInScroll) return;
      const node = webWrapRef.current as unknown as HTMLElement | null;
      if (!node?.addEventListener) return;

      syncWebTouchAction();
      const handlePointerDownCapture = () => {
        touchStartedInScroll.set(true);
      };
      node.addEventListener('pointerdown', handlePointerDownCapture, true);
      return () => {
        node.removeEventListener('pointerdown', handlePointerDownCapture, true);
      };
    }, [syncWebTouchAction, touchStartedInScroll]);

    const scrollTouchTracker = useMemo(() => {
      const manual = Gesture.Manual();
      if (!panGesture || !touchStartedInScroll) return manual;

      // Captura apenas a SharedValue fora do contexto para não copiar `panGesture` no Worklets.
      return manual
        .simultaneousWithExternalGesture(panGesture)
        .onTouchesDown(() => {
          'worklet';
          touchStartedInScroll.set(true);
        })
        .onFinalize(() => {
          'worklet';
          touchStartedInScroll.set(false);
        });
    }, [panGesture, touchStartedInScroll]);

    const handleScroll = useCallback(
      (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        if (context) {
          context.scrollOffsetY.set(Math.max(0, event.nativeEvent.contentOffset.y));
          context.scrollLayoutHeight.set(event.nativeEvent.layoutMeasurement.height);
          context.scrollContentHeight.set(event.nativeEvent.contentSize.height);
          syncWebTouchAction();
        }
        onScroll?.(event);
      },
      [context, onScroll, syncWebTouchAction],
    );

    const handleLayout = useCallback(
      (event: LayoutChangeEvent) => {
        if (context) {
          context.scrollLayoutHeight.set(event.nativeEvent.layout.height);
          syncWebTouchAction();
        }
        onLayout?.(event);
      },
      [context, onLayout, syncWebTouchAction],
    );

    const handleContentSizeChange = useCallback(
      (width: number, height: number) => {
        if (context) {
          context.scrollContentHeight.set(height);
          syncWebTouchAction();
        }
        onContentSizeChange?.(width, height);
      },
      [context, onContentSizeChange, syncWebTouchAction],
    );

    if (!context) {
      return (
        <ScrollView
          ref={setScrollRef}
          scrollEventThrottle={scrollEventThrottle ?? 16}
          onScroll={handleScroll}
          onLayout={handleLayout}
          onContentSizeChange={handleContentSizeChange}
          {...rest}
        />
      );
    }

    if (Platform.OS === 'web') {
      return (
        <View ref={webWrapRef} collapsable={false} style={scrollWrapperStyles.wrapper}>
          <ScrollView
            ref={setScrollRef}
            scrollEventThrottle={scrollEventThrottle ?? 16}
            onScroll={handleScroll}
            onLayout={handleLayout}
            onContentSizeChange={handleContentSizeChange}
            {...rest}
          />
        </View>
      );
    }

    return (
      <GestureDetector gesture={scrollTouchTracker}>
        <View collapsable={false} style={scrollWrapperStyles.wrapper}>
          <GHScrollView
            ref={setScrollRef}
            disallowInterruption={false}
            shouldCancelWhenOutside={false}
            scrollEventThrottle={scrollEventThrottle ?? 16}
            onScroll={handleScroll}
            onLayout={handleLayout}
            onContentSizeChange={handleContentSizeChange}
            {...rest}
          />
        </View>
      </GestureDetector>
    );
  },
);

/**
 * Container global de modal do aplicativo com backdrop BlurView,
 * entrada suave sem bounce, e suporte a bottom sheet com gesto de arrastar.
 */
export function AnimatedModalShell({
  visible,
  onClose,
  dialogLabel,
  initialFocusRef,
  returnFocusRef,
  onSheetDismiss,
  onRequestClose,
  variant = 'center',
  children,
  overlayChildren,
  maxWidth,
  maxHeight,
  backdropDismissible = true,
  backdropAccessibilityLabel = 'Fechar modal',
  keyboardAvoiding = false,
  scrollable = false,
  scrollContentStyle,
  showSheetHandle = true,
  enableSheetDrag = true,
  expandableSheet = false,
  dragEntireSheet = true,
  onSwipeExpandChange,
  isExpanded = false,
  onToggleExpand,
  handleAccessibilityLabel = 'Arrastar ou tocar para ajustar painel',
  layoutAnimated = false,
  sheetStyle,
  contentContainerStyle,
}: AnimatedModalShellProps) {
  const styles = useThemedStyles(createStyles);
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [internalExpanded, setInternalExpanded] = useState(false);
  const [visualViewportHeight, setVisualViewportHeight] = useState<number>();

  useEffect(() => {
    if (!visible || !keyboardAvoiding || Platform.OS !== 'web' || !window.visualViewport) return;
    const viewport = window.visualViewport;
    const handleResize = () => setVisualViewportHeight(viewport.height);
    handleResize();
    viewport.addEventListener('resize', handleResize);
    return () => viewport.removeEventListener('resize', handleResize);
  }, [keyboardAvoiding, visible]);

  const [rendered, setRendered] = useState(visible);
  if (visible && !rendered) {
    setRendered(true);
  } else if (!visible && rendered && reducedMotion) {
    setRendered(false);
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
    onCloseRef.current = onClose;
    onSheetDismissRef.current = onSheetDismiss;
    swipeExpandChangeRef.current = effectiveSwipeExpandChange;
  }, [effectiveSwipeExpandChange, onClose, onSheetDismiss, visible]);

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

  const handleExitComplete = useCallback((token: number) => {
    if (token !== closeTokenRef.current || isVisibleRef.current) return;
    setRendered(false);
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

    if (visible) {
      const justOpened = !wasVisibleRef.current;
      const variantChanged = prevVariantRef.current !== variant;
      wasVisibleRef.current = true;
      prevVariantRef.current = variant;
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
        return;
      }

      if (justOpened) {
        backdropOpacity.set(0);
        backdropOpacity.set(
          withTiming(1, { duration: THEME.motion.backdropFadeMs, easing: Easing.out(Easing.cubic) }),
        );

        if (variant === 'sheet') {
          cardScale.set(1);
          cardOpacity.set(0);
          translateY.set(SHEET_ENTER_OFFSET);
          cardOpacity.set(withTiming(1, { duration: 120, easing: Easing.out(Easing.cubic) }));
          translateY.set(withTiming(0, { duration: SHEET_ENTER_MS, easing: Easing.out(Easing.cubic) }));
        } else {
          translateY.set(CENTER_ENTER_OFFSET);
          cardScale.set(0.92);
          cardOpacity.set(0);
          translateY.set(withTiming(0, { duration: CENTER_ENTER_MS, easing: Easing.out(Easing.cubic) }));
          cardScale.set(withTiming(1, { duration: CENTER_ENTER_MS, easing: Easing.out(Easing.cubic) }));
          cardOpacity.set(
            withTiming(1, { duration: THEME.motion.backdropFadeMs, easing: Easing.out(Easing.cubic) }),
          );
        }
        return;
      }

      if (variantChanged) {
        translateY.set(0);
        cardOpacity.set(1);
        cardScale.set(0.96);
        cardScale.set(withTiming(1, { duration: CENTER_ENTER_MS, easing: Easing.out(Easing.cubic) }));
      }
      return;
    }

    wasVisibleRef.current = false;
    prevVariantRef.current = variant;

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
      return;
    }

    const exitDuration = THEME.motion.modalExitMs;

    cancelAnimation(backdropOpacity);
    cancelAnimation(cardOpacity);
    cancelAnimation(cardScale);
    cancelAnimation(translateY);

    backdropOpacity.set(withTiming(0, { duration: exitDuration, easing: Easing.in(Easing.cubic) }));

    if (variant === 'sheet') {
      const exitOffset = Math.max(140, Math.round(windowHeight * 0.28));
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
  }, [
    backdropOpacity,
    cardOpacity,
    cardScale,
    dismissedBySwipe,
    handleExitComplete,
    hasDragged,
    reducedMotion,
    rendered,
    translateY,
    variant,
    visible,
    windowHeight,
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
          if (hasDragged.get() && !dismissedBySwipe.get()) {
            hasDragged.set(false);
            backdropOpacity.set(withTiming(1, { duration: 120 }));
            translateY.set(withTiming(0, { duration: SHEET_SNAP_MS, easing: Easing.out(Easing.cubic) }));
          }
        }),
    [
      backdropOpacity,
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

  const resolvedMaxWidth = maxWidth ?? (variant === 'sheet' ? 640 : 460);
  const expandableDefaultHeight = Math.min(Math.round(windowHeight * 0.78), 660);
  const expandableFullHeight = Math.min(Math.round(windowHeight * 0.92), 780);
  const rawMaxHeight =
    maxHeight ??
    (variant === 'sheet'
      ? expandableSheet
        ? effectiveExpanded
          ? expandableFullHeight
          : expandableDefaultHeight
        : Math.round(windowHeight * 0.88)
      : '90%');
  const resolvedMaxHeight =
    typeof rawMaxHeight === 'number'
      ? rawMaxHeight
      : Math.round((windowHeight * Number.parseFloat(rawMaxHeight)) / 100);

  const layoutTransition =
    effectiveLayoutAnimated && !reducedMotion
      ? LinearTransition.duration(SHEET_LAYOUT_MS).easing(Easing.out(Easing.cubic))
      : undefined;

  if (!rendered) return null;

  const handleNode =
    variant === 'sheet' && showSheetHandle ? (
      effectiveToggleExpand ? (
        <Pressable
          onPress={effectiveToggleExpand}
          style={styles.dragZone}
          accessibilityRole="button"
          accessibilityLabel={handleAccessibilityLabel}>
          <View style={styles.sheetHandle} />
        </Pressable>
      ) : (
        <View style={styles.dragZone}>
          <View style={styles.sheetHandle} />
        </View>
      )
    ) : null;

  const cardNode = (
    <Animated.View
      ref={sheetGestureOnCard ? sheetCardRef : undefined}
      style={[
        variant === 'sheet'
          ? [
              styles.sheetContainer,
              {
                maxWidth: resolvedMaxWidth,
                maxHeight: resolvedMaxHeight,
                paddingBottom: Math.max(THEME.spacing.s24, insets.bottom + THEME.spacing.base),
              },
              sheetStyle,
            ]
          : [
              styles.centerContainer,
              {
                maxWidth: resolvedMaxWidth,
                maxHeight: resolvedMaxHeight,
              },
            ],
        contentContainerStyle,
        motionStyle,
      ]}>
      <SheetScrollContext.Provider value={sheetScrollContextValue}>
        {sheetGestureOnHandle && handleNode ? (
          <GestureDetector gesture={panGesture}>{handleNode}</GestureDetector>
        ) : (
          handleNode
        )}
        {scrollable ? (
          <ModalSheetScrollView
            tabIndex={Platform.OS === 'web' ? 0 : undefined}
            style={styles.scrollBody}
            contentContainerStyle={scrollContentStyle}
            keyboardShouldPersistTaps="handled"
            bounces={false}>
            {children}
          </ModalSheetScrollView>
        ) : (
          children
        )}
      </SheetScrollContext.Provider>
    </Animated.View>
  );

  const stageCard = sheetGestureOnCard ? (
    <GestureDetector gesture={panGesture}>{cardNode}</GestureDetector>
  ) : (
    cardNode
  );

  const stageBody = (
    <View
      style={[
        styles.stage,
        variant === 'sheet' ? styles.stageBottom : styles.stageCenter,
        variant === 'center' && {
          paddingTop: Math.max(THEME.spacing.s20, insets.top),
          paddingBottom: Math.max(THEME.spacing.s20, insets.bottom),
        },
        keyboardAvoiding && Platform.OS === 'web' && { maxHeight: visualViewportHeight },
      ]}>
      {backdropDismissible && (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={backdropAccessibilityLabel}
        />
      )}

      <Animated.View
        layout={layoutTransition}
        style={[styles.layoutWrapper, { maxWidth: resolvedMaxWidth, maxHeight: resolvedMaxHeight }]}>
        {stageCard}
      </Animated.View>
    </View>
  );

  return (
    <ModalPortal
      dialogLabel={dialogLabel}
      initialFocusRef={initialFocusRef}
      returnFocusRef={returnFocusRef}
      onBackPress={visible ? (onRequestClose ?? onClose) : undefined}>
      <View style={[styles.root, { pointerEvents: visible ? 'auto' : 'none' }]}>
        <Animated.View style={[styles.backdropContainer, backdropStyle, { pointerEvents: 'none' }]}>
          {Platform.OS !== 'android' && (
            <BlurView intensity={32} tint="dark" style={StyleSheet.absoluteFill} />
          )}
          <View
            style={[
              StyleSheet.absoluteFill,
              styles.backdropScrim,
              Platform.OS === 'android' && styles.backdropScrimSolid,
            ]}
          />
        </Animated.View>

        {keyboardAvoiding && Platform.OS !== 'web' ? (
          <KeyboardAvoidingView
            style={styles.root}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            {stageBody}
          </KeyboardAvoidingView>
        ) : (
          stageBody
        )}

        {overlayChildren}
      </View>
    </ModalPortal>
  );
}

const createStyles = (theme: Theme) => ({
  root: {
    flex: 1,
  },
  backdropContainer: {
    ...StyleSheet.absoluteFill,
  },
  backdropScrim: {
    backgroundColor: theme.colors.backdropOverlay,
  },
  backdropScrimSolid: {
    backgroundColor: theme.isDark
      ? theme.colors.backdropDark
      : withAlpha(theme.colors.navy, 0.68),
  },
  stage: {
    flex: 1,
  },
  stageBottom: {
    justifyContent: 'flex-end' as const,
  },
  stageCenter: {
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    paddingHorizontal: theme.spacing.xxl,
  },
  layoutWrapper: {
    width: '100%' as const,
    alignSelf: 'center' as const,
    flexShrink: 1,
    minHeight: 0,
  },
  sheetContainer: {
    flexShrink: 1,
    minHeight: 0,
    width: '100%' as const,
    alignSelf: 'center' as const,
    backgroundColor: theme.colors.bgSurface,
    borderTopLeftRadius: theme.radius.sheet,
    borderTopRightRadius: theme.radius.sheet,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: theme.colors.borderSubtle,
    paddingHorizontal: theme.spacing.s22,
    overflow: 'hidden' as const,
  },
  centerContainer: {
    flexShrink: 1,
    minHeight: 0,
    width: '100%' as const,
  },
  scrollBody: {
    flexGrow: 0,
    flexShrink: 1,
    minHeight: 0,
  },
  dragZone: {
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing.base,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  sheetHandle: {
    width: 42,
    height: 4,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.handle,
  },
});
