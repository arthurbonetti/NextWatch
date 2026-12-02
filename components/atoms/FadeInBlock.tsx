import { useFocusEffect } from 'expo-router';
import { ReactNode, useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, LayoutChangeEvent, Platform, StyleProp, ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

type FadeInBlockProps = {
  children: ReactNode;
  delay?: number;
  duration?: number;
  offsetY?: number;
  onLayout?: (event: LayoutChangeEvent) => void;
  style?: StyleProp<ViewStyle>;
};

/**
 * Animates a subtle fade and upward slide whenever the parent screen gains focus.
 */
export function FadeInBlock({
  children,
  delay = 0,
  duration = 220,
  offsetY = 10,
  onLayout,
  style,
}: FadeInBlockProps) {
  const initialReducedMotion = useReducedMotion();
  const [reducedMotion, setReducedMotion] = useState(initialReducedMotion);
  const [opacity] = useState(() => new Animated.Value(1));
  const [translateY] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let active = true;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active) setReducedMotion(enabled);
    });
    return () => {
      active = false;
      subscription?.remove();
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (reducedMotion) {
        opacity.setValue(1);
        translateY.setValue(0);
        return;
      }

      opacity.setValue(0);
      translateY.setValue(offsetY);

      const useNativeDriver = Platform.OS !== 'web';
      const animation = Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration,
          delay,
          easing: Easing.out(Easing.cubic),
          useNativeDriver,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration,
          delay,
          easing: Easing.out(Easing.cubic),
          useNativeDriver,
        }),
      ]);

      animation.start();

      return () => {
        animation.stop();
      };
    }, [delay, duration, offsetY, opacity, reducedMotion, translateY]),
  );

  return (
    <Animated.View
      onLayout={onLayout}
      style={[
        style,
        {
          opacity: reducedMotion ? 1 : opacity,
          transform: [{ translateY: reducedMotion ? 0 : translateY }],
        },
      ]}>
      {children}
    </Animated.View>
  );
}
