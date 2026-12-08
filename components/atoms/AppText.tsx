import { type Ref } from 'react';
import { StyleSheet, Text, TextProps } from 'react-native';

import { Theme } from '@/constants/theme';
import {
  resolveFontFamily,
  TABULAR_NUMS_STYLE,
  titleTypography,
  TextRole,
  TextWeight,
} from '@/constants/typography';
import { useThemedStyles } from '@/contexts/ThemeContext';

type AppTextProps = TextProps & {
  tipo?: TextRole;
  peso?: TextWeight;
  tabular?: boolean;
  headingLevel?: 1 | 2 | 3 | 4 | 5 | 6;
  ref?: Ref<Text>;
  tabIndex?: -1 | 0;
};

export function AppText({
  tipo = 'texto',
  peso = 'normal',
  tabular = false,
  headingLevel,
  ref,
  style,
  children,
  ...props
}: AppTextProps) {
  const styles = useThemedStyles(createStyles);
  // Cada alias seleciona um arquivo estático da Satoshi com o peso correspondente.
  const fontFamily = resolveFontFamily(peso);

  return (
    <Text
      ref={ref}
      accessibilityRole={headingLevel ? 'header' : undefined}
      {...(headingLevel && { 'aria-level': headingLevel })}
      style={[
        styles.base,
        textStyle[tipo],
        { fontFamily },
        tabular && TABULAR_NUMS_STYLE,
        style,
      ]}
      {...props}
    >
      {children}
    </Text>
  );
}

const textStyle = StyleSheet.create({
  destaque: {
    fontSize: 32,
    lineHeight: 37,
    letterSpacing: 32 * -0.02,
  },
  titulo: titleTypography(26),
  subtitulo: {
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.18,
  },
  texto: {
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: 0,
  },
  legenda: {
    fontSize: 12,
    lineHeight: 17,
    letterSpacing: 0,
  },
});

const createStyles = (theme: Theme) => ({
  base: {
    color: theme.colors.textPrimary,
  },
});
