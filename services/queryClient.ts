import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';
import * as Network from 'expo-network';
import { AppState, type AppStateStatus, Platform } from 'react-native';

import { subscribeNativeConnectivity } from '@/utils/networkConnectivity';

if (Platform.OS !== 'web') {
  focusManager.setEventListener((handleFocus) => {
    const subscription = AppState.addEventListener('change', (status: AppStateStatus) => {
      handleFocus(status === 'active');
    });
    return () => {
      subscription.remove();
    };
  });

  onlineManager.setEventListener((setOnline) =>
    subscribeNativeConnectivity({
      network: Network,
      appState: AppState,
      onStatusChange: setOnline,
    }),
  );
}

/** Instância global do QueryClient com integração nativa de foco e conectividade. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 1000 * 60 * 30,
      retry: 1,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
    },
  },
});
