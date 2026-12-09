import { requireOptionalNativeModule } from 'expo';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { createVersionedStorage } from '@/services/offlineStore';
import {
  mergeAndPruneDeliveredReminderIds,
  reconcileRenewalReminders,
  renewalAccountPrefix,
  RENEWAL_REMINDER_PREFIX,
  type PlannedReminder,
} from '@/services/renewalReminderReconciliation';
import { registerSessionSignOutHandler, registerSessionUserChangeHandler } from '@/services/sessionLifecycle';
import type { Subscription } from '@/types/subscription';
import { RENEWAL_HOUR } from '@/utils/renewalDates';

const CHANNEL_ID = 'subscription-renewals';
const DELIVERED_REMINDERS_STORAGE_KEY = '@nextwatch/delivered-renewal-reminders';
const deliveredRemindersStorage = createVersionedStorage<string[]>({
  version: 1,
  parse: (data) => (Array.isArray(data)
    ? data.filter((item): item is string => typeof item === 'string' && item.startsWith(RENEWAL_REMINDER_PREFIX))
    : []),
  fallback: [],
});
const androidScheduler = Platform.OS === 'android'
  ? requireOptionalNativeModule<{
    schedule: (
      id: string, title: string, body: string, channel: string,
      year: number, month: number, day: number, hour: number,
    ) => Promise<void>;
    rearm: () => Promise<void>;
  }>('NextWatchRenewalReminders')
  : null;

export const supportsRenewalReminders = Platform.OS === 'ios' || Boolean(androidScheduler);
export type RenewalPermission = 'granted' | 'request' | 'denied' | 'settings';

let accountId: string | null = null;
let requestedPermission = false;
let startupPermissionPrompted = false;
let accountVersion = 0;
let queue = Promise.resolve();
let deliveredQueue = Promise.resolve();

export function setRenewalReminderAccount(nextAccountId: string | null) {
  if (accountId === nextAccountId) return;
  accountId = nextAccountId;
  accountVersion++;
}

function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.then(operation);
  queue = result.then(() => {}, () => {});
  return result;
}

function enqueueDelivered<T>(operation: () => Promise<T>): Promise<T> {
  const result = deliveredQueue.then(operation);
  deliveredQueue = result.then(() => {}, () => {});
  return result;
}

function syncDeliveredReminders(
  owner: string | null,
  presentedIds: Iterable<string>,
): Promise<Set<string>> {
  return enqueueDelivered(async () => {
    try {
      if (!owner) {
        await deliveredRemindersStorage.remove(DELIVERED_REMINDERS_STORAGE_KEY);
        return new Set<string>();
      }
      const persisted = await deliveredRemindersStorage.read(DELIVERED_REMINDERS_STORAGE_KEY);
      const merged = mergeAndPruneDeliveredReminderIds(owner, persisted, presentedIds);
      const changed = merged.length !== persisted.length || merged.some((id, index) => id !== persisted[index]);
      if (changed) {
        if (merged.length === 0) {
          await deliveredRemindersStorage.remove(DELIVERED_REMINDERS_STORAGE_KEY);
        } else {
          await deliveredRemindersStorage.write(DELIVERED_REMINDERS_STORAGE_KEY, merged);
        }
      }
      return new Set(merged);
    } catch {
      return new Set(
        [...presentedIds].filter((id) => owner && id.startsWith(renewalAccountPrefix(owner))),
      );
    }
  });
}

function recordDeliveredReminder(identifier: string) {
  const owner = accountId;
  if (!owner || !identifier.startsWith(renewalAccountPrefix(owner))) return;
  void syncDeliveredReminders(owner, [identifier]);
}

if (supportsRenewalReminders) {
  Notifications.setNotificationHandler({
    handleNotification: async ({ request }) => {
      const show = Boolean(accountId && request.identifier.startsWith(renewalAccountPrefix(accountId)));
      if (show) recordDeliveredReminder(request.identifier);
      return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
    },
  });
  Notifications.addNotificationReceivedListener(({ request }) => {
    recordDeliveredReminder(request.identifier);
  });
}

function isForeignReminder(identifier: string, owner: string | null) {
  return identifier.startsWith(RENEWAL_REMINDER_PREFIX)
    && (!owner || !identifier.startsWith(renewalAccountPrefix(owner)));
}

async function clearForeignReminders(owner: string | null, isCurrent: () => boolean) {
  const removed = new Set<string>();
  const delivered = new Set<string>();
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  for (const { identifier } of pending) {
    if (!isCurrent()) return;
    if (isForeignReminder(identifier, owner)) {
      await Notifications.cancelScheduledNotificationAsync(identifier);
      removed.add(identifier);
    }
  }
  if (removed.size > 0 && isCurrent()) {
    const remaining = await Notifications.getAllScheduledNotificationsAsync();
    if (remaining.some(({ identifier }) => removed.has(identifier))) {
      throw new Error('O sistema não confirmou a limpeza dos lembretes.');
    }
  }
  const presented = await Notifications.getPresentedNotificationsAsync();
  for (const { request: { identifier } } of presented) {
    if (!isCurrent()) return;
    if (isForeignReminder(identifier, owner)) {
      await Notifications.dismissNotificationAsync(identifier);
    } else if (identifier.startsWith(RENEWAL_REMINDER_PREFIX)) {
      delivered.add(identifier);
    }
  }
  return syncDeliveredReminders(owner, delivered);
}

function clearRemindersForSessionChange(owner: string | null) {
  setRenewalReminderAccount(null);
  const version = accountVersion;
  if (!supportsRenewalReminders) {
    return syncDeliveredReminders(owner, []).then(() => undefined);
  }
  return enqueue(() => clearForeignReminders(owner, () => accountVersion === version));
}

registerSessionSignOutHandler('renewal-reminders', () => clearRemindersForSessionChange(null));
registerSessionUserChangeHandler('renewal-reminders', clearRemindersForSessionChange);

function isGranted(permission: Notifications.NotificationPermissionsStatus) {
  if (Platform.OS !== 'ios') return permission.granted;
  const status = permission.ios?.status;
  return status === Notifications.IosAuthorizationStatus.AUTHORIZED
    || status === Notifications.IosAuthorizationStatus.PROVISIONAL
    || status === Notifications.IosAuthorizationStatus.EPHEMERAL;
}

async function ensureRenewalChannel() {
  return Notifications.getNotificationChannelAsync(CHANNEL_ID).then((existing) => existing
    ?? Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Renovações de assinaturas',
      importance: Notifications.AndroidImportance.DEFAULT,
    }));
}

export function requestStartupNotificationPermission(): Promise<void> {
  if (Platform.OS === 'web' || startupPermissionPrompted) return Promise.resolve();
  startupPermissionPrompted = true;
  return enqueue(async () => {
    try {
      const permission = await Notifications.getPermissionsAsync();
      if (!isGranted(permission) && permission.canAskAgain) {
        if (Platform.OS === 'android') await ensureRenewalChannel();
        await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } });
        requestedPermission = true;
      }
    } catch {
      // Não bloqueia a abertura do app se o diálogo do sistema falhar.
    }
  });
}

async function getRenewalPermission(prompt: boolean, isCurrent: () => boolean): Promise<RenewalPermission> {
  let permission = await Notifications.getPermissionsAsync();
  if (prompt && !isGranted(permission) && permission.canAskAgain && isCurrent()) {
    if (Platform.OS === 'android') await ensureRenewalChannel();
    if (isCurrent()) {
      permission = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } });
      requestedPermission = true;
    }
  }

  if (!isGranted(permission)) {
    if (!permission.canAskAgain) return 'settings';
    return requestedPermission && permission.status === 'denied' ? 'denied' : 'request';
  }
  if (Platform.OS === 'android' && isCurrent()) {
    const channel = await ensureRenewalChannel();
    if (channel?.importance === Notifications.AndroidImportance.NONE) return 'settings';
  }
  if (permission.ios?.status === Notifications.IosAuthorizationStatus.AUTHORIZED
    && permission.ios.allowsAlert === false && !permission.ios.allowsDisplayInNotificationCenter) {
    return 'settings';
  }
  return 'granted';
}

function triggerKey(trigger: Notifications.NotificationRequest['trigger']) {
  if (trigger && 'type' in trigger && trigger.type === 'date' && 'value' in trigger
    && typeof trigger.value === 'number') return trigger.value;
  if (trigger && 'type' in trigger && trigger.type === 'calendar' && 'dateComponents' in trigger) {
    const { year, month, day, hour, minute } =
      (trigger as Notifications.CalendarNotificationTrigger).dateComponents;
    if (year && month && day && hour === RENEWAL_HOUR && minute === 0) {
      return [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
    }
  }
  return null;
}

async function scheduleReminder({ identifier, title, body, date }: PlannedReminder) {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  if (androidScheduler) {
    await androidScheduler.schedule(identifier, title, body, CHANNEL_ID, year, month, day, RENEWAL_HOUR);
  } else {
    await Notifications.scheduleNotificationAsync({
      identifier,
      content: { title, body, sound: 'default' },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
        year, month, day, hour: RENEWAL_HOUR, minute: 0, second: 0,
      },
    });
  }
}

const scheduler = {
  list: async () => (await Notifications.getAllScheduledNotificationsAsync()).map(
    ({ identifier, content, trigger }) => ({
      identifier, title: content.title, body: content.body, triggerKey: triggerKey(trigger),
    }),
  ),
  cancel: Notifications.cancelScheduledNotificationAsync,
  schedule: scheduleReminder,
};

export function syncRenewalReminders(
  owner: string | null,
  subscriptions: readonly Subscription[] | undefined,
  prompt: boolean,
  isLatest: () => boolean,
) {
  const version = accountVersion;
  const isSameAccount = () => accountId === owner && accountVersion === version;
  const isCurrent = () => isSameAccount() && isLatest();
  return enqueue(async () => {
    if (!supportsRenewalReminders || !isSameAccount()) return;
    const deliveredIds = isCurrent() ? await clearForeignReminders(owner, isCurrent).catch(() => {
      throw new Error('Não foi possível limpar os lembretes anteriores neste aparelho. Tente novamente.');
    }) : undefined;
    if (!owner || !isSameAccount() || (!prompt && !isCurrent())) return;
    const permission = await getRenewalPermission(prompt, isSameAccount).catch(() => {
      throw new Error('Não foi possível verificar a permissão de notificações. Tente novamente.');
    });
    if (!isCurrent()) return;

    const scheduledIds = await reconcileRenewalReminders(scheduler, {
      accountId: owner,
      subscriptions,
      canNotify: permission === 'granted',
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      now: new Date(),
      deliveredIds,
    }, isCurrent).then(async (ids) => {
      if (isCurrent() && permission === 'granted') await androidScheduler?.rearm();
      return ids;
    }).catch(() => {
      throw new Error('Não foi possível atualizar os lembretes neste aparelho. Tente novamente.');
    });

    if (isCurrent()) return { permission, scheduledIds };
  });
}
