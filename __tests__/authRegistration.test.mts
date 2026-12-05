import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const supabaseStub = `data:text/javascript,${encodeURIComponent(`
  export const supabase = { auth: {} };
  export const confirmLocalSignOut = async () => {};
  export const createRecoveryAuthClient = () => null;
  export const migrateLegacySupabaseSession = async () => null;
  export const purgeLegacyAuthTokens = async () => {};
`)}`;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/services/supabase') return nextResolve(supabaseStub, context);
    if (specifier === '@/services/recoveryService') {
      return nextResolve('data:text/javascript,export const getPasswordResetRedirectUrl = () => undefined; export const withRecoveryTimeout = (promise) => promise', context);
    }
    if (specifier === '@react-native-async-storage/async-storage') {
      return nextResolve('data:text/javascript,export default {}', context);
    }
    if (specifier.startsWith('@/')) {
      return nextResolve(new URL(`${specifier.slice(2)}.ts`, root).href, context);
    }
    return nextResolve(specifier, context);
  },
});

const { supabase } = await import(supabaseStub);
const { registerAccount, resendSignupConfirmation } = await import('../services/authService.ts');

test('registration handles confirmation and existing addresses without an automatic login', async (t) => {
  const user = { id: 'new-user', email: 'teste@example.com', user_metadata: { name: 'Teste' } };
  const payload = { email: ' Teste@Example.com ', name: ' Teste ', birthDate: '2000-02-29', password: 'NextWatch123' };
  const signInWithPassword = t.mock.fn();
  const responses = [
    { data: { user, session: null }, error: null },
    { data: { user: { ...user, id: 'hidden-user', identities: [] }, session: null }, error: null },
    { data: { user: null, session: null }, error: { code: 'user_already_exists' } },
    { data: { user, session: { user, access_token: 'test-session' } }, error: null },
  ];
  const signUp = t.mock.fn(async (_credentials: unknown) => responses.shift());
  Object.assign(supabase.auth, { signInWithPassword, signUp });

  await assert.rejects(registerAccount({ ...payload, birthDate: '2001-02-29' }), /data de nascimento válida/);
  assert.equal(signUp.mock.callCount(), 0);

  assert.deepEqual(await registerAccount(payload), { status: 'confirmation-pending', userId: user.id });
  assert.deepEqual(await registerAccount(payload), { status: 'confirmation-pending' });
  assert.deepEqual(await registerAccount(payload), { status: 'confirmation-pending' });
  const result = await registerAccount(payload);
  assert.equal(result.status, 'authenticated');
  if (result.status === 'authenticated') assert.equal(result.session.accessToken, 'test-session');
  assert.equal(signInWithPassword.mock.callCount(), 0);
  assert.deepEqual(signUp.mock.calls[0].arguments[0], {
    email: user.email, password: payload.password, options: { data: { name: 'Teste', birth_date: payload.birthDate } },
  });
});

test('resend uses the signup type and honors the server rate limit', async (t) => {
  t.mock.method(Date, 'now', () => new Date().getTime() + 120_000);
  const responses = [
    { error: { status: 400, code: 'user_not_found' } },
    { error: { status: 429 } },
  ];
  const resend = t.mock.fn(async (_credentials: unknown) => responses.shift());
  Object.assign(supabase.auth, { resend });

  await resendSignupConfirmation(' Teste@Example.com ');
  assert.deepEqual(resend.mock.calls[0].arguments[0], { type: 'signup', email: 'teste@example.com' });
  await assert.rejects(resendSignupConfirmation('teste@example.com'), /Muitas solicitações/);
});

test('a senha nova respeita o mínimo em caracteres e o máximo de 72 bytes do Auth', async () => {
  const { getPasswordValidationError, isStrongPassword } = await import('../types/auth.ts');
  assert.equal(isStrongPassword('a1' + '🚀'.repeat(3)), false);
  assert.equal(isStrongPassword('a1' + 'á'.repeat(35)), true);
  assert.equal(isStrongPassword('a1' + 'á'.repeat(36)), false);
  assert.equal(isStrongPassword('abcdefgh'), false);
  assert.equal(isStrongPassword('12345678'), false);

  // Mensagem padrão compreensível sem detalhe técnico de bytes
  assert.doesNotMatch(getPasswordValidationError('abc123') ?? '', /72 bytes/);
  assert.doesNotMatch(getPasswordValidationError('abcdefgh') ?? '', /72 bytes/);
  assert.doesNotMatch(getPasswordValidationError('12345678') ?? '', /72 bytes/);

  // Detalhe técnico aparece apenas quando excede 72 bytes
  assert.match(getPasswordValidationError('a1' + 'á'.repeat(36)) ?? '', /72 bytes/);
  assert.equal(getPasswordValidationError('NextWatch1'), null);
});
