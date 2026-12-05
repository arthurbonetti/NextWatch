import { Image } from 'expo-image';

import { AppText } from '@/components/atoms/AppText';
import type { Theme } from '@/constants/theme';
import { useThemedStyles } from '@/contexts/ThemeContext';
import type { ContentRating } from '@/utils/contentRating';

// Símbolos oficiais e provisórios do MJSP, distribuídos no portal de classificação indicativa.
const images = {
  L: require('@/assets/images/classification/L.png'),
  '6': require('@/assets/images/classification/6.png'),
  '10': require('@/assets/images/classification/10.png'),
  '12': require('@/assets/images/classification/12.png'),
  '14': require('@/assets/images/classification/14.png'),
  '16': require('@/assets/images/classification/16.png'),
  '18': require('@/assets/images/classification/18.png'),
  AL: require('@/assets/images/classification/AL.png'),
  A6: require('@/assets/images/classification/A6.png'),
  A10: require('@/assets/images/classification/A10.png'),
  A12: require('@/assets/images/classification/A12.png'),
  A14: require('@/assets/images/classification/A14.png'),
  A16: require('@/assets/images/classification/A16.png'),
  A18: require('@/assets/images/classification/A18.png'),
};

type ContentRatingBadgeProps = {
  rating: ContentRating | string;
  size: number;
  accessible?: boolean;
};

export function ContentRatingBadge({ rating, size, accessible = true }: ContentRatingBadgeProps) {
  const styles = useThemedStyles(createStyles);
  const code = rating === 0
    ? 'L'
    : String(rating).toUpperCase().replace(/\s+/g, '').replace(/\+$/, '').replace(/LIVRE$/, 'L');

  if (!Object.hasOwn(images, code)) {
    return <AppText tipo="legenda" peso="forte" style={styles.fallback}>{rating}</AppText>;
  }

  const provisional = code.startsWith('A');
  const age = provisional ? code.slice(1) : code;
  const label = age === 'L' ? 'Livre' : `${age} anos`;

  return (
    <Image
      source={images[code as keyof typeof images]}
      style={{ width: size, height: size }}
      contentFit="contain"
      accessible={accessible}
      accessibilityLabel={accessible ? `${provisional ? 'Autoclassificação' : 'Classificação'} indicativa, ${label}` : ''}
    />
  );
}

const createStyles = (theme: Theme) => ({
  fallback: {
    backgroundColor: theme.colors.heroBg,
    color: theme.colors.textOnNavy,
    borderRadius: theme.radius.xs,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xxs,
  },
});
