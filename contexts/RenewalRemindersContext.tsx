import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { useAuth } from '@/contexts/AuthContext';
import { useSubscriptions } from '@/hooks/useSubscriptions';
import type { Subscription } from '@/types/subscription';
import {
  requestStartupNotificationPermission,
  setRenewalReminderAccount,
  supportsRenewalReminders,
  syncRenewalReminders,
  type RenewalPermission,
} from '@/services/renewalReminders';

type ReminderStatus = {
  permission: RenewalPermission | null;
  scheduledIds: readonly string[];
  error: string | null;
};

type RemindersContextValue = ReminderStatus & {
  supported: boolean;
  checking: boolean;
  refresh: () => void;
  requestPermission: () => void;
  openSettings: () => void;
};

const initialStatus: ReminderStatus = { permission: null, scheduledIds: [], error: null };
const RemindersContext = createContext<RemindersContextValue>({
  ...initialStatus,
  supported: false,
  checking: false,
  refresh: () => {},
  requestPermission: () => {},
  openSettings: () => {},
});

function NativeRenewalRemindersProvider({ children }: PropsWithChildren) {
  const { authReady, user, isPasswordRecovery } = useAuth();
  const owner = authReady && !isPasswordRecovery ? user?.id ?? null : null;
  const { subscriptions, source } = useSubscriptions();
  const knownSubscriptions = source ? subscriptions : undefined;
  const [current, setCurrent] = useState<{
    owner: string | null;
    subscriptions?: readonly Subscription[];
    status: ReminderStatus;
  }>();
  const version = useRef(0);
  const requesting = useRef(false);

  useLayoutEffect(() => {
    setRenewalReminderAccount(owner);
    return () => {
      version.current++;
      setRenewalReminderAccount(null);
    };
  }, [owner]);

  const sync = useCallback((prompt: boolean) => {
    if (!authReady || (prompt && requesting.current)) return;
    if (prompt) requesting.current = true;
    const run = ++version.current;
    const isLatest = () => version.current === run;
    void syncRenewalReminders(owner, knownSubscriptions, prompt, isLatest)
      .then((result) => {
        if (result && isLatest()) setCurrent({ owner, subscriptions: knownSubscriptions, status: { ...result, error: null } });
      })
      .catch((error: Error) => {
        if (isLatest()) setCurrent({
          owner,
          status: {
            ...initialStatus,
            error: error.message,
          },
        });
      })
      .finally(() => {
        if (prompt) requesting.current = false;
      });
  }, [authReady, knownSubscriptions, owner]);

  useEffect(() => {
    void requestStartupNotificationPermission();
  }, []);

  useEffect(() => {
    sync(false);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync(false);
    });
    return () => subscription.remove();
  }, [sync]);

  const openSettings = () => {
    void Linking.openSettings().catch(() => {
      setCurrent({
        owner,
        status: { ...initialStatus, error: 'Abra os Ajustes do aparelho e permita as notificações do NextWatch.' },
      });
    });
  };

  const status = current?.owner === owner ? current.status : initialStatus;
  const checking = !status.error && (!status.permission || current?.subscriptions !== knownSubscriptions);

  return (
    <RemindersContext.Provider value={{
      ...status,
      scheduledIds: checking ? initialStatus.scheduledIds : status.scheduledIds,
      supported: true,
      checking,
      refresh: () => sync(false),
      requestPermission: () => sync(true),
      openSettings,
    }}>
      {children}
    </RemindersContext.Provider>
  );
}

function StartupNotificationPermissionOnly({ children }: PropsWithChildren) {
  useEffect(() => {
    void requestStartupNotificationPermission();
  }, []);
  return children;
}

export function RenewalRemindersProvider({ children }: PropsWithChildren) {
  if (!supportsRenewalReminders) {
    if (Platform.OS === 'web') return children;
    return <StartupNotificationPermissionOnly>{children}</StartupNotificationPermissionOnly>;
  }
  return <NativeRenewalRemindersProvider>{children}</NativeRenewalRemindersProvider>;
}

export function useRenewalReminders() {
  return useContext(RemindersContext);
}
