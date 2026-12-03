import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import test, { after, afterEach } from 'node:test';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

const root = new URL('../', import.meta.url);
const storage = () => {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
};
const localStorage = storage();
const sessionStorage = storage();
Object.assign(globalThis, { window: { localStorage, sessionStorage, location: new URL('https://app.test/reset-password') } });
process.env.EXPO_PUBLIC_RECOVERY_URL = 'https://app.test/reset-password';
process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://auth.test';
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'test-public-key';

const stubs: Record<string, string> = {
  'expo-crypto': 'export const digest = undefined, getRandomValues = undefined;',
  'react-native': "export const Platform = { OS: 'web' }, AppState = {};",
  'expo-linking': 'export const useURL = () => null;',
  'expo-router': 'export const useLocalSearchParams = () => ({});',
  '@react-native-async-storage/async-storage': 'export default {};',
  '@/services/secureStore': 'export const SecureStore = {}, SupabaseSecureStorage = window.sessionStorage;',
  '@/contexts/AuthContext': `export const useAuth = () => ({
    authReady: true, user: { id: 'ordinary' },
    isPasswordRecovery: window.sessionStorage.getItem('nextwatch_password_recovery_lock') === '1'
  });`,
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier in stubs) {
      return nextResolve('data:text/javascript,' + encodeURIComponent(stubs[specifier]), context);
    }
    if (specifier.startsWith('@/')) {
      return nextResolve(new URL(specifier.slice(2) + '.ts', root).href, context);
    }
    return nextResolve(specifier, context);
  },
});

// Exercita o SDK instalado, incluindo o armazenamento do verificador PKCE, sem acessar o Supabase.
const { supabase } = await import('../services/supabase.ts');
const { requestPasswordReset } = await import('../services/authService.ts');
const { usePasswordRecovery } = await import('../hooks/usePasswordRecovery.ts');
const {
  completePasswordRecovery, getRecoveryHandle, invalidatePasswordRecovery, observeRecoveryPrincipal, validateAndPrepareRecoverySession,
} = await import('../services/recoveryService.ts');
const { AuthClient } = await import('@supabase/supabase-js');
const password = 'SenhaTeste123';
function makeSession(id: string) {
  return {
    user: { id, email: id + '@example.test' }, access_token: 'access-' + id,
    refresh_token: 'refresh-' + id, token_type: 'bearer',
    expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
  };
}
const normal = makeSession('ordinary');
const recovery = makeSession('recovering');
const manual = { email: recovery.user.email, otp: '12345678' };
const verified = () => validateAndPrepareRecoverySession(manual);
const expired = /expirou/;
const mainSession = async () => (await supabase!.auth.getSession()).data.session?.access_token;

afterEach(invalidatePasswordRecovery);
after(async () => { await supabase?.auth.dispose(); });

test('a confirmação PKCE do e-mail autoriza uma troca isolada e de uso único', async (t) => {
  let challenge: string | undefined;
  const writes: string[] = [];
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const endpoint = new URL(url);
    const body = JSON.parse(String(init.body));
    switch (endpoint.pathname) {
      case '/auth/v1/recover':
        assert.equal(endpoint.searchParams.get('redirect_to'), process.env.EXPO_PUBLIC_RECOVERY_URL);
        challenge = body.code_challenge;
        assert.equal(body.code_challenge_method, 's256');
        return Response.json({});
      case '/auth/v1/token':
        if (endpoint.searchParams.get('grant_type') === 'password') return Response.json(normal);
        assert.equal(body.auth_code, 'email-code');
        assert.equal(createHash('sha256').update(body.code_verifier).digest('base64url'), challenge);
        return Response.json(recovery);
      case '/auth/v1/user':
        assert.equal(init.method, 'PUT');
        assert.equal(body.password, password);
        writes.push(new Headers(init.headers).get('authorization')!);
        return Response.json(recovery.user);
      default:
        throw new Error('Requisição inesperada');
    }
  });
  await supabase!.auth.signInWithPassword({ email: normal.user.email, password });
  await requestPasswordReset(recovery.user.email);
  assert.ok(challenge);
  assert.equal(getRecoveryHandle(), null);
  const result = await validateAndPrepareRecoverySession({ code: 'email-code' });
  assert.ok(result.ok);
  assert.equal((await validateAndPrepareRecoverySession({ code: 'email-code' })).ok, false);
  assert.equal(getRecoveryHandle(), result.handle);
  assert.equal(result.handle.userId, recovery.user.id);
  assert.equal(result.handle.expiresAt, recovery.expires_at * 1000);
  await assert.rejects(completePasswordRecovery(password, { ...result.handle }), expired);
  await completePasswordRecovery(password, result.handle);
  await assert.rejects(completePasswordRecovery(password, result.handle), expired);
  assert.deepEqual(writes, ['Bearer ' + recovery.access_token]);
  assert.equal(await mainSession(), normal.access_token);
  assert.equal(fetch.mock.callCount(), 4);
  for (const { entries } of [localStorage, sessionStorage]) {
    assert.ok([...entries.values()].every(value => !value.includes(recovery.refresh_token)));
  }
});

test('recarga com bloqueio de navegação e sessão normal começa sem autorização', async (t) => {
  sessionStorage.setItem('nextwatch_password_recovery_lock', '1');
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(normal));
  await supabase!.auth.signInWithPassword({ email: normal.user.email, password });
  function Form() {
    const { recoveryHandle } = usePasswordRecovery();
    assert.equal(recoveryHandle, null);
    return null;
  }
  renderToString(createElement(Form));
  assert.equal((await validateAndPrepareRecoverySession({})).ok, false);
  await assert.rejects(completePasswordRecovery(password, null!), expired);
  assert.equal(await mainSession(), normal.access_token);
  assert.equal(fetch.mock.callCount(), 1);
});

test('código digitado inválido revoga a prova anterior e tokens de login não comprovam recuperação', async (t) => {
  const responses = [Response.json(recovery), Response.json({ message: 'expired' }, { status: 400 })];
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(new URL(url).pathname, '/auth/v1/verify');
    const { email, token, type } = JSON.parse(String(init.body));
    assert.equal(type, 'recovery');
    assert.equal(email, recovery.user.email);
    assert.match(token, /^\d{8}$/);
    return responses.shift()!;
  });
  const first = await verified();
  assert.ok(first.ok);
  assert.equal((await validateAndPrepareRecoverySession({ ...manual, otp: '00000000' })).ok, false);
  await assert.rejects(completePasswordRecovery(password, first.handle), expired);
  assert.equal((await validateAndPrepareRecoverySession({
    accessToken: normal.access_token, refreshToken: normal.refresh_token, type: 'recovery',
  })).ok, false);
  assert.equal((await validateAndPrepareRecoverySession({ tokenHash: 'old-hash' })).ok, false);
  assert.equal(fetch.mock.callCount(), 2);
});

test('timeout de PKCE impede que uma troca tardia altere a sessão normal ou o próximo link', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const late = Promise.withResolvers<Response>();
  const entered = Promise.withResolvers<void>();
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.includes('grant_type=password')) return Response.json(normal);
    if (new URL(url).pathname.endsWith('/recover')) return Response.json({});
    if (JSON.parse(String(init.body)).auth_code === 'slow') {
      entered.resolve();
      return late.promise;
    }
    return Response.json(recovery);
  });
  await supabase!.auth.signInWithPassword({ email: normal.user.email, password });
  await requestPasswordReset(recovery.user.email);
  const checking = validateAndPrepareRecoverySession({ code: 'slow' });
  await entered.promise;
  assert.equal(getRecoveryHandle(), null);
  t.mock.timers.tick(15_000);
  const result = await checking;
  assert.ok(!result.ok && result.errorMessage.includes('Tempo esgotado'));
  await requestPasswordReset(recovery.user.email);
  late.resolve(Response.json(makeSession('late')));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(getRecoveryHandle(), null);
  assert.equal(await mainSession(), normal.access_token);
  const newer = await validateAndPrepareRecoverySession({ code: 'new-email-code' });
  assert.ok(newer.ok);
});

test('cancelamento e expiração impedem o uso de uma prova já confirmada', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(makeSession('recovering')));
  const screen = new AbortController();
  const cancelled = await validateAndPrepareRecoverySession(manual, screen);
  assert.ok(cancelled.ok);
  screen.abort();
  assert.equal(getRecoveryHandle(), null);
  await assert.rejects(completePasswordRecovery(password, cancelled.handle), expired);
  const timed = await verified();
  assert.ok(timed.ok);
  t.mock.timers.tick(timed.handle.expiresAt - Date.now());
  assert.equal(getRecoveryHandle(), null);
  await assert.rejects(completePasswordRecovery(password, timed.handle), expired);
  assert.equal(fetch.mock.callCount(), 2);
});

test('mudança do usuário ou do token da sessão isolada invalida a autorização', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(recovery));
  for (const session of [
    { ...recovery, user: normal.user }, { ...recovery, access_token: 'outra-sessao' },
  ]) {
    const result = await verified();
    assert.ok(result.ok);
    const getSession = t.mock.method(AuthClient.prototype, 'getSession', async () => ({ data: { session }, error: null }));
    await assert.rejects(completePasswordRecovery(password, result.handle), expired);
    getSession.mock.restore();
    assert.equal(getRecoveryHandle(), null);
  }
  assert.equal(fetch.mock.callCount(), 2);
});

test('uma troca cancelada que termina tarde preserva a nova autorização', async (t) => {
  const late = Promise.withResolvers<Response>();
  const writing = Promise.withResolvers<void>();
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    if (init.method === 'PUT') {
      writing.resolve();
      return late.promise;
    }
    return Response.json(recovery);
  });
  observeRecoveryPrincipal(normal.user.id);
  const result = await verified();
  assert.ok(result.ok);
  observeRecoveryPrincipal(normal.user.id);
  const completion = completePasswordRecovery(password, result.handle);
  await writing.promise;
  observeRecoveryPrincipal('another-account');
  const newer = await verified();
  assert.ok(newer.ok);
  late.resolve(Response.json(recovery.user));
  await assert.rejects(completion, expired);
  assert.equal(getRecoveryHandle(), newer.handle);
});

test('uma sessão devolvida por um código sem finalidade de recuperação é recusada', async (t) => {
  t.mock.method(AuthClient.prototype, 'exchangeCodeForSession', async () => ({
    data: { user: normal.user, session: normal, redirectType: null }, error: null,
  }));
  const result = await validateAndPrepareRecoverySession({ code: 'ordinary-code', type: 'recovery' });
  assert.equal(result.ok, false);
  assert.equal(getRecoveryHandle(), null);
});

test('falha ao atualizar a senha consome a prova e impede novo envio', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) =>
    init.method === 'PUT'
      ? Response.json({ message: 'same_password' }, { status: 422 })
      : Response.json(recovery));
  const result = await verified();
  assert.ok(result.ok);
  await assert.rejects(completePasswordRecovery(password, result.handle), /diferente/);
  assert.equal(getRecoveryHandle(), null);
  await assert.rejects(completePasswordRecovery(password, result.handle), expired);
  assert.equal(fetch.mock.callCount(), 2);
});
