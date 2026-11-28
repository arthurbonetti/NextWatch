import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import type { SelectedAvatarAsset } from '@/hooks/useProfile';

export type PickAvatarAssetResult =
  | { status: 'selected'; asset: SelectedAvatarAsset }
  | { status: 'canceled' }
  | { status: 'error'; error: string };

/**
 * Solicita permissão (quando necessário) e abre a galeria para escolher uma foto quadrada de avatar.
 */
export async function pickAvatarAssetFromLibrary(): Promise<PickAvatarAssetResult> {
  try {
    if (Platform.OS !== 'web') {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        return {
          status: 'error',
          error: 'Permita o acesso à galeria nas configurações do aparelho para enviar uma foto.',
        };
      }
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: false,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.9,
      exif: false,
      base64: true,
    });

    if (result.canceled || !result.assets?.length) {
      return { status: 'canceled' };
    }

    return { status: 'selected', asset: result.assets[0] };
  } catch {
    return {
      status: 'error',
      error: 'Não foi possível carregar a imagem selecionada. Tente outra foto.',
    };
  }
}
