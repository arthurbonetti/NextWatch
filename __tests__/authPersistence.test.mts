import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test, { after } from 'node:test';
import { createClient } from '@supabase/supabase-js';

const root = new URL('../', import.meta.url);
const nativeStore = `export const entries = new Map();
  export const getItemAsync = async key => entries.get(key) ?? null;
  export const setItemAsync = async (key, value) => entries.set(key, value);
  export const deleteItemAsync = async key => entries.delete(key);`;
const modules: Record<string, string> = {
  'expo-secure-store': nativeStore,
  'expo-crypto': 'export const digest = undefined, getRandomValues = undefined;',
  'react-native': "export const Platform = { OS: 'android' }, AppState = { addEventListener() {} };",
  '@react-native-async-storage/async-storage': 'export default { getAllKeys: async () => [] };',
};
registerHooks({
  resolve(specifier, context, next) {
    if (specifier in modules) return next('data:text/javascript,' + encodeURIComponent(modules[specifier]), context);
    if (specifier.startsWith('@/')) return next(new URL(specifier.slice(2) + '.ts', root).href, context);
    return next(specifier, context);
  },
});
const url = 'https://test.supabase.test';
process.env.EXPO_PUBLIC_SUPABASE_URL = url;
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'test-public-key';
const { SupabaseSecureStorage: storage, SecureStore } = await import('../services/secureStore.ts');
const { supabase, migrateLegacySupabaseSession } = await import('../services/supabase.ts');
const { clearAuthSession, restoreAuthSession } = await import('../services/authService.ts');
const sdk = supabase!.auth;
const key = 'sb-test-auth-token';
const session = {
  user: { id: 'user', email: 'test@example.test' }, access_token: 'access', refresh_token: 'refresh',
  token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
};
after(() => sdk.dispose());

test('gravações interrompidas preservam a geração anterior e a fila retoma após falha', async (t) => {
  const record = 'chunk-test';
  await SecureStore.setItemAsync(record + '.__chunk.0', 'legado');
  await SecureStore.setItemAsync(record + '.__chunks', '1');
  const write = SecureStore.setItemAsync;
  for (const failAt of [record + '.a.__chunk.1', record + '.__active']) {
    const failure = t.mock.method(SecureStore, 'setItemAsync', async (k: string, value: string) => {
      if (k === failAt) throw new Error('interrupção');
      return write(k, value);
    });
    await assert.rejects(storage.setItem(record, 'z'.repeat(4000)), /interrupção/);
    assert.equal(await storage.getItem(record), 'legado');
    failure.mock.restore();
  }
  await storage.setItem(record, 'nova sessão');
  assert.equal(await SecureStore.getItemAsync(record + '.__chunk.0'), null);
  const corrupt = t.mock.method(SecureStore, 'setItemAsync', (k: string, value: string) =>
    write(k, k.endsWith('.b.__chunk.0') ? 'incompleto' : value));
  await assert.rejects(storage.setItem(record, 'atualização'), /persistir/);
  assert.equal(await storage.getItem(record), 'nova sessão');
  corrupt.mock.restore();
  await storage.removeItem(record);
  assert.equal(await storage.getItem(record), null);
  assert.equal(await SecureStore.getItemAsync(record + '.b.__chunk.0'), null);
});

test('migração mantém o par legado offline e só o apaga após reler os tokens persistidos', async (t) => {
  await SecureStore.setItemAsync('accessToken', 'old-access');
  await SecureStore.setItemAsync('refreshToken', 'old-refresh');
  const offline = t.mock.method(sdk, 'setSession', async () => ({ data: { session: null }, error: new Error('offline') }));
  assert.equal(await migrateLegacySupabaseSession(), null);
  offline.mock.restore();
  const exchanged = t.mock.method(sdk, 'setSession', async () => ({ data: { session }, error: null }));
  await assert.rejects(migrateLegacySupabaseSession(), /persistir/);
  assert.equal(await SecureStore.getItemAsync('accessToken'), 'old-access');
  assert.equal(await SecureStore.getItemAsync('refreshToken'), 'old-refresh');
  await storage.setItem(key, JSON.stringify(session));
  assert.deepEqual(await migrateLegacySupabaseSession(), session);
  assert.equal(await SecureStore.getItemAsync('refreshToken'), null);
  exchanged.mock.restore();
});

test('logout global offline executa a saída local do SDK antes da reabertura', async (t) => {
  for (const throws of [false, true]) {
    await storage.setItem(key, JSON.stringify(session));
    await SecureStore.setItemAsync('accessToken', 'legacy');
    await SecureStore.setItemAsync('refreshToken', 'legacy');
    const scopes: unknown[] = [];
    const offline = t.mock.method(sdk.admin, 'signOut', async (_jwt: string, scope: string) => {
      scopes.push(scope);
      if (throws) throw new TypeError('offline');
      return { error: new Error('offline') };
    });
    assert.deepEqual(await clearAuthSession(), { remoteRevocationPending: true });
    assert.deepEqual(scopes, ['global', 'local']);
    assert.equal(await storage.getItem(key), null);
    assert.equal(await restoreAuthSession(), null);
    const reopened = createClient(url, 'test-public-key', { auth: { storage, autoRefreshToken: false } });
    assert.equal((await reopened.auth.getSession()).data.session, null);
    await reopened.auth.dispose();
    offline.mock.restore();
  }
});

test('falha persistente ao excluir uma sessão impede confirmar o logout', async (t) => {
  await storage.setItem(key, JSON.stringify(session));
  t.mock.method(sdk.admin, 'signOut', async () => ({ error: null }));
  const remove = SecureStore.deleteItemAsync;
  t.mock.method(SecureStore, 'deleteItemAsync', async (k: string) => {
    if (k.includes('.__chunk.0')) throw new Error('Keychain indisponível');
    return remove(k);
  });
  await assert.rejects(clearAuthSession(), /Keychain/);
});

test('logout aguarda uma migração em andamento e elimina também a nova sessão', async (t) => {
  await SecureStore.setItemAsync('accessToken', 'old');
  await SecureStore.setItemAsync('refreshToken', 'refresh');
  const started = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  t.mock.method(sdk, 'setSession', async () => {
    started.resolve();
    await resume.promise;
    await storage.setItem(key, JSON.stringify(session));
    return { data: { session }, error: null };
  });
  t.mock.method(sdk.admin, 'signOut', async () => ({ error: null }));
  const migrating = migrateLegacySupabaseSession();
  await started.promise;
  const logout = clearAuthSession();
  resume.resolve();
  await migrating;
  assert.deepEqual(await logout, { remoteRevocationPending: false });
  assert.equal(await restoreAuthSession(), null);
});
