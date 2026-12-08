import {
  registerSessionSignOutHandler,
  registerSessionUserChangeHandler,
} from '@/services/sessionLifecycle';
import { getConfiguredSupabaseClient } from '@/services/supabase';
import { sanitizeAvatarPath } from '@/utils/avatarValidation';

export const AVATARS_BUCKET = 'avatars';
export const AVATAR_SIGNED_URL_TTL_SECONDS = 300;
export const AVATAR_SIGNED_URL_REFRESH_BUFFER_MS = 30_000;

export type SignedAvatarUrlEntry = {
  signedUrl: string;
  expiresAtMs: number;
};

const lastImageErrorRefresh = new Map<string, number>();
const IMAGE_ERROR_REFRESH_INTERVAL_MS = 30_000;
const signedAvatarUrlCache = new Map<string, SignedAvatarUrlEntry>();
const pendingSignedAvatarUrlRequests = new Map<string, {
  latest?: Promise<SignedAvatarUrlEntry | null>;
  count: number;
}>();

export function getValidCachedSignedAvatarUrl(cleanPath: string): SignedAvatarUrlEntry | null {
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

/** Todas as telas compartilham o limite de renovação da mesma foto na sessão. */
export function invalidateFailedAvatarUrl(path: string): boolean {
  const now = Date.now();
  const previous = lastImageErrorRefresh.get(path);
  if (previous !== undefined && now - previous < IMAGE_ERROR_REFRESH_INTERVAL_MS) return false;

  lastImageErrorRefresh.set(path, now);
  invalidateSignedAvatarUrl(path);
  return true;
}

export function clearSignedAvatarUrlCache(): void {
  lastImageErrorRefresh.clear();
  signedAvatarUrlCache.clear();
  pendingSignedAvatarUrlRequests.clear();
}

async function requestSignedAvatarUrl(
  cleanPath: string,
  expiresInSeconds: number,
): Promise<SignedAvatarUrlEntry | null> {
  try {
    const client = getConfiguredSupabaseClient();
    if (!client) return null;
    const { data, error } = await client.storage
      .from(AVATARS_BUCKET)
      .createSignedUrl(cleanPath, expiresInSeconds);

    if (error || !data?.signedUrl) {
      return null;
    }

    return {
      signedUrl: data.signedUrl,
      expiresAtMs: Date.now() + expiresInSeconds * 1000,
    };
  } catch {
    return null;
  }
}

export async function createSignedAvatarUrl(
  avatarPath: string | null | undefined,
  options?: { expiresInSeconds?: number },
): Promise<SignedAvatarUrlEntry | null> {
  const cleanPath = sanitizeAvatarPath(avatarPath);
  if (!cleanPath) return null;

  const expiresInSeconds = Math.max(
    60,
    Math.trunc(options?.expiresInSeconds ?? AVATAR_SIGNED_URL_TTL_SECONDS),
  );
  const requests = pendingSignedAvatarUrlRequests.get(cleanPath) ?? { count: 0 };
  const request = requestSignedAvatarUrl(cleanPath, expiresInSeconds).then((entry) => {
    // A troca de sessão ou invalidação pode ter removido as requisições para este caminho.
    if (pendingSignedAvatarUrlRequests.get(cleanPath) !== requests) return null;
    if (requests.latest === request) requests.latest = undefined;
    if (--requests.count === 0) pendingSignedAvatarUrlRequests.delete(cleanPath);
    if (entry) signedAvatarUrlCache.set(cleanPath, entry);
    return entry;
  });
  requests.latest = request;
  requests.count++;
  pendingSignedAvatarUrlRequests.set(cleanPath, requests);
  return request;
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

    const pending = pendingSignedAvatarUrlRequests.get(cleanPath)?.latest;
    if (pending) return pending;
  }

  return createSignedAvatarUrl(cleanPath, options);
}

registerSessionSignOutHandler('avatar-signed-urls', clearSignedAvatarUrlCache);
registerSessionUserChangeHandler('avatar-signed-urls', clearSignedAvatarUrlCache);
