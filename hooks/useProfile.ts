import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { type AvatarPresetId, type AvatarType, isAvatarPresetId } from '@/constants/avatars';
import { useAuth } from '@/contexts/AuthContext';
import { updateAuthDisplayName } from '@/services/authService';
import {
  AVATAR_SIGNED_URL_TTL_SECONDS,
  invalidateFailedAvatarUrl,
  resolveSignedAvatarUrl,
  type SignedAvatarUrlEntry,
} from '@/services/avatarSignedUrlCache';
import {
  deleteCustomAvatar,
  enqueuePendingAvatarDeletion,
  reconcilePendingAvatarDeletions,
  uploadCustomAvatar,
} from '@/services/avatarStorageService';
import { getSessionQueryCacheVersion } from '@/services/queryClient';
import { queryKeys } from '@/services/queryKeys';
import {
  fetchUserProfile,
  readCachedUserProfile,
  upsertUserProfile,
  type UserProfileRecord,
  writeCachedUserProfile,
} from '@/services/repositories/profileRepo';
import {
  MAX_NAME_LENGTH,
  MIN_NAME_LENGTH,
  type PendingAvatarUpload,
  type UpdateProfilePayload,
} from '@/types/auth';
import {
  type AvatarReadInput,
  readAndValidateAvatarAsset,
} from '@/utils/avatarValidation';

export type SelectedAvatarAsset = AvatarReadInput;

export type PrepareAvatarUploadResult =
  | { ok: true; upload: PendingAvatarUpload }
  | { ok: false; error: string };

/**
 * Valida metadados, lê apenas os bytes finais necessários e valida o formato antes do upload do avatar.
 */
export async function prepareAvatarUpload(
  asset: SelectedAvatarAsset | null | undefined,
): Promise<PrepareAvatarUploadResult> {
  const result = await readAndValidateAvatarAsset(asset);
  if (!result.ok) {
    return result;
  }

  return {
    ok: true,
    upload: {
      uri: result.uri,
      bytes: result.bytes,
      contentType: result.contentType,
      extension: result.extension,
    },
  };
}

export type UserProfile = {
  userId: string;
  name: string;
  avatarType: AvatarType;
  avatarPreset: AvatarPresetId | null;
  avatarPath: string | null;
  avatarUrl: string | null;
  updatedAt: string | null;
};

type ValidatedProfileMutation = {
  normalizedName: string;
  nextType: AvatarType;
  nextPreset: AvatarPresetId | null;
  previousPath: string | null;
  previousAvatarUrl: string | null;
  previousName: string;
  pendingUpload: UpdateProfilePayload['pendingUpload'];
};

function validateProfilePayload(
  payload: UpdateProfilePayload,
  currentProfile: UserProfile,
): ValidatedProfileMutation {
  const normalizedName = payload.name.trim().slice(0, MAX_NAME_LENGTH);
  if (normalizedName.length < MIN_NAME_LENGTH) {
    throw new Error(`Informe um nome com pelo menos ${MIN_NAME_LENGTH} caracteres.`);
  }

  const { avatarPath: previousPath, avatarUrl: previousAvatarUrl, name: previousName } = currentProfile;
  const nextType = payload.avatarType ?? currentProfile.avatarType;
  const nextPreset = payload.avatarType === undefined ? currentProfile.avatarPreset : payload.avatarPreset;

  if (nextType === 'custom') {
    if (!payload.pendingUpload && !previousPath) {
      throw new Error('Selecione uma imagem para fazer upload.');
    }
    return {
      normalizedName,
      nextType: 'custom',
      nextPreset: null,
      previousPath,
      previousAvatarUrl,
      previousName,
      pendingUpload: payload.pendingUpload ?? null,
    };
  }

  if (nextType === 'preset') {
    if (!isAvatarPresetId(nextPreset)) {
      throw new Error('Selecione um ícone válido.');
    }
    return {
      normalizedName,
      nextType: 'preset',
      nextPreset,
      previousPath,
      previousAvatarUrl,
      previousName,
      pendingUpload: null,
    };
  }

  return {
    normalizedName,
    nextType: 'initials',
    nextPreset: null,
    previousPath,
    previousAvatarUrl,
    previousName,
    pendingUpload: null,
  };
}

export function useProfile() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const queryClient = useQueryClient();
  const sessionVersion = getSessionQueryCacheVersion();
  const queryKey = useMemo(() => queryKeys.profile(userId), [userId]);

  const query = useQuery<UserProfileRecord | null>({
    queryKey,
    enabled: Boolean(userId),
    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 30,
    queryFn: async ({ signal }) => {
      if (!userId) return null;

      const cached = await readCachedUserProfile(userId);
      if (signal.aborted) return null;
      if (cached && queryClient.getQueryData<UserProfileRecord | null>(queryKey) == null) {
        queryClient.setQueryData<UserProfileRecord | null>(queryKey, cached);
      }

      const remote = await fetchUserProfile(userId, signal);
      if (!signal.aborted && remote) {
        void writeCachedUserProfile(userId, remote);
        void reconcilePendingAvatarDeletions(userId, remote.avatarPath);
        return remote;
      }

      return cached;
    },
  });

  const isProfileReady = Boolean(userId && query.data?.userId === userId);
  const customAvatarPath =
    query.data?.avatarType === 'custom' ? (query.data.avatarPath ?? null) : null;
  const signedUrlQueryKey = useMemo(
    () => queryKeys.avatarSignedUrl(userId, customAvatarPath),
    [customAvatarPath, userId],
  );
  const signedUrlStaleMs = Math.max(30_000, (AVATAR_SIGNED_URL_TTL_SECONDS - 45) * 1000);

  const signedUrlQuery = useQuery<SignedAvatarUrlEntry | null>({
    queryKey: signedUrlQueryKey,
    enabled: Boolean(userId && customAvatarPath),
    staleTime: signedUrlStaleMs,
    gcTime: AVATAR_SIGNED_URL_TTL_SECONDS * 1000,
    refetchInterval: signedUrlStaleMs,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    queryFn: async () => {
      if (!customAvatarPath) return null;
      const entry = await resolveSignedAvatarUrl(customAvatarPath);
      if (!entry) throw new Error('Não foi possível carregar a foto de perfil.');
      return entry;
    },
  });

  const profile = useMemo<UserProfile | null>(() => {
    if (!user) return null;
    const record = query.data;
    const resolvedAvatarUrl =
      record?.avatarType === 'custom'
        ? (signedUrlQuery.data?.signedUrl ?? record.avatarUrl ?? null)
        : null;

    return {
      userId: user.id,
      name: record?.displayName || user.name,
      avatarType: record?.avatarType ?? 'initials',
      avatarPreset: record?.avatarPreset ?? null,
      avatarPath: record?.avatarPath ?? null,
      avatarUrl: resolvedAvatarUrl,
      updatedAt: record?.updatedAt ?? null,
    };
  }, [query.data, signedUrlQuery.data?.signedUrl, user]);

  const mutation = useMutation<
    UserProfileRecord,
    Error,
    { validated: ValidatedProfileMutation; editAvatar: boolean; cacheVersion: number },
    { previous: UserProfileRecord | null | undefined; hadPrevious: boolean }
  >({
    onMutate: async ({ validated, cacheVersion }) => {
      if (!userId || cacheVersion !== getSessionQueryCacheVersion()) {
        return { previous: undefined, hadPrevious: false };
      }

      await queryClient.cancelQueries({ queryKey });
      if (cacheVersion !== getSessionQueryCacheVersion()) {
        return { previous: undefined, hadPrevious: false };
      }
      const previous = queryClient.getQueryData<UserProfileRecord | null>(queryKey);
      const optimisticRecord: UserProfileRecord = {
        userId,
        displayName: validated.normalizedName,
        avatarType: validated.nextType,
        avatarPreset: validated.nextPreset,
        avatarPath: validated.nextType === 'custom' ? validated.previousPath : null,
        avatarUrl:
          validated.nextType === 'custom'
            ? (validated.pendingUpload?.uri ?? validated.previousAvatarUrl)
            : null,
        updatedAt: new Date().toISOString(),
      };
      queryClient.setQueryData<UserProfileRecord | null>(queryKey, optimisticRecord);
      return { previous, hadPrevious: true };
    },
    mutationFn: async ({ validated, editAvatar, cacheVersion }) => {
      const isCurrent = () => cacheVersion === getSessionQueryCacheVersion();
      if (!user || !userId || !isCurrent()) {
        throw new Error('Sua sessão expirou. Faça login novamente.');
      }

      let nextPath: string | null = null;
      let newlyUploadedPath: string | null = null;

      if (validated.nextType === 'custom') {
        if (validated.pendingUpload) {
          const uploaded = await uploadCustomAvatar(userId, validated.pendingUpload);
          newlyUploadedPath = uploaded.path;
          nextPath = uploaded.path;
          const signedEntry: SignedAvatarUrlEntry = {
            signedUrl: uploaded.signedUrl,
            expiresAtMs: uploaded.expiresAtMs,
          };
          if (isCurrent()) {
            queryClient.setQueryData<SignedAvatarUrlEntry | null>(
              queryKeys.avatarSignedUrl(userId, uploaded.path),
              signedEntry,
            );
          }
        } else {
          nextPath = validated.previousPath;
        }
      }

      let savedProfile: UserProfileRecord;
      try {
        if (!isCurrent()) throw new Error('Sua sessão expirou. Faça login novamente.');
        const nameFields = { displayName: validated.normalizedName };
        savedProfile = await upsertUserProfile(userId, editAvatar ? {
          ...nameFields,
          avatarType: validated.nextType,
          avatarPreset: validated.nextPreset,
          avatarPath: nextPath,
        } : nameFields);
      } catch (error) {
        if (newlyUploadedPath) {
          if (!isCurrent() || !(await deleteCustomAvatar(newlyUploadedPath)).ok) {
            await enqueuePendingAvatarDeletion(userId, newlyUploadedPath);
          }
        }
        throw error;
      }

      if (editAvatar && validated.previousPath && validated.previousPath !== savedProfile.avatarPath) {
        if (!isCurrent() || !(await deleteCustomAvatar(validated.previousPath)).ok) {
          await enqueuePendingAvatarDeletion(userId, validated.previousPath);
        }
      }

      if (isCurrent()) await writeCachedUserProfile(userId, savedProfile);

      if (isCurrent() && validated.normalizedName !== validated.previousName) {
        await updateAuthDisplayName(validated.normalizedName).catch(() => {});
      }

      return savedProfile;
    },
    onSuccess: (savedProfile, { cacheVersion }) => {
      if (cacheVersion === getSessionQueryCacheVersion()) {
        queryClient.setQueryData<UserProfileRecord | null>(queryKey, savedProfile);
      }
    },
    onError: (_error, { cacheVersion }, context) => {
      if (cacheVersion === getSessionQueryCacheVersion() && context?.hadPrevious) {
        queryClient.setQueryData<UserProfileRecord | null>(queryKey, context.previous ?? null);
      }
    },
    onSettled: (_savedProfile, _error, { cacheVersion }) => {
      if (userId && cacheVersion === getSessionQueryCacheVersion()) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
  });

  const updateProfile = useCallback(
    async (payload: UpdateProfilePayload) => {
      if (sessionVersion !== getSessionQueryCacheVersion()) {
        throw new Error('Sua sessão expirou. Faça login novamente.');
      }
      if (!isProfileReady || !profile) {
        throw new Error('Carregue seu perfil antes de salvar as alterações.');
      }
      const validated = validateProfilePayload(payload, profile);
      await mutation.mutateAsync({
        validated,
        editAvatar: payload.avatarType !== undefined,
        cacheVersion: sessionVersion,
      });
    },
    [isProfileReady, mutation, profile, sessionVersion],
  );

  const { refetch } = query;
  const refreshProfile = useCallback(async () => {
    if (!userId) return;
    await refetch();
  }, [refetch, userId]);

  const { refetch: refetchAvatarUrl } = signedUrlQuery;
  const refreshAvatarUrl = useCallback(async () => {
    if (!customAvatarPath || sessionVersion !== getSessionQueryCacheVersion()) return;
    if (invalidateFailedAvatarUrl(customAvatarPath)) await refetchAvatarUrl();
  }, [customAvatarPath, refetchAvatarUrl, sessionVersion]);

  return {
    profile,
    isLoading: query.isLoading,
    isProfileReady,
    isProfileError: query.isError,
    isUpdatingProfile: mutation.isPending,
    updateProfile,
    refreshProfile,
    refreshAvatarUrl,
    prepareAvatarUpload,
  };
}
