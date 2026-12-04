import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable, View } from 'react-native';

import { AppText } from '@/components/atoms/AppText';
import { Theme, withAlpha } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';

type MovieProgressSectionProps = {
  titleName: string;
  watched: boolean;
  isSerial?: boolean;
  disabled: boolean;
  onToggleWatched: () => void;
};

/** Bloco compacto para marcar ou desmarcar o título como assistido. */
export function MovieProgressSection({
  titleName,
  watched,
  isSerial = false,
  disabled,
  onToggleWatched,
}: MovieProgressSectionProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const statusTitle = isSerial
    ? (watched ? 'Série assistida' : 'Ainda não assistida')
    : (watched ? 'Filme assistido' : 'Ainda não assistido');
  const hintText = watched
    ? 'Toque para desmarcar'
    : 'Marque quando terminar de assistir';

  return (
    <View
      style={[
        styles.movieProgressCard,
        watched && { borderColor: withAlpha(colors.successText, 0.42) },
      ]}>
      <MaterialIcons
        name={watched ? 'check-circle' : 'radio-button-unchecked'}
        size={22}
        color={watched ? colors.successText : colors.textMuted}
      />

      <View style={styles.movieProgressCopy}>
        <AppText tipo="texto" peso="forte" style={styles.movieProgressTitle}>
          {statusTitle}
        </AppText>
        <AppText tipo="legenda" style={styles.movieProgressHint}>
          {hintText}
        </AppText>
      </View>

      <Pressable
        onPress={onToggleWatched}
        disabled={disabled}
        style={({ pressed }) => [
          styles.movieMarkButton,
          watched ? styles.movieMarkButtonDone : styles.movieMarkButtonDefault,
          (pressed || disabled) && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityState={{ checked: watched, disabled }}
        accessibilityLabel={
          watched
            ? `Desmarcar ${titleName} como assistido`
            : `Marcar ${titleName} como assistido`
        }>
        <AppText
          tipo="legenda"
          peso="forte"
          style={[styles.movieMarkText, watched && styles.movieMarkTextDone]}>
          {watched ? 'Desmarcar' : 'Já assisti'}
        </AppText>
      </Pressable>
    </View>
  );
}

const createStyles = (theme: Theme) => ({
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.985 }],
  },
  movieProgressCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: theme.spacing.md,
    backgroundColor: theme.colors.bgSurface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: theme.spacing.md,
  },
  movieProgressCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  movieProgressTitle: {
    color: theme.colors.textPrimary,
    fontSize: 14.5,
  },
  movieProgressHint: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  movieMarkButton: {
    minHeight: 38,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  movieMarkButtonDefault: {
    backgroundColor: theme.colors.bgSurfaceAlt,
    borderColor: theme.colors.borderSubtle,
  },
  movieMarkButtonDone: {
    backgroundColor: theme.colors.bgSuccess,
    borderColor: theme.colors.borderSuccess,
  },
  movieMarkText: {
    color: theme.colors.textPrimary,
    fontSize: 12.5,
  },
  movieMarkTextDone: {
    color: theme.colors.successText,
  },
});
