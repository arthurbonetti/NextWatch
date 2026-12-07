import assert from 'node:assert/strict';
import test from 'node:test';

import { act, hookHarness, registerHookMocks } from './helpers/hookHarness.mts';

type TabPressEvent = { defaultPrevented?: boolean };
type TabPressListener = (event: TabPressEvent) => void;

const listeners = new Set<TabPressListener>();
let focused = true;
let addListenerCalls = 0;

const navigationMock = {
  isFocused: () => focused,
  addListener: (eventName: string, listener: TabPressListener) => {
    assert.equal(eventName, 'tabPress');
    addListenerCalls += 1;
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

function emitTabPress(defaultPrevented = false) {
  for (const listener of [...listeners]) {
    listener({ defaultPrevented });
  }
}

registerHookMocks({
  'expo-router': {
    useNavigation: () => navigationMock,
  },
});

const { useTabRepress } = await import('../hooks/useTabRepress.ts');

test('useTabRepress executa apenas quando a aba já está focada e não foi prevenida', async (t) => {
  listeners.clear();
  focused = true;
  addListenerCalls = 0;

  const harness = hookHarness(t);
  const calls: string[] = [];
  let label = 'first';

  const mounted = await harness.mount(() => {
    const currentLabel = label;
    useTabRepress(() => {
      calls.push(currentLabel);
    });
    return null;
  });

  assert.equal(addListenerCalls, 1);
  assert.equal(listeners.size, 1);

  // Tapping another tab while unfocused must NOT trigger repress
  focused = false;
  await act(() => {
    emitTabPress(false);
  });
  assert.deepEqual(calls, []);

  // Tapping the tab while already focused MUST trigger repress
  focused = true;
  await act(() => {
    emitTabPress(false);
  });
  assert.deepEqual(calls, ['first']);

  // Prevented tabPress event must NOT trigger repress
  await act(() => {
    emitTabPress(true);
  });
  assert.deepEqual(calls, ['first']);

  // Updating the callback uses the latest closure without re-subscribing
  label = 'second';
  await mounted.render();
  assert.equal(addListenerCalls, 1);

  await act(() => {
    emitTabPress(false);
  });
  assert.deepEqual(calls, ['first', 'second']);

  // Unmounting removes the listener
  await mounted.remount();
  assert.equal(listeners.size, 1);
});
