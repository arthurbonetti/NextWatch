import assert from 'node:assert/strict';
import test from 'node:test';

test('sign-out waits for cleanup and isolates sync and async failures', async (t) => {
  const { registerSessionSignOutHandler, runSessionSignOutHandlers } = await import(
    new URL('../services/sessionLifecycle.ts?sign-out', import.meta.url).href
  ) as typeof import('../services/sessionLifecycle.ts');
  const warn = t.mock.method(console, 'warn', () => {});
  const done = Promise.withResolvers<void>();
  const cleanup = t.mock.fn(async () => done.promise);
  registerSessionSignOutHandler('sync-failure', () => { throw new Error('sync failure'); });
  registerSessionSignOutHandler('async-failure', async () => { throw new Error('async failure'); });
  registerSessionSignOutHandler('cleanup', cleanup);

  let finished = false;
  const run = runSessionSignOutHandlers().then(() => { finished = true; });
  await Promise.resolve();
  assert.equal(cleanup.mock.callCount(), 1);
  assert.equal(finished, false);
  done.resolve();
  await run;
  assert.match(warn.mock.calls[0].arguments[0], /sync-failure/);
  assert.match(warn.mock.calls[1].arguments[0], /async-failure/);
});

test('registrations replace duplicate IDs and user-change handlers receive the new ID', async (t) => {
  const {
    registerSessionSignOutHandler,
    registerSessionUserChangeHandler,
    runSessionSignOutHandlers,
    runSessionUserChangeHandlers,
  } = await import(
    new URL('../services/sessionLifecycle.ts?user-change', import.meta.url).href
  ) as typeof import('../services/sessionLifecycle.ts');
  const first = t.mock.fn();
  const signOut = t.mock.fn();
  const userChange = t.mock.fn();
  const warn = t.mock.method(console, 'warn', () => {});
  registerSessionSignOutHandler('sync-failure', first);
  registerSessionSignOutHandler('sync-failure', signOut);
  registerSessionUserChangeHandler('sync-failure', first);
  registerSessionUserChangeHandler('sync-failure', userChange);
  registerSessionUserChangeHandler('user-change-failure', async () => { throw new Error('failure'); });

  await runSessionUserChangeHandlers('user-b');
  assert.equal(first.mock.callCount(), 0);
  assert.equal(signOut.mock.callCount(), 0);
  assert.equal(userChange.mock.callCount(), 1);
  assert.deepEqual(userChange.mock.calls[0].arguments, ['user-b']);
  assert.match(warn.mock.calls[0].arguments[0], /user-change-failure/);

  await runSessionSignOutHandlers();
  assert.equal(first.mock.callCount(), 0);
  assert.equal(userChange.mock.callCount(), 1);
  assert.equal(signOut.mock.callCount(), 1);
});
