import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  type AvatarPresetId,
  type AvatarType,
  isAvatarPresetId,
  isAvatarType,
} from '@/constants/avatars';
import { getConfiguredSupabaseClient, withSupabaseClient } from '@/services/supabase';
import {
  MAX_NAME_LENGTH,
  MIN_NAME_LENGTH,
  type PendingAvatarUpload,
} from '@/types/auth';
import {
  buildAvatarStoragePath,
  isAvatarOwnedByUser,
  sanitizeAvatarPath,
  toExactArrayBuffer,
  validateAvatarBytes,
} from '@/utils/avatarImage';

const TABLE_NAME = 'user_profiles';
const AVATARS_BUCKET = 'avatars';
const SELECT_COLUMNS = 'user_id,display_name,avatar_type,avatar_preset,avatar_path,updated_at';
const PROFILE_CACHE_PREFIX = '@nextwatch/profile:';
const PENDING_AVATAR_DELETES_PREFIX = '@nextwatch/avatar-pending-deletes:';
export const AVATAR_SIGNED_URL_TTL_SECONDS = 300;
export const AVATAR_SIGNED_URL_REFRESH_BUFFER_MS = 30_000;
export const AVATAR_UPLOAD_CACHE_CONTROL = '300';

type DbUserProfileRow = {
  user_id: string;
  display_name: string;
  avatar_type: string;
  avatar_preset: string | null;
  avatar_path: string | null;
  updated_at: string;
};

export type SignedAvatarUrlEntry = {
  signedUrl: string;
  expiresAtMs: number;
};

export type UserProfileRecord = {
  userId: string;
  displayName: string;
  avatarType: AvatarType;
  avatarPreset: AvatarPresetId | null;
  avatarPath: string | null;
  avatarUrl: string | null;
  avatarUrlExpiresAt?: number | null;
  updatedAt: string;
};

export type UpsertUserProfileInput = {
  displayName: string;
  avatarType: AvatarType;
  avatarPreset: AvatarPresetId | null;
  avatarPath: string | null;
};

const signedAvatarUrlCache = new Map<string, SignedAvatarUrlEntry>();
const pendingSignedAvatarUrlRequests = new Map<string, Promise<SignedAvatarUrlEntry | null>>();

function getProfileCacheKey(userId: string): string {
  return `${PROFILE_CACHE_PREFIX}${userId}`;
}

function getPendingDeletesKey(userId: string): string {
  return `${PENDING_AVATAR_DELETES_PREFIX}${userId}`;
}

function getValidCachedSignedAvatarUrl(cleanPath: string): SignedAvatarUrlEntry | null {
  const cached = signedAvatarUrlCache.get(cleanPath);
  if (!cached) return null;
  if (cached.expiresAtMs - Date.now() <= AVATAR_SIGNED_URL_REFRESH_BUFFER_MS) {
    signedAvatarUrlCache.delete(cleanPath);
    return null;
  }
  return cached;
}

export function invalidateSignedAvatarUrl(avatarPath: string | null | undefined): void {
  const cleanPath = sanitizeAvatarPath(avatarPath);
  if (!cleanPath) return;
  signedAvatarUrlCache.delete(cleanPath);
  pendingSignedAvatarUrlRequests.delete(cleanPath);
}

export function clearSignedAvatarUrlCache(): void {
  signedAvatarUrlCache.clear();
  pendingSignedAvatarUrlRequests.clear();
}

export async function createSignedAvatarUrl(
  avatarPath: string | null | undefined,
  options?: { expiresInSeconds?: number },
): Promise<SignedAvatarUrlEntry | null> {
  const client = getConfiguredSupabaseClient();
  const cleanPath = sanitizeAvatarPath(avatarPath);
  if (!client || !cleanPath) return null;

  const expiresInSeconds = Math.max(
    60,
    Math.trunc(options?.expiresInSeconds ?? AVATAR_SIGNED_URL_TTL_SECONDS),
  );

  try {
    const { data, error } = await client.storage
      .from(AVATARS_BUCKET)
      .createSignedUrl(cleanPath, expiresInSeconds);

    if (error || !data?.signedUrl) {
      return null;
    }

    const entry: SignedAvatarUrlEntry = {
      signedUrl: data.signedUrl,
      expiresAtMs: Date.now() + expiresInSeconds * 1000,
    };
    signedAvatarUrlCache.set(cleanPath, entry);
    return entry;
  } catch {
    return null;
  }
}

export async function resolveSignedAvatarUrl(
  avatarPath: string | null | undefined,
  options?: { forceRefresh?: boolean; expiresInSeconds?: number },
): Promise<SignedAvatarUrlEntry | null> {
  const cleanPath = sanitizeAvatarPath(avatarPath);
  if (!cleanPath) return null;

  if (!options?.forceRefresh) {
    const cached = getValidCachedSignedAvatarUrl(cleanPath);
    if (cached) return cached;

    const pending = pendingSignedAvatarUrlRequests.get(cleanPath);
    if (pending) return pending;
  }

  const requestPromise = createSignedAvatarUrl(cleanPath, {
    expiresInSeconds: options?.expiresInSeconds,
  }).finally(() => {
    if (pendingSignedAvatarUrlRequests.get(cleanPath) === requestPromise) {
      pendingSignedAvatarUrlRequests.delete(cleanPath);
    }
  });

  pendingSignedAvatarUrlRequests.set(cleanPath, requestPromise);
  return requestPromise;
}

function normalizeProfileFields(input: {
  displayName: string;
  avatarType: unknown;
  avatarPreset: unknown;
  avatarPath: unknown;
}): {
  displayName: string;
  avatarType: AvatarType;
  avatarPreset: AvatarPresetId | null;
  avatarPath: string | null;
  avatarUrl: string | null;
} {
  const displayName = input.displayName.trim().slice(0, MAX_NAME_LENGTH);
  const rawType = isAvatarType(input.avatarType) ? input.avatarType : 'initials';
  const rawPreset = isAvatarPresetId(input.avatarPreset) ? input.avatarPreset : null;
  const rawPath = sanitizeAvatarPath(input.avatarPath);

  if (rawType === 'preset' && rawPreset) {
    return {
      displayName,
      avatarType: 'preset',
      avatarPreset: rawPreset,
      avatarPath: null,
      avatarUrl: null,
    };
  }

  if (rawType === 'custom' && rawPath) {
    return {
      displayName,
      avatarType: 'custom',
      avatarPreset: null,
      avatarPath: rawPath,
      avatarUrl: null,
    };
  }

  return {
    displayName,
    avatarType: 'initials',
    avatarPreset: null,
    avatarPath: null,
    avatarUrl: null,
  };
}

function mapDbRowToProfile(row: Partial<DbUserProfileRow> | null | undefined): UserProfileRecord | null {
  if (!row || typeof row.user_id !== 'string' || !row.user_id) return null;
  if (typeof row.display_name !== 'string') return null;

  const normalized = normalizeProfileFields({
    displayName: row.display_name,
    avatarType: row.avatar_type,
    avatarPreset: row.avatar_preset,
    avatarPath: row.avatar_path,
  });

  if (normalized.displayName.length < MIN_NAME_LENGTH) return null;

  return {
    userId: row.user_id,
    displayName: normalized.displayName,
    avatarType: normalized.avatarType,
    avatarPreset: normalized.avatarPreset,
    avatarPath: normalized.avatarPath,
    avatarUrl: null,
    avatarUrlExpiresAt: null,
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : new Date().toISOString(),
  };
}

async function attachSignedAvatarUrl(record: UserProfileRecord): Promise<UserProfileRecord> {
  if (record.avatarType !== 'custom' || !record.avatarPath) {
    return {
      ...record,
      avatarUrl: null,
      avatarUrlExpiresAt: null,
    };
  }
  const signed = await resolveSignedAvatarUrl(record.avatarPath);
  return {
    ...record,
    avatarUrl: signed?.signedUrl ?? null,
    avatarUrlExpiresAt: signed?.expiresAtMs ?? null,
  };
}

export async function fetchUserProfile(userId: string): Promise<UserProfileRecord | null> {
  if (!userId) return null;

  return withSupabaseClient<UserProfileRecord | null>(null, async (client) => {
    const { data, error } = await client
      .from(TABLE_NAME)
      .select(SELECT_COLUMNS)
      .eq('user_id', userId)
      .maybeSingle();

    if (error || !data) return null;
    const mapped = mapDbRowToProfile(data as Partial<DbUserProfileRow>);
    if (!mapped) return null;
    return attachSignedAvatarUrl(mapped);
  });
}

export async function initializeUserProfile(userId: string, displayName: string): Promise<void> {
  await withSupabaseClient(undefined, async (client) => {
    await client.from(TABLE_NAME).upsert(
      { user_id: userId, display_name: displayName },
      { onConflict: 'user_id', ignoreDuplicates: true },
    );
  });
}

export async function upsertUserProfile(
  userId: string,
  input: UpsertUserProfileInput,
): Promise<UserProfileRecord> {
  const client = getConfiguredSupabaseClient();
  if (!userId || !client) {
    throw new Error('Serviço de perfil indisponível no momento.');
  }

  const normalized = normalizeProfileFields({
    displayName: input.displayName,
    avatarType: input.avatarType,
    avatarPreset: input.avatarPreset,
    avatarPath: input.avatarPath,
  });

  if (normalized.displayName.length < MIN_NAME_LENGTH) {
    throw new Error(`Informe um nome com pelo menos ${MIN_NAME_LENGTH} caracteres.`);
  }

  if (normalized.avatarType === 'custom' && !isAvatarOwnedByUser(normalized.avatarPath, userId)) {
    throw new Error('Caminho de avatar inválido para este usuário.');
  }

  const { data, error } = await client
    .from(TABLE_NAME)
    .upsert(
      {
        user_id: userId,
        display_name: normalized.displayName,
        avatar_type: normalized.avatarType,
        avatar_preset: normalized.avatarPreset,
        avatar_path: normalized.avatarPath,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    )
    .select(SELECT_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error('Não foi possível salvar seu perfil no servidor. Tente novamente.');
  }

  const mapped = mapDbRowToProfile(data as Partial<DbUserProfileRow>);
  if (!mapped) {
    throw new Error('Resposta inválida ao salvar seu perfil.');
  }

  return attachSignedAvatarUrl(mapped);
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

export async function readCachedUserProfile(userId: string): Promise<UserProfileRecord | null> {
  if (!userId) return null;

  try {
    const raw = await AsyncStorage.getItem(getProfileCacheKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserProfileRecord>;
    if (!parsed || parsed.userId !== userId || typeof parsed.displayName !== 'string') {
      return null;
    }

    const normalized = normalizeProfileFields({
      displayName: parsed.displayName,
      avatarType: parsed.avatarType,
      avatarPreset: parsed.avatarPreset,
      avatarPath: parsed.avatarPath,
    });

    if (normalized.displayName.length < MIN_NAME_LENGTH) return null;

    const cachedSigned =
      normalized.avatarType === 'custom' && normalized.avatarPath
        ? getValidCachedSignedAvatarUrl(normalized.avatarPath)
        : null;

    return {
      userId,
      displayName: normalized.displayName,
      avatarType: normalized.avatarType,
      avatarPreset: normalized.avatarPreset,
      avatarPath: normalized.avatarPath,
      avatarUrl: cachedSigned?.signedUrl ?? null,
      avatarUrlExpiresAt: cachedSigned?.expiresAtMs ?? null,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function writeCachedUserProfile(
  userId: string,
  profile: UserProfileRecord,
): Promise<void> {
  if (!userId) return;

  try {
    const sanitizedForStorage: UserProfileRecord = {
      ...profile,
      avatarUrl: null,
      avatarUrlExpiresAt: null,
    };
    await AsyncStorage.setItem(getProfileCacheKey(userId), JSON.stringify(sanitizedForStorage));
  } catch {
    // Ignora falha de escrita no cache local
  }
}
