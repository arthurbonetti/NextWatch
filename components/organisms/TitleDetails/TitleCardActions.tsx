import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { AppText } from '@/components/atoms/AppText';
import { BookmarkIcon } from '@/components/atoms/BookmarkIcon';
import { CollapsibleSection } from '@/components/atoms/CollapsibleSection';
import { ServiceLogo } from '@/components/atoms/ServiceLogo';
import { useTheme } from '@/contexts/ThemeContext';
import { triggerSelectionHaptic } from '@/utils/haptics';

import type { TitleDetailCardStyles } from '../TitleDetailCard.styles';
import { useTitleWatchActionsMotion } from './useTitleWatchActionsMotion';

export type TitleCardWatchOption = {
  provider: string;
  monthlyPrice: number | null;
};

type TitleCardActionsProps = {
  titleId: string;
  styles: TitleDetailCardStyles;
  saved: boolean;
  watchOptions: TitleCardWatchOption[];
  hasMultipleSubscribedOptions: boolean;
  streamingDrawerOpen: boolean;
  markedWatched: boolean;
  onSavePress: () => void;
  onPrimaryWatchPress: () => void;
  onOpenProvider: (provider: string) => void;
  onDrawerOpenEnd: () => void;
  onMarkWatched?: () => void;
  onDrawAnother?: () => void;
};

export function TitleCardActions({
  titleId,
  styles,
  saved,
  watchOptions,
  hasMultipleSubscribedOptions,
  streamingDrawerOpen,
  markedWatched,
  onSavePress,
  onPrimaryWatchPress,
  onOpenProvider,
  onDrawerOpenEnd,
  onMarkWatched,
  onDrawAnother,
}: TitleCardActionsProps) {
  const { colors, isDark } = useTheme();
  const { reducedMotion, saveButtonAnimatedStyle, drawerChevronStyle } =
    useTitleWatchActionsMotion(saved, streamingDrawerOpen, 'card');
  const hasMultipleWatchOptions = watchOptions.length > 1;
  const primaryProvider = watchOptions[0]?.provider;

  const diceRotation = useSharedValue(0);
  const diceAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${diceRotation.get()}deg` }],
  }));


  const handleDrawAnotherPress = () => {
    if (!onDrawAnother) return;
    triggerSelectionHaptic();
    if (!reducedMotion) {
      diceRotation.set((prev) =>
        withTiming(prev + 360, {
          duration: 320,
          easing: Easing.out(Easing.cubic),
        }),
      );
    }
    onDrawAnother();
  };

  return (
    <View style={styles.actionsBlock}>
      <View>
        <View style={styles.primaryActionsRow}>
          <Pressable
            onPress={onSavePress}
            accessibilityRole="button"
            accessibilityLabel={saved ? 'Remover da minha lista' : 'Salvar na minha lista'}
            accessibilityState={{ selected: saved }}>
            <Animated.View style={[styles.saveButton, saveButtonAnimatedStyle]}>
              <BookmarkIcon
                saved={saved}
                itemKey={titleId}
                size={22}
                color={colors.savedActiveIcon}
                inactiveColor={isDark ? colors.textPrimary : colors.navy}
                badgeColor={colors.accentPrimary}
                badgeBorderColor={isDark ? colors.savedActiveBg : colors.navy}
              />
            </Animated.View>
          </Pressable>

          {primaryProvider && (
            <Pressable
              style={({ pressed }) => [styles.primaryCta, pressed && styles.pressed]}
              onPress={onPrimaryWatchPress}
              accessibilityRole="button"
              accessibilityState={hasMultipleWatchOptions ? { expanded: streamingDrawerOpen } : undefined}
              accessibilityLabel={
                hasMultipleWatchOptions
                  ? hasMultipleSubscribedOptions
                    ? 'Assistir em um dos seus streamings'
                    : 'Escolher onde assistir'
                  : `Assistir no ${primaryProvider}`
              }>
              {!hasMultipleWatchOptions && <ServiceLogo name={primaryProvider} size={22} />}
              <AppText
                peso="forte"
                numberOfLines={2}
                style={[
                  styles.primaryCtaText,
                  hasMultipleWatchOptions && styles.primaryCtaMultiText,
                ]}>
                {hasMultipleWatchOptions
                  ? hasMultipleSubscribedOptions
                    ? 'Assistir em um dos seus streamings'
                    : 'Escolha onde assistir'
                  : `Assistir no ${primaryProvider}`}
              </AppText>
              {hasMultipleWatchOptions ? (
                <Animated.View style={drawerChevronStyle}>
                  <MaterialIcons name="chevron-right" size={21} color={colors.textOnAccent} />
                </Animated.View>
              ) : (
                <MaterialIcons name="open-in-new" size={18} color={colors.textOnAccent} />
              )}
            </Pressable>
          )}
        </View>

        <CollapsibleSection
          key={`drawer-${titleId}`}
          expanded={hasMultipleWatchOptions && streamingDrawerOpen}
          slideOffset={-8}
          openDuration={260}
          closeDuration={200}
          contentContainerStyle={styles.streamingDrawerSpacer}
          onOpenEnd={onDrawerOpenEnd}>
          <View style={styles.streamingDrawer}>
            <AppText tipo="legenda" peso="forte" style={styles.streamingDrawerLabel}>
              Escolha qual app abrir:
            </AppText>
            <View style={styles.streamingDrawerList}>
              {watchOptions.map((option, index) => (
                <Animated.View
                  key={option.provider}
                  entering={
                    reducedMotion
                      ? undefined
                      : FadeIn.delay(Math.min(index, 4) * 35).duration(180)
                  }>
                  <Pressable
                    style={({ pressed }) => [styles.streamingOptionRow, pressed && styles.pressed]}
                    onPress={() => onOpenProvider(option.provider)}
                    accessibilityRole="button"
                    accessibilityLabel={`Abrir no ${option.provider}`}>
                    <ServiceLogo name={option.provider} size={28} />
                    <View style={styles.streamingOptionCopy}>
                      <AppText tipo="legenda" peso="forte" style={styles.streamingOptionName}>
                        Abrir no {option.provider}
                      </AppText>
                      {option.monthlyPrice !== null && (
                        <AppText tipo="legenda" style={styles.streamingOptionMeta}>
                          Incluído na sua assinatura
                        </AppText>
                      )}
                    </View>
                    <MaterialIcons name="open-in-new" size={18} color={colors.accentLink} />
                  </Pressable>
                </Animated.View>
              ))}
            </View>
          </View>
        </CollapsibleSection>
      </View>

      {(onMarkWatched || onDrawAnother) && (
        <View style={styles.secondaryActionsRow}>
          {onMarkWatched && (
            <Pressable
              style={({ pressed }) => [
                styles.secondaryActionButton,
                markedWatched && styles.watchedConfirmedButton,
                pressed && !markedWatched && styles.pressed,
              ]}
              onPress={onMarkWatched}
              accessibilityRole="button"
              accessibilityState={{ checked: markedWatched }}>
              <MaterialIcons
                name={markedWatched ? 'check-circle' : 'visibility'}
                size={17}
                color={markedWatched ? colors.successText : colors.textPrimary}
              />
              <AppText
                tipo="legenda"
                peso="forte"
                numberOfLines={1}
                style={[styles.secondaryActionText, markedWatched && styles.watchedConfirmedText]}>
                {markedWatched ? 'Desmarcar assistido' : 'Marcar como assistido'}
              </AppText>
            </Pressable>
          )}

          {onDrawAnother && (
            <Pressable
              style={({ pressed }) => [styles.redrawButton, pressed && styles.pressed]}
              onPress={handleDrawAnotherPress}
              accessibilityRole="button"
              accessibilityLabel="Sortear outro título">
              <Animated.View style={diceAnimatedStyle}>
                <MaterialIcons name="casino" size={18} color={colors.savedActiveText} />
              </Animated.View>
              <AppText tipo="legenda" peso="forte" style={styles.redrawText}>
                Sortear outro
              </AppText>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}
