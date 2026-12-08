import { Platform, type TextStyle } from 'react-native';

const SANS_FALLBACK = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

function withWebFallback(fontName: string, fallback: string): string {
  return Platform.OS === 'web' ? `"${fontName}", ${fallback}` : fontName;
}

export const FONT_NAMES = {
  regular: 'Satoshi-Regular',
  medium: 'Satoshi-Medium',
  bold: 'Satoshi-Bold',
  black: 'Satoshi-Black',
} as const;

export const FONT_FAMILIES = {
  regular: withWebFallback(FONT_NAMES.regular, SANS_FALLBACK),
  medium: withWebFallback(FONT_NAMES.medium, SANS_FALLBACK),
  bold: withWebFallback(FONT_NAMES.bold, SANS_FALLBACK),
  black: withWebFallback(FONT_NAMES.black, SANS_FALLBACK),
} as const;

export type TextRole = 'destaque' | 'titulo' | 'subtitulo' | 'texto' | 'legenda';
export type TextWeight = 'normal' | 'medio' | 'forte' | 'extraforte';

export function resolveFontFamily(peso: TextWeight = 'normal'): string {
  switch (peso) {
    case 'extraforte':
      return FONT_FAMILIES.black;
    case 'forte':
      return FONT_FAMILIES.bold;
    case 'medio':
      return FONT_FAMILIES.medium;
    default:
      return FONT_FAMILIES.regular;
  }
}

export function titleTypography(fontSize: number) {
  return {
    fontSize,
    lineHeight: fontSize * 1.2,
    letterSpacing: fontSize * -0.015,
  };
}

export const TABULAR_NUMS_STYLE: Pick<TextStyle, 'fontVariant'> = {
  fontVariant: ['tabular-nums'],
};
