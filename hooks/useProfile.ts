import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { type AvatarPresetId, type AvatarType, isAvatarPresetId } from '@/constants/avatars';
import { useAuth } from '@/contexts/AuthContext';
import { updateAuthDisplayName } from '@/services/authService';
import {
  AVATAR_SIGNED_URL_TTL_SECONDS,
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
  currentProfile: UserProfile | null,
  fallbackName: string,
): ValidatedProfileMutation {
  const normalizedName = payload.name.trim().slice(0, MAX_NAME_LENGTH);
  if (normalizedName.length < MIN_NAME_LENGTH) {
    throw new Error(`Informe um nome com pelo menos ${MIN_NAME_LENGTH} caracteres.`);
  }

  const previousPath = currentProfile?.avatarPath ?? null;
  const previousAvatarUrl = currentProfile?.avatarUrl ?? null;
  const previousName = currentProfile?.name ?? fallbackName;

  if (payload.avatarType === 'custom') {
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

  if (payload.avatarType === 'preset') {
    if (!isAvatarPresetId(payload.avatarPreset)) {
      throw new Error('Selecione um ícone válido.');
    }
    return {
      normalizedName,
      nextType: 'preset',
      nextPreset: payload.avatarPreset,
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
      if (cached && queryClient.getQueryData<UserProfileRecord | null>(queryKey) === undefined) {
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
      return resolveSignedAvatarUrl(customAvatarPath);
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
    { payload: UpdateProfilePayload; cacheVersion: number },
    { previous: UserProfileRecord | null | undefined; hadPrevious: boolean }
  >({
    onMutate: async ({ payload, cacheVersion }) => {
      if (!user || !userId) {
        return { previous: undefined, hadPrevious: false };
      }

      let validated: ValidatedProfileMutation;
      try {
        validated = validateProfilePayload(payload, profile, user.name);
      } catch {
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
    mutationFn: async ({ payload, cacheVersion }) => {
      const isCurrent = () => cacheVersion === getSessionQueryCacheVersion();
      if (!user || !userId || !isCurrent()) {
        throw new Error('Sua sessão expirou. Faça login novamente.');
      }

      const validated = validateProfilePayload(payload, profile, user.name);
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
        savedProfile = await upsertUserProfile(userId, {
          displayName: validated.normalizedName,
          avatarType: validated.nextType,
          avatarPreset: validated.nextPreset,
          avatarPath: nextPath,
        });
      } catch (error) {
        if (newlyUploadedPath) {
          const rollbackDeletion = await deleteCustomAvatar(newlyUploadedPath);
          if (!rollbackDeletion.ok) {
            await enqueuePendingAvatarDeletion(userId, newlyUploadedPath);
          }
        }
        throw error;
      }

      if (validated.previousPath && validated.previousPath !== savedProfile.avatarPath) {
        const previousDeletion = await deleteCustomAvatar(validated.previousPath);
        if (!previousDeletion.ok) {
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
      await mutation.mutateAsync({ payload, cacheVersion: getSessionQueryCacheVersion() });
    },
    [mutation],
  );

  const { refetch } = query;
  const refreshProfile = useCallback(async () => {
    if (!userId) return;
    await refetch();
  }, [refetch, userId]);

  const refreshAvatarUrl = useCallback(async () => {
    if (!userId || !customAvatarPath) return;
    const cacheVersion = getSessionQueryCacheVersion();
    const refreshed = await resolveSignedAvatarUrl(customAvatarPath, { forceRefresh: true });
    if (refreshed && cacheVersion === getSessionQueryCacheVersion()) {
      queryClient.setQueryData<SignedAvatarUrlEntry | null>(
        queryKeys.avatarSignedUrl(userId, customAvatarPath),
        refreshed,
      );
    }
  }, [customAvatarPath, queryClient, userId]);

  return {
    profile,
    isLoading: query.isLoading,
    isUpdatingProfile: mutation.isPending,
    updateProfile,
    refreshProfile,
    refreshAvatarUrl,
    prepareAvatarUpload,
  };
}
