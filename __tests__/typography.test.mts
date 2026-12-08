import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { resolve } from 'node:path';
import test from 'node:test';

let currentPlatformOs: 'android' | 'web' = 'android';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'react-native') {
      return next(
        `data:text/javascript,export const Platform = { get OS() { return ${JSON.stringify(currentPlatformOs)}; } };`,
        context,
      );
    }
    return next(specifier, context);
  },
});

const FONT_FILES = [
  'assets/fonts/Satoshi-Regular.ttf',
  'assets/fonts/Satoshi-Medium.ttf',
  'assets/fonts/Satoshi-Bold.ttf',
  'assets/fonts/Satoshi-Black.ttf',
] as const;

test('arquivos Satoshi TTF existem e possuem cabeçalho TrueType válido', () => {
  for (const relativePath of FONT_FILES) {
    const absolutePath = resolve(relativePath);
    assert.ok(existsSync(absolutePath), `Arquivo ausente: ${relativePath}`);
    const bytes = readFileSync(absolutePath);
    assert.ok(bytes.length > 1024, `Arquivo vazio ou truncado: ${relativePath}`);
    assert.deepEqual(
      [...bytes.subarray(0, 4)],
      [0x00, 0x01, 0x00, 0x00],
      `Assinatura sfnt TrueType inválida em ${relativePath}`,
    );
  }
});

test('constants/typography seleciona os quatro arquivos Satoshi no nativo e na web', async () => {
  currentPlatformOs = 'android';
  const nativeMod = await import('../constants/typography.ts?platform=android');

  assert.deepEqual(nativeMod.FONT_NAMES, {
    regular: 'Satoshi-Regular',
    medium: 'Satoshi-Medium',
    bold: 'Satoshi-Bold',
    black: 'Satoshi-Black',
  });
  assert.deepEqual(nativeMod.FONT_FAMILIES, nativeMod.FONT_NAMES);
  assert.equal(nativeMod.resolveFontFamily(), 'Satoshi-Regular');
  assert.equal(nativeMod.resolveFontFamily('normal'), 'Satoshi-Regular');
  assert.equal(nativeMod.resolveFontFamily('medio'), 'Satoshi-Medium');
  assert.equal(nativeMod.resolveFontFamily('forte'), 'Satoshi-Bold');
  assert.equal(nativeMod.resolveFontFamily('extraforte'), 'Satoshi-Black');

  currentPlatformOs = 'web';
  const webMod = await import('../constants/typography.ts?platform=web');

  assert.deepEqual(Object.keys(webMod.FONT_FAMILIES), ['regular', 'medium', 'bold', 'black']);
  for (const [key, fontName] of Object.entries(webMod.FONT_NAMES)) {
    const cssFamily = webMod.FONT_FAMILIES[key as keyof typeof webMod.FONT_FAMILIES];
    assert.ok(cssFamily.startsWith(`"${fontName}", `), `Fallback web ausente para ${key}`);
    assert.ok(cssFamily.endsWith('sans-serif'), `Fallback web deve ser sans-serif para ${key}`);
    assert.equal(/Fraunces|PlusJakartaSans|serif(?!,|$)/i.test(cssFamily.replace(/sans-serif$/i, '')), false);
  }
  assert.equal(webMod.resolveFontFamily('normal'), webMod.FONT_FAMILIES.regular);
  assert.equal(webMod.resolveFontFamily('medio'), webMod.FONT_FAMILIES.medium);
  assert.equal(webMod.resolveFontFamily('forte'), webMod.FONT_FAMILIES.bold);
  assert.equal(webMod.resolveFontFamily('extraforte'), webMod.FONT_FAMILIES.black);
});

test('app.json registra as quatro fontes Satoshi no plugin expo-font e package.json remove Google Fonts antigos', () => {
  const appJson = JSON.parse(readFileSync(resolve('app.json'), 'utf8')) as {
    expo: { plugins: unknown[] };
  };
  const expoFontPlugin = appJson.expo.plugins.find(
    (entry): entry is [string, { fonts?: string[] }] =>
      Array.isArray(entry) && entry[0] === 'expo-font',
  );

  assert.ok(expoFontPlugin, 'Plugin expo-font com configuração de fontes não encontrado em app.json');
  assert.deepEqual(expoFontPlugin[1]?.fonts, [
    './assets/fonts/Satoshi-Regular.ttf',
    './assets/fonts/Satoshi-Medium.ttf',
    './assets/fonts/Satoshi-Bold.ttf',
    './assets/fonts/Satoshi-Black.ttf',
  ]);

  const packageJson = JSON.parse(readFileSync(resolve('package.json'), 'utf8')) as {
    dependencies?: Record<string, string>;
  };
  assert.equal(packageJson.dependencies?.['@expo-google-fonts/fraunces'], undefined);
  assert.equal(packageJson.dependencies?.['@expo-google-fonts/plus-jakarta-sans'], undefined);
});
