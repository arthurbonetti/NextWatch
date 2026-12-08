import type { AvatarPresetId, AvatarType } from '@/constants/avatars';

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
};

export type AuthStatus = 'idle' | 'loading' | 'success' | 'error';

export type AuthSession = {
  user: AuthUser;
  accessToken: string;
  refreshToken?: string;
};

export type LoginCredentials = {
  email: string;
  password: string;
};

export type RegisterPayload = {
  birthDate: string;
  name: string;
  email: string;
  password: string;
};

export type PendingAvatarUpload = {
  uri: string;
  bytes: Uint8Array;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: 'jpg' | 'png' | 'webp';
};

export type UpdateProfilePayload = { name: string } & (
  | { avatarType: AvatarType; avatarPreset: AvatarPresetId | null; pendingUpload?: PendingAvatarUpload | null }
  | { avatarType?: undefined; avatarPreset?: never; pendingUpload?: never }
);

export type UpdatePasswordPayload = {
  currentPassword: string;
  newPassword: string;
};

export const MIN_NAME_LENGTH = 2;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_NEW_PASSWORD_BYTES = 72;
export const PASSWORD_RULES_SUMMARY = `Use ao menos ${MIN_PASSWORD_LENGTH} caracteres, com letra e número.`;
export const PASSWORD_BYTE_LIMIT_ERROR =
  `A senha excede o limite técnico de ${MAX_NEW_PASSWORD_BYTES} bytes (acentos e emojis ocupam mais espaço). Use uma senha um pouco mais curta.`;
export const PASSWORD_REQUIREMENTS = PASSWORD_RULES_SUMMARY;
export const MIN_LOGIN_PASSWORD_LENGTH = 6;
export const MAX_PASSWORD_LENGTH = 128;
export const MAX_EMAIL_LENGTH = 254;
export const MAX_NAME_LENGTH = 80;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_EMAIL_LENGTH && EMAIL_REGEX.test(trimmed);
}

export function getPasswordValidationError(password: string): string | null {
  if (new TextEncoder().encode(password).length > MAX_NEW_PASSWORD_BYTES) {
    return PASSWORD_BYTE_LIMIT_ERROR;
  }
  if (Array.from(password).length < MIN_PASSWORD_LENGTH) {
    return PASSWORD_RULES_SUMMARY;
  }
  if (!/[a-zA-Z]/.test(password)) {
    if (/\p{L}/u.test(password)) {
      return 'Inclua ao menos uma letra sem acento (A–Z) e um número.';
    }
    return 'Inclua pelo menos uma letra e um número.';
  }
  if (!/\d/.test(password)) {
    return 'Inclua pelo menos um número na senha.';
  }
  return null;
}

export function isStrongPassword(password: string): boolean {
  return getPasswordValidationError(password) === null;
}

export function isValidAuthUser(value: unknown): value is AuthUser {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<AuthUser>;
  return (
    typeof candidate.id === 'string' &&
    candidate.id.length > 0 &&
    candidate.id.length <= 128 &&
    typeof candidate.email === 'string' &&
    isValidEmail(candidate.email) &&
    typeof candidate.name === 'string' &&
    candidate.name.length > 0 &&
    candidate.name.length <= MAX_NAME_LENGTH &&
    typeof candidate.createdAt === 'string'
  );
}
