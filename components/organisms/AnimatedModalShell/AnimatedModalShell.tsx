import { BlurView } from 'expo-blur';
import { type ReactNode, useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ModalPortal, type ModalFocusRef } from '@/components/atoms/ModalPortal';
import { THEME } from '@/constants/theme';
import { useThemedStyles } from '@/contexts/ThemeContext';

import { ModalSheetScrollView, SheetScrollContext } from './SheetScrollContext';
import { createStyles } from './styles';
import { type ModalShellVariant, useModalSheetGesture } from './useModalSheetGesture';

const SETTLED_BACKDROP_STYLE: ViewStyle = { opacity: 1 };
const SETTLED_CARD_STYLE: ViewStyle = {
  opacity: 1,
  transform: [{ translateY: 0 }, { scale: 1 }],
};

type AnimatedModalShellProps = {
  visible: boolean;
  onClose: () => void;
  dialogLabel: string;
  initialFocusRef?: ModalFocusRef;
  returnFocusRef?: ModalFocusRef;
  onSheetDismiss?: () => void;
  onRequestClose?: () => void;
  variant?: ModalShellVariant;
  children: ReactNode;
  overlayChildren?: ReactNode;
  maxWidth?: number;
  maxHeight?: number | `${number}%`;
  backdropDismissible?: boolean;
  backdropAccessibilityLabel?: string;
  keyboardAvoiding?: boolean;
  scrollable?: boolean;
  scrollContentStyle?: StyleProp<ViewStyle>;
  showSheetHandle?: boolean;
  enableSheetDrag?: boolean;
  expandableSheet?: boolean;
  dragEntireSheet?: boolean;
  onSwipeExpandChange?: (expanded: boolean) => void;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  handleAccessibilityLabel?: string;
  layoutAnimated?: boolean;
  sheetStyle?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
};

/**
 * Container global de modal do aplicativo com backdrop BlurView,
 * entrada suave sem bounce, e suporte a bottom sheet com gesto de arrastar.
 */
export function AnimatedModalShell({
  visible,
  onClose,
  dialogLabel,
  initialFocusRef,
  returnFocusRef,
  onSheetDismiss,
  onRequestClose,
  variant = 'center',
  children,
  overlayChildren,
  maxWidth,
  maxHeight,
  backdropDismissible = true,
  backdropAccessibilityLabel = 'Fechar modal',
  keyboardAvoiding = false,
  scrollable = false,
  scrollContentStyle,
  showSheetHandle = true,
  enableSheetDrag = true,
  expandableSheet = false,
  dragEntireSheet = true,
  onSwipeExpandChange,
  isExpanded = false,
  onToggleExpand,
  handleAccessibilityLabel = 'Arrastar ou tocar para ajustar painel',
  layoutAnimated = false,
  sheetStyle,
  contentContainerStyle,
}: AnimatedModalShellProps) {
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [visualViewportHeight, setVisualViewportHeight] = useState<number>();

  useEffect(() => {
    if (!visible || !keyboardAvoiding || Platform.OS !== 'web' || !window.visualViewport) return;
    const viewport = window.visualViewport;
    const handleResize = () => setVisualViewportHeight(viewport.height);
    handleResize();
    viewport.addEventListener('resize', handleResize);
    return () => viewport.removeEventListener('resize', handleResize);
  }, [keyboardAvoiding, visible]);

  const {
    rendered,
    useSettledStaticStyle,
    effectiveExpanded,
    effectiveToggleExpand,
    layoutTransition,
    sheetCardRef,
    sheetGestureOnCard,
    sheetGestureOnHandle,
    panGesture,
    sheetScrollContextValue,
    backdropStyle,
    motionStyle,
  } = useModalSheetGesture({
    visible,
    variant,
    windowHeight,
    onClose,
    onSheetDismiss,
    enableSheetDrag,
    expandableSheet,
    dragEntireSheet,
    onSwipeExpandChange,
    isExpanded,
    onToggleExpand,
    layoutAnimated,
  });

  const resolvedMaxWidth = maxWidth ?? (variant === 'sheet' ? 640 : 460);
  const expandableDefaultHeight = Math.min(Math.round(windowHeight * 0.78), 660);
  const expandableFullHeight = Math.min(Math.round(windowHeight * 0.92), 780);
  const rawMaxHeight =
    maxHeight ??
    (variant === 'sheet'
      ? expandableSheet
        ? effectiveExpanded
          ? expandableFullHeight
          : expandableDefaultHeight
        : Math.round(windowHeight * 0.88)
      : '90%');
  const resolvedMaxHeight =
    typeof rawMaxHeight === 'number'
      ? rawMaxHeight
      : Math.round((windowHeight * Number.parseFloat(rawMaxHeight)) / 100);

  if (!rendered) return null;

  const handleNode =
    variant === 'sheet' && showSheetHandle ? (
      effectiveToggleExpand ? (
        <Pressable
          onPress={effectiveToggleExpand}
          style={styles.dragZone}
          accessibilityRole="button"
          accessibilityLabel={handleAccessibilityLabel}>
          <View style={styles.sheetHandle} />
        </Pressable>
      ) : (
        <View style={styles.dragZone}>
          <View style={styles.sheetHandle} />
        </View>
      )
    ) : null;

  const cardNode = (
    <Animated.View
      ref={sheetGestureOnCard ? sheetCardRef : undefined}
      style={[
        variant === 'sheet'
          ? [
              styles.sheetContainer,
              {
                maxWidth: resolvedMaxWidth,
                maxHeight: resolvedMaxHeight,
                paddingBottom: Math.max(THEME.spacing.s24, insets.bottom + THEME.spacing.base),
              },
              sheetStyle,
            ]
          : [
              styles.centerContainer,
              {
                maxWidth: resolvedMaxWidth,
                maxHeight: resolvedMaxHeight,
              },
            ],
        contentContainerStyle,
        motionStyle,
        useSettledStaticStyle && SETTLED_CARD_STYLE,
      ]}>
      <SheetScrollContext.Provider value={sheetScrollContextValue}>
        {sheetGestureOnHandle && handleNode ? (
          <GestureDetector gesture={panGesture}>{handleNode}</GestureDetector>
        ) : (
          handleNode
        )}
        {scrollable ? (
          <ModalSheetScrollView
            tabIndex={Platform.OS === 'web' ? 0 : undefined}
            style={styles.scrollBody}
            contentContainerStyle={scrollContentStyle}
            keyboardShouldPersistTaps="handled"
            bounces={false}>
            {children}
          </ModalSheetScrollView>
        ) : (
          children
        )}
      </SheetScrollContext.Provider>
    </Animated.View>
  );

  const stageCard = sheetGestureOnCard ? (
    <GestureDetector gesture={panGesture}>{cardNode}</GestureDetector>
  ) : (
    cardNode
  );

  const stageBody = (
    <View
      style={[
        styles.stage,
        variant === 'sheet' ? styles.stageBottom : styles.stageCenter,
        variant === 'center' && {
          paddingTop: Math.max(THEME.spacing.s20, insets.top),
          paddingBottom: Math.max(THEME.spacing.s20, insets.bottom),
        },
        keyboardAvoiding && Platform.OS === 'web' && { maxHeight: visualViewportHeight },
      ]}>
      {backdropDismissible && (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={backdropAccessibilityLabel}
        />
      )}

      <Animated.View
        layout={layoutTransition}
        style={[styles.layoutWrapper, { maxWidth: resolvedMaxWidth, maxHeight: resolvedMaxHeight }]}>
        {stageCard}
      </Animated.View>
    </View>
  );

  return (
    <ModalPortal
      dialogLabel={dialogLabel}
      interactive={visible}
      initialFocusRef={initialFocusRef}
      returnFocusRef={returnFocusRef}
      onBackPress={visible ? (onRequestClose ?? onClose) : undefined}>
      <View style={[styles.root, { pointerEvents: visible ? 'auto' : 'none' }]}>
        <Animated.View
          style={[
            styles.backdropContainer,
            backdropStyle,
            useSettledStaticStyle && SETTLED_BACKDROP_STYLE,
            { pointerEvents: 'none' },
          ]}>
          {Platform.OS !== 'android' && (
            <BlurView intensity={32} tint="dark" style={StyleSheet.absoluteFill} />
          )}
          <View
            style={[
              StyleSheet.absoluteFill,
              styles.backdropScrim,
              Platform.OS === 'android' && styles.backdropScrimSolid,
            ]}
          />
        </Animated.View>

        {keyboardAvoiding && Platform.OS !== 'web' ? (
          <KeyboardAvoidingView
            style={styles.root}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            {stageBody}
          </KeyboardAvoidingView>
        ) : (
          stageBody
        )}

        {overlayChildren}
      </View>
    </ModalPortal>
  );
}
