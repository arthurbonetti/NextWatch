export const DEFAULT_REQUEST_TIMEOUT_MS = 15000;

export function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
): Promise<Response> {
  return withRequestTimeout(
    (signal) => fetch(url, { ...init, signal }),
    init.signal,
    timeoutMs,
  );
}

export async function withRequestTimeout<T>(
  task: (signal: AbortSignal) => Promise<T>,
  externalSignal?: AbortSignal | null,
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
): Promise<T> {
  if (externalSignal?.aborted) {
    const error = new Error('Request aborted');
    error.name = 'AbortError';
    throw error;
  }

  const controller = new AbortController();
  let rejectRequest: (error: Error) => void;
  const interruption = new Promise<never>((_resolve, reject) => {
    rejectRequest = reject;
  });
  const interrupt = (name: 'AbortError' | 'TimeoutError', message: string) => {
    rejectRequest(Object.assign(new Error(message), { name }));
    controller.abort();
  };
  const onExternalAbort = () => interrupt('AbortError', 'Request aborted');
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
  const timer = setTimeout(() => interrupt('TimeoutError', 'Request timed out'), timeoutMs);

  try {
    const run = async () => task(controller.signal);
    return await Promise.race([interruption, run()]);
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
