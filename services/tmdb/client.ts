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
  if (signal.aborted) {
    return Promise.reject(createAbortError());
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(createAbortError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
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

export async function request<T>(
  endpoint: string,
  params: Record<string, string>,
  options: {
    retries?: number;
    signal?: AbortSignal;
    _refreshedAuth?: boolean;
    _accessToken?: string;
  } = {},
): Promise<T> {
  const { retries = 3, signal, _refreshedAuth = false, _accessToken } = options;
  if (signal?.aborted) {
    throw createAbortError();
  }

  const baseUrl = getSupabaseUrl();
  const anonKey = getSupabaseAnonKey();
  if (!baseUrl || !anonKey) {
    throw new CatalogBackendNotConfiguredError();
  }

  const accessToken = _accessToken ?? (await getSupabaseAccessToken());
  if (signal?.aborted) {
    throw createAbortError();
  }
  if (!accessToken) {
    throw new CatalogRequestError(401, false);
  }

  const executeFetch = async (bearerToken: string) =>
    withRequestTimeout(
      async (requestSignal) => {
        const response = await fetch(`${baseUrl}/functions/v1/tmdb-proxy`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            apikey: anonKey,
            Authorization: `Bearer ${bearerToken}`,
          },
          body: JSON.stringify({ endpoint, params }),
          signal: requestSignal,
        });
        if (response.ok) return { data: (await response.json()) as T };
        return { response };
      },
      signal,
      REQUEST_TIMEOUT_MS,
    );

  const retryRequest = async (delayMs: number) => {
    await sleepWithSignal(delayMs, signal);
    return request<T>(endpoint, params, { retries: retries - 1, signal, _refreshedAuth });
  };
  const retryDelayMs = () => 500 * (4 - Math.min(retries, 3)) + Math.random() * 250;

  let result: { data: T } | { response: Response };
  try {
    result = await executeFetch(accessToken);
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) {
      throw createAbortError();
    }
    if (retries > 0 && !(error instanceof SyntaxError)) {
      return retryRequest(retryDelayMs());
    }
    throw error;
  }

  if (signal?.aborted) {
    throw createAbortError();
  }

  if ('data' in result) return result.data;
  const { response } = result;

  if (response.status === 401 && !_refreshedAuth) {
    const refreshedToken = await getSupabaseAccessToken({ forceRefresh: true });
    if (signal?.aborted) {
      throw createAbortError();
    }
    if (refreshedToken) {
      return request<T>(endpoint, params, {
        retries,
        signal,
        _refreshedAuth: true,
        _accessToken: refreshedToken,
      });
    }
  }

  if ((response.status === 429 || response.status >= 500) && retries > 0) {
    const retryAfter = response.headers.get('Retry-After')?.trim();
    const serverDelayMs = retryAfter
      ? /^\d+$/.test(retryAfter)
        ? Number(retryAfter) * 1000
        : Date.parse(retryAfter) - Date.now()
      : Number.NaN;
    const delayMs = Number.isNaN(serverDelayMs) ? retryDelayMs() : Math.max(0, serverDelayMs);
    if (delayMs <= REQUEST_TIMEOUT_MS) return retryRequest(delayMs);
  }

  throw new CatalogRequestError(response.status, response.headers.get('X-Cache') === 'BYPASS');
}
