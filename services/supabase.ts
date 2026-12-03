import { AuthClient, createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { digest, getRandomValues } from 'expo-crypto';
import { AppState, Platform } from 'react-native';

import { SecureStore, SupabaseSecureStorage } from '@/services/secureStore';

const LEGACY_ACCESS_TOKEN_KEY = 'accessToken';
const LEGACY_REFRESH_TOKEN_KEY = 'refreshToken';

const RAW_SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() || '';
const SUPABASE_ANON_KEY =
  (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY)?.trim() || '';

export type SupabaseOutcome = 'ok' | 'drop' | 'retry';

export type SupabaseErrorLike = {
  code?: string | null;
  status?: number | null;
  message?: string | null;
};

/**
 * Valida se a URL do Supabase usa protocolo seguro (HTTPS em produção ou localhost apenas em __DEV__),
 * prevenindo requisições sem criptografia em produção (OWASP M5 / A04).
 */
export function getSupabaseUrl(): string | null {
  if (!RAW_SUPABASE_URL) return null;
  try {
    const parsed = new URL(RAW_SUPABASE_URL);
    const isSecure = parsed.protocol === 'https:';
    const isDevRuntime = typeof __DEV__ !== 'undefined' && __DEV__;
    const isLocalDev =
      isDevRuntime &&
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isSecure && !isLocalDev) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getSupabaseAnonKey(): string {
  return SUPABASE_ANON_KEY;
}

export function hasSupabaseConfig(): boolean {
  return Boolean(getSupabaseUrl() && SUPABASE_ANON_KEY);
}

const resolvedUrl = getSupabaseUrl();

// Hermes precisa das primitivas nativas para o SDK gerar um desafio S256.
if (Platform.OS !== 'web') {
  if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: {} });
  if (!globalThis.crypto.getRandomValues) Object.assign(globalThis.crypto, { getRandomValues });
  if (!globalThis.crypto.subtle) Object.assign(globalThis.crypto, { subtle: { digest } });
}

const sessionStorageKey = resolvedUrl ? `sb-${new URL(resolvedUrl).hostname.split('.')[0]}-auth-token` : '';

export const supabase: SupabaseClient | null =
  resolvedUrl && SUPABASE_ANON_KEY
    ? createClient(resolvedUrl, SUPABASE_ANON_KEY, {
        auth: {
          storage: SupabaseSecureStorage,
          storageKey: sessionStorageKey,
          flowType: 'pkce',
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: false,
        },
      })
    : null;

export function getSupabaseClient(): SupabaseClient | null {
  return supabase;
}

export function getConfiguredSupabaseClient(): SupabaseClient | null {
  if (!hasSupabaseConfig()) return null;
  return getSupabaseClient();
}

const ACCESS_TOKEN_REFRESH_BUFFER_MS = 30_000;

export async function getSupabaseAccessToken(options?: {
  forceRefresh?: boolean;
}): Promise<string | null> {
  const client = getConfiguredSupabaseClient();
  if (!client) return null;

  try {
    if (options?.forceRefresh) {
      const { data, error } = await client.auth.refreshSession();
      if (error || !data.session?.access_token) return null;
      return data.session.access_token;
    }

    const { data, error } = await client.auth.getSession();
    if (error || !data.session?.access_token) return null;

    const expiresAtMs =
      typeof data.session.expires_at === 'number' && Number.isFinite(data.session.expires_at)
        ? data.session.expires_at * 1000
        : null;

    if (expiresAtMs !== null && expiresAtMs <= Date.now() + ACCESS_TOKEN_REFRESH_BUFFER_MS) {
      const refreshed = await client.auth.refreshSession();
      if (refreshed.error || !refreshed.data.session?.access_token) return null;
      return refreshed.data.session.access_token;
    }

    return data.session.access_token;
  } catch {
    return null;
  }
}

export async function withSupabaseClient<T>(
  fallback: T,
  fn: (client: SupabaseClient) => Promise<T>,
): Promise<T> {
  const client = getConfiguredSupabaseClient();
  if (!client) return fallback;
  try {
    return await fn(client);
  } catch {
    return fallback;
  }
}

const RECOVERY_VERIFIER_KEY = 'nextwatch-password-recovery-code-verifier';

export function createRecoveryAuthClient(signal?: AbortSignal) {
  if (!resolvedUrl || !SUPABASE_ANON_KEY) return null;
  const memory = new Map<string, string>();
  // O verificador PKCE precisa sobreviver à abertura do e-mail em outra aba ou ao reinício nativo.
  // A sessão retornada pelo Supabase pertence apenas a esta instância.
  const verifierStorage = () => Platform.OS === 'web' ? window.localStorage : SupabaseSecureStorage;
  return new AuthClient({
    url: `${resolvedUrl}/auth/v1`,
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
    // Uma chave vazia desativa a transmissão da sessão por BroadcastChannel no SDK.
    storageKey: '',
    flowType: 'pkce',
    persistSession: true,
    autoRefreshToken: false,
    detectSessionInUrl: false,
    skipAutoInitialize: true,
    fetch: signal ? (input, init) => fetch(input, { ...init, signal }) : undefined,
    storage: {
      getItem(key) {
        if (key === '-code-verifier') return verifierStorage().getItem(RECOVERY_VERIFIER_KEY);
        return memory.get(key) ?? null;
      },
      setItem(key, value) {
        if (key === '-code-verifier') return verifierStorage().setItem(RECOVERY_VERIFIER_KEY, value);
        memory.set(key, value);
      },
      removeItem(key) {
        if (signal?.aborted) return;
        if (key === '-code-verifier') return verifierStorage().removeItem(RECOVERY_VERIFIER_KEY);
        memory.delete(key);
      },
    },
  });
}

if (Platform.OS !== 'web' && supabase) {
  const client = supabase;
  AppState.addEventListener('change', (nextState) => {
    if (nextState === 'active') {
      void client.auth.startAutoRefresh();
    } else {
      void client.auth.stopAutoRefresh();
    }
  });
}

export function classifySupabaseError(error: SupabaseErrorLike | null | undefined): SupabaseOutcome {
  if (!error) return 'ok';

  const status = typeof error.status === 'number' ? error.status : null;
  if (
    status !== null &&
    status >= 400 &&
    status < 500 &&
    status !== 401 &&
    status !== 403 &&
    status !== 408 &&
    status !== 429
  ) {
    return 'drop';
  }

  const code = typeof error.code === 'string' ? error.code : '';
  if (
    code.startsWith('22') ||
    code.startsWith('23') ||
    code.startsWith('PGRST1') ||
    code.startsWith('PGRST2')
  ) {
    return 'drop';
  }

  return 'retry';
}

// Uma troca de tokens iniciada antes do logout deve terminar antes da limpeza.
let legacyOperation: Promise<void> = Promise.resolve();

function withLegacyCredentials<T>(operation: () => Promise<T>): Promise<T> {
  const result = legacyOperation.then(operation);
  legacyOperation = result.then(() => {}, () => {});
  return result;
}

async function deleteLegacyAuthTokens(): Promise<void> {
  for (const key of [LEGACY_ACCESS_TOKEN_KEY, LEGACY_REFRESH_TOKEN_KEY]) {
    await SecureStore.deleteItemAsync(key);
    if (await SecureStore.getItemAsync(key) !== null) throw new Error('Falha ao apagar credenciais locais.');
  }
}

export function purgeLegacyAuthTokens(): Promise<void> {
  return withLegacyCredentials(deleteLegacyAuthTokens);
}

export async function confirmLocalSignOut(): Promise<void> {
  if (!sessionStorageKey) return;
  await SupabaseSecureStorage.removeItem(sessionStorageKey);
  if (await SupabaseSecureStorage.getItem(sessionStorageKey) !== null) {
    throw new Error('Falha ao apagar a sessão local.');
  }
}

async function migrateLegacySession(): Promise<Session | null> {
  if (!supabase) return null;
  const legacyAccessToken = await SecureStore.getItemAsync(LEGACY_ACCESS_TOKEN_KEY);
  const legacyRefreshToken = await SecureStore.getItemAsync(LEGACY_REFRESH_TOKEN_KEY);
  if (!legacyAccessToken || !legacyRefreshToken) return null;

  const { data, error } = await supabase.auth.setSession({
    access_token: legacyAccessToken,
    refresh_token: legacyRefreshToken,
  });
  if (error || !data.session?.user) return null;
  const persisted = JSON.parse(await SupabaseSecureStorage.getItem(sessionStorageKey) ?? 'null');
  if (persisted?.access_token !== data.session.access_token ||
      persisted?.refresh_token !== data.session.refresh_token) {
    throw new Error('Falha ao persistir a sessão migrada.');
  }
  await deleteLegacyAuthTokens();
  return data.session;
}

export function migrateLegacySupabaseSession(): Promise<Session | null> {
  return withLegacyCredentials(migrateLegacySession);
}
