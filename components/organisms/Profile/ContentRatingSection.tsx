import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { AppButton } from '@/components/atoms/AppButton';
import { AppIcon } from '@/components/atoms/AppIcon';
import { AppText } from '@/components/atoms/AppText';
import { ContentRatingBadge } from '@/components/atoms/ContentRatingBadge';
import { ModalPortal } from '@/components/atoms/ModalPortal';
import { StatusFeedbackBanner } from '@/components/organisms/AuthStatusBanners';
import { CLOSE_EASING, OPEN_EASING } from '@/constants/animations';
import type { Theme } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useContentRating, useSaveContentRating } from '@/hooks/useContentRating';
import { CONTENT_RATINGS, type ContentRating } from '@/utils/contentRating';
import { computeDropdownPlacement, type DropdownAnchorRect } from '@/utils/dropdownPlacement';
import { triggerSelectionHaptic } from '@/utils/haptics';
import { selectionKeyboardProps } from '@/utils/selectionKeyboard';

const DROPDOWN_OPEN_MS = 170;
const DROPDOWN_CLOSE_MS = 130;
const DROPDOWN_OFFSET_PX = 6;
const DROPDOWN_GAP_PX = 6;
const DROPDOWN_MARGIN_PX = 12;

function formatRatingLabel(rating: ContentRating): string {
  return rating === 0 ? 'Livre' : `Até ${rating} anos`;
}

function formatRatingSummary(rating: ContentRating): string {
  return rating === 0 ? 'Livre' : `até ${rating} anos`;
}

function estimateDropdownHeight(ageLimit: ContentRating | undefined, fontScale: number): number {
  if (ageLimit === undefined) return 0;
  const lockedCount = CONTENT_RATINGS.filter((rating) => rating > ageLimit).length;
  const unlockedCount = CONTENT_RATINGS.length - lockedCount;
  const rawHeight = 56 + 1 + unlockedCount * 44 + lockedCount * 54 + 6 + 38 + 2;
  return Math.ceil(rawHeight * Math.max(1, fontScale));
}

export function ContentRatingSection({ isConnected }: { isConnected: boolean | null }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight, fontScale } = useWindowDimensions();
  const reducedMotion = useReducedMotion();

  const { ageLimit, selectedRating, isError, retry } = useContentRating();
  const save = useSaveContentRating(ageLimit);

  const [open, setOpen] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [anchor, setAnchor] = useState<DropdownAnchorRect | null>(null);
  const [overlayOrigin, setOverlayOrigin] = useState({ x: 0, y: 0 });
  const [overlaySize, setOverlaySize] = useState<{ width: number; height: number } | null>(null);
  const [measuredMenuHeight, setMeasuredMenuHeight] = useState<number | null>(null);

  const triggerRef = useRef<View>(null);
  const overlayRef = useRef<View>(null);
  const isMountedRef = useRef(true);
  const measureTokenRef = useRef(0);
  const transitionTokenRef = useRef(0);
  const wasOpenRef = useRef(false);
  const lastDirectionRef = useRef<'bottom' | 'top'>('bottom');

  const menuOpacity = useSharedValue(0);
  const menuScale = useSharedValue(0.98);
  const menuTranslateY = useSharedValue(-DROPDOWN_OFFSET_PX);

  const disabled = save.isPending || isConnected === false;
  const isDropdownOpen = open && !disabled && ageLimit !== undefined;

  if (open && (disabled || ageLimit === undefined)) {
    setOpen(false);
  }
  if (!isDropdownOpen && rendered && reducedMotion) {
    setRendered(false);
    setMeasuredMenuHeight(null);
  }

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const measureTrigger = useCallback((onMeasured: (rect: DropdownAnchorRect | null) => void) => {
    const token = ++measureTokenRef.current;
    const node = triggerRef.current;
    if (!node || typeof node.measureInWindow !== 'function') {
      onMeasured(null);
      return;
    }

    node.measureInWindow((x, y, width, height) => {
      if (!isMountedRef.current || token !== measureTokenRef.current) return;
      if (width <= 0 || height <= 0) {
        onMeasured(null);
        return;
      }
      onMeasured({ x, y, width, height });
    });
  }, []);

  const handleClose = useCallback(() => {
    measureTokenRef.current += 1;
    setOpen(false);
  }, []);

  const handleCloseComplete = useCallback((token: number) => {
    if (!isMountedRef.current || token !== transitionTokenRef.current) return;
    setRendered(false);
    setMeasuredMenuHeight(null);
  }, []);

  useEffect(() => {
    if (!isDropdownOpen) return;
    measureTrigger((rect) => {
      if (!rect) {
        setOpen(false);
        return;
      }
      setAnchor(rect);
    });
  }, [isDropdownOpen, measureTrigger, windowHeight, windowWidth]);

  const estimatedMenuHeight = useMemo(
    () => estimateDropdownHeight(ageLimit, fontScale),
    [ageLimit, fontScale],
  );

  const placement = useMemo(() => {
    if (!anchor) return null;
    return computeDropdownPlacement({
      anchor: {
        x: anchor.x - overlayOrigin.x,
        y: anchor.y - overlayOrigin.y,
        width: anchor.width,
        height: anchor.height,
      },
      viewportWidth: overlaySize?.width ?? windowWidth,
      viewportHeight: overlaySize?.height ?? windowHeight,
      menuHeight: measuredMenuHeight ?? estimatedMenuHeight,
      topInset: Math.max(0, insets.top - overlayOrigin.y) + DROPDOWN_MARGIN_PX,
      bottomInset: Math.max(0, insets.bottom) + DROPDOWN_MARGIN_PX,
      gap: DROPDOWN_GAP_PX,
      horizontalMargin: DROPDOWN_MARGIN_PX,
    });
  }, [
    anchor,
    estimatedMenuHeight,
    insets.bottom,
    insets.top,
    measuredMenuHeight,
    overlayOrigin.x,
    overlayOrigin.y,
    overlaySize?.height,
    overlaySize?.width,
    windowHeight,
    windowWidth,
  ]);

  const placementDirection = placement?.placement ?? 'bottom';

  useEffect(() => {
    if (!rendered) {
      wasOpenRef.current = false;
      return;
    }

    if (isDropdownOpen) {
      if (wasOpenRef.current) return;
      wasOpenRef.current = true;
      lastDirectionRef.current = placementDirection;
      const offset = placementDirection === 'top' ? DROPDOWN_OFFSET_PX : -DROPDOWN_OFFSET_PX;
      transitionTokenRef.current += 1;

      cancelAnimation(menuOpacity);
      cancelAnimation(menuScale);
      cancelAnimation(menuTranslateY);

      if (reducedMotion) {
        menuOpacity.set(1);
        menuScale.set(1);
        menuTranslateY.set(0);
        return;
      }

      menuOpacity.set(0);
      menuScale.set(0.98);
      menuTranslateY.set(offset);

      menuOpacity.set(withTiming(1, { duration: DROPDOWN_OPEN_MS, easing: OPEN_EASING }));
      menuScale.set(withTiming(1, { duration: DROPDOWN_OPEN_MS, easing: OPEN_EASING }));
      menuTranslateY.set(withTiming(0, { duration: DROPDOWN_OPEN_MS, easing: OPEN_EASING }));
      return;
    }

    wasOpenRef.current = false;
    const token = ++transitionTokenRef.current;
    cancelAnimation(menuOpacity);
    cancelAnimation(menuScale);
    cancelAnimation(menuTranslateY);

    if (reducedMotion) return;

    const offset = lastDirectionRef.current === 'top' ? DROPDOWN_OFFSET_PX : -DROPDOWN_OFFSET_PX;
    menuOpacity.set(
      withTiming(0, { duration: DROPDOWN_CLOSE_MS, easing: CLOSE_EASING }, (finished) => {
        if (finished) {
          scheduleOnRN(handleCloseComplete, token);
        }
      }),
    );
    menuScale.set(withTiming(0.98, { duration: DROPDOWN_CLOSE_MS, easing: CLOSE_EASING }));
    menuTranslateY.set(withTiming(offset, { duration: DROPDOWN_CLOSE_MS, easing: CLOSE_EASING }));
  }, [
    handleCloseComplete,
    isDropdownOpen,
    menuOpacity,
    menuScale,
    menuTranslateY,
    placementDirection,
    reducedMotion,
    rendered,
  ]);

  const menuAnimatedStyle = useAnimatedStyle(() => ({
    opacity: menuOpacity.get(),
    transform: [{ translateY: menuTranslateY.get() }, { scale: menuScale.get() }],
  }));

  const handleOverlayLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setOverlaySize((prev) =>
      prev && Math.abs(prev.width - width) < 0.5 && Math.abs(prev.height - height) < 0.5
        ? prev
        : { width, height },
    );

    overlayRef.current?.measureInWindow((ox, oy) => {
      if (!isMountedRef.current) return;
      setOverlayOrigin((prev) =>
        Math.abs(ox - prev.x) < 0.5 && Math.abs(oy - prev.y) < 0.5
          ? prev
          : { x: ox, y: oy },
      );
    });
  }, []);

  const handleMenuContentLayout = useCallback((event: LayoutChangeEvent) => {
    const nextHeight = Math.ceil(event.nativeEvent.layout.height);
    if (nextHeight <= 0) return;
    setMeasuredMenuHeight((prev) =>
      prev !== null && Math.abs(prev - nextHeight) < 1 ? prev : nextHeight,
    );
  }, []);

  const handleToggle = useCallback(() => {
    triggerSelectionHaptic();
    if (isDropdownOpen) {
      handleClose();
      return;
    }
    measureTrigger((rect) => {
      if (!rect) return;
      setAnchor(rect);
      setRendered(true);
      setOpen(true);
    });
  }, [handleClose, isDropdownOpen, measureTrigger]);

  const activeBadgeRating: ContentRating | undefined = ageLimit === undefined
    ? undefined
    : selectedRating === null || selectedRating > ageLimit
      ? ageLimit
      : selectedRating;
  const selectedLabel = selectedRating === null
    ? 'Limite da minha idade'
    : formatRatingLabel(selectedRating);

  const headerSubtitle = save.isPending
    ? 'Salvando preferência…'
    : ageLimit === undefined
      ? isError
        ? 'Não foi possível carregar'
        : 'Carregando opções…'
      : selectedRating === null
        ? `Seguindo sua idade (${formatRatingSummary(ageLimit)})`
        : selectedRating === 0
          ? 'Exibindo apenas títulos livres'
          : `Exibindo títulos até ${selectedRating} anos`;

  const handleSelect = (rating: ContentRating | null) => {
    handleClose();
    if (rating === selectedRating) return;
    triggerSelectionHaptic();
    save.mutate(rating);
  };

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.iconBox}>
          <AppIcon name="shield" size={19} color={colors.accentLink} accessible={false} />
        </View>
        <View style={styles.headerCopy}>
          <AppText peso="forte" style={styles.title}>Classificação indicativa</AppText>
          <AppText
            tipo="legenda"
            accessibilityLiveRegion={save.isPending ? 'polite' : undefined}
            style={styles.muted}>
            {headerSubtitle}
          </AppText>
        </View>
      </View>

      {ageLimit === undefined ? (
        isError ? (
          <View style={styles.errorStack}>
            <StatusFeedbackBanner tone="error" message="Não foi possível carregar sua classificação indicativa." />
            <AppButton titulo="Tentar novamente" onPress={() => { void retry(); }} disabled={disabled} />
          </View>
        ) : null
      ) : (
        <View style={styles.selectorWrap}>
          <Pressable
            ref={triggerRef}
            collapsable={false}
            onPress={handleToggle}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityState={{ expanded: isDropdownOpen, disabled }}
            accessibilityLabel={`Classificação máxima: ${selectedLabel}. Toque para alterar`}
            style={({ pressed }) => [
              styles.selectTrigger,
              isDropdownOpen && styles.selectTriggerOpen,
              disabled && styles.disabled,
              pressed && !disabled && styles.pressed,
            ]}>
            {activeBadgeRating !== undefined && (
              <ContentRatingBadge rating={activeBadgeRating} size={28} accessible={false} />
            )}
            <View style={styles.selectValueCopy}>
              <AppText peso="forte" numberOfLines={1} style={styles.selectValueText}>
                {selectedLabel}
              </AppText>
              {selectedRating === null && (
                <AppText tipo="legenda" numberOfLines={1} style={styles.selectValueSub}>
                  {`Automático · ${formatRatingLabel(ageLimit)}`}
                </AppText>
              )}
            </View>
            <AppIcon
              name={isDropdownOpen ? 'expand-less' : 'expand-more'}
              size={22}
              color={colors.textSecondary}
              accessible={false}
            />
          </Pressable>

          {save.isError && (
            <StatusFeedbackBanner tone="error" message="Não foi possível salvar o limite. Tente novamente." />
          )}
        </View>
      )}

      {rendered && anchor !== null && placement !== null && ageLimit !== undefined && (
        <ModalPortal
          dialogLabel="Selecionar classificação indicativa"
          interactive={isDropdownOpen}
          onBackPress={handleClose}
          returnFocusRef={triggerRef}>
          <View
            ref={overlayRef}
            collapsable={false}
            style={styles.overlayRoot}
            onLayout={handleOverlayLayout}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={handleClose}
              accessibilityRole="button"
              accessibilityLabel="Fechar lista de classificação indicativa"
            />
            <Animated.View
              style={[
                styles.dropdownAnchor,
                {
                  left: placement.left,
                  width: placement.width,
                  top: placement.top,
                  bottom: placement.bottom,
                  maxHeight: placement.maxHeight,
                },
                menuAnimatedStyle,
              ]}>
              <View style={[styles.dropdownCard, { maxHeight: placement.maxHeight }]}>
                <ScrollView
                  bounces={false}
                  overScrollMode="never"
                  nestedScrollEnabled
                  scrollEnabled={placement.scrollable}
                  showsVerticalScrollIndicator={placement.scrollable}
                  style={styles.dropdownScroll}>
                  <View onLayout={handleMenuContentLayout}>
                    <View
                      accessibilityRole="radiogroup"
                      accessibilityLabel="Classificação máxima">
                      <Pressable
                        {...selectionKeyboardProps(selectedRating === null && !disabled)}
                        accessibilityRole="radio"
                        accessibilityLabel={`Limite da minha idade, automático, ${formatRatingLabel(ageLimit)}`}
                        aria-checked={selectedRating === null}
                        aria-disabled={disabled || undefined}
                        disabled={disabled}
                        onPress={() => handleSelect(null)}
                        style={({ pressed }) => [
                          styles.optionRow,
                          selectedRating === null && styles.optionRowSelected,
                          pressed && !disabled && styles.optionRowPressed,
                        ]}>
                        <ContentRatingBadge rating={ageLimit} size={26} accessible={false} />
                        <View style={styles.optionCopy}>
                          <AppText
                            peso="forte"
                            style={[
                              styles.optionTitle,
                              selectedRating === null && styles.optionTitleSelected,
                            ]}>
                            Limite da minha idade
                          </AppText>
                          <AppText tipo="legenda" style={styles.optionSub}>
                            {`Automático (${formatRatingSummary(ageLimit)})`}
                          </AppText>
                        </View>
                        {selectedRating === null && (
                          <AppIcon name="check" size={18} color={colors.accentLink} accessible={false} />
                        )}
                      </Pressable>

                      <View style={styles.divider} />

                      {CONTENT_RATINGS.map((rating, index) => {
                        const selected = selectedRating === rating;
                        const locked = rating > ageLimit;
                        const unavailable = disabled || locked;
                        return (
                          <View key={rating}>
                            {index > 0 && <View style={styles.itemDivider} />}
                            <Pressable
                              {...selectionKeyboardProps(selected && !unavailable)}
                              accessibilityRole="radio"
                              accessibilityLabel={
                                locked
                                  ? `${formatRatingLabel(rating)}, indisponível para sua idade`
                                  : formatRatingLabel(rating)
                              }
                              aria-checked={selected}
                              aria-disabled={unavailable || undefined}
                              disabled={unavailable}
                              onPress={() => handleSelect(rating)}
                              style={({ pressed }) => [
                                styles.optionRow,
                                selected && styles.optionRowSelected,
                                locked && styles.optionRowLocked,
                                pressed && !unavailable && styles.optionRowPressed,
                              ]}>
                              <ContentRatingBadge rating={rating} size={26} accessible={false} />
                              <View style={styles.optionCopy}>
                                <AppText
                                  peso={selected ? 'forte' : 'medio'}
                                  style={[
                                    styles.optionTitle,
                                    selected && styles.optionTitleSelected,
                                  ]}>
                                  {formatRatingLabel(rating)}
                                </AppText>
                                {locked && (
                                  <AppText tipo="legenda" style={styles.optionSub}>
                                    Acima da sua idade
                                  </AppText>
                                )}
                              </View>
                              {selected ? (
                                <AppIcon name="check" size={18} color={colors.accentLink} accessible={false} />
                              ) : locked ? (
                                <AppIcon name="lock" size={16} color={colors.textMuted} accessible={false} />
                              ) : null}
                            </Pressable>
                          </View>
                        );
                      })}
                    </View>
                    <View style={styles.helperFooter}>
                      <AppText tipo="legenda" style={styles.helperNote}>
                        As opções disponíveis seguem a sua idade cadastrada.
                      </AppText>
                    </View>
                  </View>
                </ScrollView>
              </View>
            </Animated.View>
          </View>
        </ModalPortal>
      )}
    </View>
  );
}

const createStyles = (theme: Theme) => ({
  card: {
    backgroundColor: theme.colors.bgSurface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    borderRadius: theme.radius.xl,
    padding: theme.spacing.xl,
    gap: theme.spacing.lg,
  },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: theme.spacing.lg,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: theme.colors.bgSurfaceAlt,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  headerCopy: {
    flex: 1,
    gap: 1,
  },
  title: {
    color: theme.colors.textPrimary,
    fontSize: 15,
    lineHeight: 20,
  },
  muted: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  errorStack: {
    gap: theme.spacing.md,
  },
  selectorWrap: {
    gap: theme.spacing.md,
  },
  selectTrigger: {
    minHeight: 52,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: theme.spacing.base,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.bgSurfaceAlt,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  selectTriggerOpen: {
    borderColor: theme.colors.borderFocused,
  },
  selectValueCopy: {
    flex: 1,
    gap: 1,
  },
  selectValueText: {
    color: theme.colors.textPrimary,
    fontSize: 14,
    lineHeight: 19,
  },
  selectValueSub: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
  },
  pressed: {
    opacity: 0.85,
  },
  disabled: {
    opacity: 0.6,
  },
  overlayRoot: {
    ...StyleSheet.absoluteFill,
  },
  dropdownAnchor: {
    position: 'absolute' as const,
  },
  dropdownCard: {
    flexShrink: 1,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.isDark ? theme.colors.bgSurfaceAlt : theme.colors.bgSurface,
    borderWidth: 1,
    borderColor: theme.isDark ? theme.colors.borderMedium : theme.colors.borderSubtle,
    overflow: 'hidden' as const,
    boxShadow: theme.isDark
      ? '0px 12px 28px rgba(0, 0, 0, 0.55)'
      : '0px 12px 28px rgba(24, 34, 48, 0.16)',
  },
  dropdownScroll: {
    flexGrow: 0,
  },
  optionRow: {
    minHeight: theme.touchTarget.min,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: theme.spacing.base,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
  },
  optionRowSelected: {
    backgroundColor: theme.colors.badgeAccentBg,
  },
  optionRowPressed: {
    opacity: 0.8,
  },
  optionRowLocked: {
    opacity: 0.48,
  },
  optionCopy: {
    flex: 1,
    gap: 1,
  },
  optionTitle: {
    color: theme.colors.textPrimary,
    fontSize: 14,
    lineHeight: 19,
  },
  optionTitleSelected: {
    color: theme.colors.accentLink,
  },
  optionSub: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
  },
  divider: {
    height: 1,
    backgroundColor: theme.colors.borderSubtle,
  },
  itemDivider: {
    height: 1,
    marginLeft: 48,
    backgroundColor: theme.colors.borderSubtle,
  },
  helperFooter: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    backgroundColor: theme.isDark ? theme.colors.bgSurface : theme.colors.bgSurfaceAlt,
  },
  helperNote: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
  },
});
