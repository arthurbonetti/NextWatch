import { Platform, TextStyle } from 'react-native';

const DISPLAY_FALLBACK = 'Georgia, "Times New Roman", serif';
const SANS_FALLBACK = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

function withWebFallback(fontName: string, fallback: string): string {
  return Platform.OS === 'web' ? `"${fontName}", ${fallback}` : fontName;
}

export const FONT_FAMILIES = {
  display: {
    semibold: withWebFallback('Fraunces_600SemiBold', DISPLAY_FALLBACK),
    bold: withWebFallback('Fraunces_700Bold', DISPLAY_FALLBACK),
  },
  sans: {
    regular: withWebFallback('PlusJakartaSans_400Regular', SANS_FALLBACK),
    medium: withWebFallback('PlusJakartaSans_500Medium', SANS_FALLBACK),
    semibold: withWebFallback('PlusJakartaSans_600SemiBold', SANS_FALLBACK),
    bold: withWebFallback('PlusJakartaSans_700Bold', SANS_FALLBACK),
  },
} as const;

export type TextRole = 'destaque' | 'titulo' | 'subtitulo' | 'texto' | 'legenda';
export type TextWeight = 'normal' | 'medio' | 'semiforte' | 'forte';
export type TextFamily = 'editorial' | 'sans';

export const TABULAR_NUMS_STYLE: Pick<TextStyle, 'fontVariant'> = {
  fontVariant: ['tabular-nums'],
};
