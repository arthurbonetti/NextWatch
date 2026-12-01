export const MAX_ONBOARDING_USER_ID_LENGTH = 128;

/**
 * Normaliza o ID de usuário pendente de onboarding armazenado localmente.
 * Retorna null para valores vazios, não-string ou acima do limite seguro.
 */
export function normalizePendingOnboardingUserId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_ONBOARDING_USER_ID_LENGTH) {
    return null;
  }
  return trimmed;
}

/**
 * Determina se o usuário autenticado deve passar pelo fluxo pós-cadastro.
 * Só retorna verdadeiro quando há um ID válido e ele corresponde estritamente ao pendente.
 */
export function shouldRequirePostSignupOnboarding(
  userId: string | null | undefined,
  pendingUserId: string | null | undefined,
): boolean {
  const normalizedUserId = normalizePendingOnboardingUserId(userId);
  const normalizedPendingId = normalizePendingOnboardingUserId(pendingUserId);
  if (!normalizedUserId || !normalizedPendingId) {
    return false;
  }
  return normalizedUserId === normalizedPendingId;
}

/**
 * Determina se o usuário autenticado deve ver o tour guiado de boas-vindas na Home.
 * Nunca exibe o tour enquanto o onboarding pós-cadastro ainda estiver pendente.
 */
export function shouldShowHomeWelcomeTour(
  userId: string | null | undefined,
  pendingTourUserId: string | null | undefined,
  needsPostSignupOnboarding: boolean,
): boolean {
  if (needsPostSignupOnboarding) {
    return false;
  }
  return shouldRequirePostSignupOnboarding(userId, pendingTourUserId);
}

/**
 * Extrai o primeiro nome para saudações curtas nas telas de boas-vindas.
 */
export function extractFirstName(fullName: string | null | undefined): string {
  if (typeof fullName !== 'string') return '';
  const trimmed = fullName.trim();
  if (!trimmed) return '';
  const [first = ''] = trimmed.split(/\s+/);
  return first;
}
