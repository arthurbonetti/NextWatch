import type { Subscription } from '../types/subscription.ts';
import { getRenewalDates, renewalLocalDateKey } from '../utils/renewalDates.ts';

export const RENEWAL_REMINDER_PREFIX = 'nextwatch-renewal:';

type PendingReminder = {
  identifier: string;
  title: string | null;
  body: string | null;
  // Android reports the local trigger's current instant. iOS reports its civil date.
  triggerKey: number | string | null;
};

export type PlannedReminder = PendingReminder & {
  subscriptionId: string;
  title: string;
  body: string;
  date: Date;
};

type ReminderScheduler = {
  list: () => Promise<PendingReminder[]>;
  cancel: (identifier: string) => Promise<void>;
  schedule: (reminder: PlannedReminder) => Promise<void>;
};

type ReconciliationInput = {
  accountId: string | null;
  subscriptions: readonly Subscription[] | undefined;
  canNotify: boolean;
  platform: 'android' | 'ios';
  now: Date;
  deliveredIds?: ReadonlySet<string>;
};

export function renewalAccountPrefix(accountId: string) {
  return `${RENEWAL_REMINDER_PREFIX}${encodeURIComponent(accountId)}:`;
}

const REMINDER_DATE_SUFFIX_REGEX = /:(\d{4}-\d{2}-\d{2})$/;

export function mergeAndPruneDeliveredReminderIds(
  owner: string | null,
  persistedIds: readonly string[],
  presentedIds: Iterable<string>,
  now: Date = new Date(),
): string[] {
  if (!owner) return [];
  const prefix = renewalAccountPrefix(owner);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const minDateKey = renewalLocalDateKey(yesterday);
  const result = new Set<string>();

  for (const id of [...persistedIds, ...presentedIds]) {
    if (!id.startsWith(prefix)) continue;
    const match = id.match(REMINDER_DATE_SUFFIX_REGEX);
    if (!match || match[1] < minDateKey) continue;
    result.add(id);
  }
  return [...result].sort();
}

export function planRenewalReminders(
  { accountId, subscriptions, canNotify, platform, now, deliveredIds }: ReconciliationInput,
  limit: number,
): PlannedReminder[] {
  if (!accountId || !subscriptions || !canNotify) return [];
  const prefix = renewalAccountPrefix(accountId);
  const reminders = subscriptions
    .filter(({ active, renewalAlert }) => active && renewalAlert)
    .flatMap((subscription) => getRenewalDates(subscription, now).map(({ billingDate, reminderDate }) => {
      const localDate = renewalLocalDateKey(reminderDate);
      const formattedDate = renewalLocalDateKey(billingDate).split('-').reverse().join('/');
      return {
        identifier: `${prefix}${encodeURIComponent(subscription.id)}:${localDate}`,
        subscriptionId: subscription.id,
        title: `Renovação de ${subscription.provider}`,
        body: subscription.billingCycle === 'annual'
          ? `A renovação anual de ${subscription.provider} está prevista para ${formattedDate}.`
          : `A cobrança de ${subscription.provider} está prevista para ${formattedDate}.`,
        triggerKey: platform === 'ios' ? localDate : reminderDate.getTime(),
        date: reminderDate,
      };
    }));

  return reminders.filter(({ identifier }) => !deliveredIds?.has(identifier))
    .sort((a, b) => a.date.getTime() - b.date.getTime()
      || a.identifier.localeCompare(b.identifier)).slice(0, limit);
}

function matchesReminder(pending: PendingReminder, expected: PlannedReminder) {
  return pending.title === expected.title && pending.body === expected.body
    && pending.triggerKey === expected.triggerKey;
}

export async function reconcileRenewalReminders(
  scheduler: ReminderScheduler,
  input: ReconciliationInput,
  isCurrent: () => boolean = () => true,
) {
  const pending = await scheduler.list();
  const limit = input.platform === 'ios'
    ? Math.max(0, 64 - pending.filter(({ identifier }) => !identifier.startsWith(RENEWAL_REMINDER_PREFIX)).length)
    : Infinity;
  const desired = planRenewalReminders(input, limit);
  const byIdentifier = new Map(desired.map((reminder) => [reminder.identifier, reminder]));
  const retained = new Set<string>();
  const removed = new Set<string>();
  const accountPrefix = input.accountId ? renewalAccountPrefix(input.accountId) : null;

  for (const request of pending) {
    if (!isCurrent()) return [];
    if (!request.identifier.startsWith(RENEWAL_REMINDER_PREFIX)) continue;
    const expected = byIdentifier.get(request.identifier);
    if (expected && matchesReminder(request, expected)) {
      retained.add(request.identifier);
    } else if (!(input.canNotify && input.subscriptions === undefined && accountPrefix
      && request.identifier.startsWith(accountPrefix))) {
      await scheduler.cancel(request.identifier);
      if (!expected) removed.add(request.identifier);
    }
  }

  for (const reminder of desired) {
    if (!isCurrent()) return [];
    if (retained.has(reminder.identifier)) continue;
    try {
      await scheduler.schedule(reminder);
    } catch (error) {
      // Android can persist a request before the alarm itself is registered.
      await scheduler.cancel(reminder.identifier).catch(() => {});
      throw error;
    }
  }

  if (!isCurrent() || (desired.length === 0 && removed.size === 0)) return [];
  const confirmed = new Map((await scheduler.list()).map((request) => [request.identifier, request]));
  for (const identifier of removed) {
    if (confirmed.has(identifier)) throw new Error('O sistema não confirmou o cancelamento do lembrete.');
  }
  for (const expected of desired) {
    const actual = confirmed.get(expected.identifier);
    if (!actual || !matchesReminder(actual, expected)) {
      throw new Error('O sistema não confirmou o agendamento dos lembretes.');
    }
  }
  return [...new Set(desired.map(({ subscriptionId }) => subscriptionId))];
}
