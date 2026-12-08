import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Linking from 'expo-linking';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';

import { AppText } from '@/components/atoms/AppText';
import { AnimatedModalShell } from '@/components/organisms/AnimatedModalShell';
import { Theme } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { triggerSelectionHaptic } from '@/utils/haptics';
import { buildYouTubeWatchUrl, extractYouTubeVideoId } from '@/utils/youtube';

import { TrailerEmbed } from './TrailerEmbed';

type TrailerPlayerModalProps = {
  visible: boolean;
  trailerUrl: string | null;
  titleName: string;
  onClose: () => void;
};

/**
 * Modal leve e sob demanda para reproduzir trailers do YouTube dentro do app.
 * Só monta o WebView/iframe enquanto visível e sem erro, liberando memória ao fechar.
 */
export function TrailerPlayerModal({
  visible,
  trailerUrl,
  titleName,
  onClose,
}: TrailerPlayerModalProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const titleRef = useRef<Text>(null);

  const videoId = extractYouTubeVideoId(trailerUrl);
  const watchUrl = videoId ? buildYouTubeWatchUrl(videoId) : trailerUrl;
  const sessionKey = visible && videoId ? videoId : null;

  const [prevSessionKey, setPrevSessionKey] = useState<string | null>(sessionKey);
  const [loaded, setLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);

  if (prevSessionKey !== sessionKey) {
    setPrevSessionKey(sessionKey);
    setLoaded(false);
    setHasError(false);
  }

  const openExternal = useCallback(
    (targetUrl: string) => {
      triggerSelectionHaptic();
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.open(targetUrl, '_blank', 'noopener,noreferrer');
      } else {
        void Linking.openURL(targetUrl).catch(() => {});
      }
      onClose();
    },
    [onClose],
  );

  const handleOpenWatchUrl = useCallback(() => {
    if (!watchUrl) return;
    openExternal(watchUrl);
  }, [openExternal, watchUrl]);

  const handleLoadEnd = useCallback(() => {
    setLoaded(true);
  }, []);

  const handleError = useCallback(() => {
    setHasError(true);
    setLoaded(true);
  }, []);

  const canRenderModal = visible && Boolean(videoId);

  return (
    <AnimatedModalShell
      visible={canRenderModal}
      onClose={onClose}
      variant="center"
      maxWidth={560}
      dialogLabel={`Trailer de ${titleName}`}
      initialFocusRef={titleRef}
      backdropDismissible
      backdropAccessibilityLabel="Fechar player de trailer"
      contentContainerStyle={styles.shellCard}>
      <View style={styles.header}>
        <AppText
          ref={titleRef}
          headingLevel={2}
          tabIndex={Platform.OS === 'web' ? -1 : undefined}
          tipo="subtitulo"
          peso="forte"
          numberOfLines={1}
          style={styles.title}>
          {titleName}
        </AppText>
        <AppText tipo="legenda" peso="medio" style={styles.subtitle}>
          Trailer
        </AppText>
      </View>

      <View style={styles.stage}>
        {canRenderModal && videoId && !hasError ? (
          <>
            <TrailerEmbed
              videoId={videoId}
              titleName={titleName}
              onLoadEnd={handleLoadEnd}
              onError={handleError}
              onOpenExternal={openExternal}
            />
            {!loaded && (
              <View style={[styles.loadingOverlay, { pointerEvents: 'none' }]}>
                <ActivityIndicator size="small" color={colors.accentPrimary} />
              </View>
            )}
          </>
        ) : (
          <View style={styles.errorState}>
            <MaterialIcons name="ondemand-video" size={28} color={colors.textMuted} />
            <AppText tipo="legenda" style={styles.errorText}>
              Não foi possível reproduzir o trailer no app.
            </AppText>
            {watchUrl && (
              <Pressable
                onPress={handleOpenWatchUrl}
                style={({ pressed }) => [styles.fallbackBtn, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Abrir trailer no YouTube">
                <MaterialIcons name="open-in-new" size={15} color={colors.textOnAccent} />
                <AppText tipo="legenda" peso="forte" style={styles.fallbackBtnText}>
                  Abrir no YouTube
                </AppText>
              </Pressable>
            )}
          </View>
        )}
      </View>

      <View style={styles.footer}>
        {watchUrl && (
          <Pressable
            onPress={handleOpenWatchUrl}
            style={({ pressed }) => [styles.externalBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Abrir trailer no YouTube">
            <MaterialIcons name="open-in-new" size={15} color={colors.savedActiveText} />
            <AppText tipo="legenda" peso="forte" style={styles.externalBtnText}>
              Abrir no YouTube
            </AppText>
          </Pressable>
        )}

        <Pressable
          onPress={onClose}
          style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Fechar trailer">
          <AppText tipo="legenda" peso="forte" style={styles.closeBtnText}>
            Fechar
          </AppText>
        </Pressable>
      </View>
    </AnimatedModalShell>
  );
}

const createStyles = (theme: Theme) => ({
  shellCard: {
    padding: theme.spacing.base,
    gap: theme.spacing.md,
  },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: theme.spacing.md,
  },
  title: {
    flex: 1,
    color: theme.colors.textPrimary,
    fontSize: 16,
    lineHeight: 21,
  },
  subtitle: {
    color: theme.colors.textSecondary,
    fontSize: 12,
  },
  stage: {
    width: '100%' as const,
    aspectRatio: 16 / 9,
    backgroundColor: '#000000',
    borderRadius: theme.radius.md,
    overflow: 'hidden' as const,
    position: 'relative' as const,
  },
  loadingOverlay: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  errorState: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: theme.spacing.xl,
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.bgSurfaceAlt,
  },
  errorText: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    textAlign: 'center' as const,
  },
  fallbackBtn: {
    marginTop: theme.spacing.xs,
    minHeight: 36,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    paddingHorizontal: theme.spacing.base,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.accentPrimary,
  },
  fallbackBtnText: {
    color: theme.colors.textOnAccent,
    fontSize: 12.5,
  },
  footer: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'flex-end' as const,
    gap: theme.spacing.sm,
  },
  externalBtn: {
    minHeight: 38,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.savedActiveBg,
    borderWidth: 1,
    borderColor: theme.colors.savedActiveBorder,
  },
  externalBtnText: {
    color: theme.colors.savedActiveText,
    fontSize: 12.5,
  },
  closeBtn: {
    minHeight: 38,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: theme.spacing.base,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.bgSurfaceAlt,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  closeBtnText: {
    color: theme.colors.textPrimary,
    fontSize: 12.5,
  },
  pressed: {
    opacity: 0.84,
  },
});
