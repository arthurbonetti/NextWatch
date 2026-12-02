import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

import { createRecoveryAuthClient } from '@/services/supabase';
import { isStrongPassword, MIN_PASSWORD_LENGTH } from '@/types/auth';
import { formatRecoveryLinkError, type RecoveryUrlParams } from '@/utils/recoveryUrl';

const EXPIRED_RECOVERY_LINK_MESSAGE =
  'Este link de recuperação expirou ou já foi utilizado. Solicite um novo envio na tela de login.';
const RECOVERY_TIMEOUT_MS = 15_000;
const RECOVERY_TIMEOUT_MESSAGE =
  'Tempo esgotado ao validar o link. Verifique sua conexão e tente novamente.';

export type RecoverySessionHandle = Readonly<{ userId: string; expiresAt: number }>;

type RecoveryAttempt = {
  auth: NonNullable<ReturnType<typeof createRecoveryAuthClient>>;
  controller: AbortController;
  proof?: { handle: RecoverySessionHandle; accessToken: string };
  expiryTimer?: ReturnType<typeof setTimeout>;
  submitting?: boolean;
};

let active: RecoveryAttempt | null = null;
let mainUserId: string | null = null;
const listeners = new Set<() => void>();

export function subscribeToRecovery(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getRecoveryHandle(): RecoverySessionHandle | null {
  const handle = active?.proof?.handle;
  return handle && handle.expiresAt > Date.now() ? handle : null;
}

function discard(attempt: RecoveryAttempt | null) {
  if (!attempt || attempt !== active) return;
  active = null;
  clearTimeout(attempt.expiryTimer);
  attempt.controller.abort();
  void attempt.auth.dispose().catch(() => {});
  if (attempt.proof) listeners.forEach((notify) => notify());
}

export function invalidatePasswordRecovery() {
  discard(active);
}

export function observeRecoveryPrincipal(userId: string | null) {
  if (mainUserId !== userId) invalidatePasswordRecovery();
  mainUserId = userId;
}

export type PrepareRecoveryResult =
  | { ok: true; handle: RecoverySessionHandle }
  | { ok: false; errorMessage: string };

function formatRecoveryPasswordError(errorMsg?: string): string {
  if (!errorMsg) return 'Erro ao comunicar com o servidor de autenticação.';
  const lower = errorMsg.toLowerCase();
  if (lower.includes('same_password') || lower.includes('different from the old password')) {
    return 'A nova senha deve ser diferente da senha atual.';
  }
  if (lower.includes('password should be at least') || lower.includes('weak_password')) {
    return `A senha deve conter no mínimo ${MIN_PASSWORD_LENGTH} caracteres com letras e números.`;
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Muitas solicitações. Aguarde alguns instantes e tente novamente.';
  }
  return 'Não foi possível concluir a autenticação. Verifique os dados e tente novamente.';
}

export function getPasswordResetRedirectUrl(): string | undefined {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}/reset-password`;
    }
    return undefined;
  }
  return Linking.createURL('reset-password');
}

export function withRecoveryTimeout<T>(
  promise: Promise<T>,
  timeoutMs = RECOVERY_TIMEOUT_MS,
): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error('RECOVERY_TIMEOUT'));
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
  });
}

export async function validateAndPrepareRecoverySession(
  params: RecoveryUrlParams,
  controller = new AbortController(),
): Promise<PrepareRecoveryResult> {
  const invalid = { ok: false, errorMessage: EXPIRED_RECOVERY_LINK_MESSAGE } as const;
  if (controller.signal.aborted) return invalid;
  invalidatePasswordRecovery();
  const linkError = formatRecoveryLinkError(params);
  if (linkError) return { ok: false, errorMessage: linkError };

  const tokenHash = params.tokenHash?.trim();
  const code = params.code?.trim() ?? '';
  // Tokens de sessão do fluxo implícito não comprovam a finalidade de recuperação.
  if (Boolean(tokenHash) === Boolean(code) || (params.type && params.type !== 'recovery')) {
    return invalid;
  }

  const auth = createRecoveryAuthClient(controller.signal);
  if (!auth) {
    return { ok: false, errorMessage: 'Serviço de autenticação não configurado corretamente.' };
  }
  const attempt: RecoveryAttempt = { auth, controller };
  active = attempt;
  controller.signal.addEventListener('abort', () => discard(attempt), { once: true });
  try {
    const { data, error } = await withRecoveryTimeout(
      tokenHash
        ? auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' })
        : auth.exchangeCodeForSession(code),
    );
    // O SDK associa redirectType ao verificador PKCE criado por resetPasswordForEmail.
    if (!tokenHash && !('redirectType' in data && data.redirectType === 'recovery')) return invalid;
    const session = data.session;
    const expiresAt = (session?.expires_at ?? 0) * 1000;
    if (
      active !== attempt || error || !session?.access_token || !session.user?.id ||
      !Number.isFinite(expiresAt) || expiresAt <= Date.now()
    ) return invalid;

    const handle = Object.freeze({ userId: session.user.id, expiresAt });
    attempt.proof = { handle, accessToken: session.access_token };
    attempt.expiryTimer = setTimeout(() => discard(attempt), expiresAt - Date.now());
    listeners.forEach((notify) => notify());
    return { ok: true, handle };
  } catch (error) {
    if (error instanceof Error && error.message === 'RECOVERY_TIMEOUT') {
      return { ok: false, errorMessage: RECOVERY_TIMEOUT_MESSAGE };
    }
    return invalid;
  } finally {
    if (!attempt.proof) discard(attempt);
  }
}

export async function completePasswordRecovery(
  newPassword: string,
  handle: RecoverySessionHandle,
): Promise<void> {
  const attempt = active;
  const proof = attempt?.proof;
  if (!attempt || !proof || proof.handle !== handle || attempt.submitting) {
    throw new Error(EXPIRED_RECOVERY_LINK_MESSAGE);
  }

  attempt.submitting = true;
  try {
    if (handle.expiresAt <= Date.now()) throw new Error(EXPIRED_RECOVERY_LINK_MESSAGE);
    if (!isStrongPassword(newPassword)) {
      throw new Error(
        `A nova senha deve ter no mínimo ${MIN_PASSWORD_LENGTH} caracteres com letras e números.`,
      );
    }
    const { data: { session }, error } = await attempt.auth.getSession();
    if (
      error || active !== attempt || handle.expiresAt <= Date.now() ||
      session?.access_token !== proof.accessToken || session.user.id !== handle.userId
    ) {
      throw new Error(EXPIRED_RECOVERY_LINK_MESSAGE);
    }

    const result = await attempt.auth.updateUser({ password: newPassword });
    if (active !== attempt) throw new Error(EXPIRED_RECOVERY_LINK_MESSAGE);
    if (result.error) throw new Error(formatRecoveryPasswordError(result.error.message));
  } finally {
    discard(attempt);
  }
}
