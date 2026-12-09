import type { Subscription } from '../types/subscription.ts';

export const RENEWAL_HOUR = 9;
export const RENEWAL_SCHEDULE_GRACE_MS = 60_000;

export interface NextBillingSummary {
  date: Date;
  day: number;
  amount: number;
}

export function hasValidBillingMonth(month: number | null | undefined): month is number {
  return typeof month === 'number' && Number.isInteger(month) && month >= 1 && month <= 12;
}

export function canScheduleRenewalReminder(
  subscription: Pick<Subscription, 'billingCycle' | 'billingDay' | 'billingMonth'>,
): boolean {
  if (!Number.isInteger(subscription.billingDay) || subscription.billingDay < 1 || subscription.billingDay > 31) {
    return false;
  }
  return subscription.billingCycle !== 'annual' || hasValidBillingMonth(subscription.billingMonth);
}

export function getNextBillingDate(
  billingDay: number,
  now: Date,
  billingMonth?: number | null,
): Date {
  const year = now.getFullYear();
  const month = now.getMonth();
  const todayStart = new Date(year, month, now.getDate());

  if (hasValidBillingMonth(billingMonth)) {
    const targetMonthIndex = billingMonth - 1;
    const currentYearLastDay = new Date(year, targetMonthIndex + 1, 0).getDate();
    const currentCandidate = new Date(year, targetMonthIndex, Math.min(billingDay, currentYearLastDay));
    if (currentCandidate >= todayStart) return currentCandidate;

    const nextYearLastDay = new Date(year + 1, targetMonthIndex + 1, 0).getDate();
    return new Date(year + 1, targetMonthIndex, Math.min(billingDay, nextYearLastDay));
  }

  const currentMonthLastDay = new Date(year, month + 1, 0).getDate();
  const currentCandidate = new Date(year, month, Math.min(billingDay, currentMonthLastDay));
  if (currentCandidate >= todayStart) return currentCandidate;

  const nextMonthLastDay = new Date(year, month + 2, 0).getDate();
  return new Date(year, month + 1, Math.min(billingDay, nextMonthLastDay));
}

export function getNextBillingSummary(
  subscriptions: readonly Pick<Subscription, 'active' | 'billingDay' | 'billingMonth' | 'billingCycle' | 'monthlyPrice'>[],
  now: Date = new Date(),
): NextBillingSummary | null {
  let earliestTime = Infinity;
  let earliestDate: Date | null = null;
  let totalAmount = 0;

  for (const sub of subscriptions) {
    if (!sub.active) continue;
    if (!canScheduleRenewalReminder(sub)) continue;
    const price = Number.isFinite(sub.monthlyPrice) && sub.monthlyPrice > 0 ? sub.monthlyPrice : 0;
    if (price <= 0) continue;

    const candidate = getNextBillingDate(
      sub.billingDay,
      now,
      sub.billingCycle === 'annual' ? sub.billingMonth : null,
    );
    const time = candidate.getTime();
    if (time < earliestTime) {
      earliestTime = time;
      earliestDate = candidate;
      totalAmount = price;
    } else if (time === earliestTime) {
      totalAmount += price;
    }
  }

  if (!earliestDate) return null;
  return { date: earliestDate, day: earliestDate.getDate(), amount: totalAmount };
}

export function getRenewalDates(
  subscription: Pick<Subscription, 'billingDay' | 'billingMonth' | 'billingCycle' | 'alertDays'>,
  now: Date,
) {
  if (!canScheduleRenewalReminder(subscription)) return [];

  const dates: { billingDate: Date; reminderDate: Date }[] = [];
  if (subscription.billingCycle === 'annual' && hasValidBillingMonth(subscription.billingMonth)) {
    const targetMonthIndex = subscription.billingMonth - 1;
    for (let yearOffset = 0; dates.length < 2; yearOffset++) {
      const year = now.getFullYear() + yearOffset;
      const billingDay = Math.min(subscription.billingDay, new Date(year, targetMonthIndex + 1, 0).getDate());
      const billingDate = new Date(year, targetMonthIndex, billingDay, RENEWAL_HOUR);
      const reminderDate = new Date(year, targetMonthIndex, billingDay - subscription.alertDays, RENEWAL_HOUR);
      if (reminderDate.getTime() - now.getTime() > RENEWAL_SCHEDULE_GRACE_MS) {
        dates.push({ billingDate, reminderDate });
      }
    }
    return dates;
  }

  // Replenish six future billing cycles every time the app checks its reminders.
  for (let offset = 0; dates.length < 6; offset++) {
    const year = now.getFullYear();
    const month = now.getMonth() + offset;
    const billingDay = Math.min(subscription.billingDay, new Date(year, month + 1, 0).getDate());
    const billingDate = new Date(year, month, billingDay, RENEWAL_HOUR);
    const reminderDate = new Date(year, month, billingDay - subscription.alertDays, RENEWAL_HOUR);
    if (reminderDate.getTime() - now.getTime() > RENEWAL_SCHEDULE_GRACE_MS) {
      dates.push({ billingDate, reminderDate });
    }
  }
  return dates;
}

export function renewalLocalDateKey(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}
