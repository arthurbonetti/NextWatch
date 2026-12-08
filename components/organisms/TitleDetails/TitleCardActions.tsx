import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { AppText } from '@/components/atoms/AppText';
import { BookmarkIcon } from '@/components/atoms/BookmarkIcon';
import { CollapsibleSection } from '@/components/atoms/CollapsibleSection';
import { SERVICE_LOGO_SIZES, ServiceLogo } from '@/components/atoms/ServiceLogo';
import { useTheme } from '@/contexts/ThemeContext';
import { triggerSelectionHaptic, triggerSuccessHaptic } from '@/utils/haptics';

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
  const openLabel = hasMultipleWatchOptions
    ? 'Escolher streaming'
    : primaryProvider ? `Abrir ${primaryProvider}` : 'Buscar onde assistir';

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
        <Pressable
          style={({ pressed }) => [styles.primaryCta, pressed && styles.pressed]}
          onPress={onPrimaryWatchPress}
          accessibilityRole="button"
          accessibilityState={hasMultipleWatchOptions ? { expanded: streamingDrawerOpen } : undefined}
          accessibilityLabel={openLabel}>
          {!hasMultipleWatchOptions && primaryProvider && <ServiceLogo name={primaryProvider} size={SERVICE_LOGO_SIZES.control} />}
          <AppText
            peso="forte"
            numberOfLines={2}
            style={[
              styles.primaryCtaText,
              hasMultipleWatchOptions && styles.primaryCtaMultiText,
            ]}>
            {openLabel}
          </AppText>
          {hasMultipleWatchOptions ? (
            <Animated.View style={drawerChevronStyle}>
              <MaterialIcons name="chevron-right" size={21} color={colors.textOnAccent} />
            </Animated.View>
          ) : (
            <MaterialIcons name="open-in-new" size={18} color={colors.textOnAccent} />
          )}
        </Pressable>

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
              Escolha um serviço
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
                    accessibilityLabel={`Abrir ${option.provider}`}>
                    <ServiceLogo name={option.provider} size={SERVICE_LOGO_SIZES.row} />
                    <View style={styles.streamingOptionCopy}>
                      <AppText tipo="legenda" peso="forte" style={styles.streamingOptionName}>
                        Abrir {option.provider}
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

      <View style={styles.secondaryActionsRow}>
        <Pressable
          onPress={onSavePress}
          style={({ pressed }) => [styles.saveActionPressable, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={saved ? 'Remover de Salvos' : 'Salvar'}
          accessibilityState={{ selected: saved }}>
          <Animated.View style={[styles.saveButton, saveButtonAnimatedStyle]}>
            <BookmarkIcon
              saved={saved}
              itemKey={titleId}
              size={20}
              color={colors.savedActiveIcon}
              inactiveColor={colors.textPrimary}
              badgeColor={colors.accentPrimary}
              badgeBorderColor={isDark ? colors.savedActiveBg : colors.navy}
            />
            <AppText
              tipo="legenda"
              peso="forte"
              numberOfLines={2}
              style={[styles.saveButtonText, saved && styles.saveButtonTextActive]}>
              {saved ? 'Salvo' : 'Salvar'}
            </AppText>
          </Animated.View>
        </Pressable>

        {onMarkWatched && (
          <Pressable
            style={({ pressed }) => [
              styles.secondaryActionButton,
              markedWatched && styles.watchedConfirmedButton,
              pressed && styles.pressed,
            ]}
            onPress={() => {
              if (markedWatched) triggerSelectionHaptic();
              else triggerSuccessHaptic();
              onMarkWatched();
            }}
            accessibilityRole="button"
            accessibilityLabel={markedWatched ? 'Desmarcar como assistido' : 'Marcar como assistido'}
            accessibilityState={{ checked: markedWatched }}>
            <MaterialIcons
              name={markedWatched ? 'check-circle' : 'visibility'}
              size={17}
              color={markedWatched ? colors.successText : colors.textPrimary}
            />
            <AppText
              tipo="legenda"
              peso="forte"
              numberOfLines={2}
              style={[styles.secondaryActionText, markedWatched && styles.watchedConfirmedText]}>
              {markedWatched ? 'Assistido' : 'Já assisti'}
            </AppText>
          </Pressable>
        )}
      </View>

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
  );
}
