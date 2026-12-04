import { fetch } from 'expo/fetch';

import {
  getSupabaseAccessToken,
  getSupabaseAnonKey,
  getSupabaseUrl,
  hasSupabaseConfig,
} from '@/services/supabase';
import { withRequestTimeout } from '@/utils/http';

import { REQUEST_TIMEOUT_MS } from './constants';
import { CatalogBackendNotConfiguredError, CatalogRequestError } from './types';

let devCatalogFetchCount = 0;
let devLastCatalogFetchStartedAt: number | null = null;

export function getDevCatalogMetrics() {
  return {
    fetchCount: devCatalogFetchCount,
    lastFetchStartedAt: devLastCatalogFetchStartedAt,
  };
}

export function recordCatalogFetchStart(startedAt: number): number {
  devCatalogFetchCount += 1;
  devLastCatalogFetchStartedAt = startedAt;
  return devCatalogFetchCount;
}

export function hasCatalogBackend(): boolean {
  return hasSupabaseConfig();
}

export function createAbortError(): Error {
  const err = new Error('Aborted');
  err.name = 'AbortError';
  return err;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

export function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      reject(createAbortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      signal.removeEventListener('abort', onAbort);
      reject(createAbortError());
    };
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

type CatalogRequestOptions = {
  retries?: number;
  signal?: AbortSignal;
  _refreshedAuth?: boolean;
  _accessToken?: string;
};

export function request<T>(
  endpoint: string,
  params: Record<string, string>,
  options?: CatalogRequestOptions,
): Promise<T>;
export async function request(
  endpoint: string,
  params: Record<string, string>,
  options: CatalogRequestOptions = {},
): Promise<unknown> {
  const { retries = 3, signal, _refreshedAuth = false, _accessToken } = options;
  if (signal?.aborted) {
    throw createAbortError();
  }

  const baseUrl = getSupabaseUrl();
  const anonKey = getSupabaseAnonKey();
  if (!baseUrl || !anonKey) {
    throw new CatalogBackendNotConfiguredError(
      'Configure a URL e a chave pública do Supabase para habilitar o catálogo dinâmico.',
    );
  }

  const loadAccessToken = (forceRefresh?: true) => withRequestTimeout(
    () => getSupabaseAccessToken(forceRefresh ? { forceRefresh } : undefined),
    signal,
    REQUEST_TIMEOUT_MS,
  );
  const accessToken = _accessToken ?? (await loadAccessToken());
  if (signal?.aborted) {
    throw createAbortError();
  }
  if (!accessToken) {
    throw new CatalogRequestError(401, false);
  }

  const executeFetch = async (bearerToken: string) =>
    withRequestTimeout<{ data: unknown } | { response: Response; fromUpstream: boolean }>(
      async (requestSignal) => {
        const response = await fetch(`${baseUrl}/functions/v1/tmdb-proxy`, {
          method: 'POST',
          redirect: 'error',
          credentials: 'omit',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            apikey: anonKey,
            Authorization: `Bearer ${bearerToken}`,
          },
          body: JSON.stringify({ endpoint, params }),
          signal: requestSignal,
        });
        if (response.ok) {
          const data: unknown = await response.json();
          return { data };
        }

        const { status } = response;
        const fromUpstream = response.headers.get('X-Cache') === 'BYPASS';
        if (!fromUpstream && (status === 500 || status === 503)) {
          const payload: unknown = await response.json().catch((error: unknown) => {
            if (error instanceof SyntaxError) return null;
            throw error;
          });
          if (payload && typeof payload === 'object' && 'error' in payload) {
            if (status === 503 && payload.error === 'Catalog upstream token not configured') {
              throw new CatalogBackendNotConfiguredError();
            }
            if (status === 500 && payload.error === 'Server auth configuration missing') {
              throw new CatalogBackendNotConfiguredError(
                'A configuração de autenticação da função tmdb-proxy está incompleta.',
              );
            }
          }
        }
        return { response, fromUpstream };
      },
      signal,
      REQUEST_TIMEOUT_MS,
    );

  const retryRequest = async (delayMs: number) => {
    await sleepWithSignal(delayMs, signal);
    return request(endpoint, params, { retries: retries - 1, signal, _refreshedAuth });
  };
  const retryDelayMs = () => 500 * (4 - Math.min(retries, 3)) + Math.random() * 250;

  const canRetry = Number.isFinite(retries) && retries > 0;
  let result: Awaited<ReturnType<typeof executeFetch>>;
  try {
    result = await executeFetch(accessToken);
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) {
      throw createAbortError();
    }
    if (canRetry && !(error instanceof SyntaxError || error instanceof CatalogBackendNotConfiguredError)) {
      return retryRequest(retryDelayMs());
    }
    throw error;
  }

  if (signal?.aborted) {
    throw createAbortError();
  }

  if ('data' in result) return result.data;
  const { response, fromUpstream } = result;

  if (response.status === 401 && !fromUpstream && !_refreshedAuth) {
    const refreshedToken = await loadAccessToken(true);
    if (signal?.aborted) {
      throw createAbortError();
    }
    if (refreshedToken && refreshedToken !== accessToken) {
      return request(endpoint, params, {
        retries,
        signal,
        _refreshedAuth: true,
        _accessToken: refreshedToken,
      });
    }
  }

  if ((response.status === 429 || response.status >= 500) && canRetry) {
    const retryAfter = response.headers.get('Retry-After')?.trim();
    const serverDelayMs = retryAfter
      ? /^\d+$/.test(retryAfter)
        ? Number(retryAfter) * 1000
        : Date.parse(retryAfter) - Date.now()
      : Number.NaN;
    const delayMs = Number.isNaN(serverDelayMs) ? retryDelayMs() : Math.max(0, serverDelayMs);
    if (delayMs <= REQUEST_TIMEOUT_MS) return retryRequest(delayMs);
  }

  throw new CatalogRequestError(response.status, fromUpstream);
}
