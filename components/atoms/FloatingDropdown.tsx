import { type ReactNode, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { ModalPortal } from '@/components/atoms/ModalPortal';
import { CLOSE_EASING, OPEN_EASING } from '@/constants/animations';
import type { Theme } from '@/constants/theme';
import { useThemedStyles } from '@/contexts/ThemeContext';
import { computeDropdownPlacement, type DropdownAnchorRect } from '@/utils/dropdownPlacement';

const DROPDOWN_OPEN_MS = 170;
const DROPDOWN_CLOSE_MS = 130;
const DROPDOWN_OFFSET_PX = 6;
const DROPDOWN_GAP_PX = 6;
const DROPDOWN_MARGIN_PX = 12;

type FloatingDropdownProps = {
  open: boolean;
  triggerRef: RefObject<View | null>;
  onClose: () => void;
  dialogLabel: string;
  closeLabel: string;
  estimatedHeight: number;
  children: ReactNode;
};

export function FloatingDropdown({
  open,
  triggerRef,
  onClose,
  dialogLabel,
  closeLabel,
  estimatedHeight,
  children,
}: FloatingDropdownProps) {
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight, fontScale } = useWindowDimensions();
  const reducedMotion = useReducedMotion();

  const [anchor, setAnchor] = useState<DropdownAnchorRect | null>(null);
  const [overlayOrigin, setOverlayOrigin] = useState({ x: 0, y: 0 });
  const [overlaySize, setOverlaySize] = useState<{ width: number; height: number } | null>(null);
  const [measuredMenuHeight, setMeasuredMenuHeight] = useState<number | null>(null);
  const rendered = anchor !== null;

  const overlayRef = useRef<View>(null);
  const isMountedRef = useRef(true);
  const measureTokenRef = useRef(0);
  const transitionTokenRef = useRef(0);
  const wasOpenRef = useRef(false);
  const lastDirectionRef = useRef<'bottom' | 'top'>('bottom');

  const menuOpacity = useSharedValue(0);
  const menuScale = useSharedValue(0.98);
  const menuTranslateY = useSharedValue(-DROPDOWN_OFFSET_PX);

  if (!open && rendered && reducedMotion) {
    setAnchor(null);
    setMeasuredMenuHeight(null);
  }

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handleCloseComplete = useCallback((token: number) => {
    if (!isMountedRef.current || token !== transitionTokenRef.current) return;
    setAnchor(null);
    setMeasuredMenuHeight(null);
  }, []);

  useEffect(() => {
    const trigger = triggerRef.current;
    if (!open || !trigger) return;
    const token = ++measureTokenRef.current;
    trigger.measureInWindow((x, y, width, height) => {
      if (!isMountedRef.current || token !== measureTokenRef.current) return;
      if (width <= 0 || height <= 0) {
        onClose();
        return;
      }
      setAnchor({ x, y, width, height });
    });
    return () => { measureTokenRef.current += 1; };
  }, [onClose, open, overlaySize, triggerRef, windowHeight, windowWidth]);

  const estimatedMenuHeight = Math.ceil(estimatedHeight * Math.max(1, fontScale));

  const placement = useMemo(() => {
    if (!anchor) return null;
    return computeDropdownPlacement({
      anchor: {
        x: anchor.x - overlayOrigin.x,
        y: anchor.y - overlayOrigin.y,
        width: anchor.width,
        height: anchor.height,
      },
      viewportWidth: overlaySize?.width ?? windowWidth,
      viewportHeight: overlaySize?.height ?? windowHeight,
      menuHeight: measuredMenuHeight ?? estimatedMenuHeight,
      topInset: Math.max(0, insets.top - overlayOrigin.y) + DROPDOWN_MARGIN_PX,
      bottomInset: Math.max(0, insets.bottom) + DROPDOWN_MARGIN_PX,
      gap: DROPDOWN_GAP_PX,
      horizontalMargin: DROPDOWN_MARGIN_PX,
    });
  }, [
    anchor,
    estimatedMenuHeight,
    insets.bottom,
    insets.top,
    measuredMenuHeight,
    overlayOrigin.x,
    overlayOrigin.y,
    overlaySize?.height,
    overlaySize?.width,
    windowHeight,
    windowWidth,
  ]);

  const placementDirection = placement?.placement ?? 'bottom';

  useEffect(() => {
    if (!rendered) {
      wasOpenRef.current = false;
      return;
    }

    if (open) {
      if (wasOpenRef.current) return;
      wasOpenRef.current = true;
      lastDirectionRef.current = placementDirection;
      const offset = placementDirection === 'top' ? DROPDOWN_OFFSET_PX : -DROPDOWN_OFFSET_PX;
      transitionTokenRef.current += 1;

      cancelAnimation(menuOpacity);
      cancelAnimation(menuScale);
      cancelAnimation(menuTranslateY);

      if (reducedMotion) {
        menuOpacity.set(1);
        menuScale.set(1);
        menuTranslateY.set(0);
        return;
      }

      menuOpacity.set(0);
      menuScale.set(0.98);
      menuTranslateY.set(offset);

      menuOpacity.set(withTiming(1, { duration: DROPDOWN_OPEN_MS, easing: OPEN_EASING }));
      menuScale.set(withTiming(1, { duration: DROPDOWN_OPEN_MS, easing: OPEN_EASING }));
      menuTranslateY.set(withTiming(0, { duration: DROPDOWN_OPEN_MS, easing: OPEN_EASING }));
      return;
    }

    wasOpenRef.current = false;
    const token = ++transitionTokenRef.current;
    cancelAnimation(menuOpacity);
    cancelAnimation(menuScale);
    cancelAnimation(menuTranslateY);

    if (reducedMotion) return;

    const offset = lastDirectionRef.current === 'top' ? DROPDOWN_OFFSET_PX : -DROPDOWN_OFFSET_PX;
    menuOpacity.set(
      withTiming(0, { duration: DROPDOWN_CLOSE_MS, easing: CLOSE_EASING }, (finished) => {
        if (finished) {
          scheduleOnRN(handleCloseComplete, token);
        }
      }),
    );
    menuScale.set(withTiming(0.98, { duration: DROPDOWN_CLOSE_MS, easing: CLOSE_EASING }));
    menuTranslateY.set(withTiming(offset, { duration: DROPDOWN_CLOSE_MS, easing: CLOSE_EASING }));
  }, [
    handleCloseComplete,
    open,
    menuOpacity,
    menuScale,
    menuTranslateY,
    placementDirection,
    reducedMotion,
    rendered,
  ]);

  const menuAnimatedStyle = useAnimatedStyle(() => ({
    opacity: menuOpacity.get(),
    transform: [{ translateY: menuTranslateY.get() }, { scale: menuScale.get() }],
  }));

  const handleOverlayLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setOverlaySize((prev) =>
      prev && Math.abs(prev.width - width) < 0.5 && Math.abs(prev.height - height) < 0.5
        ? prev
        : { width, height },
    );

    overlayRef.current?.measureInWindow((ox, oy) => {
      if (!isMountedRef.current) return;
      setOverlayOrigin((prev) =>
        Math.abs(ox - prev.x) < 0.5 && Math.abs(oy - prev.y) < 0.5
          ? prev
          : { x: ox, y: oy },
      );
    });
  }, []);

  const handleMenuContentLayout = useCallback((event: LayoutChangeEvent) => {
    const { height } = event.nativeEvent.layout;
    if (height <= 0) return;
    const nextHeight = Math.ceil(height) + 2;
    setMeasuredMenuHeight((prev) =>
      prev !== null && Math.abs(prev - nextHeight) < 1 ? prev : nextHeight,
    );
  }, []);

  if (!placement) return null;

  return (
    <ModalPortal
      dialogLabel={dialogLabel}
      interactive={open}
      onBackPress={onClose}
      returnFocusRef={triggerRef}>
      <View
        ref={overlayRef}
        collapsable={false}
        style={styles.overlayRoot}
        onLayout={handleOverlayLayout}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
        />
        <Animated.View
          style={[
            styles.dropdownAnchor,
            {
              left: placement.left,
              width: placement.width,
              top: placement.top,
              bottom: placement.bottom,
              maxHeight: placement.maxHeight,
            },
            menuAnimatedStyle,
          ]}>
          <View style={[styles.dropdownCard, { maxHeight: placement.maxHeight }]}>
            <ScrollView
              bounces={false}
              overScrollMode="never"
              nestedScrollEnabled
              scrollEnabled={placement.scrollable}
              showsVerticalScrollIndicator={placement.scrollable}
              style={styles.dropdownScroll}>
              <View onLayout={handleMenuContentLayout}>
                {children}
              </View>
            </ScrollView>
          </View>
        </Animated.View>
      </View>
    </ModalPortal>
  );
}

const createStyles = (theme: Theme) => ({
  overlayRoot: {
    ...StyleSheet.absoluteFill,
  },
  dropdownAnchor: {
    position: 'absolute' as const,
  },
  dropdownCard: {
    flexShrink: 1,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.isDark ? theme.colors.bgSurfaceAlt : theme.colors.bgSurface,
    borderWidth: 1,
    borderColor: theme.isDark ? theme.colors.borderMedium : theme.colors.borderSubtle,
    overflow: 'hidden' as const,
    boxShadow: theme.isDark
      ? '0px 12px 28px rgba(0, 0, 0, 0.55)'
      : '0px 12px 28px rgba(24, 34, 48, 0.16)',
  },
  dropdownScroll: {
    flexGrow: 0,
  },
});
