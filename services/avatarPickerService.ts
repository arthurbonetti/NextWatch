import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { PermissionsAndroid, Platform } from 'react-native';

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
  | { status: 'error'; error: string; needsSettings?: boolean };

const AVATAR_COMPRESSION_QUALITY = 0.85;

type PhotoLibraryPermissionResult =
  | { granted: true }
  | { granted: false; error: string; needsSettings: boolean };

const DENIED_PHOTO_PERMISSION_ERROR =
  'Permissão de acesso às fotos negada. Permita o acesso para enviar uma foto de perfil.';
const SETTINGS_PHOTO_PERMISSION_ERROR =
  'Permita o acesso às fotos e arquivos nos Ajustes do aparelho para enviar uma foto.';

async function requestPhotoLibraryPermission(): Promise<PhotoLibraryPermissionResult> {
  if (Platform.OS === 'web') {
    return { granted: true };
  }

  if (Platform.OS === 'android') {
    const androidSdk = typeof Platform.Version === 'number' ? Platform.Version : Number(Platform.Version);

    if (androidSdk >= 34) {
      const imagesPerm = PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES;
      const selectedPerm = PermissionsAndroid.PERMISSIONS.READ_MEDIA_VISUAL_USER_SELECTED;
      const [hasImages, hasSelected] = await Promise.all([
        PermissionsAndroid.check(imagesPerm),
        PermissionsAndroid.check(selectedPerm),
      ]);
      if (hasImages || hasSelected) {
        return { granted: true };
      }

      const results = await PermissionsAndroid.requestMultiple([imagesPerm, selectedPerm]);
      const granted =
        results[imagesPerm] === PermissionsAndroid.RESULTS.GRANTED ||
        results[selectedPerm] === PermissionsAndroid.RESULTS.GRANTED;
      if (granted) {
        return { granted: true };
      }

      const needsSettings = results[imagesPerm] === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN;
      return {
        granted: false,
        needsSettings,
        error: needsSettings ? SETTINGS_PHOTO_PERMISSION_ERROR : DENIED_PHOTO_PERMISSION_ERROR,
      };
    }

    if (androidSdk === 33) {
      const imagesPerm = PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES;
      if (await PermissionsAndroid.check(imagesPerm)) {
        return { granted: true };
      }

      const result = await PermissionsAndroid.request(imagesPerm, {
        title: 'Acesso às fotos',
        message: 'Permitir que o NextWatch acesse suas fotos para escolher uma foto de perfil.',
        buttonPositive: 'Permitir',
        buttonNegative: 'Agora não',
      });
      if (result === PermissionsAndroid.RESULTS.GRANTED) {
        return { granted: true };
      }

      const needsSettings = result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN;
      return {
        granted: false,
        needsSettings,
        error: needsSettings ? SETTINGS_PHOTO_PERMISSION_ERROR : DENIED_PHOTO_PERMISSION_ERROR,
      };
    }

    const storagePerm = PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE;
    if (await PermissionsAndroid.check(storagePerm)) {
      return { granted: true };
    }

    const result = await PermissionsAndroid.request(storagePerm, {
      title: 'Acesso aos arquivos',
      message: 'Permitir que o NextWatch acesse suas fotos e arquivos para escolher uma foto de perfil.',
      buttonPositive: 'Permitir',
      buttonNegative: 'Agora não',
    });
    if (result === PermissionsAndroid.RESULTS.GRANTED) {
      return { granted: true };
    }

    const needsSettings = result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN;
    return {
      granted: false,
      needsSettings,
      error: needsSettings ? SETTINGS_PHOTO_PERMISSION_ERROR : DENIED_PHOTO_PERMISSION_ERROR,
    };
  }

  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (permission.granted) {
    return { granted: true };
  }

  const needsSettings = !permission.canAskAgain;
  return {
    granted: false,
    needsSettings,
    error: needsSettings ? SETTINGS_PHOTO_PERMISSION_ERROR : DENIED_PHOTO_PERMISSION_ERROR,
  };
}

/**
 * Solicita permissão de fotos/arquivos (quando necessário), abre a galeria para escolher uma foto
 * quadrada e redimensiona a imagem para o limite exibido antes da leitura dos bytes finais.
 */
export async function pickAvatarAssetFromLibrary(): Promise<PickAvatarAssetResult> {
  try {
    const permission = await requestPhotoLibraryPermission();
    if (!permission.granted) {
      return {
        status: 'error',
        error: permission.error,
        needsSettings: permission.needsSettings,
      };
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
