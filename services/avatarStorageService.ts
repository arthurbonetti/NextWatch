import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  AVATARS_BUCKET,
  invalidateSignedAvatarUrl,
  resolveSignedAvatarUrl,
} from '@/services/avatarSignedUrlCache';
import { getConfiguredSupabaseClient } from '@/services/supabase';
import type { PendingAvatarUpload } from '@/types/auth';
import { toExactArrayBuffer } from '@/utils/avatarBinaryParser';
import { buildAvatarStoragePath, isAvatarOwnedByUser, sanitizeAvatarPath, validateAvatarBytes } from '@/utils/avatarValidation';

const PENDING_AVATAR_DELETES_PREFIX = '@nextwatch/avatar-pending-deletes:';

export const AVATAR_UPLOAD_CACHE_CONTROL = '300';

function getPendingDeletesKey(userId: string): string {
  return `${PENDING_AVATAR_DELETES_PREFIX}${userId}`;
}

function isStorageNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { statusCode?: unknown; status?: unknown; message?: unknown };
  const status = Number(candidate.statusCode ?? candidate.status);
  if (status === 404) return true;
  const message = typeof candidate.message === 'string' ? candidate.message.toLowerCase() : '';
  return message.includes('not found') || message.includes('nosuchkey');
}

export async function deleteCustomAvatar(
  avatarPath: string | null | undefined,
): Promise<{ ok: boolean; error?: string }> {
  const cleanPath = sanitizeAvatarPath(avatarPath);
  if (!cleanPath) return { ok: true };

  invalidateSignedAvatarUrl(cleanPath);

  const client = getConfiguredSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Serviço de armazenamento indisponível.' };
  }

  try {
    const { error } = await client.storage.from(AVATARS_BUCKET).remove([cleanPath]);
    if (!error || isStorageNotFoundError(error)) {
      return { ok: true };
    }
    return {
      ok: false,
      error: error.message || 'Falha ao remover arquivo de avatar anterior.',
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : 'Falha ao remover arquivo de avatar anterior.',
    };
  }
}

export async function readPendingAvatarDeletions(userId: string): Promise<string[]> {
  if (!userId) return [];
  try {
    const raw = await AsyncStorage.getItem(getPendingDeletesKey(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const unique = new Set<string>();
    for (const item of parsed) {
      const clean = sanitizeAvatarPath(item);
      if (clean && isAvatarOwnedByUser(clean, userId)) {
        unique.add(clean);
      }
    }
    return Array.from(unique);
  } catch {
    return [];
  }
}

async function writePendingAvatarDeletions(userId: string, paths: string[]): Promise<void> {
  if (!userId) return;
  try {
    if (paths.length === 0) {
      await AsyncStorage.removeItem(getPendingDeletesKey(userId));
    } else {
      await AsyncStorage.setItem(getPendingDeletesKey(userId), JSON.stringify(paths));
    }
  } catch {
    // Ignora falha de armazenamento local na fila de limpeza
  }
}

export async function enqueuePendingAvatarDeletion(
  userId: string,
  avatarPath: string | null | undefined,
): Promise<void> {
  const cleanPath = sanitizeAvatarPath(avatarPath);
  if (!userId || !cleanPath || !isAvatarOwnedByUser(cleanPath, userId)) return;

  const existing = await readPendingAvatarDeletions(userId);
  if (existing.includes(cleanPath)) return;
  await writePendingAvatarDeletions(userId, [...existing, cleanPath]);
}

export async function reconcilePendingAvatarDeletions(
  userId: string,
  activeAvatarPath?: string | null,
): Promise<void> {
  if (!userId) return;
  const pending = await readPendingAvatarDeletions(userId);
  if (pending.length === 0) return;

  const cleanActive = sanitizeAvatarPath(activeAvatarPath);
  const remaining: string[] = [];

  for (const path of pending) {
    if (!isAvatarOwnedByUser(path, userId) || (cleanActive && path === cleanActive)) {
      continue;
    }
    const result = await deleteCustomAvatar(path);
    if (!result.ok) {
      remaining.push(path);
    }
  }

  await writePendingAvatarDeletions(userId, remaining);
}

export async function uploadCustomAvatar(
  userId: string,
  upload: PendingAvatarUpload,
): Promise<{ path: string; signedUrl: string; expiresAtMs: number }> {
  const client = getConfiguredSupabaseClient();
  if (!userId || !client) {
    throw new Error('Serviço de armazenamento indisponível no momento.');
  }

  const validation = validateAvatarBytes(upload.bytes);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const storagePath = buildAvatarStoragePath(userId, validation.extension);
  const arrayBuffer = toExactArrayBuffer(upload.bytes);

  const { data, error } = await client.storage
    .from(AVATARS_BUCKET)
    .upload(storagePath, arrayBuffer, {
      contentType: validation.contentType,
      upsert: false,
      cacheControl: AVATAR_UPLOAD_CACHE_CONTROL,
    });

  if (error) {
    throw new Error('Não foi possível enviar sua foto de perfil. Verifique a conexão e tente novamente.');
  }

  const uploadedPath = sanitizeAvatarPath(data?.path ?? storagePath);
  if (!uploadedPath || !isAvatarOwnedByUser(uploadedPath, userId)) {
    throw new Error('Caminho inválido retornado após o envio da imagem.');
  }

  const signed = await resolveSignedAvatarUrl(uploadedPath, { forceRefresh: true });
  if (!signed) {
    const cleanup = await deleteCustomAvatar(uploadedPath);
    if (!cleanup.ok) {
      await enqueuePendingAvatarDeletion(userId, uploadedPath);
    }
    throw new Error('Não foi possível gerar o acesso temporário da foto enviada.');
  }

  return {
    path: uploadedPath,
    signedUrl: signed.signedUrl,
    expiresAtMs: signed.expiresAtMs,
  };
}
