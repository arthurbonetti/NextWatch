export type NetworkStateLike = {
  isConnected?: boolean | null;
  isInternetReachable?: boolean | null;
};

export type NativeNetworkSubscription = {
  remove: () => void;
};

export type NativeNetworkModule = {
  getNetworkStateAsync: () => Promise<NetworkStateLike>;
  addNetworkStateListener: (
    listener: (state: NetworkStateLike) => void,
  ) => NativeNetworkSubscription;
};

export type AppStateLike = {
  addEventListener: (
    type: 'change',
    listener: (nextState: string) => void,
  ) => NativeNetworkSubscription;
};

/**
 * Converte o estado de rede do sistema em booleano online/offline, preservando `null` quando desconhecido.
 */
export function resolveNetworkOnlineStatus(
  state: NetworkStateLike | null | undefined,
): boolean | null {
  if (!state) return null;
  if (state.isConnected === false || state.isInternetReachable === false) {
    return false;
  }
  if (state.isConnected === true || state.isInternetReachable === true) {
    return true;
  }
  return null;
}

/**
 * Assina mudanças reais de conectividade no ambiente nativo (e retorno ao primeiro plano)
 * deduplicando transições antes de notificar o chamador.
 */
export function subscribeNativeConnectivity(options: {
  network: NativeNetworkModule;
  appState?: AppStateLike | null;
  onStatusChange: (online: boolean) => void;
}): () => void {
  const { network, appState, onStatusChange } = options;
  let active = true;
  let lastReported: boolean | null = null;

  const emit = (state: NetworkStateLike | null | undefined) => {
    if (!active) return;
    const next = resolveNetworkOnlineStatus(state);
    if (next === null || next === lastReported) return;
    lastReported = next;
    onStatusChange(next);
  };

  const refresh = () => {
    void network
      .getNetworkStateAsync()
      .then(emit)
      .catch(() => {});
  };

  refresh();
  const networkSubscription = network.addNetworkStateListener(emit);
  const appStateSubscription = appState
    ? appState.addEventListener('change', (nextState) => {
        if (nextState === 'active') {
          refresh();
        }
      })
    : null;

  return () => {
    active = false;
    networkSubscription.remove();
    appStateSubscription?.remove();
  };
}
