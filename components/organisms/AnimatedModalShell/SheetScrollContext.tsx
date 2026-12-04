import { createContext, forwardRef, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  ScrollView,
  ScrollViewProps,
  StyleSheet,
  View,
} from 'react-native';
import {
  Gesture,
  GestureDetector,
  type GestureType,
  ScrollView as GHScrollView,
} from 'react-native-gesture-handler';
import type { SharedValue } from 'react-native-reanimated';

export type SheetScrollContextValue = {
  panGesture: GestureType;
  sheetDragEnabled: boolean;
  scrollOffsetY: SharedValue<number>;
  scrollLayoutHeight: SharedValue<number>;
  scrollContentHeight: SharedValue<number>;
  touchStartedInScroll: SharedValue<boolean>;
};

export const SheetScrollContext = createContext<SheetScrollContextValue | null>(null);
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
