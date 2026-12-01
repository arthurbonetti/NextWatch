import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Font from 'expo-font';
import { ComponentProps, useEffect, useState } from 'react';
import { Platform, StyleProp, Text, TextStyle } from 'react-native';

import { getFallbackIconGlyph } from '@/utils/iconFallback';

export type MaterialIconName = ComponentProps<typeof MaterialIcons>['name'];

type AppIconProps = Omit<ComponentProps<typeof MaterialIcons>, 'style'> & {
  size?: number;
  style?: StyleProp<TextStyle>;
};

const MATERIAL_FONT_FAMILY = MaterialIcons.getFontFamily();
type FontLoadStatus = 'idle' | 'loading' | 'loaded' | 'error';

let materialFontStatus: FontLoadStatus = 'idle';
const fontListeners = new Set<() => void>();

function notifyFontListeners() {
  for (const listener of fontListeners) {
    listener();
  }
}

function isMaterialFontReady(): boolean {
  return materialFontStatus === 'loaded' || Font.isLoaded(MATERIAL_FONT_FAMILY);
}

function ensureMaterialFontLoaded(): void {
  if (isMaterialFontReady()) {
    if (materialFontStatus !== 'loaded') {
      materialFontStatus = 'loaded';
      notifyFontListeners();
    }
    return;
  }
  if (materialFontStatus === 'loading' || materialFontStatus === 'error') {
    return;
  }
  materialFontStatus = 'loading';
  void MaterialIcons.loadFont()
    .then(() => {
      materialFontStatus = 'loaded';
      notifyFontListeners();
    })
    .catch(() => {
      materialFontStatus = 'error';
      notifyFontListeners();
    });
}

/**
 * Wrapper de MaterialIcons com métricas padronizadas (sem font padding extra
 * no Android e caixa quadrada com lineHeight igual ao tamanho) para alinhamento
 * preciso dentro de círculos, quadrados e botões de ícone.
 * Na web, exibe glifo de fallback na mesma caixa enquanto a fonte carrega ou falha.
 */
export function AppIcon({ size = 20, style, ...rest }: AppIconProps) {
  const [fontReady, setFontReady] = useState<boolean>(
    () => Platform.OS !== 'web' || isMaterialFontReady(),
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || fontReady) return;

    const handleFontUpdate = () => {
      if (isMaterialFontReady()) {
        setFontReady(true);
      }
    };

    fontListeners.add(handleFontUpdate);
    ensureMaterialFontLoaded();
    handleFontUpdate();

    return () => {
      fontListeners.delete(handleFontUpdate);
    };
  }, [fontReady]);

  const boxStyle: TextStyle = {
    width: size,
    height: size,
    lineHeight: size,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  };

  if (!fontReady) {
    return (
      <Text
        accessible={rest.accessible}
        accessibilityLabel={rest.accessibilityLabel}
        style={[
          boxStyle,
          {
            fontSize: Math.max(10, Math.round(size * 0.72)),
            color: rest.color,
          },
          style,
        ]}
      >
        {getFallbackIconGlyph(String(rest.name))}
      </Text>
    );
  }

  return (
    <MaterialIcons
      size={size}
      {...rest}
      style={[boxStyle, style]}
    />
  );
}
