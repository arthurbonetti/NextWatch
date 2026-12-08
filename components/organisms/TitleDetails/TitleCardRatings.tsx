import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Linking from 'expo-linking';
import type { Dispatch, SetStateAction } from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';
import Animated, { type useAnimatedStyle } from 'react-native-reanimated';

import { AppIcon } from '@/components/atoms/AppIcon';
import { AppText } from '@/components/atoms/AppText';
import { CollapsibleSection } from '@/components/atoms/CollapsibleSection';
import { SERVICE_LOGO_SIZES, ServiceLogo, ServiceLogoList } from '@/components/atoms/ServiceLogo';
import { formatAverageRating, formatCatalogSourceRating, getMetacriticScore } from '@/constants/catalog';
import { useTheme } from '@/contexts/ThemeContext';
import type { MediaTitle } from '@/types/media';
import { triggerSelectionHaptic } from '@/utils/haptics';
import {
  formatUserRatingCount,
  formatUserRatingOutOfFive,
  hasCommunityRating,
  type TitleRatingSummary,
} from '@/utils/titleRating';

import type { TitleDetailCardStyles } from '../TitleDetailCard.styles';
import { TitleCommunityRatingBadge, TitleMetacriticBadge } from './TitleRatingBadges';

type TitleCardRatingsProps = {
  title: MediaTitle;
  styles: TitleDetailCardStyles;
  ratingAnimatedStyle: ReturnType<typeof useAnimatedStyle<ViewStyle>>;
  trailerUrl: string | null;
  uniqueTitleServices: string[];
  showProviderLogos: boolean;
  showRatingInfo: boolean;
  showAllProviders: boolean;
  setShowRatingInfo: Dispatch<SetStateAction<boolean>>;
  setShowAllProviders: Dispatch<SetStateAction<boolean>>;
  userRatingSummary?: TitleRatingSummary | null;
  personalRating: number | null;
  canRate: boolean;
  onPressRate?: () => void;
  onWatchTrailer?: () => void;
};

export function TitleCardRatings({
  title,
  styles,
  ratingAnimatedStyle,
  trailerUrl,
  uniqueTitleServices,
  showProviderLogos,
  showRatingInfo,
  showAllProviders,
  setShowRatingInfo,
  setShowAllProviders,
  userRatingSummary,
  personalRating,
  canRate,
  onPressRate,
  onWatchTrailer,
}: TitleCardRatingsProps) {
  const { colors } = useTheme();
  const metacritic = getMetacriticScore(title);
  const averageRating = formatAverageRating(title);
  const sourceRating = formatCatalogSourceRating(title);
  const ratingSourceName = title.ratingSource ?? 'TMDB';
  const hasCommunityRatings = hasCommunityRating(userRatingSummary);
  const communityAverageLabel = formatUserRatingOutOfFive(userRatingSummary);
  const communityCount = userRatingSummary?.count ?? 0;
  const hasPersonalRating = typeof personalRating === 'number' && Number.isFinite(personalRating);

  const handleRatingPress = () => {
    triggerSelectionHaptic();
    setShowRatingInfo((prev) => !prev);
  };

  const handleOpenTrailer = () => {
    if (!trailerUrl) return;
    triggerSelectionHaptic();
    if (onWatchTrailer) {
      onWatchTrailer();
      return;
    }
    void Linking.openURL(trailerUrl).catch(() => {});
  };

  return (
    <>
      <View style={styles.ratingRow}>
        {sourceRating !== null && (
          <Pressable
            onPress={handleRatingPress}
            accessibilityRole="button"
            accessibilityLabel={`Nota do público ${sourceRating} de 10 no ${ratingSourceName}. Toque para entender.`}>
            <Animated.View style={[styles.ratingBadge, ratingAnimatedStyle]}>
              <MaterialIcons name="star" size={16} color={colors.accentPrimary} />
              <AppText peso="forte" tabular style={styles.ratingValue}>
                {sourceRating}/10
              </AppText>
              <AppText peso="forte" style={styles.ratingSource}>
                {ratingSourceName}
              </AppText>
            </Animated.View>
          </Pressable>
        )}

        <TitleMetacriticBadge score={metacritic} onPress={handleRatingPress} presentation="card" />
        <TitleCommunityRatingBadge
          hasRatings={hasCommunityRatings}
          averageLabel={communityAverageLabel}
          ratingCount={communityCount}
          onPress={handleRatingPress}
          presentation="card"
        />

        {canRate && onPressRate && (
          <Pressable
            style={({ pressed }) => [
              styles.rateChipButton,
              hasPersonalRating && styles.rateChipButtonEdit,
              pressed && styles.pressed,
            ]}
            onPress={() => {
              triggerSelectionHaptic();
              onPressRate();
            }}
            accessibilityRole="button"
            accessibilityLabel={
              hasPersonalRating ? `Alterar sua nota (${personalRating} de 5)` : 'Avaliar título'
            }>
            <MaterialIcons
              name={hasPersonalRating ? 'edit' : 'star'}
              size={15}
              color={hasPersonalRating ? colors.badgeAccentText : colors.textOnAccent}
            />
            <AppText
              tipo="legenda"
              peso="forte"
              style={hasPersonalRating ? styles.rateChipTextEdit : styles.rateChipText}>
              {hasPersonalRating ? `Sua nota: ${personalRating}/5` : 'Avaliar'}
            </AppText>
          </Pressable>
        )}

        {trailerUrl && (
          <Pressable
            style={({ pressed }) => [styles.trailerButton, pressed && styles.pressed]}
            onPress={handleOpenTrailer}
            accessibilityRole="button"
            accessibilityLabel="Assistir trailer">
            <MaterialIcons name="play-circle-outline" size={17} color={colors.savedActiveText} />
            <AppText tipo="legenda" peso="forte" style={styles.trailerButtonText}>
              Trailer
            </AppText>
          </Pressable>
        )}

        {showProviderLogos && (
          <View style={styles.providerLogosRight}>
            <ServiceLogoList
              services={uniqueTitleServices}
              size={SERVICE_LOGO_SIZES.row}
              maxVisible={2}
              overflowExpanded={showAllProviders}
              onPressOverflow={() => {
                triggerSelectionHaptic();
                setShowAllProviders((prev) => !prev);
              }}
            />
          </View>
        )}
      </View>

      <CollapsibleSection
        key={`rating-${title.id}`}
        expanded={showRatingInfo}
        slideOffset={-6}
        openDuration={230}
        closeDuration={180}
        contentContainerStyle={styles.ratingTooltipSpacer}>
        <View style={styles.ratingTooltip}>
          <View style={styles.ratingTooltipHeader}>
            <AppText tipo="legenda" peso="forte" style={styles.ratingTooltipTitle}>
              Fontes das avaliações
            </AppText>
            <Pressable
              onPress={() => {
                triggerSelectionHaptic();
                setShowRatingInfo(false);
              }}
              style={styles.tooltipCloseButton}
              accessibilityRole="button"
              accessibilityLabel="Fechar explicação das notas">
              <AppIcon name="close" size={16} color={colors.textSubtle} />
            </Pressable>
          </View>
          {sourceRating !== null && (
            <AppText tipo="legenda" style={styles.ratingTooltipText}>
              {`• ${ratingSourceName}: nota do público de 0 a 10 (${sourceRating}/10).`}
            </AppText>
          )}
          {metacritic !== null && (
            <AppText tipo="legenda" style={styles.ratingTooltipText}>
              {`• Metacritic: crítica especializada de 0 a 100 (${metacritic}/100).`}
            </AppText>
          )}
          {averageRating !== '—' && metacritic !== null && (
            <AppText tipo="legenda" style={styles.ratingTooltipText}>
              {`• Nota exibida nas listas: ${averageRating}/10 (média combinada).`}
            </AppText>
          )}
          <AppText tipo="legenda" style={styles.ratingTooltipText}>
            {`• Comunidade NextWatch: ${hasCommunityRatings ? `${communityAverageLabel} (${formatUserRatingCount(communityCount)}) em escala de 0 a 5 estrelas.` : 'ainda sem avaliações (escala de 0 a 5 estrelas).'}`}
          </AppText>
        </View>
      </CollapsibleSection>

      <CollapsibleSection
        key={`providers-${title.id}`}
        expanded={
          showProviderLogos && showAllProviders && uniqueTitleServices.length > 2
        }
        slideOffset={-6}
        openDuration={220}
        closeDuration={170}
        contentContainerStyle={styles.allProvidersSpacer}>
        <View style={styles.allProvidersRow}>
          {uniqueTitleServices.map((serviceName) => (
            <View key={serviceName} style={styles.providerPill}>
              <ServiceLogo name={serviceName} size={SERVICE_LOGO_SIZES.chip} />
              <AppText tipo="legenda" peso="forte" style={styles.providerPillText}>
                {serviceName}
              </AppText>
            </View>
          ))}
        </View>
      </CollapsibleSection>
    </>
  );
}
