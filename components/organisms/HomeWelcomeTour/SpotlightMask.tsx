import { type ReactNode, useEffect, useRef } from 'react';
import { Pressable, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { useThemedStyles } from '@/contexts/ThemeContext';
import type { ClampedSpotlightRect, HomeTourStepDefinition } from '@/utils/welcomeTour';

import { createStyles } from './styles';

const SPOTLIGHT_MOVE_MS = 240;

type SpotlightMotionOptions = {
  visible: boolean;
  activeStep: HomeTourStepDefinition | null;
  clampedCutout: ClampedSpotlightRect | null;
  reducedMotion: boolean;
};

export function useSpotlightMotion({
  visible,
  activeStep,
  clampedCutout,
  reducedMotion,
}: SpotlightMotionOptions) {
  const hasMeasuredHoleRef = useRef(false);

  const holeX = useSharedValue(0);
  const holeY = useSharedValue(0);
  const holeW = useSharedValue(0);
  const holeH = useSharedValue(0);
  const holeR = useSharedValue(0);
  const haloOpacity = useSharedValue(0.6);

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

  return {
    topScrimStyle,
    bottomScrimStyle,
    leftScrimStyle,
    rightScrimStyle,
    spotlightRingStyle,
    spotlightHaloStyle,
  };
}

type SpotlightMaskProps = {
  interactive: boolean;
  clampedCutout: ClampedSpotlightRect;
  backdropFadeStyle: ReturnType<typeof useAnimatedStyle<{ opacity: number }>>;
  motion: ReturnType<typeof useSpotlightMotion>;
  onCutoutPress: () => void;
  cutoutLabel: string;
  children: ReactNode;
};

export function SpotlightMask({
  interactive,
  clampedCutout,
  backdropFadeStyle,
  motion,
  onCutoutPress,
  cutoutLabel,
  children,
}: SpotlightMaskProps) {
  const styles = useThemedStyles(createStyles);
  const {
    topScrimStyle,
    bottomScrimStyle,
    leftScrimStyle,
    rightScrimStyle,
    spotlightRingStyle,
    spotlightHaloStyle,
  } = motion;

  return (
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

      {interactive ? (
        <Animated.View
          style={[styles.spotlightHalo, spotlightHaloStyle, { pointerEvents: 'none' }]}
        />
      ) : null}

      <Animated.View
        style={[styles.spotlightRing, spotlightRingStyle, { pointerEvents: 'none' }]}
      />

      <Pressable
        onPress={onCutoutPress}
        accessibilityRole="button"
        accessibilityLabel={cutoutLabel}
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
      {children}
    </View>
  );
}
