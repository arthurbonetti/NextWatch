import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import {
  changeUserPassword,
  clearAuthSession,
  loginWithCredentials,
  onAuthStateChange,
  registerAccount,
  type RegistrationResult,
  requestPasswordReset,
  restoreAuthSession,
} from '@/services/authService';
import {
  clearPendingHomeTourUserId,
  clearPendingOnboardingUserId,
  readPendingHomeTourUserId,
  readPendingOnboardingUserId,
  writePendingHomeTourUserId,
  writePendingOnboardingUserId,
} from '@/services/onboardingStorage';
import { queryClient } from '@/services/queryClient';
import {
  completePasswordRecovery as completePasswordRecoveryService,
  invalidatePasswordRecovery,
  observeRecoveryPrincipal,
  type RecoverySessionHandle,
} from '@/services/recoveryService';
import { clearSignedAvatarUrlCache, initializeUserProfile } from '@/services/repositories/profileRepo';
import { clearRenewalRemindersForLogout, setRenewalReminderAccount } from '@/services/renewalReminders';
import { clearSubscriptionsLocalCache } from '@/services/subscriptionsLocalCache';
import {
  type AuthStatus,
  type AuthUser,
  type UpdatePasswordPayload,
} from '@/types/auth';
import { shouldRequirePostSignupOnboarding, shouldShowHomeWelcomeTour } from '@/utils/onboarding';

const RECOVERY_LOCK_STORAGE_KEY = 'nextwatch_password_recovery_lock';

function readPersistedRecoveryLock(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.sessionStorage) {
    return false;
  }
  try {
    return window.sessionStorage.getItem(RECOVERY_LOCK_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writePersistedRecoveryLock(locked: boolean): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.sessionStorage) {
    return;
  }
  try {
    if (locked) {
      window.sessionStorage.setItem(RECOVERY_LOCK_STORAGE_KEY, '1');
    } else {
      window.sessionStorage.removeItem(RECOVERY_LOCK_STORAGE_KEY);
    }
  } catch {
    // Ignora falha de acesso ao sessionStorage
  }
}

type AuthContextValue = {
  user: AuthUser | null;
  token: string | null;
  status: AuthStatus;
  errorMessage: string | null;
  isConnected: boolean | null;
  authReady: boolean;
  isPasswordRecovery: boolean;
  needsPostSignupOnboarding: boolean;
  needsHomeWelcomeTour: boolean;
  signIn: (email: string, password: string) => Promise<boolean>;
  signUp: (name: string, email: string, password: string) => Promise<RegistrationResult['status'] | 'error'>;
  signOut: () => Promise<{ remoteRevocationPending: boolean }>;
  updatePassword: (payload: UpdatePasswordPayload) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  beginPasswordRecoveryLock: () => void;
  cancelPasswordRecovery: () => Promise<void>;
  completePasswordRecovery: (newPassword: string, handle: RecoverySessionHandle) => Promise<void>;
  completePostSignupOnboarding: () => Promise<void>;
  completeHomeWelcomeTour: () => Promise<void>;
  startHomeWelcomeTour: () => Promise<void>;
  clearAuthError: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function mergeSessionUser(previous: AuthUser | null, incoming: AuthUser): AuthUser {
  if (
    previous &&
    previous.id === incoming.id &&
    previous.name === incoming.name &&
    previous.email === incoming.email &&
    previous.createdAt === incoming.createdAt
  ) {
    return previous;
  }
  return incoming;
}

export function AuthProvider({ children }: PropsWithChildren) {
  const { isConnected } = useNetworkStatus();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [status, setStatus] = useState<AuthStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(() => readPersistedRecoveryLock());
  const [needsPostSignupOnboarding, setNeedsPostSignupOnboarding] = useState(false);
  const [needsHomeWelcomeTour, setNeedsHomeWelcomeTour] = useState(false);
  const signingOut = useRef(false);
  const authActionInFlight = useRef(false);

  const setRecoveryLocked = useCallback((locked: boolean) => {
    writePersistedRecoveryLock(locked);
    setIsPasswordRecovery(locked);
  }, []);

  useEffect(() => {
    let active = true;

    const unsubscribeAuth = onAuthStateChange((event, session) => {
      if (!active || signingOut.current) return;
      observeRecoveryPrincipal(session?.user.id ?? null);
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryLocked(true);
      }
      if (session) {
        if (authActionInFlight.current) return;
        setUser((prev) => mergeSessionUser(prev, session.user));
        setToken(session.accessToken);
        setStatus('success');
      } else if (event === 'SIGNED_OUT') {
        authActionInFlight.current = false;
        setNeedsPostSignupOnboarding(false);
        setNeedsHomeWelcomeTour(false);
        void clearPendingOnboardingUserId();
        void clearPendingHomeTourUserId();
        clearSubscriptionsLocalCache();
        clearSignedAvatarUrlCache();
        queryClient.clear();
        setUser(null);
        setToken(null);
        setRecoveryLocked(false);
        setStatus('idle');
      }
    });

    Promise.all([restoreAuthSession(), readPendingOnboardingUserId(), readPendingHomeTourUserId()])
      .then(([session, pendingUserId, pendingTourUserId]) => {
        if (!active) return;
        observeRecoveryPrincipal(session?.user.id ?? null);
        if (session) {
          const pending = shouldRequirePostSignupOnboarding(session.user.id, pendingUserId);
          const pendingTour = shouldShowHomeWelcomeTour(
            session.user.id,
            pendingTourUserId,
            pending,
          );
          setNeedsPostSignupOnboarding(pending);
          setNeedsHomeWelcomeTour(pendingTour);
          if (pending) void initializeUserProfile(session.user.id, session.user.name);
          if (!pendingTour && pendingTourUserId && !pending) {
            void clearPendingHomeTourUserId();
          }
          setUser((prev) => mergeSessionUser(prev, session.user));
          setToken(session.accessToken);
          setStatus('success');
        } else {
          setNeedsPostSignupOnboarding(false);
          setNeedsHomeWelcomeTour(false);
          if (pendingTourUserId) {
            void clearPendingHomeTourUserId();
          }
          setRecoveryLocked(false);
          setStatus('idle');
        }
      })
      .catch(() => {
        if (active) setStatus('idle');
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });

    return () => {
      active = false;
      unsubscribeAuth();
      invalidatePasswordRecovery();
    };
  }, [setRecoveryLocked]);

  const clearAuthError = useCallback(() => {
    setErrorMessage(null);
    setStatus((current) => (current === 'error' ? 'idle' : current));
  }, []);

  const runAuthAction = useCallback(
    async (
      action: () => Promise<RegistrationResult>,
      fallbackMessage: string,
      isSignup = false,
    ): Promise<RegistrationResult['status'] | 'error'> => {
      if (authActionInFlight.current || signingOut.current) return 'error';
      invalidatePasswordRecovery();
      authActionInFlight.current = true;
      setStatus('loading');
      setErrorMessage(null);

      try {
        const result = await action();
        if (result.status === 'confirmation-pending') {
          if (result.userId) await writePendingOnboardingUserId(result.userId);
          setStatus('idle');
          return result.status;
        }

        const { session } = result;
        const pending = isSignup || shouldRequirePostSignupOnboarding(
          session.user.id,
          await readPendingOnboardingUserId(),
        );
        if (isSignup) await writePendingOnboardingUserId(session.user.id);
        if (pending) await initializeUserProfile(session.user.id, session.user.name);
        await clearPendingHomeTourUserId();
        setNeedsPostSignupOnboarding(pending);
        setNeedsHomeWelcomeTour(false);
        observeRecoveryPrincipal(session.user.id);
        setRecoveryLocked(false);
        setUser((prev) => mergeSessionUser(prev, session.user));
        setToken(session.accessToken);
        setStatus('success');
        return result.status;
      } catch (error) {
        setStatus('error');
        setErrorMessage(error instanceof Error ? error.message : fallbackMessage);
        return 'error';
      } finally {
        authActionInFlight.current = false;
      }
    },
    [setRecoveryLocked],
  );

  const signIn = useCallback(
    async (email: string, password: string) =>
      (await runAuthAction(
        async () => ({ status: 'authenticated', session: await loginWithCredentials({ email, password }) }),
        'Não foi possível autenticar. Verifique sua conexão e tente novamente.',
      )) === 'authenticated',
    [runAuthAction],
  );

  const signUp = useCallback(
    (name: string, email: string, password: string) =>
      runAuthAction(
        () => registerAccount({ name, email, password }),
        'Não foi possível criar sua conta. Tente novamente.',
        true,
      ),
    [runAuthAction],
  );

  const signOut = useCallback(async () => {
    invalidatePasswordRecovery();
    if (signingOut.current || authActionInFlight.current) throw new Error('Aguarde a operação em andamento.');
    signingOut.current = true;
    let result;
    try {
      try {
        await clearRenewalRemindersForLogout();
      } catch {
        throw new Error('Não foi possível cancelar os lembretes neste aparelho. Tente sair novamente.');
      }
      clearSubscriptionsLocalCache();
      clearSignedAvatarUrlCache();
      queryClient.clear();
      result = await clearAuthSession();
    } catch (error) {
      setRenewalReminderAccount(isPasswordRecovery ? null : user?.id ?? null);
      throw error;
    } finally {
      signingOut.current = false;
    }
    observeRecoveryPrincipal(null);
    setNeedsPostSignupOnboarding(false);
    setNeedsHomeWelcomeTour(false);
    void clearPendingOnboardingUserId();
    void clearPendingHomeTourUserId();
    clearSubscriptionsLocalCache();
    clearSignedAvatarUrlCache();
    queryClient.clear();
    setUser(null);
    setToken(null);
    setRecoveryLocked(false);
    setErrorMessage(null);
    setStatus('idle');
    return result;
  }, [isPasswordRecovery, setRecoveryLocked, user?.id]);

  const updatePassword = useCallback(
    async (payload: UpdatePasswordPayload) => {
      if (!user) {
        throw new Error('Sua sessão expirou. Faça login novamente.');
      }
      await changeUserPassword({
        email: user.email,
        currentPassword: payload.currentPassword,
        newPassword: payload.newPassword,
      });
    },
    [user],
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    await requestPasswordReset(email);
  }, []);

  const beginPasswordRecoveryLock = useCallback(() => {
    setRecoveryLocked(true);
  }, [setRecoveryLocked]);

  const cancelPasswordRecovery = useCallback(async () => {
    invalidatePasswordRecovery();
    setRecoveryLocked(false);
  }, [setRecoveryLocked]);

  const completePasswordRecovery = useCallback(
    async (newPassword: string, handle: RecoverySessionHandle) => {
      await completePasswordRecoveryService(newPassword, handle);
      setRecoveryLocked(false);
    },
    [setRecoveryLocked],
  );

  const completePostSignupOnboarding = useCallback(async () => {
    const currentUserId = user?.id ?? null;
    if (currentUserId) {
      await writePendingHomeTourUserId(currentUserId);
      setNeedsHomeWelcomeTour(true);
    }
    setNeedsPostSignupOnboarding(false);
    await clearPendingOnboardingUserId();
  }, [user?.id]);

  const completeHomeWelcomeTour = useCallback(async () => {
    setNeedsHomeWelcomeTour(false);
    await clearPendingHomeTourUserId();
  }, []);

  const startHomeWelcomeTour = useCallback(async () => {
    const currentUserId = user?.id ?? null;
    if (!currentUserId) return;
    await writePendingHomeTourUserId(currentUserId);
    setNeedsHomeWelcomeTour(true);
  }, [user?.id]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      status,
      errorMessage,
      isConnected,
      authReady,
      isPasswordRecovery,
      needsPostSignupOnboarding,
      needsHomeWelcomeTour,
      signIn,
      signUp,
      signOut,
      updatePassword,
      sendPasswordReset,
      beginPasswordRecoveryLock,
      cancelPasswordRecovery,
      completePasswordRecovery,
      completePostSignupOnboarding,
      completeHomeWelcomeTour,
      startHomeWelcomeTour,
      clearAuthError,
    }),
    [
      authReady,
      beginPasswordRecoveryLock,
      cancelPasswordRecovery,
      clearAuthError,
      completeHomeWelcomeTour,
      completePasswordRecovery,
      completePostSignupOnboarding,
      errorMessage,
      isConnected,
      isPasswordRecovery,
      needsHomeWelcomeTour,
      needsPostSignupOnboarding,
      sendPasswordReset,
      signIn,
      signOut,
      signUp,
      startHomeWelcomeTour,
      status,
      token,
      updatePassword,
      user,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
