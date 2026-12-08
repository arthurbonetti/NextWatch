import { Image } from 'expo-image';

import { useTheme } from '@/contexts/ThemeContext';

const WORDMARK_LIGHT_SOURCE = require('@/assets/brand/nextwatch-claro.svg');
const WORDMARK_DARK_SOURCE = require('@/assets/brand/nextwatch-escuro.svg');

/**
 * Proporção exata do viewBox vetorial (6885 / 765 = 9).
 */
export const WORDMARK_ASPECT_RATIO = 6885 / 765;

type NextWatchWordmarkProps = {
  height?: number;
};

/**
 * Wordmark vetorial "NEXTWATCH" com paridade geométrica e cromática entre os temas claro e escuro.
 */
export function NextWatchWordmark({ height = 17 }: NextWatchWordmarkProps) {
  const { isDark } = useTheme();
  const width = Math.round(height * WORDMARK_ASPECT_RATIO);

  return (
    <Image
      accessible
      accessibilityLabel="NextWatch"
      source={isDark ? WORDMARK_DARK_SOURCE : WORDMARK_LIGHT_SOURCE}
      style={{ width, height }}
      contentFit="contain"
      transition={0}
      recyclingKey={isDark ? 'dark' : 'light'}
    />
  );
}
