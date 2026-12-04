import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import type { SelectedAvatarAsset } from '@/hooks/useProfile';
import {
  computeAvatarResizeTarget,
  MAX_AVATAR_DIMENSION,
  MAX_AVATAR_SOURCE_BYTES,
  MAX_AVATAR_SOURCE_DIMENSION,
  shouldManipulateAvatarAsset,
  validateAvatarMetadata,
} from '@/utils/avatarValidation';

export type PickAvatarAssetResult =
  | { status: 'selected'; asset: SelectedAvatarAsset }
  | { status: 'canceled' }
  | { status: 'error'; error: string };

const AVATAR_COMPRESSION_QUALITY = 0.85;

/**
 * Solicita permissão (quando necessário), abre a galeria para escolher uma foto quadrada
 * e redimensiona a imagem para o limite exibido antes da leitura dos bytes finais.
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
      quality: AVATAR_COMPRESSION_QUALITY,
      exif: false,
      base64: false,
    });

    if (result.canceled || !result.assets?.length) {
      return { status: 'canceled' };
    }

    const picked = result.assets[0]!;
    const rawFileSize = picked.fileSize ?? picked.file?.size ?? null;
    const rawMimeType = picked.mimeType ?? picked.file?.type ?? null;

    const preValidation = validateAvatarMetadata(
      {
        fileSize: rawFileSize,
        width: picked.width,
        height: picked.height,
        mimeType: rawMimeType,
      },
      {
        maxBytes: MAX_AVATAR_SOURCE_BYTES,
        maxDimension: MAX_AVATAR_SOURCE_DIMENSION,
        validateMimeType: false,
      },
    );
    if (!preValidation.ok) {
      return { status: 'error', error: preValidation.error };
    }

    if (
      shouldManipulateAvatarAsset(
        {
          width: picked.width,
          height: picked.height,
          fileSize: rawFileSize,
          mimeType: rawMimeType,
        },
        MAX_AVATAR_DIMENSION,
      )
    ) {
      const resizeTarget = computeAvatarResizeTarget(
        picked.width,
        picked.height,
        MAX_AVATAR_DIMENSION,
      );
      const context = ImageManipulator.manipulate(picked.uri);
      let rendered: Awaited<ReturnType<typeof context.renderAsync>> | null = null;
      try {
        if (resizeTarget) {
          context.resize(resizeTarget);
        }
        rendered = await context.renderAsync();
        const saved = await rendered.saveAsync({
          compress: AVATAR_COMPRESSION_QUALITY,
          format: SaveFormat.JPEG,
          base64: false,
        });

        return {
          status: 'selected',
          asset: {
            uri: saved.uri,
            width: saved.width,
            height: saved.height,
            mimeType: 'image/jpeg',
          },
        };
      } finally {
        rendered?.release();
        context.release();
      }
    }

    return {
      status: 'selected',
      asset: {
        uri: picked.uri,
        width: picked.width,
        height: picked.height,
        fileSize: rawFileSize,
        mimeType: rawMimeType,
        file: picked.file ?? null,
      },
    };
  } catch {
    return {
      status: 'error',
      error: 'Não foi possível carregar a imagem selecionada. Tente outra foto.',
    };
  }
}
