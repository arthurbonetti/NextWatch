import { Platform } from 'react-native';

import { createRecoveryAuthClient } from '@/services/supabase';
import { getPasswordValidationError, isValidEmail, PASSWORD_REQUIREMENTS } from '@/types/auth';
import { formatRecoveryLinkError, type RecoveryUrlParams } from '@/utils/recoveryUrl';

const EXPIRED_RECOVERY_LINK_MESSAGE =
  'Este link de recuperação expirou ou já foi utilizado. Solicite um novo envio na tela de login.';
const RECOVERY_TIMEOUT_MS = 15_000;
const RECOVERY_TIMEOUT_MESSAGE =
  'Tempo esgotado ao validar a recuperação. Verifique sua conexão e tente novamente.';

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
const exchangedCodes = new Map<string, number>();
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
    return PASSWORD_REQUIREMENTS;
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Muitas solicitações. Aguarde alguns instantes e tente novamente.';
  }
  return 'Não foi possível concluir a autenticação. Verifique os dados e tente novamente.';
}

export function getPasswordResetRedirectUrl(): string | undefined {
  const callback = process.env.EXPO_PUBLIC_RECOVERY_URL;
  if (!callback) return undefined;
  // Um navegador em outra origem não consegue reler o verificador após o redirect.
  if (Platform.OS === 'web' && (typeof window === 'undefined' || new URL(callback).origin !== window.location.origin)) {
    return undefined;
  }
  return callback;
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
  params: RecoveryUrlParams | { email: string; otp: string },
  controller = new AbortController(),
): Promise<PrepareRecoveryResult> {
  const manual = 'otp' in params;
  const invalid = {
    ok: false,
    errorMessage: manual ? 'Código inválido, expirado ou já utilizado. Confira o e-mail ou solicite outro código.'
      : EXPIRED_RECOVERY_LINK_MESSAGE,
  } as const;
  if (controller.signal.aborted) return invalid;
  const code = manual ? '' : params.code?.trim() ?? '';
  if (!manual && code && exchangedCodes.has(code)) return invalid;
  invalidatePasswordRecovery();

  if (manual) {
    if (!isValidEmail(params.email) || !/^\d{6,10}$/.test(params.otp)) {
      return { ok: false, errorMessage: 'Informe o e-mail e o código numérico recebido.' };
    }
  } else {
    const linkError = formatRecoveryLinkError(params);
    if (linkError) return { ok: false, errorMessage: linkError };
    if (!code || params.tokenHash || params.accessToken || params.refreshToken ||
        (params.type && params.type !== 'recovery')) return invalid;
  }

  const auth = createRecoveryAuthClient(controller.signal);
  if (!auth) {
    return { ok: false, errorMessage: 'Serviço de autenticação não configurado corretamente.' };
  }
  const attempt: RecoveryAttempt = { auth, controller };
  active = attempt;
  controller.signal.addEventListener('abort', () => discard(attempt), { once: true });
  try {
    if (code) {
      const now = Date.now();
      for (const [key, expires] of exchangedCodes) if (expires <= now) exchangedCodes.delete(key);
      exchangedCodes.set(code, now + 5 * 60_000);
    }
    const { data, error } = await withRecoveryTimeout(
      manual
        ? auth.verifyOtp({ email: params.email.trim().toLowerCase(), token: params.otp, type: 'recovery' })
        : auth.exchangeCodeForSession(code),
    );
    if (error?.status === 429) {
      return { ok: false, errorMessage: 'Muitas tentativas. Aguarde alguns instantes antes de verificar novamente.' };
    }
    // O SDK associa redirectType ao verificador PKCE criado por resetPasswordForEmail.
    if (!manual && !('redirectType' in data && data.redirectType === 'recovery')) return invalid;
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
    const passwordError = getPasswordValidationError(newPassword);
    if (passwordError) {
      throw new Error(passwordError);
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
