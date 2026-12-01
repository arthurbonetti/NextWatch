import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import {
  changeUserPassword,
  clearAuthSession,
  clearLocalAuthSessionOnly,
  loginWithCredentials,
  onAuthStateChange,
  registerAccount,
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
  type RecoverySessionHandle,
} from '@/services/recoveryService';
import { clearSubscriptionsLocalCache } from '@/services/subscriptionsLocalCache';
import {
  type AuthSession,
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
  signUp: (name: string, email: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  updatePassword: (payload: UpdatePasswordPayload) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  beginPasswordRecoveryLock: () => void;
  cancelPasswordRecovery: () => Promise<void>;
  completePasswordRecovery: (newPassword: string, handle?: RecoverySessionHandle | null) => Promise<void>;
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
  const signingUpRef = useRef(false);

  const setRecoveryLocked = useCallback((locked: boolean) => {
    writePersistedRecoveryLock(locked);
    setIsPasswordRecovery(locked);
  }, []);

  useEffect(() => {
    let active = true;

    const unsubscribeAuth = onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryLocked(true);
      }
      if (session) {
        if (signingUpRef.current) {
          setNeedsPostSignupOnboarding(true);
          void writePendingOnboardingUserId(session.user.id);
        }
        setUser((prev) => mergeSessionUser(prev, session.user));
        setToken(session.accessToken);
        setStatus('success');
      } else if (event === 'SIGNED_OUT') {
        signingUpRef.current = false;
        setNeedsPostSignupOnboarding(false);
        setNeedsHomeWelcomeTour(false);
        void clearPendingOnboardingUserId();
        void clearPendingHomeTourUserId();
        clearSubscriptionsLocalCache();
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
        if (session) {
          const pending = shouldRequirePostSignupOnboarding(session.user.id, pendingUserId);
          const pendingTour = shouldShowHomeWelcomeTour(
            session.user.id,
            pendingTourUserId,
            pending,
          );
          setNeedsPostSignupOnboarding(pending);
          setNeedsHomeWelcomeTour(pendingTour);
          if (!pending && pendingUserId) {
            void clearPendingOnboardingUserId();
          }
          if (!pendingTour && pendingTourUserId && !pending) {
            void clearPendingHomeTourUserId();
          }
          setUser((prev) => mergeSessionUser(prev, session.user));
          setToken(session.accessToken);
          setStatus('success');
        } else {
          setNeedsPostSignupOnboarding(false);
          setNeedsHomeWelcomeTour(false);
          if (pendingUserId) {
            void clearPendingOnboardingUserId();
          }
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
    };
  }, [setRecoveryLocked]);

  const clearAuthError = useCallback(() => {
    setErrorMessage(null);
    setStatus((current) => (current === 'error' ? 'idle' : current));
  }, []);

  const runAuthAction = useCallback(
    async (
      action: () => Promise<AuthSession>,
      fallbackMessage: string,
      options?: { markPendingOnboarding?: boolean },
    ) => {
      const markPendingOnboarding = Boolean(options?.markPendingOnboarding);
      setStatus('loading');
      setErrorMessage(null);

      if (markPendingOnboarding) {
        signingUpRef.current = true;
        setNeedsPostSignupOnboarding(true);
        setNeedsHomeWelcomeTour(false);
        void clearPendingHomeTourUserId();
      } else {
        signingUpRef.current = false;
        setNeedsPostSignupOnboarding(false);
        setNeedsHomeWelcomeTour(false);
        void clearPendingOnboardingUserId();
        void clearPendingHomeTourUserId();
      }

      try {
        const session = await action();
        if (markPendingOnboarding) {
          await writePendingOnboardingUserId(session.user.id);
          signingUpRef.current = false;
        }
        setRecoveryLocked(false);
        setUser((prev) => mergeSessionUser(prev, session.user));
        setToken(session.accessToken);
        setStatus('success');
        return true;
      } catch (error) {
        if (markPendingOnboarding) {
          signingUpRef.current = false;
          setNeedsPostSignupOnboarding(false);
          void clearPendingOnboardingUserId();
        }
        setStatus('error');
        setErrorMessage(error instanceof Error ? error.message : fallbackMessage);
        return false;
      }
    },
    [setRecoveryLocked],
  );

  const signIn = useCallback(
    (email: string, password: string) =>
      runAuthAction(
        () => loginWithCredentials({ email, password }),
        'Não foi possível autenticar. Verifique sua conexão e tente novamente.',
      ),
    [runAuthAction],
  );

  const signUp = useCallback(
    (name: string, email: string, password: string) =>
      runAuthAction(
        () => registerAccount({ name, email, password }),
        'Não foi possível criar sua conta. Tente novamente.',
        { markPendingOnboarding: true },
      ),
    [runAuthAction],
  );

  const signOut = useCallback(async () => {
    signingUpRef.current = false;
    setNeedsPostSignupOnboarding(false);
    setNeedsHomeWelcomeTour(false);
    void clearPendingOnboardingUserId();
    void clearPendingHomeTourUserId();
    clearSubscriptionsLocalCache();
    queryClient.clear();
    await clearAuthSession();
    clearSubscriptionsLocalCache();
    queryClient.clear();
    setUser(null);
    setToken(null);
    setRecoveryLocked(false);
    setErrorMessage(null);
    setStatus('idle');
  }, [setRecoveryLocked]);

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
    const hadRecoveryLock = isPasswordRecovery || readPersistedRecoveryLock();
    signingUpRef.current = false;
    setNeedsPostSignupOnboarding(false);
    setNeedsHomeWelcomeTour(false);
    void clearPendingOnboardingUserId();
    void clearPendingHomeTourUserId();
    setRecoveryLocked(false);
    if (hadRecoveryLock) {
      clearSubscriptionsLocalCache();
      queryClient.clear();
      await clearLocalAuthSessionOnly();
      setUser(null);
      setToken(null);
      setErrorMessage(null);
      setStatus('idle');
    }
  }, [isPasswordRecovery, setRecoveryLocked]);

  const completePasswordRecovery = useCallback(
    async (newPassword: string, handle?: RecoverySessionHandle | null) => {
      await completePasswordRecoveryService(newPassword, handle);
      signingUpRef.current = false;
      setNeedsPostSignupOnboarding(false);
      setNeedsHomeWelcomeTour(false);
      void clearPendingOnboardingUserId();
      void clearPendingHomeTourUserId();
      clearSubscriptionsLocalCache();
      queryClient.clear();
      setRecoveryLocked(false);
      setUser(null);
      setToken(null);
      setErrorMessage(null);
      setStatus('idle');
    },
    [setRecoveryLocked],
  );

  const completePostSignupOnboarding = useCallback(async () => {
    signingUpRef.current = false;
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
