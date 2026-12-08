import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  type AvatarPresetId,
  type AvatarType,
  isAvatarPresetId,
  isAvatarType,
} from '@/constants/avatars';
import { getValidCachedSignedAvatarUrl, resolveSignedAvatarUrl } from '@/services/avatarSignedUrlCache';
import { getConfiguredSupabaseClient, withSupabaseClient } from '@/services/supabase';
import { MAX_NAME_LENGTH, MIN_NAME_LENGTH } from '@/types/auth';
import { isAvatarOwnedByUser, sanitizeAvatarPath } from '@/utils/avatarValidation';

const TABLE_NAME = 'user_profiles';
const SELECT_COLUMNS = 'user_id,display_name,avatar_type,avatar_preset,avatar_path,updated_at';
const PROFILE_CACHE_PREFIX = '@nextwatch/profile:';

type DbUserProfileRow = {
  user_id: string;
  display_name: string;
  avatar_type: string;
  avatar_preset: string | null;
  avatar_path: string | null;
  updated_at: string;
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

export type UpsertUserProfileInput = { displayName: string } & (
  | Pick<UserProfileRecord, 'avatarType' | 'avatarPreset' | 'avatarPath'>
  | { avatarType?: undefined; avatarPreset?: never; avatarPath?: never }
);

function getProfileCacheKey(userId: string): string {
  return `${PROFILE_CACHE_PREFIX}${userId}`;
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

export async function fetchUserProfile(userId: string, signal?: AbortSignal): Promise<UserProfileRecord | null> {
  const client = getConfiguredSupabaseClient();
  if (!userId || !client) throw new Error('Serviço de perfil indisponível no momento.');

  const query = client.from(TABLE_NAME).select(SELECT_COLUMNS).eq('user_id', userId);
  const { data, error } = await (signal ? query.abortSignal(signal) : query).maybeSingle();
  if (signal?.aborted) throw new Error('Carregamento do perfil cancelado.');
  if (error) throw error;
  if (data === null) return null;

  const mapped = mapDbRowToProfile(data as Partial<DbUserProfileRow>);
  if (!mapped) throw new Error('Resposta inválida ao carregar seu perfil.');
  return attachSignedAvatarUrl(mapped);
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

  const fields = { display_name: normalized.displayName, updated_at: new Date().toISOString() };
  const table = client.from(TABLE_NAME);
  const write = input.avatarType === undefined
    ? table.update(fields).eq('user_id', userId)
    : table.upsert({
        ...fields,
        user_id: userId,
        avatar_type: normalized.avatarType,
        avatar_preset: normalized.avatarPreset,
        avatar_path: normalized.avatarPath,
      }, { onConflict: 'user_id' });
  const { data, error } = await write.select(SELECT_COLUMNS).single();

  if (error || !data) {
    throw new Error('Não foi possível salvar seu perfil no servidor. Tente novamente.');
  }

  const mapped = mapDbRowToProfile(data as Partial<DbUserProfileRow>);
  if (!mapped) {
    throw new Error('Resposta inválida ao salvar seu perfil.');
  }

  return attachSignedAvatarUrl(mapped);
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
