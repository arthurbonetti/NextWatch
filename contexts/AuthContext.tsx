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
  completePasswordRecovery as completePasswordRecoveryService,
  invalidatePasswordRecovery,
  observeRecoveryPrincipal,
  type RecoverySessionHandle,
} from '@/services/recoveryService';
import { runSessionSignOutHandlers, runSessionUserChangeHandlers } from '@/services/sessionLifecycle';
import {
  finishHomeWelcomeTour,
  finishSignupOnboarding,
  prepareSignupOnboarding,
  rememberHomeWelcomeTour,
  rememberPendingSignup,
  restoreSignupOnboarding,
} from '@/services/signupOnboarding';
import {
  type AuthSession,
  type AuthStatus,
  type AuthUser,
  type UpdatePasswordPayload,
} from '@/types/auth';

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
  const currentUserId = useRef<string | null>(null);
  const sessionRevision = useRef(0);
  const sessionWork = useRef(Promise.resolve());

  const setRecoveryLocked = useCallback((locked: boolean) => {
    writePersistedRecoveryLock(locked);
    setIsPasswordRecovery(locked);
  }, []);

  const enqueueSessionWork = useCallback(<T,>(work: () => Promise<T>): Promise<T> => {
    const next = sessionWork.current.then(work);
    sessionWork.current = next.then(() => {}, () => {});
    return next;
  }, []);

  const publishSession = useCallback((session: AuthSession) => {
    currentUserId.current = session.user.id;
    setUser((prev) => mergeSessionUser(prev, session.user));
    setToken(session.accessToken);
    setStatus('success');
  }, []);

  const resetSession = useCallback(() => {
    currentUserId.current = null;
    observeRecoveryPrincipal(null);
    setNeedsPostSignupOnboarding(false);
    setNeedsHomeWelcomeTour(false);
    setUser(null);
    setToken(null);
    setRecoveryLocked(false);
    setStatus('idle');
  }, [setRecoveryLocked]);

  useEffect(() => {
    let active = true;
    const initialRevision = sessionRevision.current;
    const isCurrent = (revision: number) =>
      active && !signingOut.current && revision === sessionRevision.current;

    const applyObservedSession = async (session: AuthSession | null, revision: number) => {
      if (!isCurrent(revision)) return;
      if (!session || session.user.id !== currentUserId.current) {
        if (session) await runSessionUserChangeHandlers(session.user.id);
        if (!isCurrent(revision)) return;
        const { pending, pendingTour } = await restoreSignupOnboarding(session?.user ?? null);
        if (!isCurrent(revision)) return;
        setNeedsPostSignupOnboarding(pending);
        setNeedsHomeWelcomeTour(pendingTour);
      }
      if (session) {
        publishSession(session);
      } else {
        resetSession();
      }
    };

    const enqueueObservedSession = (session: AuthSession | null, revision: number) => {
      void enqueueSessionWork(() => applyObservedSession(session, revision))
        .catch(() => {
          if (isCurrent(revision)) setStatus('idle');
        })
        .finally(() => {
          if (isCurrent(revision)) setAuthReady(true);
        });
    };

    const unsubscribeAuth = onAuthStateChange((event, session) => {
      if (!active || signingOut.current) return;
      observeRecoveryPrincipal(session?.user.id ?? null);
      if (event === 'PASSWORD_RECOVERY') setRecoveryLocked(true);

      if (event === 'SIGNED_OUT') {
        sessionRevision.current++;
        resetSession();
        void enqueueSessionWork(runSessionSignOutHandlers);
        setAuthReady(true);
      } else if (session && event !== 'INITIAL_SESSION' && !authActionInFlight.current) {
        if (currentUserId.current && currentUserId.current !== session.user.id) {
          setAuthReady(false);
          setUser(null);
          setToken(null);
        }
        enqueueObservedSession(session, ++sessionRevision.current);
      }
    });

    void restoreAuthSession()
      .then((session) => {
        if (!isCurrent(initialRevision) || authActionInFlight.current) return;
        observeRecoveryPrincipal(session?.user.id ?? null);
        enqueueObservedSession(session, initialRevision);
      })
      .catch(() => {
        if (isCurrent(initialRevision)) {
          setStatus('idle');
          setAuthReady(true);
        }
      });

    return () => {
      active = false;
      unsubscribeAuth();
      invalidatePasswordRecovery();
    };
  }, [enqueueSessionWork, publishSession, resetSession, setRecoveryLocked]);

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
      const revision = ++sessionRevision.current;
      setStatus('loading');
      setErrorMessage(null);

      try {
        await sessionWork.current;
        if (revision !== sessionRevision.current) return 'error';
        const result = await action();
        if (revision !== sessionRevision.current) return 'error';
        if (result.status === 'confirmation-pending') {
          const { userId } = result;
          if (userId) await enqueueSessionWork(() => rememberPendingSignup(userId));
          if (revision !== sessionRevision.current) return 'error';
          setStatus('idle');
          return result.status;
        }

        const { session } = result;
        const pending = await enqueueSessionWork(async () => {
          if (session.user.id !== currentUserId.current) {
            if (currentUserId.current) {
              setAuthReady(false);
              setUser(null);
              setToken(null);
            }
            await runSessionUserChangeHandlers(session.user.id);
          }
          if (revision !== sessionRevision.current) return null;
          return prepareSignupOnboarding(session.user, isSignup);
        });
        if (pending === null || revision !== sessionRevision.current) return 'error';
        setNeedsPostSignupOnboarding(pending);
        setNeedsHomeWelcomeTour(false);
        observeRecoveryPrincipal(session.user.id);
        setRecoveryLocked(false);
        publishSession(session);
        return result.status;
      } catch (error) {
        if (revision === sessionRevision.current) {
          setStatus('error');
          setErrorMessage(error instanceof Error ? error.message : fallbackMessage);
        }
        return 'error';
      } finally {
        authActionInFlight.current = false;
        setAuthReady(true);
      }
    },
    [enqueueSessionWork, publishSession, setRecoveryLocked],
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
    sessionRevision.current++;
    try {
      await sessionWork.current;
      const result = await clearAuthSession();
      resetSession();
      setErrorMessage(null);
      return result;
    } finally {
      signingOut.current = false;
      setAuthReady(true);
    }
  }, [resetSession]);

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
      await rememberHomeWelcomeTour(currentUserId);
      setNeedsHomeWelcomeTour(true);
    }
    setNeedsPostSignupOnboarding(false);
    await finishSignupOnboarding();
  }, [user?.id]);

  const completeHomeWelcomeTour = useCallback(async () => {
    setNeedsHomeWelcomeTour(false);
    await finishHomeWelcomeTour();
  }, []);

  const startHomeWelcomeTour = useCallback(async () => {
    const currentUserId = user?.id ?? null;
    if (!currentUserId) return;
    await rememberHomeWelcomeTour(currentUserId);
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
