import { LinearGradient } from 'expo-linear-gradient';
import { View, type ViewStyle } from 'react-native';
import Animated, { type useAnimatedStyle } from 'react-native-reanimated';

import { AppIcon } from '@/components/atoms/AppIcon';
import { AppText } from '@/components/atoms/AppText';
import { TitleArtwork } from '@/components/atoms/TitleArtwork';
import { useTheme } from '@/contexts/ThemeContext';
import type { MediaTitle } from '@/types/media';
import { TMDB_CARD_POSTER_SIZE, TMDB_DETAIL_BACKDROP_SIZE } from '@/utils/tmdbImage';

import type { TitleDetailCardStyles } from '../TitleDetailCard.styles';

type TitleCardArtworkProps = {
  title: MediaTitle;
  styles: TitleDetailCardStyles;
};

export function TitleCardBackdrop({ title, styles }: TitleCardArtworkProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.backdropContainer, { backgroundColor: title.color }]}>
      <TitleArtwork
        id={title.id}
        variant="backdrop"
        size={TMDB_DETAIL_BACKDROP_SIZE}
        posterPath={title.tmdbPosterPath}
        backdropPath={title.tmdbBackdropPath}
        fallback={
          <View style={styles.backdropFallback}>
            <AppIcon name={title.icon} size={48} color={colors.textOnNavy} />
          </View>
        }
      />
      <LinearGradient
        colors={[colors.cardFadeTransparent, colors.cardFadeMid, colors.bgSurface]}
        locations={[0.15, 0.72, 1]}
        style={styles.backdropGradient}
      />
    </View>
  );
}

type TitleCardHeadingProps = TitleCardArtworkProps & {
  eyebrow: string;
  displayDuration: string;
  posterAnimatedStyle: ReturnType<typeof useAnimatedStyle<ViewStyle>>;
};

export function TitleCardHeading({
  title,
  styles,
  eyebrow,
  displayDuration,
  posterAnimatedStyle,
}: TitleCardHeadingProps) {
  const { colors } = useTheme();

  return (
    <View style={styles.headerOverlapRow}>
      <Animated.View
        style={[
          styles.posterOverlap,
          { backgroundColor: title.color, borderColor: colors.bgSurface },
          posterAnimatedStyle,
        ]}>
        <TitleArtwork
          id={title.id}
          variant="poster"
          size={TMDB_CARD_POSTER_SIZE}
          posterPath={title.tmdbPosterPath}
          backdropPath={title.tmdbBackdropPath}
          fallback={<AppIcon name={title.icon} size={30} color={colors.textOnNavy} />}
        />
      </Animated.View>

      <View style={styles.headerCopy}>
        <AppText tipo="legenda" peso="forte" style={[styles.eyebrow, { color: colors.accentLink }]}>
          {eyebrow}
        </AppText>
        <AppText tipo="titulo" familia="editorial" peso="forte" style={styles.title} numberOfLines={3}>
          {title.title}
        </AppText>
        <AppText tipo="legenda" tabular style={styles.meta}>
          {title.year || 'Ano não informado'} · {title.kind}
          {displayDuration ? ` · ${displayDuration}` : ''}
        </AppText>
      </View>
    </View>
  );
}
