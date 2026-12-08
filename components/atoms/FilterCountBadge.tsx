import { View } from 'react-native';

import { AppText } from '@/components/atoms/AppText';
import { Theme } from '@/constants/theme';
import { useThemedStyles } from '@/contexts/ThemeContext';

type FilterCountBadgeProps = {
  count: number;
  borderColor?: string;
};

/**
 * Numeric badge displayed on filter buttons when one or more filters are active.
 */
export function FilterCountBadge({ count, borderColor }: FilterCountBadgeProps) {
  const styles = useThemedStyles(createStyles);

  if (count <= 0) return null;

  return (
    <View
      style={[
        styles.badge,
        borderColor ? { borderColor } : undefined,
      ]}>
      <AppText peso="forte" tabular style={styles.text}>
        {count}
      </AppText>
    </View>
  );
}

const createStyles = (theme: Theme) => ({
  badge: {
    pointerEvents: 'none' as const,
    position: 'absolute' as const,
    top: -6,
    right: -6,
    zIndex: 2,
    minWidth: 21,
    height: 21,
    paddingHorizontal: 5,
    borderRadius: 10.5,
    borderWidth: 2,
    borderColor: theme.colors.bgPrimary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: '#D94B2B',
  },
  text: {
    color: '#FFFDF8',
    fontSize: 10.5,
    lineHeight: 13,
  },
});
