import assert from 'node:assert/strict';
import test from 'node:test';

import { act, hookHarness, memoryStorage, registerHookMocks, waitFor } from './helpers/hookHarness.mts';

function session(id: string) {
  return { user: { id, email: `${id}@example.test` }, access_token: `token-${id}` };
}

const storage = memoryStorage();
let restoredSession: ReturnType<typeof session> | null;
let emit: (event: string, value: ReturnType<typeof session> | null) => void;
registerHookMocks({
  'react-native': { Platform: { OS: 'web' } },
  '@react-native-async-storage/async-storage': { default: storage },
  '@/hooks/useNetworkStatus': { useNetworkStatus: () => ({ isConnected: true }) },
  '@/services/recoveryService': {
    getPasswordResetRedirectUrl: () => '',
    completePasswordRecovery: async () => {},
    invalidatePasswordRecovery: () => {},
    observeRecoveryPrincipal: () => {},
  },
  '@/services/signupOnboarding': {
    restoreSignupOnboarding: async () => ({ pending: false, pendingTour: false }),
    finishHomeWelcomeTour: async () => {},
    finishSignupOnboarding: async () => {},
    prepareSignupOnboarding: async () => false,
    rememberHomeWelcomeTour: async () => {},
    rememberPendingSignup: async () => {},
  },
  '@/services/supabase': {
    supabase: {
      auth: {
        onAuthStateChange(listener: typeof emit) {
          emit = listener;
          return { data: { subscription: { unsubscribe() {} } } };
        },
        getSession: async () => ({ data: { session: restoredSession } }),
        signOut: async () => {
          emit('SIGNED_OUT', null);
          return { error: null };
        },
      },
    },
    confirmLocalSignOut: async () => {},
    createRecoveryAuthClient: () => null,
    migrateLegacySupabaseSession: async () => null,
    purgeLegacyAuthTokens: async () => {},
  },
});
const { AuthProvider, useAuth } = await import('../contexts/AuthContext.tsx');
const { registerSessionSignOutHandler, registerSessionUserChangeHandler } =
  await import('../services/sessionLifecycle.ts');
const lockKey = 'nextwatch_password_recovery_lock';

test('troca de conta aguarda todos os handlers antes de publicar a nova sessão', async (t) => {
  restoredSession = session('alice');
  const gate = Promise.withResolvers<void>();
  const first = t.mock.fn((id: string) => { if (id === 'bob') return gate.promise; });
  const second = t.mock.fn();
  registerSessionUserChangeHandler('first', first);
  registerSessionUserChangeHandler('second', second);

  const auth = await hookHarness(t).mount(useAuth, AuthProvider);
  await waitFor(() => assert.equal(auth.current.user?.id, 'alice'));
  await act(() => emit('SIGNED_IN', session('bob')));
  await waitFor(() => {
    assert.deepEqual(first.mock.calls.map(({ arguments: args }) => args), [['alice'], ['bob']]);
    assert.deepEqual(second.mock.calls.map(({ arguments: args }) => args), [['alice'], ['bob']]);
    assert.equal(auth.current.user, null);
    assert.equal(auth.current.token, null);
    assert.equal(auth.current.authReady, false);
  });
  await act(() => gate.resolve());
  await waitFor(() => {
    assert.equal(auth.current.user?.id, 'bob');
    assert.equal(auth.current.token, 'token-bob');
    assert.equal(auth.current.authReady, true);
  });
  await act(() => emit('TOKEN_REFRESHED', { ...session('bob'), access_token: 'refreshed' }));
  await waitFor(() => assert.equal(auth.current.token, 'refreshed'));
  assert.equal(first.mock.callCount(), 2);
  assert.equal(second.mock.callCount(), 2);
});

test('logout explícito e logout observado limpam o lock e executam cada handler uma vez', async (t) => {
  restoredSession = session('alice');
  const gate = Promise.withResolvers<void>();
  const first = t.mock.fn(() => gate.promise);
  const second = t.mock.fn();
  registerSessionSignOutHandler('first', first);
  registerSessionSignOutHandler('second', second);
  const harness = hookHarness(t);
  harness.sessionStorage.setItem(lockKey, '1');
  const auth = await harness.mount(useAuth, AuthProvider);
  await waitFor(() => assert.equal(auth.current.user?.id, 'alice'));
  assert.equal(auth.current.isPasswordRecovery, true);

  await storage.setItem('@nextwatch/my-list:alice', 'cache');
  let result: ReturnType<typeof auth.current.signOut>;
  let completed = false;
  await act(() => {
    result = auth.current.signOut();
    void result.then(() => { completed = true; });
  });
  await waitFor(() => {
    assert.equal(first.mock.callCount(), 1);
    assert.equal(second.mock.callCount(), 1);
  });
  assert.equal(completed, false);
  await act(async () => {
    gate.resolve();
    assert.deepEqual(await result, { remoteRevocationPending: false });
  });
  assert.equal(auth.current.user, null);
  assert.equal(auth.current.isPasswordRecovery, false);
  assert.equal(harness.sessionStorage.getItem(lockKey), null);
  assert.equal(await storage.getItem('@nextwatch/my-list:alice'), null);

  await auth.remount();
  await waitFor(() => assert.equal(auth.current.user?.id, 'alice'));
  assert.equal(auth.current.isPasswordRecovery, false);
  await act(() => emit('PASSWORD_RECOVERY', session('alice')));
  assert.equal(auth.current.isPasswordRecovery, true);
  assert.equal(harness.sessionStorage.getItem(lockKey), '1');
  await act(() => emit('SIGNED_OUT', null));
  await waitFor(() => {
    assert.equal(auth.current.user, null);
    assert.equal(auth.current.isPasswordRecovery, false);
    assert.equal(harness.sessionStorage.getItem(lockKey), null);
    assert.equal(first.mock.callCount(), 2);
    assert.equal(second.mock.callCount(), 2);
  });
});
