import { onlineManager } from '@tanstack/react-query';
import * as Network from 'expo-network';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { subscribeNativeConnectivity } from '@/utils/networkConnectivity';

function readWebOnlineStatus(): boolean | null {
  if (typeof navigator !== 'undefined' && 'onLine' in navigator) {
    return Boolean(navigator.onLine);
  }
  return null;
}

/**
 * Hook de monitoramento de conectividade em tempo real integrado ao `onlineManager` do React Query.
 * `null` representa estado ainda desconhecido; `false` indica que o dispositivo está sem conexão.
 */
export function useNetworkStatus() {
  const [isConnected, setIsConnected] = useState<boolean | null>(() =>
    Platform.OS === 'web' ? readWebOnlineStatus() : null,
  );

  useEffect(() => {
    if (Platform.OS === 'web') {
      const initial = readWebOnlineStatus();
      if (initial !== null) {
        setIsConnected(initial);
        onlineManager.setOnline(initial);
      }

      if (typeof window === 'undefined') {
        return undefined;
      }

      const handleOnline = () => {
        setIsConnected(true);
        onlineManager.setOnline(true);
      };
      const handleOffline = () => {
        setIsConnected(false);
        onlineManager.setOnline(false);
      };

      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
      return () => {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      };
    }

    return subscribeNativeConnectivity({
      network: Network,
      appState: AppState,
      onStatusChange: (online) => {
        setIsConnected(online);
        onlineManager.setOnline(online);
      },
    });
  }, []);

  return { isConnected };
}
