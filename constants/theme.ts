import { FONT_FAMILIES } from '@/constants/typography';

import {
  darkColors,
  lightColors,
  type ResolvedThemeMode,
  type ThemeColors,
  type ThemeMode,
} from './themeColors';

export {
  darkColors,
  lightColors,
  type ResolvedThemeMode,
  type ThemeColors,
  type ThemeMode,
};

const sharedMetrics = {
  spacing: {
    none: 0,
    xxs: 2,
    xs: 4,
    sm: 6,
    md: 8,
    base: 10,
    lg: 12,
    xl: 14,
    xxl: 16,
    s18: 18,
    s20: 20,
    s22: 22,
    s24: 24,
    s28: 28,
    s32: 32,
  },
  radius: {
    xs: 8,
    sm: 10,
    md: 12,
    lg: 14,
    xl: 16,
    pill: 18,
    xxl: 20,
    card: 24,
    sheet: 26,
    full: 999,
  },
  touchTarget: {
    min: 44,
    button: 50,
    cta: 52,
  },
  fonts: FONT_FAMILIES,
  fontSizes: {
    xs: 10,
    sm: 11,
    caption: 12,
    bodySm: 13,
    bodyMd: 14,
    body: 15,
    sub: 17,
    titleSm: 19,
    title: 22,
    titleLg: 25,
  },
  lineHeights: {
    xs: 13,
    sm: 15,
    caption: 17,
    bodySm: 18,
    bodyMd: 20,
    body: 22,
    sub: 24,
    title: 27,
    titleLg: 30,
  },
  motion: {
    backdropFadeMs: 180,
    modalExitMs: 150,
    disclosureOpenMs: 250,
    disclosureCloseMs: 195,
    centerEnterSpring: { damping: 24, stiffness: 360, mass: 0.78 },
    sheetEnterSpring: { damping: 26, stiffness: 340, mass: 0.8 },
    sheetDragSnapSpring: { damping: 28, stiffness: 360 },
    layoutSpring: { damping: 30, stiffness: 360, mass: 0.75 },
    switchDurationMs: 160,
    chipColorDurationMs: 120,
    pressDurationMs: 85,
  },
} as const;

export type Theme = typeof sharedMetrics & {
  mode: ResolvedThemeMode;
  isDark: boolean;
  colors: ThemeColors;
};

export const lightTheme: Theme = {
  ...sharedMetrics,
  mode: 'light',
  isDark: false,
  colors: lightColors,
};

export const darkTheme: Theme = {
  ...sharedMetrics,
  mode: 'dark',
  isDark: true,
  colors: darkColors,
};

export const THEME = lightTheme;

const SAFE_HEX_REGEX = /^#([0-9a-fA-F]{6})$/;

function parseHexRgb(hex: string): { r: number; g: number; b: number } | null {
  const match = SAFE_HEX_REGEX.exec(hex.trim());
  if (!match) return null;
  const raw = match[1]!;
  return {
    r: Number.parseInt(raw.slice(0, 2), 16),
    g: Number.parseInt(raw.slice(2, 4), 16),
    b: Number.parseInt(raw.slice(4, 6), 16),
  };
}

/**
 * Converte uma cor hex #RRGGBB em rgba com transparência controlada.
 */
export function withAlpha(hex: string, alpha: number): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return `rgba(229, 140, 52, ${alpha})`;
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${clamped})`;
}

/**
 * Resolve a cor de destaque semântica da interface de detalhes,
 * mantendo disciplina cromática âmbar/bronze do Design System em vez de tons azuis/aleatórios de pôster.
 */
export function resolveTitleAccentColor(_color?: string | null, isDark = false): string {
  return isDark ? darkColors.accentPrimary : lightColors.accentLink;
}
