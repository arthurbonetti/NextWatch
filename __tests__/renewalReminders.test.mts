import assert from 'node:assert/strict';
import test from 'node:test';

import {
  mergeAndPruneDeliveredReminderIds,
  reconcileRenewalReminders,
  type PlannedReminder,
} from '../services/renewalReminderReconciliation.ts';
import type { Subscription } from '../types/subscription.ts';
import { getNextBillingSummary, getRenewalDates, renewalLocalDateKey } from '../utils/renewalDates.ts';

const plan: Subscription = {
  id: 'sub-1', provider: 'Netflix', monthlyPrice: 29.9, billingDay: 31,
  active: true, renewalAlert: true, alertDays: 3,
};

test('clamps billing to the last day of short months, including leap February', () => {
  for (const [year, month, expected] of [[2026, 1, 28], [2028, 1, 29], [2026, 3, 30]]) {
    const [{ billingDate, reminderDate }] = getRenewalDates(plan, new Date(year, month, 1));
    assert.equal(billingDate.getDate(), expected);
    assert.equal(reminderDate.getDate(), expected - 3);
    assert.equal(reminderDate.getHours(), 9);
  }
});

test('applies calendar days across years and skips a reminder that has passed', () => {
  const subscription = { ...plan, billingDay: 2, alertDays: 7 as const };
  const [{ billingDate, reminderDate }] = getRenewalDates(subscription, new Date(2026, 11, 24));
  assert.equal(renewalLocalDateKey(billingDate), '2027-01-02');
  assert.equal(renewalLocalDateKey(reminderDate), '2026-12-26');
  const [after] = getRenewalDates(subscription, new Date(2026, 11, 26, 9));
  assert.equal(renewalLocalDateKey(after.reminderDate), '2027-01-26');
});

test('keeps 9 local across daylight saving and recalculates the instant in another time zone', () => {
  const original = process.env.TZ;
  try {
    process.env.TZ = 'America/New_York';
    const subscription = { ...plan, billingDay: 10, alertDays: 3 as const };
    const [ny] = getRenewalDates(subscription, new Date(2026, 2, 1));
    assert.equal(renewalLocalDateKey(ny.reminderDate), '2026-03-07');
    assert.equal(ny.reminderDate.toISOString(), '2026-03-07T14:00:00.000Z');
    assert.equal(ny.billingDate.toISOString(), '2026-03-10T13:00:00.000Z');

    process.env.TZ = 'America/Sao_Paulo';
    const [sp] = getRenewalDates(subscription, new Date(2026, 2, 1));
    assert.equal(sp.reminderDate.getHours(), 9);
    assert.equal(sp.reminderDate.toISOString(), '2026-03-07T12:00:00.000Z');
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

function testScheduler() {
  type Input = Parameters<typeof reconcileRenewalReminders>[1];
  const pending = new Map<string, PlannedReminder>();
  const canceled: string[] = [];
  const scheduled: string[] = [];
  const scheduler = {
    list: async () => [...pending.values()],
    cancel: async (id: string) => { canceled.push(id); pending.delete(id); },
    schedule: async (reminder: PlannedReminder) => {
      scheduled.push(reminder.identifier);
      pending.set(reminder.identifier, reminder);
    },
  };
  const now = new Date(2026, 0, 21, 12);
  const sync = (subscriptions: Input['subscriptions'], options: Partial<Input> = {}) =>
    reconcileRenewalReminders(scheduler, {
      accountId: 'a', subscriptions, now, platform: 'android', canNotify: true, ...options,
    });
  return { pending, scheduled, canceled, sync, scheduler, now };
}

test('same data keeps six requests; changing lead time or provider replaces old content and dates', async () => {
  const { pending, scheduled, canceled, sync } = testScheduler();
  assert.deepEqual(await sync([plan]), ['sub-1']);
  assert.equal(pending.size, 6);
  assert.match([...pending.values()][0].body, /Netflix.*31\/01\/2026/);
  await sync([plan]);
  assert.equal(scheduled.length, 6);
  assert.equal(canceled.length, 0);

  await sync([{ ...plan, alertDays: 7 }]);
  assert.equal(canceled.length, 6);
  assert.equal(pending.size, 6);
  assert.match([...pending.keys()][0], /2026-01-24$/);
  await sync([{ ...plan, alertDays: 7, provider: 'Max' }]);
  assert.equal(pending.size, 6);
  assert.match([...pending.values()][0].title, /Max$/);
});

test('pause, reactivation, disabling reminders and deletion reconcile the pending requests', async () => {
  const { pending, sync } = testScheduler();
  await sync([plan]);
  await sync([{ ...plan, active: false }]);
  assert.equal(pending.size, 0);
  await sync([plan]);
  assert.equal(pending.size, 6);
  await sync([{ ...plan, renewalAlert: false }]);
  assert.equal(pending.size, 0);
  await sync([plan]);
  await sync([]);
  assert.equal(pending.size, 0);
});

test('keeps the current account while its cache loads and clears the previous account on switch or logout', async () => {
  const { pending, sync } = testScheduler();
  await sync([plan]);
  await sync(undefined);
  assert.equal(pending.size, 6);
  await sync(undefined, { accountId: 'b' });
  assert.equal(pending.size, 0);
  await sync([plan], { accountId: 'b' });
  assert.equal(pending.size, 6);
  assert.ok([...pending.keys()].every((id) => id.startsWith('nextwatch-renewal:b:')));
  await sync(undefined, { accountId: null });
  assert.equal(pending.size, 0);
});

test('permission revoked removes old requests; a retry keeps successful requests after a scheduling error', async () => {
  const { pending, sync, scheduler, now } = testScheduler();
  await sync([plan]);
  await sync([plan], { canNotify: false });
  assert.equal(pending.size, 0);

  const input = { accountId: 'a', subscriptions: [plan], canNotify: true, platform: 'android', now } as const;
  let call = 0;
  await assert.rejects(reconcileRenewalReminders({
    ...scheduler,
    schedule: async (reminder) => {
      await scheduler.schedule(reminder);
      if (++call === 2) throw new Error('Alarm registration failed');
    },
  }, input), /Alarm registration failed/);
  assert.equal(pending.size, 1);
  assert.deepEqual(await sync([plan]), ['sub-1']);
  assert.equal(pending.size, 6);
});

test('reserves iOS capacity for other pending notifications', async () => {
  const { pending, sync } = testScheduler();
  const unrelated = Array.from({ length: 62 }, (_, index): PlannedReminder => ({
    identifier: `other-${index}`, subscriptionId: '', title: '', body: '', triggerKey: null, date: new Date(),
  }));
  for (const request of unrelated) pending.set(request.identifier, request);
  await sync([plan], { platform: 'ios' });
  assert.equal(pending.size, 64);
  await sync([], { platform: 'ios' });
  assert.deepEqual([...pending.keys()], unrelated.map(({ identifier }) => identifier));
});

test('superseded reconciliation stops scheduling before logout cleanup runs', async () => {
  const { pending, sync, scheduler, now } = testScheduler();
  let current = true;
  const input = { accountId: 'a', subscriptions: [plan], canNotify: true, platform: 'android', now } as const;
  await reconcileRenewalReminders({
    ...scheduler,
    schedule: async (reminder) => {
      await scheduler.schedule(reminder);
      current = false;
    },
  }, input, () => current);
  assert.equal(pending.size, 1);
  await sync(undefined, { accountId: null });
  assert.equal(pending.size, 0);
});

test('does not repeat a delivered reminder when the local clock moves back before 9', async () => {
  const { pending, sync } = testScheduler();
  const deliveredId = 'nextwatch-renewal:a:sub-1:2026-01-28';
  await sync([plan], { now: new Date(2026, 0, 28, 8), deliveredIds: new Set([deliveredId]) });
  assert.equal(pending.size, 5);
  assert.equal(pending.has(deliveredId), false);
});

test('reports when the operating system keeps a cancelled reminder', async () => {
  const { scheduler, sync, now } = testScheduler();
  await sync([plan]);
  const input = { accountId: 'a', subscriptions: [], canNotify: true, platform: 'android', now } as const;
  await assert.rejects(reconcileRenewalReminders({ ...scheduler, cancel: async () => {} }, input), /cancelamento/);
});

test('getNextBillingSummary finds the earliest upcoming active billing date and sums same-day charges', () => {
  const reference = new Date(2026, 11, 9, 14, 0);
  const items: Pick<Subscription, 'active' | 'billingDay' | 'monthlyPrice'>[] = [
    { active: true, billingDay: 5, monthlyPrice: 40 },
    { active: false, billingDay: 10, monthlyPrice: 99 },
    { active: true, billingDay: 12, monthlyPrice: 30 },
    { active: true, billingDay: 12, monthlyPrice: 21.9 },
    { active: true, billingDay: 20, monthlyPrice: 15 },
  ];

  const summary = getNextBillingSummary(items, reference);
  assert.ok(summary);
  assert.equal(summary.day, 12);
  assert.equal(renewalLocalDateKey(summary.date), '2026-12-12');
  assert.ok(Math.abs(summary.amount - 51.9) < 0.001);
});

test('getNextBillingSummary includes billing day matching today and returns null when none are eligible', () => {
  const reference = new Date(2026, 11, 9, 20, 0);
  const sameDay = getNextBillingSummary([{ active: true, billingDay: 9, monthlyPrice: 25 }], reference);
  assert.ok(sameDay);
  assert.equal(sameDay.day, 9);
  assert.equal(sameDay.amount, 25);

  assert.equal(
    getNextBillingSummary([
      { active: false, billingDay: 12, monthlyPrice: 25 },
      { active: true, billingDay: 0, monthlyPrice: 25 },
      { active: true, billingDay: 12, monthlyPrice: 0 },
      { active: true, billingCycle: 'annual', billingDay: 12, billingMonth: null, monthlyPrice: 25 },
    ], reference),
    null,
  );
});

test('annual plans schedule only two yearly reminders, skip legacy annuals without month, and replace monthly reminders', async () => {
  const annualSub: Subscription = {
    id: 'sub-annual', provider: 'Prime Video', priceMode: 'plan', billingCycle: 'annual',
    monthlyPrice: 13.9, billingDay: 29, billingMonth: 2, active: true, renewalAlert: true, alertDays: 3,
  };

  // Em 2027 (não bissexto), 29/02 vira 28/02 e lembrete é 25/02; em 2028 (bissexto), 29/02 e lembrete 26/02.
  const annualDates = getRenewalDates(annualSub, new Date(2026, 5, 1));
  assert.equal(annualDates.length, 2);
  assert.equal(renewalLocalDateKey(annualDates[0].billingDate), '2027-02-28');
  assert.equal(renewalLocalDateKey(annualDates[0].reminderDate), '2027-02-25');
  assert.equal(renewalLocalDateKey(annualDates[1].billingDate), '2028-02-29');
  assert.equal(renewalLocalDateKey(annualDates[1].reminderDate), '2028-02-26');

  // Assinatura anual legada sem billingMonth não gera lembretes mensais indesejados.
  assert.deepEqual(
    getRenewalDates({ billingCycle: 'annual', billingDay: 15, billingMonth: null, alertDays: 3 }, new Date(2026, 0, 1)),
    [],
  );

  // Trocar de mensal para anual cancela os 6 lembretes mensais e agenda só os 2 anuais.
  const { pending, sync } = testScheduler();
  await sync([plan]);
  assert.equal(pending.size, 6);
  await sync([{ ...plan, billingCycle: 'annual', billingDay: 15, billingMonth: 8 }]);
  assert.equal(pending.size, 2);
  assert.ok([...pending.values()].every((item) => item.body.includes('renovação anual')));
  assert.equal(renewalLocalDateKey([...pending.values()][0].date), '2026-08-12');
  assert.equal(renewalLocalDateKey([...pending.values()][1].date), '2027-08-12');
});

test('getRenewalDates skips reminders within the 60s early-trigger grace window and schedules when > 60s remain', () => {
  const monthlySub = { ...plan, billingDay: 10, alertDays: 3 as const };
  const [withinGrace] = getRenewalDates(monthlySub, new Date(2026, 0, 7, 8, 59, 30));
  assert.equal(renewalLocalDateKey(withinGrace.reminderDate), '2026-02-07');

  const [beforeGrace] = getRenewalDates(monthlySub, new Date(2026, 0, 7, 8, 58, 0));
  assert.equal(renewalLocalDateKey(beforeGrace.reminderDate), '2026-01-07');

  const annualSub = { billingCycle: 'annual' as const, billingDay: 10, billingMonth: 3, alertDays: 3 as const };
  const [annualWithinGrace] = getRenewalDates(annualSub, new Date(2026, 2, 7, 8, 59, 0));
  assert.equal(renewalLocalDateKey(annualWithinGrace.reminderDate), '2027-03-07');
});

test('mergeAndPruneDeliveredReminderIds keeps recent account IDs, drops expired/foreign IDs, and clears on logout', () => {
  const now = new Date(2026, 11, 9, 10, 0);
  const merged = mergeAndPruneDeliveredReminderIds(
    'user-a',
    [
      'nextwatch-renewal:user-a:sub-1:2026-12-07', // expirado (< ontem 2026-12-08)
      'nextwatch-renewal:user-a:sub-1:2026-12-08', // ontem (mantido)
      'nextwatch-renewal:user-b:sub-2:2026-12-09', // outra conta (descartado)
      'nextwatch-renewal:user-a:sub-bad',          // formato inválido (descartado)
    ],
    [
      'nextwatch-renewal:user-a:sub-1:2026-12-09', // entregue hoje
      'nextwatch-renewal:user-b:sub-3:2026-12-09', // outra conta
    ],
    now,
  );

  assert.deepEqual(merged, [
    'nextwatch-renewal:user-a:sub-1:2026-12-08',
    'nextwatch-renewal:user-a:sub-1:2026-12-09',
  ]);
  assert.deepEqual(mergeAndPruneDeliveredReminderIds(null, merged, [], now), []);
});
