import AsyncStorage from '@react-native-async-storage/async-storage';

import { registerSessionSignOutHandler } from '@/services/sessionLifecycle';
import { normalizePendingOnboardingUserId } from '@/utils/onboarding';

export const PENDING_ONBOARDING_STORAGE_KEY = '@nextwatch/pending-onboarding';
export const PENDING_HOME_TOUR_STORAGE_KEY = '@nextwatch/pending-home-tour';

/**
 * Lê o ID do usuário com onboarding pós-cadastro pendente no armazenamento local.
 */
export async function readPendingOnboardingUserId(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_ONBOARDING_STORAGE_KEY);
    return normalizePendingOnboardingUserId(raw);
  } catch {
    return null;
  }
}

/**
 * Persiste o ID do usuário que acabou de se cadastrar para retomar o onboarding caso o app reinicie.
 */
export async function writePendingOnboardingUserId(userId: string): Promise<void> {
  const normalized = normalizePendingOnboardingUserId(userId);
  if (!normalized) return;

  try {
    await AsyncStorage.setItem(PENDING_ONBOARDING_STORAGE_KEY, normalized);
  } catch {
    // Ignora falha de escrita no armazenamento local
  }
}

/**
 * Remove a pendência de onboarding pós-cadastro após conclusão ou saída da conta.
 */
export async function clearPendingOnboardingUserId(): Promise<void> {
  try {
    await AsyncStorage.removeItem(PENDING_ONBOARDING_STORAGE_KEY);
  } catch {
    // Ignora falha ao remover pendência local
  }
}

/**
 * Lê o ID do usuário com tour de boas-vindas pendente na Home.
 */
export async function readPendingHomeTourUserId(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_HOME_TOUR_STORAGE_KEY);
    return normalizePendingOnboardingUserId(raw);
  } catch {
    return null;
  }
}

/**
 * Persiste o ID do usuário que deve visualizar o tour guiado de boas-vindas na Home.
 */
export async function writePendingHomeTourUserId(userId: string): Promise<void> {
  const normalized = normalizePendingOnboardingUserId(userId);
  if (!normalized) return;

  try {
    await AsyncStorage.setItem(PENDING_HOME_TOUR_STORAGE_KEY, normalized);
  } catch {
    // Ignora falha de escrita no armazenamento local
  }
}

/**
 * Remove a pendência do tour de boas-vindas na Home após conclusão, pulo ou saída da conta.
 */
export async function clearPendingHomeTourUserId(): Promise<void> {
  try {
    await AsyncStorage.removeItem(PENDING_HOME_TOUR_STORAGE_KEY);
  } catch {
    // Ignora falha ao remover pendência local
  }
}

registerSessionSignOutHandler('signup-onboarding', () =>
  Promise.all([clearPendingOnboardingUserId(), clearPendingHomeTourUserId()]),
);
