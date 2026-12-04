import type { Subscription } from '../types/subscription.ts';

export const RENEWAL_HOUR = 9;

export function getRenewalDates(subscription: Pick<Subscription, 'billingDay' | 'alertDays'>, now: Date) {
  const dates: { billingDate: Date; reminderDate: Date }[] = [];
  // Replenish six future billing cycles every time the app checks its reminders.
  for (let offset = 0; dates.length < 6; offset++) {
    const year = now.getFullYear();
    const month = now.getMonth() + offset;
    const billingDay = Math.min(subscription.billingDay, new Date(year, month + 1, 0).getDate());
    const billingDate = new Date(year, month, billingDay, RENEWAL_HOUR);
    const reminderDate = new Date(year, month, billingDay - subscription.alertDays, RENEWAL_HOUR);
    if (reminderDate > now) dates.push({ billingDate, reminderDate });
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
