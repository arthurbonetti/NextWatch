import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useCallback, useEffect, useId, useImperativeHandle, useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, View } from 'react-native';

import { AnimatedModalShell } from '@/components/organisms/AnimatedModalShell';
import { Theme } from '@/constants/theme';
import { FONT_FAMILIES } from '@/constants/typography';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import {
  formatBirthDateInput,
  getMaxBirthDateIso,
  isoDateToLocalDate,
  localDateToIsoDate,
  MIN_BIRTH_DATE_ISO,
} from '@/utils/contentRating';

import { AppText } from './AppText';
import type { BirthDatePickerProps } from './BirthDatePicker.types';

export type { BirthDatePickerHandle, BirthDatePickerProps } from './BirthDatePicker.types';

function clampIsoDate(isoDate: string, maxIso: string): string {
  if (isoDate < MIN_BIRTH_DATE_ISO) return MIN_BIRTH_DATE_ISO;
  if (isoDate > maxIso) return maxIso;
  return isoDate;
}

function buildPickerBounds() {
  const minDate = new Date(1900, 0, 1, 0, 0, 0, 0);
  const maxIso = getMaxBirthDateIso();
  const maxBase = isoDateToLocalDate(maxIso) ?? new Date();
  const maxDate = new Date(maxBase.getFullYear(), maxBase.getMonth(), maxBase.getDate(), 23, 59, 59, 999);
  return { minDate, maxDate, maxBase, maxIso };
}

function clampLocalDate(date: Date, minDate: Date, maxDate: Date): Date {
  if (date.getTime() < minDate.getTime()) return minDate;
  if (date.getTime() > maxDate.getTime()) return maxDate;
  return date;
}

export function BirthDatePicker({
  ref,
  rotulo,
  placeholder = 'Selecionar data',
  value,
  onChange,
  erro,
  disabled = false,
}: BirthDatePickerProps) {
  const { colors, isDark } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [isOpen, setIsOpen] = useState(false);
  const [draftDate, setDraftDate] = useState<Date>(() => new Date(2000, 0, 1, 12, 0, 0, 0));
  const [bounds, setBounds] = useState(() => {
    const initial = buildPickerBounds();
    return { minDate: initial.minDate, maxDate: initial.maxDate, maxIso: initial.maxIso };
  });
  const androidOpenRef = useRef(false);
  const reactId = useId();
  const fieldId = `nw-birthdate-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const labelId = `${fieldId}-label`;
  const errorId = `${fieldId}-error`;

  useEffect(() => {
    return () => {
      if (Platform.OS === 'android' && androidOpenRef.current) {
        androidOpenRef.current = false;
        void DateTimePickerAndroid.dismiss('date').catch(() => {});
      }
    };
  }, []);

  const openPicker = useCallback(() => {
    if (disabled) return;
    Keyboard.dismiss();

    const nextBounds = buildPickerBounds();
    const parsedValue = value ? isoDateToLocalDate(value) : null;
    const initialDate = clampLocalDate(parsedValue ?? nextBounds.maxBase, nextBounds.minDate, nextBounds.maxDate);

    if (Platform.OS === 'android') {
      if (androidOpenRef.current) return;
      androidOpenRef.current = true;
      setIsOpen(true);

      DateTimePickerAndroid.open({
        value: initialDate,
        mode: 'date',
        display: 'default',
        minimumDate: nextBounds.minDate,
        maximumDate: nextBounds.maxDate,
        onValueChange: (_event, selectedDate) => {
          androidOpenRef.current = false;
          setIsOpen(false);
          onChange(clampIsoDate(localDateToIsoDate(selectedDate), nextBounds.maxIso));
        },
        onDismiss: () => {
          androidOpenRef.current = false;
          setIsOpen(false);
        },
        onError: () => {
          androidOpenRef.current = false;
          setIsOpen(false);
        },
      });
      return;
    }

    setBounds({
      minDate: nextBounds.minDate,
      maxDate: nextBounds.maxDate,
      maxIso: nextBounds.maxIso,
    });
    setDraftDate(initialDate);
    setIsOpen(true);
  }, [disabled, onChange, value]);

  useImperativeHandle(
    ref,
    () => ({
      focus: () => {},
      open: openPicker,
    }),
    [openPicker],
  );

  const hasError = Boolean(erro);
  const displayValue = isoDateToLocalDate(value) ? formatBirthDateInput(value) : '';
  const iconColor = hasError
    ? colors.dangerText
    : isOpen
      ? colors.accentLink
      : colors.textSecondary;

  const handleConfirmIos = () => {
    setIsOpen(false);
    onChange(clampIsoDate(localDateToIsoDate(draftDate), bounds.maxIso));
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

      <Pressable
        onPress={openPicker}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={rotulo ?? 'Data de nascimento'}
        accessibilityValue={{ text: displayValue || 'Nenhuma data selecionada' }}
        accessibilityHint="Abre o calendário para selecionar a data"
        accessibilityState={{ disabled }}
        style={({ pressed }) => [
          styles.inputContainer,
          isOpen && styles.inputFocado,
          hasError && styles.inputErro,
          disabled && styles.inputDesabilitado,
          pressed && !disabled && styles.pressed,
        ]}
      >
        <AppText
          numberOfLines={1}
          style={[styles.valueText, !displayValue && styles.placeholderText]}
        >
          {displayValue || placeholder}
        </AppText>
        <MaterialIcons
          name="calendar-today"
          size={20}
          color={iconColor}
          accessible={false}
          importantForAccessibility="no"
        />
      </Pressable>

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

      {Platform.OS === 'ios' ? (
        <AnimatedModalShell
          visible={isOpen}
          onClose={() => setIsOpen(false)}
          variant="sheet"
          dialogLabel="Selecionar data de nascimento"
          scrollable
        >
          <View style={styles.sheetHeader}>
            <Pressable
              onPress={() => setIsOpen(false)}
              hitSlop={8}
              accessibilityRole="button"
              style={({ pressed }) => [styles.sheetAction, pressed && styles.pressed]}
            >
              <AppText tipo="legenda" peso="forte" style={styles.cancelText}>
                Cancelar
              </AppText>
            </Pressable>
            <AppText tipo="texto" peso="forte" style={styles.sheetTitle}>
              Data de nascimento
            </AppText>
            <Pressable
              onPress={handleConfirmIos}
              hitSlop={8}
              accessibilityRole="button"
              style={({ pressed }) => [styles.sheetAction, styles.sheetActionRight, pressed && styles.pressed]}
            >
              <AppText tipo="legenda" peso="forte" style={styles.confirmText}>
                Confirmar
              </AppText>
            </Pressable>
          </View>
          <View style={styles.iosPickerWrapper}>
            <DateTimePicker
              value={draftDate}
              mode="date"
              display="inline"
              locale="pt-BR"
              minimumDate={bounds.minDate}
              maximumDate={bounds.maxDate}
              themeVariant={isDark ? 'dark' : 'light'}
              accentColor={colors.accentPrimary}
              onValueChange={(_event, selectedDate) => {
                setDraftDate(selectedDate);
              }}
            />
          </View>
        </AnimatedModalShell>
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
    justifyContent: 'space-between' as const,
    gap: 10,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.bgSurfaceAlt,
    borderRadius: 14,
    paddingHorizontal: 15,
    paddingVertical: 12,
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
  pressed: {
    opacity: 0.84,
  },
  valueText: {
    flex: 1,
    minWidth: 0,
    fontFamily: FONT_FAMILIES.sans.regular,
    fontSize: 16,
    lineHeight: 22,
    color: theme.colors.textPrimary,
  },
  placeholderText: {
    color: theme.colors.textMuted,
  },
  textoErro: {
    color: theme.colors.dangerText,
    marginTop: 6,
  },
  sheetHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: 18,
    paddingTop: 4,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderSubtle,
  },
  sheetAction: {
    minWidth: 76,
    minHeight: theme.touchTarget.min,
    justifyContent: 'center' as const,
  },
  sheetActionRight: {
    alignItems: 'flex-end' as const,
  },
  sheetTitle: {
    color: theme.colors.textPrimary,
    fontSize: 16,
    lineHeight: 22,
  },
  cancelText: {
    color: theme.colors.textSecondary,
    fontSize: 14,
  },
  confirmText: {
    color: theme.colors.accentLink,
    fontSize: 14,
  },
  iosPickerWrapper: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 16,
    alignItems: 'center' as const,
  },
});
