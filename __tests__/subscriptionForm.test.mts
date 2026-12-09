import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildValidatedSubscription,
  formatAnnualBillingDate,
  formatAnnualBillingDateInput,
  generateSubscriptionId,
  MAX_SUBSCRIPTION_PRICE,
  parseAnnualBillingDate,
  parseMonthlyPriceInput,
  sanitizeBillingDayInput,
} from '../utils/subscriptionForm.ts';

test('generateSubscriptionId produces DB-safe lowercase alphanumeric-hyphen IDs', () => {
  const idRegex = /^[a-z0-9-]{1,128}$/;

  const netflixId = generateSubscriptionId('Netflix');
  const disneyId = generateSubscriptionId('Disney+');
  const appleId = generateSubscriptionId('Apple TV+');

  assert.equal(idRegex.test(netflixId), true);
  assert.equal(netflixId.startsWith('netflix-'), true);
  assert.equal(idRegex.test(disneyId), true);
  assert.equal(disneyId.startsWith('disney-'), true);
  assert.equal(idRegex.test(appleId), true);
  assert.equal(appleId.startsWith('apple-tv-'), true);
});

test('sanitizeBillingDayInput keeps only digits up to 2 characters', () => {
  assert.equal(sanitizeBillingDayInput('18'), '18');
  assert.equal(sanitizeBillingDayInput('18a'), '18');
  assert.equal(sanitizeBillingDayInput('059'), '05');
  assert.equal(sanitizeBillingDayInput('abc'), '');
});

test('parseMonthlyPriceInput handles Brazilian comma, dot decimal, and thousands separators', () => {
  assert.equal(parseMonthlyPriceInput('39,90'), 39.9);
  assert.equal(parseMonthlyPriceInput('39.90'), 39.9);
  assert.equal(parseMonthlyPriceInput(' 44,9 '), 44.9);
  assert.equal(parseMonthlyPriceInput('1.200,50'), 1200.5);
  assert.equal(parseMonthlyPriceInput('1,200.50'), 1200.5);
  assert.equal(Number.isNaN(parseMonthlyPriceInput('')), true);
  assert.equal(Number.isNaN(parseMonthlyPriceInput('abc')), true);
});

test('buildValidatedSubscription returns normalized Subscription on valid inputs', () => {
  const result = buildValidatedSubscription({
    provider: 'Max',
    monthlyPriceInput: '39,90',
    billingDayInput: '15',
    renewalAlert: true,
    alertDays: 3,
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.subscription.provider, 'Max');
    assert.equal(result.subscription.monthlyPrice, 39.9);
    assert.equal(result.subscription.billingDay, 15);
    assert.equal(result.subscription.active, true);
    assert.equal(result.subscription.renewalAlert, true);
    assert.equal(result.subscription.alertDays, 3);
    assert.equal(/^[a-z0-9-]{1,128}$/.test(result.subscription.id), true);
  }

  const preservedId = buildValidatedSubscription({
    id: 'netflix-fixed01',
    provider: 'Netflix',
    monthlyPriceInput: '55.905',
    billingDayInput: '1',
    active: false,
    renewalAlert: false,
    alertDays: 7,
  });
  assert.equal(preservedId.ok, true);
  if (preservedId.ok) {
    assert.equal(preservedId.subscription.id, 'netflix-fixed01');
    assert.equal(preservedId.subscription.monthlyPrice, 55.91);
    assert.equal(preservedId.subscription.active, false);
  }
});

test('buildValidatedSubscription rejects invalid provider, price, or billing day', () => {
  const badProvider = buildValidatedSubscription({
    provider: 'UnknownStream',
    monthlyPriceInput: '29,90',
    billingDayInput: '10',
    renewalAlert: true,
    alertDays: 3,
  });
  assert.equal(badProvider.ok, false);
  if (!badProvider.ok) assert.equal(badProvider.field, 'provider');

  const zeroPrice = buildValidatedSubscription({
    provider: 'Netflix',
    monthlyPriceInput: '0',
    billingDayInput: '10',
    renewalAlert: true,
    alertDays: 3,
  });
  assert.equal(zeroPrice.ok, false);
  if (!zeroPrice.ok) assert.equal(zeroPrice.field, 'monthlyPrice');

  const excessivePrice = buildValidatedSubscription({
    provider: 'Netflix',
    monthlyPriceInput: String(MAX_SUBSCRIPTION_PRICE + 1),
    billingDayInput: '10',
    renewalAlert: true,
    alertDays: 3,
  });
  assert.equal(excessivePrice.ok, false);
  if (!excessivePrice.ok) assert.equal(excessivePrice.field, 'monthlyPrice');

  const emptyDay = buildValidatedSubscription({
    provider: 'Netflix',
    monthlyPriceInput: '39,90',
    billingDayInput: '',
    renewalAlert: true,
    alertDays: 3,
  });
  assert.equal(emptyDay.ok, false);
  if (!emptyDay.ok) assert.equal(emptyDay.field, 'billingDay');

  const outOfRangeDay = buildValidatedSubscription({
    provider: 'Netflix',
    monthlyPriceInput: '39,90',
    billingDayInput: '32',
    renewalAlert: true,
    alertDays: 3,
  });
  assert.equal(outOfRangeDay.ok, false);
  if (!outOfRangeDay.ok) assert.equal(outOfRangeDay.field, 'billingDay');
});

test('buildValidatedSubscription supports automatic plan mode and validates planId', () => {
  const planResult = buildValidatedSubscription({
    provider: 'Netflix',
    planId: 'netflix-padrao',
    planName: 'Padrão',
    priceMode: 'plan',
    planMonthlyPrice: 51.9,
    monthlyPriceInput: '',
    billingDayInput: '18',
    renewalAlert: true,
    alertDays: 3,
  });
  assert.equal(planResult.ok, true);
  if (planResult.ok) {
    assert.equal(planResult.subscription.planId, 'netflix-padrao');
    assert.equal(planResult.subscription.planName, 'Padrão');
    assert.equal(planResult.subscription.priceMode, 'plan');
    assert.equal(planResult.subscription.monthlyPrice, 51.9);
  }

  const missingPlan = buildValidatedSubscription({
    provider: 'Netflix',
    planId: null,
    priceMode: 'plan',
    monthlyPriceInput: '51,90',
    billingDayInput: '18',
    renewalAlert: false,
    alertDays: 3,
  });
  assert.equal(missingPlan.ok, false);
  if (!missingPlan.ok) assert.equal(missingPlan.field, 'planId');

  const invalidPlanId = buildValidatedSubscription({
    provider: 'Netflix',
    planId: 'Invalid Plan!',
    priceMode: 'plan',
    planMonthlyPrice: 51.9,
    monthlyPriceInput: '',
    billingDayInput: '18',
    renewalAlert: false,
    alertDays: 3,
  });
  assert.equal(invalidPlanId.ok, false);
  if (!invalidPlanId.ok) assert.equal(invalidPlanId.field, 'planId');
});

test('annual billing date helpers format and validate DD/MM including leap day', () => {
  assert.equal(formatAnnualBillingDateInput('1803'), '18/03');
  assert.equal(formatAnnualBillingDateInput('18'), '18');
  assert.equal(formatAnnualBillingDateInput('18/03a9'), '18/03');
  assert.equal(formatAnnualBillingDate(5, 3), '05/03');

  assert.deepEqual(parseAnnualBillingDate('29/02'), { day: 29, month: 2 });
  assert.deepEqual(parseAnnualBillingDate('18/03'), { day: 18, month: 3 });
  assert.equal(parseAnnualBillingDate('30/02'), null);
  assert.equal(parseAnnualBillingDate('31/04'), null);
  assert.equal(parseAnnualBillingDate('15/13'), null);
  assert.equal(parseAnnualBillingDate('18'), null);
});

test('buildValidatedSubscription validates DD/MM for annual plans and clears billingMonth for monthly plans', () => {
  const annualOk = buildValidatedSubscription({
    provider: 'Prime Video',
    planId: 'prime-anual',
    planName: 'Amazon Prime Anual (12x)',
    priceMode: 'plan',
    billingCycle: 'annual',
    planMonthlyPrice: 13.9,
    monthlyPriceInput: '',
    billingDayInput: '18',
    annualBillingDateInput: '05/03',
    renewalAlert: true,
    alertDays: 3,
  });
  assert.equal(annualOk.ok, true);
  if (annualOk.ok) {
    assert.equal(annualOk.subscription.billingCycle, 'annual');
    assert.equal(annualOk.subscription.billingDay, 5);
    assert.equal(annualOk.subscription.billingMonth, 3);
  }

  const annualInvalidDate = buildValidatedSubscription({
    provider: 'Prime Video',
    planId: 'prime-anual',
    planName: 'Amazon Prime Anual (12x)',
    priceMode: 'plan',
    billingCycle: 'annual',
    planMonthlyPrice: 13.9,
    monthlyPriceInput: '',
    billingDayInput: '18',
    annualBillingDateInput: '18',
    renewalAlert: true,
    alertDays: 3,
  });
  assert.equal(annualInvalidDate.ok, false);
  if (!annualInvalidDate.ok) assert.equal(annualInvalidDate.field, 'billingDay');

  const monthlyClearsMonth = buildValidatedSubscription({
    provider: 'Prime Video',
    planId: 'prime-mensal',
    planName: 'Amazon Prime Mensal',
    priceMode: 'plan',
    billingCycle: 'monthly',
    planMonthlyPrice: 19.9,
    monthlyPriceInput: '',
    billingDayInput: '18',
    annualBillingDateInput: '05/03',
    renewalAlert: true,
    alertDays: 3,
  });
  assert.equal(monthlyClearsMonth.ok, true);
  if (monthlyClearsMonth.ok) {
    assert.equal(monthlyClearsMonth.subscription.billingCycle, 'monthly');
    assert.equal(monthlyClearsMonth.subscription.billingDay, 18);
    assert.equal(monthlyClearsMonth.subscription.billingMonth, null);
  }
});
