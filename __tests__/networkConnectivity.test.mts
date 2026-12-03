import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { onlineManager } from '@tanstack/react-query';

import {
  type NetworkStateLike,
  resolveNetworkOnlineStatus,
  subscribeNativeConnectivity,
} from '../utils/networkConnectivity.ts';

test('resolveNetworkOnlineStatus maps native network states accurately', () => {
  assert.equal(resolveNetworkOnlineStatus(null), null);
  assert.equal(resolveNetworkOnlineStatus({}), null);
  assert.equal(resolveNetworkOnlineStatus({ isConnected: false, isInternetReachable: true }), false);
  assert.equal(resolveNetworkOnlineStatus({ isConnected: true, isInternetReachable: false }), false);
  assert.equal(resolveNetworkOnlineStatus({ isConnected: true, isInternetReachable: null }), true);
  assert.equal(resolveNetworkOnlineStatus({ isConnected: true, isInternetReachable: true }), true);
});

test('subscribeNativeConnectivity updates onlineManager on live offline/online changes and cleans up listeners', async () => {
  const previousOnline = onlineManager.isOnline();
  let currentState: NetworkStateLike = { isConnected: false, isInternetReachable: false };
  let networkListener: ((state: NetworkStateLike) => void) | null = null;
  let appStateListener: ((state: string) => void) | null = null;
  let networkRemoved = false;
  let appStateRemoved = false;

  const transitions: boolean[] = [];
  const unsubscribeOnlineManager = onlineManager.subscribe((isOnline) => {
    transitions.push(isOnline);
  });

  const cleanup = subscribeNativeConnectivity({
    network: {
      getNetworkStateAsync: async () => currentState,
      addNetworkStateListener: (listener) => {
        networkListener = listener;
        return {
          remove: () => {
            networkRemoved = true;
          },
        };
      },
    },
    appState: {
      addEventListener: (_type, listener) => {
        appStateListener = listener;
        return {
          remove: () => {
            appStateRemoved = true;
          },
        };
      },
    },
    onStatusChange: (online) => {
      onlineManager.setOnline(online);
    },
  });

  // Wait for initial getNetworkStateAsync microtask
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(onlineManager.isOnline(), false);

  // Duplicate offline event does not re-emit
  networkListener?.({ isConnected: false, isInternetReachable: false });
  assert.deepEqual(transitions, [false]);

  // System reconnects while screen remains open -> onlineManager becomes true immediately
  currentState = { isConnected: true, isInternetReachable: true };
  networkListener?.(currentState);
  assert.equal(onlineManager.isOnline(), true);
  assert.deepEqual(transitions, [false, true]);

  // Returning to active checks current state without duplicating online notification
  appStateListener?.('active');
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(transitions, [false, true]);

  cleanup();
  assert.equal(networkRemoved, true);
  assert.equal(appStateRemoved, true);

  // Events after cleanup are ignored
  networkListener?.({ isConnected: false, isInternetReachable: false });
  assert.equal(onlineManager.isOnline(), true);

  unsubscribeOnlineManager();
  onlineManager.setOnline(previousOnline);
});

test('app.json disables microphone and camera permissions on expo-image-picker', () => {
  const appJson = JSON.parse(
    fs.readFileSync(new URL('../app.json', import.meta.url), 'utf8'),
  ) as {
    expo?: {
      plugins?: (string | [string, Record<string, unknown>])[];
    };
  };

  const pickerPlugin = appJson.expo?.plugins?.find(
    (entry): entry is [string, Record<string, unknown>] =>
      Array.isArray(entry) && entry[0] === 'expo-image-picker',
  );
  assert.ok(pickerPlugin);
  assert.equal(pickerPlugin[1].cameraPermission, false);
  assert.equal(pickerPlugin[1].microphonePermission, false);
});
