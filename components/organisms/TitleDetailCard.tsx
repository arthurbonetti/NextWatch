import { useCallback, useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, Pressable, ScrollView, View } from 'react-native';
import {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { AppIcon } from '@/components/atoms/AppIcon';
import { AppText } from '@/components/atoms/AppText';
import { ExpandableText } from '@/components/atoms/ExpandableText';
import { GoldConfettiBurst } from '@/components/atoms/ConfettiBurst';
import { getConfirmedTitleServices } from '@/constants/catalog';
import { THEME } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import type { MediaTitle } from '@/types/media';
import type { Subscription } from '@/types/subscription';
import { triggerSelectionHaptic, triggerSuccessHaptic } from '@/utils/haptics';
import { openStreamingService } from '@/utils/linking';
import { buildDrawReason } from '@/utils/roulette';
import type { TitleRatingSummary } from '@/utils/titleRating';

import { createStyles } from './TitleDetailCard.styles';
import { TitleCardActions, type TitleCardWatchOption } from './TitleDetails/TitleCardActions';
import { TitleCardBackdrop, TitleCardHeading } from './TitleDetails/TitleCardHero';
import { TitleCardRatings } from './TitleDetails/TitleCardRatings';

type TitleDetailCardProps = {
  title: MediaTitle;
  duration?: string;
  trailerUrl?: string | null;
  saved: boolean;
  eyebrow?: string;
  activeSubscriptions: Subscription[];
  enabledServices?: string[];
  showWhyReason?: boolean;
  showConfetti?: boolean;
  onClose: () => void;
  onWatch: () => void;
  onToggleSave: () => void;
  watched?: boolean;
  userRatingSummary?: TitleRatingSummary | null;
  personalRating?: number | null;
  canRate?: boolean;
  onPressRate?: () => void;
  onMarkWatched?: () => void;
  onSaveChange?: (saved: boolean) => void;
  onDrawAnother?: () => void;
};

let hasShownSessionConfetti = false;

/**
 * Card compartilhado para exibição de detalhes em modais ("Sorteado para você" e "Para assistir hoje"),
 * com backdrop em gradiente, pôster sobreposto, trailer e ações principais.
 */
export function TitleDetailCard({
  title,
  duration,
  trailerUrl = null,
  saved,
  eyebrow = 'PARA ASSISTIR HOJE',
  activeSubscriptions,
  enabledServices,
  showWhyReason = false,
  showConfetti = false,
  onClose,
  onWatch,
  onToggleSave,
  watched = false,
  userRatingSummary,
  personalRating = null,
  canRate = false,
  onPressRate,
  onMarkWatched,
  onSaveChange,
  onDrawAnother,
}: TitleDetailCardProps) {
  const { colors, isDark } = useTheme();
  const styles = useThemedStyles(createStyles);
  const reducedMotion = useReducedMotion();

  const [prevTitleId, setPrevTitleId] = useState(title.id);
  const [prevWatchedProp, setPrevWatchedProp] = useState(watched);
  const [expanded, setExpanded] = useState(false);
  const [showRatingInfo, setShowRatingInfo] = useState(false);
  const [showAllProviders, setShowAllProviders] = useState(false);
  const [streamingDrawerOpen, setStreamingDrawerOpen] = useState(false);
  const [markedWatched, setMarkedWatched] = useState(watched);
  const [scrollLayoutHeight, setScrollLayoutHeight] = useState(0);
  const [scrollContentHeight, setScrollContentHeight] = useState(0);
  const scrollViewRef = useRef<ScrollView>(null);

  if (prevTitleId !== title.id) {
    setPrevTitleId(title.id);
    setPrevWatchedProp(watched);
    setExpanded(false);
    setShowRatingInfo(false);
    setShowAllProviders(false);
    setStreamingDrawerOpen(false);
    setMarkedWatched(watched);
  } else if (prevWatchedProp !== watched) {
    setPrevWatchedProp(watched);
    setMarkedWatched(watched);
  }

  const displayDuration = duration || title.duration;
  const uniqueTitleServices = getConfirmedTitleServices(title);
  const enabledSet = enabledServices ? new Set(enabledServices) : null;
  const matchedSubscriptions = activeSubscriptions.filter((sub) =>
    uniqueTitleServices.includes(sub.provider),
  );
  const orderedUserSubscriptions = enabledSet
    ? [
        ...matchedSubscriptions.filter((sub) => enabledSet.has(sub.provider)),
        ...matchedSubscriptions.filter((sub) => !enabledSet.has(sub.provider)),
      ]
    : matchedSubscriptions;

  const watchOptions: TitleCardWatchOption[] =
    orderedUserSubscriptions.length > 0
      ? orderedUserSubscriptions.map((sub) => ({
          provider: sub.provider,
          monthlyPrice: sub.monthlyPrice,
        }))
      : uniqueTitleServices.map((provider) => ({
          provider,
          monthlyPrice: null,
        }));

  const hasMultipleWatchOptions = watchOptions.length > 1;
  const primaryProvider = watchOptions[0]?.provider;

  const reasonText = buildDrawReason(title);

  const confettiProgress = useSharedValue(1);
  const posterScale = useSharedValue(reducedMotion ? 1 : 0.94);
  const ratingGlow = useSharedValue(0);

  const ratingBaseBorder = colors.heroBorder;
  const ratingGlowBorder = colors.accentPrimary;

  useEffect(() => {
    if (reducedMotion) {
      posterScale.set(1);
      ratingGlow.set(0);
      confettiProgress.set(1);
      return;
    }

    posterScale.set(0.94);
    posterScale.set(withTiming(1, { duration: 180, easing: Easing.out(Easing.cubic) }));

    ratingGlow.set(
      withSequence(
        withTiming(1, { duration: 240, easing: Easing.out(Easing.cubic) }),
        withTiming(0, { duration: 360, easing: Easing.inOut(Easing.ease) }),
      ),
    );

    if (showConfetti && !hasShownSessionConfetti) {
      hasShownSessionConfetti = true;
      confettiProgress.set(0);
      confettiProgress.set(withTiming(1, { duration: 960, easing: Easing.out(Easing.cubic) }));
    }
  }, [confettiProgress, posterScale, ratingGlow, reducedMotion, showConfetti, title.id]);

  const posterAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: posterScale.get() }],
  }));

  const ratingAnimatedStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(
      ratingGlow.get(),
      [0, 1],
      [ratingBaseBorder, ratingGlowBorder],
    ),
  }), [ratingBaseBorder, ratingGlowBorder]);

  const handleDrawerOpenEnd = useCallback(() => {
    scrollViewRef.current?.scrollToEnd({ animated: !reducedMotion });
  }, [reducedMotion]);

  const handleSavePress = () => {
    const nextSaved = !saved;
    triggerSelectionHaptic();
    onToggleSave();
    onSaveChange?.(nextSaved);
  };

  const handleOpenProvider = (providerName: string) => {
    triggerSuccessHaptic();
    void openStreamingService(providerName, title.title);
    onWatch();
  };

  const handlePrimaryWatchPress = () => {
    if (hasMultipleWatchOptions) {
      const nextOpen = !streamingDrawerOpen;
      triggerSelectionHaptic();
      setStreamingDrawerOpen(nextOpen);
      return;
    }
    if (primaryProvider) handleOpenProvider(primaryProvider);
  };

  const handleMarkWatchedPress = () => {
    if (!onMarkWatched) return;
    const nextWatched = !markedWatched;
    triggerSuccessHaptic();
    setMarkedWatched(nextWatched);
    onMarkWatched();
  };

  const handleScrollLayout = (event: LayoutChangeEvent) => {
    setScrollLayoutHeight(event.nativeEvent.layout.height);
  };

  const handleContentSizeChange = (_width: number, height: number) => {
    setScrollContentHeight(height);
  };

  const isOverflowing =
    scrollLayoutHeight > 0 && scrollContentHeight > scrollLayoutHeight + THEME.spacing.xs;
  const scrollEnabled = expanded || showRatingInfo || streamingDrawerOpen || isOverflowing;

  return (
    <View style={styles.card}>
      {showConfetti && <GoldConfettiBurst progress={confettiProgress} />}

      <Pressable
        style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Fechar detalhes">
        <AppIcon name="close" size={21} color={colors.textOnNavy} />
      </Pressable>

      <ScrollView
        ref={scrollViewRef}
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        scrollEnabled={scrollEnabled}
        onLayout={handleScrollLayout}
        onContentSizeChange={handleContentSizeChange}
        showsVerticalScrollIndicator={false}>
        <TitleCardBackdrop title={title} styles={styles} />

        <View style={styles.bodyPadding}>
          <TitleCardHeading
            title={title}
            styles={styles}
            eyebrow={eyebrow}
            displayDuration={displayDuration}
            posterAnimatedStyle={posterAnimatedStyle}
          />

          {showWhyReason && (
            <View
              style={[
                styles.reasonPill,
                {
                  backgroundColor: colors.badgeAccentBg,
                  borderColor: colors.badgeAccentBorder,
                },
              ]}>
              <View style={[styles.reasonDot, { backgroundColor: isDark ? colors.accentPrimary : colors.accentLink }]} />
              <AppText tipo="legenda" peso="semiforte" style={styles.reasonText}>
                {reasonText}
              </AppText>
            </View>
          )}

          <TitleCardRatings
            title={title}
            styles={styles}
            ratingAnimatedStyle={ratingAnimatedStyle}
            trailerUrl={trailerUrl}
            uniqueTitleServices={uniqueTitleServices}
            showProviderLogos={orderedUserSubscriptions.length === 0}
            showRatingInfo={showRatingInfo}
            showAllProviders={showAllProviders}
            setShowRatingInfo={setShowRatingInfo}
            setShowAllProviders={setShowAllProviders}
            userRatingSummary={userRatingSummary}
            personalRating={personalRating}
            canRate={canRate}
            onPressRate={onPressRate}
          />

          <AppText peso="medio" style={styles.genres}>
            {title.genres.join(' · ')}
          </AppText>

          <View>
            <AppText tipo="subtitulo" peso="forte" style={styles.sectionTitle}>
              Sinopse
            </AppText>
            <ExpandableText
              key={title.id}
              text={title.synopsis}
              expanded={expanded}
              onToggle={() => {
                triggerSelectionHaptic();
                setExpanded((prev) => !prev);
              }}
              collapsedLines={4}
              fadeColor={colors.bgSurface}
              textStyle={styles.synopsis}
              staticBottomSpacing={THEME.spacing.xxl}
              buttonStyle={styles.expandButton}
              buttonTextStyle={styles.expandButtonText}
              chevronColor={colors.accentLink}
            />
          </View>

          <TitleCardActions
            titleId={title.id}
            styles={styles}
            saved={saved}
            watchOptions={watchOptions}
            hasMultipleSubscribedOptions={orderedUserSubscriptions.length > 1}
            streamingDrawerOpen={streamingDrawerOpen}
            markedWatched={markedWatched}
            onSavePress={handleSavePress}
            onPrimaryWatchPress={handlePrimaryWatchPress}
            onOpenProvider={handleOpenProvider}
            onDrawerOpenEnd={handleDrawerOpenEnd}
            onMarkWatched={onMarkWatched && handleMarkWatchedPress}
            onDrawAnother={onDrawAnother}
          />
        </View>
      </ScrollView>
    </View>
  );
}
