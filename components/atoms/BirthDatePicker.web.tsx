import { type CSSProperties, useCallback, useId, useImperativeHandle, useRef, useState } from 'react';
import { View } from 'react-native';

import { Theme } from '@/constants/theme';
import { FONT_FAMILIES } from '@/constants/typography';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { getMaxBirthDateIso, MIN_BIRTH_DATE_ISO } from '@/utils/contentRating';

import { AppText } from './AppText';
import type { BirthDatePickerProps } from './BirthDatePicker.types';

export type { BirthDatePickerHandle, BirthDatePickerProps } from './BirthDatePicker.types';

type PickerInputElement = HTMLInputElement & {
  showPicker?: () => void;
};

export function BirthDatePicker({
  ref,
  rotulo,
  value,
  onChange,
  erro,
  disabled = false,
}: BirthDatePickerProps) {
  const { colors, resolvedMode } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<PickerInputElement>(null);
  const reactId = useId();
  const inputId = `nw-birthdate-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const labelId = `${inputId}-label`;
  const errorId = `${inputId}-error`;
  const maxIso = getMaxBirthDateIso();
  const hasError = Boolean(erro);

  const openNativeWebPicker = useCallback(
    (element: PickerInputElement | null) => {
      if (!element || disabled) return;
      try {
        element.showPicker?.();
      } catch {
        // Alguns navegadores bloqueiam showPicker fora de gesto direto do usuário.
      }
    },
    [disabled],
  );

  useImperativeHandle(
    ref,
    () => ({
      focus: () => {
        inputRef.current?.focus();
      },
      open: () => {
        inputRef.current?.focus();
        openNativeWebPicker(inputRef.current);
      },
    }),
    [openNativeWebPicker],
  );

  const webInputStyle: CSSProperties = {
    width: '100%',
    minHeight: 48,
    border: 'none',
    backgroundColor: 'transparent',
    outline: 'none',
    fontFamily: FONT_FAMILIES.sans.regular,
    fontSize: 16,
    lineHeight: '22px',
    color: value ? colors.textPrimary : colors.textMuted,
    colorScheme: resolvedMode,
    padding: '12px 0',
    cursor: disabled ? 'not-allowed' : 'pointer',
    boxSizing: 'border-box',
  };

  return (
    <View style={styles.wrapper}>
      {rotulo ? (
        <View style={styles.labelRow}>
          <AppText nativeID={labelId} tipo="legenda" peso="semiforte" style={styles.rotulo}>
            {rotulo}
          </AppText>
        </View>
      ) : null}

      <View
        style={[
          styles.inputContainer,
          focused && styles.inputFocado,
          hasError && styles.inputErro,
          disabled && styles.inputDesabilitado,
        ]}
      >
        <input
          ref={inputRef}
          id={inputId}
          type="date"
          value={value}
          min={MIN_BIRTH_DATE_ISO}
          max={maxIso}
          disabled={disabled}
          autoComplete="bday"
          aria-labelledby={rotulo ? labelId : undefined}
          aria-invalid={hasError}
          aria-describedby={hasError ? errorId : undefined}
          style={webInputStyle}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onClick={(e) => {
            openNativeWebPicker(e.currentTarget as PickerInputElement);
          }}
          onChange={(e) => {
            onChange(e.target.value);
          }}
        />
      </View>

      {erro ? (
        <AppText
          nativeID={errorId}
          tipo="legenda"
          peso="medio"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={styles.textoErro}
        >
          {erro}
        </AppText>
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) => ({
  wrapper: {
    marginBottom: 16,
  },
  labelRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: 8,
    marginBottom: 7,
  },
  rotulo: {
    color: theme.colors.textPrimary,
    fontSize: 13,
    lineHeight: 18,
  },
  inputContainer: {
    minHeight: 50,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.bgSurfaceAlt,
    borderRadius: 14,
    paddingHorizontal: 15,
  },
  inputFocado: {
    borderColor: theme.colors.borderFocused,
    backgroundColor: theme.colors.bgSurface,
  },
  inputErro: {
    borderColor: theme.colors.dangerText,
    backgroundColor: theme.colors.dangerIconBg,
  },
  inputDesabilitado: {
    opacity: 0.6,
  },
  textoErro: {
    color: theme.colors.dangerText,
    marginTop: 6,
  },
});
