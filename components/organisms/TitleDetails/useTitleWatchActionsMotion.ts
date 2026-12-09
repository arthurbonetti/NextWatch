import { useEffect } from 'react';
import {
  Easing,
  Extrapolation,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { THEME } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';

export function useTitleWatchActionsMotion(
  saved: boolean,
  streamingDrawerOpen: boolean,
  presentation: 'card' | 'page',
  watchCtaVisible = true,
) {
  const { colors, isDark } = useTheme();
  const reducedMotion = useReducedMotion();

  const saveProgress = useSharedValue(saved ? 1 : 0);
  const drawerChevronRotation = useSharedValue(0);
  const watchCtaProgress = useSharedValue(watchCtaVisible ? 1 : 0);

  const saveInactiveBg = colors.bgSurfaceAlt;
  const saveActiveBg = isDark ? colors.savedActiveBg : colors.navy;
  const saveInactiveBorder = colors.borderSubtle;
  const saveActiveBorder = isDark ? colors.savedActiveBorder : colors.navy;

  useEffect(() => {
    saveProgress.set(
      reducedMotion
        ? saved
          ? 1
          : 0
        : withTiming(saved ? 1 : 0, presentation === 'card'
          ? { duration: 150 }
          : { duration: 180, easing: Easing.out(Easing.cubic) }),
    );
  }, [presentation, reducedMotion, saveProgress, saved]);

  useEffect(() => {
    drawerChevronRotation.set(
      reducedMotion
        ? streamingDrawerOpen
          ? 90
          : 0
        : withTiming(streamingDrawerOpen ? 90 : 0, {
            duration: 240,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
          }),
    );
  }, [drawerChevronRotation, reducedMotion, streamingDrawerOpen]);

  useEffect(() => {
    const target = watchCtaVisible ? 1 : 0;
    watchCtaProgress.set(
      reducedMotion
        ? target
        : withTiming(target, {
            duration: 220,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
          }),
    );
  }, [reducedMotion, watchCtaProgress, watchCtaVisible]);

  const saveButtonAnimatedStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      saveProgress.get(),
      [0, 1],
      [saveInactiveBg, saveActiveBg],
    ),
    borderColor: interpolateColor(
      saveProgress.get(),
      [0, 1],
      [saveInactiveBorder, saveActiveBorder],
    ),
  }), [saveInactiveBg, saveActiveBg, saveInactiveBorder, saveActiveBorder]);

  const drawerChevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${drawerChevronRotation.get()}deg` }],
  }));

  const saveButtonFlexStyle = useAnimatedStyle(() => ({
    flexGrow: 1 - watchCtaProgress.get(),
  }));

  const watchCtaAnimatedStyle = useAnimatedStyle(() => {
    const progress = watchCtaProgress.get();
    return {
      flexGrow: progress,
      marginLeft: progress * THEME.spacing.sm,
      opacity: interpolate(progress, [0.3, 1], [0, 1], Extrapolation.CLAMP),
      transform: [{ translateX: (1 - progress) * 10 }],
    };
  });

  return {
    reducedMotion,
    saveButtonAnimatedStyle,
    drawerChevronStyle,
    saveButtonFlexStyle,
    watchCtaAnimatedStyle,
  };
}
