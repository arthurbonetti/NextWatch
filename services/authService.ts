import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  AuthSession as SupabaseAuthSession,
  AuthUser as SupabaseAuthUser,
  SupabaseClient,
} from '@supabase/supabase-js';

import { getPasswordResetRedirectUrl, withRecoveryTimeout } from '@/services/recoveryService';
import { registerSessionSignOutHandler, runSessionSignOutHandlers } from '@/services/sessionLifecycle';
import {
  confirmLocalSignOut,
  createRecoveryAuthClient,
  migrateLegacySupabaseSession,
  purgeLegacyAuthTokens,
  supabase,
} from '@/services/supabase';
import {
  type AuthSession,
  type AuthUser,
  getPasswordValidationError,
  isValidEmail,
  type LoginCredentials,
  MAX_NAME_LENGTH,
  MAX_PASSWORD_LENGTH,
  MIN_LOGIN_PASSWORD_LENGTH,
  MIN_NAME_LENGTH,
  PASSWORD_REQUIREMENTS,
  type RegisterPayload,
} from '@/types/auth';

import { getAge } from '@/utils/contentRating';

export type AuthChangeEvent = Parameters<Parameters<SupabaseClient['auth']['onAuthStateChange']>[0]>[0];
export type RegistrationResult =
  | { status: 'authenticated'; session: AuthSession }
  | { status: 'confirmation-pending'; userId?: string };

const APP_STORAGE_PREFIX = '@nextwatch/';
const PRESERVED_STORAGE_KEYS = new Set(['@nextwatch/theme-mode']);

// Proteção auxiliar contra cliques repetidos no cliente (controle efetivo deve estar no Supabase Auth)
const AUTH_RATE_LIMIT_WINDOW_MS = 60_000;
const AUTH_RATE_LIMIT_MAX_ATTEMPTS = 5;
const authAttemptTimestamps: number[] = [];

function requirePkceCrypto() {
  if (!globalThis.crypto?.subtle?.digest || !globalThis.crypto.getRandomValues || typeof TextEncoder === 'undefined') {
    throw new Error('Para continuar, abra o aplicativo ou use um navegador com conexão HTTPS.');
  }
}

function checkAuthRateLimit(): void {
  const now = Date.now();
  while (authAttemptTimestamps.length > 0 && now - authAttemptTimestamps[0]! > AUTH_RATE_LIMIT_WINDOW_MS) {
    authAttemptTimestamps.shift();
  }
  if (authAttemptTimestamps.length >= AUTH_RATE_LIMIT_MAX_ATTEMPTS) {
    throw new Error('Muitas tentativas seguidas. Aguarde 1 minuto antes de tentar novamente.');
  }
  authAttemptTimestamps.push(now);
}

function toAuthUser(rawUser: SupabaseAuthUser, fallbackEmail = '', fallbackName?: string): AuthUser {
  const metadataName = typeof rawUser.user_metadata?.name === 'string'
    ? rawUser.user_metadata.name.trim().slice(0, MAX_NAME_LENGTH)
    : '';
  const email = rawUser.email || fallbackEmail;
  return {
    id: rawUser.id,
    name: metadataName || fallbackName || email.split('@')[0] || 'Usuário',
    email,
    createdAt: rawUser.created_at || new Date().toISOString(),
  };
}

function toAuthSession(
  session: SupabaseAuthSession,
  fallbackEmail = '',
  fallbackName?: string,
): AuthSession {
  return {
    user: toAuthUser(session.user, fallbackEmail, fallbackName),
    accessToken: session.access_token,
    ...(session.refresh_token ? { refreshToken: session.refresh_token } : {}),
  };
}

/**
 * Mapeia erros de autenticação para mensagens genéricas e seguras,
 * evitando enumeração de contas ou vazamento de detalhes internos (OWASP A07 / A10).
 */
function formatSupabaseError(errorMsg?: string): string {
  if (!errorMsg) return 'Erro ao comunicar com o servidor de autenticação.';
  const lower = errorMsg.toLowerCase();
  if (lower.includes('invalid login credentials') || lower.includes('invalid_grant') || lower.includes('user not found')) {
    return 'E-mail ou senha incorretos. Verifique suas credenciais.';
  }
  if (lower.includes('user already registered') || lower.includes('already exists')) {
    return 'Não foi possível concluir o cadastro com este e-mail. Tente fazer login.';
  }
  if (lower.includes('same_password') || lower.includes('different from the old password')) {
    return 'A nova senha deve ser diferente da senha atual.';
  }
  if (lower.includes('password should be at least') || lower.includes('weak_password')) {
    return PASSWORD_REQUIREMENTS;
  }
  if (lower.includes('email not confirmed')) {
    return 'E-mail ainda não confirmado. Verifique sua caixa de entrada.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Muitas solicitações. Aguarde alguns instantes e tente novamente.';
  }
  return 'Não foi possível concluir a autenticação. Verifique os dados e tente novamente.';
}

async function purgeLocalStorageCaches(): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const appKeys = keys.filter(
      (key) => key.startsWith(APP_STORAGE_PREFIX) && !PRESERVED_STORAGE_KEYS.has(key),
    );
    if (appKeys.length > 0) {
      await AsyncStorage.multiRemove(appKeys);
    }
  } catch {
    // Ignora falha ao limpar cache local
  }
}

registerSessionSignOutHandler('app-storage', purgeLocalStorageCaches);

async function signInInternal(
  normalizedEmail: string,
  password: string,
): Promise<AuthSession> {
  if (!supabase) {
    throw new Error('Serviço de autenticação não configurado corretamente.');
  }
  checkAuthRateLimit();

  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password,
  });

  if (error || !data.session || !data.user) {
    throw new Error(formatSupabaseError(error?.message));
  }

  return toAuthSession(data.session, normalizedEmail);
}

export async function loginWithCredentials({ email, password }: LoginCredentials): Promise<AuthSession> {
  const normalizedEmail = email.trim().toLowerCase();
  if (
    !isValidEmail(normalizedEmail) ||
    password.length < MIN_LOGIN_PASSWORD_LENGTH ||
    password.length > MAX_PASSWORD_LENGTH
  ) {
    throw new Error('E-mail ou senha inválidos.');
  }

  return signInInternal(normalizedEmail, password);
}

export async function registerAccount({ name, email, password, birthDate }: RegisterPayload): Promise<RegistrationResult> {
  const normalizedName = name.trim().slice(0, MAX_NAME_LENGTH);
  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedName.length < MIN_NAME_LENGTH || !isValidEmail(normalizedEmail)) {
    throw new Error('Verifique o nome e o e-mail informados.');
  }
  if (getAge(birthDate) === null) throw new Error('Informe uma data de nascimento válida.');
  const passwordError = getPasswordValidationError(password);
  if (passwordError) throw new Error(passwordError);

  if (!supabase) {
    throw new Error('Serviço de autenticação não configurado corretamente.');
  }

  checkAuthRateLimit();

  requirePkceCrypto();
  const { data, error } = await supabase.auth.signUp({
    email: normalizedEmail,
    password,
    options: {
      data: { name: normalizedName, birth_date: birthDate },
    },
  });

  if (error?.code === 'user_already_exists' || error?.code === 'email_exists' ||
      (error && /user already registered|already exists/i.test(error.message))) {
    return { status: 'confirmation-pending' };
  }
  if (error || !data.user) {
    throw new Error(formatSupabaseError(error?.message));
  }

  if (!data.session) {
    return {
      status: 'confirmation-pending',
      ...(data.user.identities?.length !== 0 && { userId: data.user.id }),
    };
  }

  return { status: 'authenticated', session: toAuthSession(data.session, normalizedEmail, normalizedName) };
}

export async function resendSignupConfirmation(email: string): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!isValidEmail(normalizedEmail)) throw new Error('Informe um e-mail válido.');
  if (!supabase) throw new Error('Serviço de autenticação não configurado corretamente.');
  checkAuthRateLimit();

  const { error } = await supabase.auth.resend({ type: 'signup', email: normalizedEmail });
  if (error?.status === 429) {
    throw new Error('Muitas solicitações. Aguarde alguns instantes e tente novamente.');
  }
  if (error && (!error.status || error.status >= 500)) {
    throw new Error('Não foi possível solicitar o reenvio. Tente novamente.');
  }
}

export async function updateAuthDisplayName(name: string): Promise<void> {
  if (!supabase) {
    throw new Error('Serviço de autenticação não configurado corretamente.');
  }

  const normalizedName = name.trim().slice(0, MAX_NAME_LENGTH);
  if (normalizedName.length < MIN_NAME_LENGTH) {
    throw new Error(`Informe seu nome (pelo menos ${MIN_NAME_LENGTH} caracteres).`);
  }

  const { error } = await supabase.auth.updateUser({
    data: { name: normalizedName },
  });

  if (error) {
    throw new Error(formatSupabaseError(error.message));
  }
}

export async function changeUserPassword({
  email,
  currentPassword,
  newPassword,
}: {
  email: string;
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  if (!supabase) {
    throw new Error('Serviço de autenticação não configurado corretamente.');
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (
    !isValidEmail(normalizedEmail) ||
    currentPassword.length < MIN_LOGIN_PASSWORD_LENGTH ||
    currentPassword.length > MAX_PASSWORD_LENGTH
  ) {
    throw new Error('Informe sua senha atual corretamente.');
  }

  const newPasswordError = getPasswordValidationError(newPassword);
  if (newPasswordError) {
    throw new Error(newPasswordError);
  }

  if (newPassword === currentPassword) {
    throw new Error('A nova senha deve ser diferente da senha atual.');
  }

  checkAuthRateLimit();

  const { data: verifyData, error: verifyError } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password: currentPassword,
  });

  if (verifyError || !verifyData.session) {
    throw new Error('Senha atual incorreta. Verifique e tente novamente.');
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: newPassword,
    current_password: currentPassword,
  });

  if (updateError) {
    throw new Error(formatSupabaseError(updateError.message));
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!isValidEmail(normalizedEmail)) {
    throw new Error('Informe um e-mail válido.');
  }
  checkAuthRateLimit();
  requirePkceCrypto();
  const controller = new AbortController();
  const auth = createRecoveryAuthClient(controller.signal);
  if (!auth) throw new Error('Serviço de autenticação não configurado corretamente.');
  try {
    const { error } = await withRecoveryTimeout(auth.resetPasswordForEmail(normalizedEmail, {
      redirectTo: getPasswordResetRedirectUrl(),
    }));
    if (!error || error.code === 'user_not_found') return;
    if (error.status === 429) {
      throw new Error('Muitas solicitações. Aguarde alguns instantes e tente novamente.');
    }
    throw new Error('Não foi possível solicitar o código. Tente novamente.');
  } catch (error) {
    if (error instanceof Error && error.message === 'RECOVERY_TIMEOUT') {
      throw new Error('Tempo esgotado ao solicitar o código. Verifique sua conexão e tente novamente.');
    }
    throw error;
  } finally {
    controller.abort();
    await auth.dispose();
  }
}

export async function restoreAuthSession(): Promise<AuthSession | null> {
  if (!supabase) return null;

  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (data.session?.user) return toAuthSession(data.session);

  const migratedSession = await migrateLegacySupabaseSession();
  if (migratedSession?.user) {
    return toAuthSession(migratedSession);
  }

  return null;
}

export async function refreshAuthSession(): Promise<AuthSession | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.refreshSession();
    if (error || !data.session?.user) return null;
    return toAuthSession(data.session);
  } catch {
    return null;
  }
}

export async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

async function trySdkSignOut(scope: 'global' | 'local'): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase.auth.signOut({ scope });
    return !error;
  } catch {
    return false;
  }
}

async function signOut(scope: 'global' | 'local') {
  await purgeLegacyAuthTokens();
  const remoteRevocationPending = scope === 'global' && !await trySdkSignOut('global');
  if (scope === 'local' || remoteRevocationPending) {
    // O SDK limpa a sessão antes de tentar revogar o token deste aparelho na rede.
    await trySdkSignOut('local');
  }
  await confirmLocalSignOut();
  await runSessionSignOutHandlers();
  return { remoteRevocationPending };
}

export async function clearLocalAuthSessionOnly(): Promise<void> {
  await signOut('local');
}

export function clearAuthSession(): Promise<{ remoteRevocationPending: boolean }> {
  return signOut('global');
}

export function onAuthStateChange(
  listener: (event: AuthChangeEvent, session: AuthSession | null) => void,
): () => void {
  if (!supabase) {
    return () => {};
  }

  const { data } = supabase.auth.onAuthStateChange((event, rawSession) => {
    listener(event, rawSession?.user ? toAuthSession(rawSession) : null);
  });

  return () => {
    data.subscription.unsubscribe();
  };
}
