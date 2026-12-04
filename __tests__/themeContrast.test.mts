import assert from 'node:assert/strict';
import test from 'node:test';

import { darkColors, lightColors } from '../constants/themeColors.ts';

function srgbChannelToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return (
    0.2126 * srgbChannelToLinear(r) +
    0.7152 * srgbChannelToLinear(g) +
    0.0722 * srgbChannelToLinear(b)
  );
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

test('tab icons have at least 3:1 contrast against their backgrounds in both themes', () => {
  for (const colors of [lightColors, darkColors]) {
    assert.ok(contrastRatio(colors.tabBarInactiveTint, colors.tabBarBg) >= 3);
    assert.ok(contrastRatio(colors.tabBarActiveTint, colors.tabBarActiveBg) >= 3);
    assert.notEqual(colors.tabBarActiveBg, colors.tabBarBg);
  }
});

test('savedActiveText, ratingScoreText, and focusRing meet WCAG 2.2 contrast thresholds in light and dark themes', () => {
  for (const [mode, colors] of [
    ['light', lightColors],
    ['dark', darkColors],
  ] as const) {
    assert.ok(
      contrastRatio(colors.savedActiveText, colors.savedActiveBg) >= 4.5,
      `${mode}: savedActiveText on savedActiveBg must be >= 4.5`,
    );
    assert.ok(
      contrastRatio(colors.savedActiveIcon, colors.savedActiveBg) >= 3.0,
      `${mode}: savedActiveIcon on savedActiveBg must be >= 3.0`,
    );
    assert.ok(
      contrastRatio(colors.ratingScoreText, colors.bgSurface) >= 4.5,
      `${mode}: ratingScoreText on bgSurface must be >= 4.5`,
    );
    assert.ok(
      contrastRatio(colors.ratingScoreText, colors.bgSurfaceAlt) >= 3.0,
      `${mode}: ratingScoreText on bgSurfaceAlt must be >= 3.0`,
    );
    assert.ok(
      contrastRatio(colors.focusRing, colors.bgPrimary) >= 3.0,
      `${mode}: focusRing on bgPrimary must be >= 3.0`,
    );
    assert.ok(
      contrastRatio(colors.focusRing, colors.bgSurface) >= 3.0,
      `${mode}: focusRing on bgSurface must be >= 3.0`,
    );
    assert.ok(
      contrastRatio(colors.focusRing, colors.bgSurfaceAlt) >= 3.0,
      `${mode}: focusRing on bgSurfaceAlt must be >= 3.0`,
    );
  }
});
