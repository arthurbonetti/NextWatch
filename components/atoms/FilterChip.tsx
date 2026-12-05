import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect } from 'react';
import { AccessibilityRole, Pressable } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { type MaterialIconName } from '@/components/atoms/AppIcon';
import { AppText } from '@/components/atoms/AppText';
import { Theme, THEME } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { triggerSelectionHaptic } from '@/utils/haptics';
import { selectionKeyboardProps } from '@/utils/selectionKeyboard';

type FilterChipProps = {
  label: string;
  icon?: MaterialIconName;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
};

/**
 * Chip padrão de filtro reutilizado nas bottom sheets da Roleta e do Catálogo,
 * com área mínima de 44px, ícone consistente, transição suave e feedback tátil.
 */
export function FilterChip({
  label,
  icon,
  selected,
  disabled = false,
  onPress,
  accessibilityRole = 'button',
  accessibilityLabel,
}: FilterChipProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const checkable = accessibilityRole === 'radio' || accessibilityRole === 'checkbox';
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const progress = useSharedValue(selected ? 1 : 0);

  const unselectedBg = colors.chipBg;
  const selectedBg = colors.chipSelectedBg;
  const unselectedBorder = colors.chipBorder;
  const selectedBorder = colors.chipSelectedBorder;

  useEffect(() => {
    progress.set(
      reducedMotion
        ? selected
          ? 1
          : 0
        : withTiming(selected ? 1 : 0, { duration: THEME.motion.chipColorDurationMs }),
    );
  }, [progress, reducedMotion, selected]);

  const containerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
    backgroundColor: interpolateColor(
      progress.get(),
      [0, 1],
      [unselectedBg, selectedBg],
    ),
    borderColor: interpolateColor(
      progress.get(),
      [0, 1],
      [unselectedBorder, selectedBorder],
    ),
  }), [unselectedBg, selectedBg, unselectedBorder, selectedBorder]);

  const handlePressIn = () => {
    if (reducedMotion) return;
    scale.set(withTiming(0.97, { duration: THEME.motion.pressDurationMs }));
  };

  const handlePressOut = () => {
    if (reducedMotion) return;
    scale.set(withTiming(1, { duration: THEME.motion.pressDurationMs }));
  };

  const handlePress = () => {
    triggerSelectionHaptic();
    onPress();
  };

  return (
    <Pressable
      onPress={handlePress}
      disabled={disabled}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      {...(checkable
        ? selectionKeyboardProps(!disabled && (accessibilityRole !== 'radio' || selected))
        : undefined)}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      aria-disabled={disabled || undefined}
      aria-checked={checkable ? selected : undefined}
      aria-selected={checkable ? undefined : selected}
      style={[styles.pressable, disabled && styles.disabled]}>
      <Animated.View style={[styles.chip, containerAnimatedStyle]}>
        {icon && (
          <MaterialIcons
            name={icon}
            size={16}
            color={selected ? colors.chipSelectedIcon : colors.chipIcon}
          />
        )}
        <AppText
          tipo="legenda"
          peso="forte"
          numberOfLines={1}
          style={[styles.label, selected ? styles.labelSelected : styles.labelUnselected]}>
          {label}
        </AppText>
      </Animated.View>
    </Pressable>
  );
}

const createStyles = (theme: Theme) => ({
  pressable: {
    flexShrink: 0,
  },
  disabled: { opacity: 0.55 },
  chip: {
    minHeight: theme.touchTarget.min,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: theme.spacing.sm,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.base,
  },
  label: {
    fontSize: theme.fontSizes.bodySm,
    lineHeight: theme.lineHeights.bodySm,
  },
  labelUnselected: {
    color: theme.colors.chipText,
  },
  labelSelected: {
    color: theme.colors.chipSelectedText,
  },
});
