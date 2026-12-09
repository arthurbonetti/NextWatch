import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { AppText } from '@/components/atoms/AppText';
import { BookmarkIcon } from '@/components/atoms/BookmarkIcon';
import { CollapsibleSection } from '@/components/atoms/CollapsibleSection';
import { SERVICE_LOGO_SIZES, ServiceLogo } from '@/components/atoms/ServiceLogo';
import { Theme, THEME } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';

import { useTitleWatchActionsMotion } from './useTitleWatchActionsMotion';
import { formatWatchFooterLabel } from './watchFooterHelpers';

type TitleActionsFooterProps = {
  titleId: string;
  saved: boolean;
  bottomInset: number;
  streamingDrawerOpen: boolean;
  watchOptions: string[];
  hasMultipleWatchOptions: boolean;
  hasSingleSubscribedService?: boolean;
  primaryWatchService: string | null;
  watchCtaVisible?: boolean;
  onToggleSaved: () => void;
  onPrimaryWatchPress: () => void;
  onOpenService: (serviceName: string) => void;
};

/** Barra de ações fixa na base da tela de detalhes (Salvar na fila + abrir um streaming). */
export function TitleActionsFooter({
  titleId,
  saved,
  bottomInset,
  streamingDrawerOpen,
  watchOptions,
  hasMultipleWatchOptions,
  hasSingleSubscribedService = false,
  primaryWatchService,
  watchCtaVisible = true,
  onToggleSaved,
  onPrimaryWatchPress,
  onOpenService,
}: TitleActionsFooterProps) {
  const { colors, isDark } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { width, fontScale } = useWindowDimensions();
  const stackActions = width < 200 * fontScale;
  const { reducedMotion, saveButtonAnimatedStyle, drawerChevronStyle } =
    useTitleWatchActionsMotion(saved, streamingDrawerOpen, 'page');
  const openLabel = formatWatchFooterLabel({
    hasMultipleWatchOptions,
    primaryWatchService,
    hasSingleSubscribedService,
  });

  return (
    <View
      style={[
        styles.fixedFooter,
        { paddingBottom: Math.max(bottomInset, THEME.spacing.md) },
      ]}>
      <CollapsibleSection
        key={`footer-drawer-${titleId}`}
        expanded={watchCtaVisible && streamingDrawerOpen && hasMultipleWatchOptions}
        slideOffset={8}
        openDuration={240}
        closeDuration={190}
        contentContainerStyle={styles.streamingDrawerSpacer}>
        <View style={styles.streamingDrawer}>
          <AppText tipo="legenda" peso="forte" style={styles.drawerTitle}>
            Escolha um serviço
          </AppText>
          <View style={styles.drawerButtonsRow}>
            {watchOptions.map((serviceName, index) => (
              <Animated.View
                key={serviceName}
                entering={
                  reducedMotion
                    ? undefined
                    : FadeIn.delay(Math.min(index, 4) * 30).duration(170)
                }>
                <Pressable
                  onPress={() => onOpenService(serviceName)}
                  style={({ pressed }) => [styles.drawerServiceChip, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel={`Abrir ${serviceName}`}>
                  <ServiceLogo name={serviceName} size={SERVICE_LOGO_SIZES.control} />
                  <AppText tipo="legenda" peso="forte" style={styles.drawerServiceName}>
                    Abrir {serviceName}
                  </AppText>
                  <MaterialIcons name="open-in-new" size={13} color={colors.textMuted} />
                </Pressable>
              </Animated.View>
            ))}
          </View>
        </View>
      </CollapsibleSection>

      <View style={[styles.footerActionsRow, stackActions && styles.footerActionsColumn]}>
        <Animated.View
          style={[
            styles.saveButtonShell,
            saveButtonAnimatedStyle,
            !watchCtaVisible && !stackActions && styles.saveButtonExpanded,
          ]}>
          <Pressable
            onPress={onToggleSaved}
            style={({ pressed }) => [styles.saveButtonInner, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={saved ? 'Remover de Salvos' : 'Salvar'}>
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
              style={[styles.saveButtonText, saved && styles.saveButtonTextActive]}
              numberOfLines={1}>
              {saved ? 'Salvo' : 'Salvar'}
            </AppText>
          </Pressable>
        </Animated.View>

        {watchCtaVisible && (
          <Animated.View
            style={stackActions ? undefined : styles.watchCtaInline}
            entering={reducedMotion ? undefined : FadeIn.duration(220)}>
            <Pressable
              onPress={onPrimaryWatchPress}
              style={({ pressed }) => [styles.watchPrimaryButton, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={openLabel}
              accessibilityState={hasMultipleWatchOptions ? { expanded: streamingDrawerOpen } : undefined}>
              {!hasMultipleWatchOptions && primaryWatchService ? (
                <ServiceLogo name={primaryWatchService} size={SERVICE_LOGO_SIZES.control} />
              ) : (
                <MaterialIcons name={hasMultipleWatchOptions ? 'live-tv' : 'search'} size={21} color={colors.textOnAccent} />
              )}
              <AppText tipo="texto" peso="forte" style={styles.watchPrimaryText}>
                {openLabel}
              </AppText>
              {hasMultipleWatchOptions ? (
                <Animated.View style={drawerChevronStyle}>
                  <MaterialIcons name="chevron-right" size={20} color={colors.textOnAccent} />
                </Animated.View>
              ) : (
                <MaterialIcons name="open-in-new" size={16} color={colors.textOnAccent} />
              )}
            </Pressable>
          </Animated.View>
        )}
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) => ({
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.985 }],
  },
  fixedFooter: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.bgSurface,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    width: '100%' as const,
    maxWidth: 640,
    alignSelf: 'center' as const,
  },
  streamingDrawerSpacer: {
    paddingBottom: theme.spacing.sm,
  },
  streamingDrawer: {
    backgroundColor: theme.colors.bgSurfaceAlt,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: theme.spacing.sm,
    gap: theme.spacing.xs,
  },
  drawerTitle: {
    color: theme.colors.textSecondary,
    fontSize: 11.5,
  },
  drawerButtonsRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: theme.spacing.xs,
  },
  drawerServiceChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
    backgroundColor: theme.colors.bgSurface,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  drawerServiceName: {
    color: theme.colors.textPrimary,
    fontSize: 12.5,
  },
  footerActionsRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: theme.spacing.sm,
  },
  footerActionsColumn: {
    flexDirection: 'column' as const,
    alignItems: 'stretch' as const,
  },
  saveButtonShell: {
    borderRadius: theme.radius.md,
    borderWidth: 1,
    minHeight: 48,
  },
  saveButtonExpanded: {
    flexGrow: 1,
  },
  saveButtonInner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 6,
    paddingHorizontal: theme.spacing.md,
    minHeight: 48,
  },
  saveButtonText: {
    color: theme.colors.textPrimary,
    fontSize: 13.5,
  },
  saveButtonTextActive: {
    color: theme.isDark ? theme.colors.savedActiveText : theme.colors.textOnNavy,
  },
  watchCtaInline: {
    flex: 1,
  },
  watchPrimaryButton: {
    minHeight: 48,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.accentPrimary,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 8,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
  },
  watchPrimaryText: {
    color: theme.colors.textOnAccent,
    fontSize: 14.5,
    lineHeight: theme.lineHeights.bodyMd,
    flexShrink: 1,
    textAlign: 'center' as const,
  },
});
