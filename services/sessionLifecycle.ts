type SessionHandler<Args extends unknown[]> = (...args: Args) => unknown;

const signOutHandlers = new Map<string, SessionHandler<[]>>();
const userChangeHandlers = new Map<string, SessionHandler<[string]>>();

export function registerSessionSignOutHandler(id: string, handler: SessionHandler<[]>): void {
  signOutHandlers.set(id, handler);
}

export function registerSessionUserChangeHandler(
  id: string,
  handler: SessionHandler<[string]>,
): void {
  userChangeHandlers.set(id, handler);
}

async function runHandlers<Args extends unknown[]>(
  handlers: ReadonlyMap<string, SessionHandler<Args>>,
  ...args: Args
): Promise<void> {
  const entries = [...handlers];
  const results = await Promise.allSettled(entries.map(async ([, handler]) => handler(...args)));
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      console.warn(`Falha no handler de sessão "${entries[index]![0]}".`);
    }
  });
}

export function runSessionSignOutHandlers(): Promise<void> {
  return runHandlers(signOutHandlers);
}

export function runSessionUserChangeHandlers(userId: string): Promise<void> {
  return runHandlers(userChangeHandlers, userId);
}
