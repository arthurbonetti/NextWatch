import assert from 'node:assert/strict';
import test from 'node:test';

import {
  extractFirstName,
  MAX_ONBOARDING_USER_ID_LENGTH,
  normalizePendingOnboardingUserId,
  shouldRequirePostSignupOnboarding,
  shouldShowHomeWelcomeTour,
} from '../utils/onboarding.ts';

test('normalizePendingOnboardingUserId accepts valid IDs, trims whitespace, and rejects invalid inputs', () => {
  assert.equal(normalizePendingOnboardingUserId('user-123'), 'user-123');
  assert.equal(normalizePendingOnboardingUserId('  550e8400-e29b-41d4-a716-446655440000  '), '550e8400-e29b-41d4-a716-446655440000');

  assert.equal(normalizePendingOnboardingUserId(''), null);
  assert.equal(normalizePendingOnboardingUserId('   '), null);
  assert.equal(normalizePendingOnboardingUserId(null), null);
  assert.equal(normalizePendingOnboardingUserId(undefined), null);
  assert.equal(normalizePendingOnboardingUserId(12345), null);

  const exactMax = 'a'.repeat(MAX_ONBOARDING_USER_ID_LENGTH);
  assert.equal(normalizePendingOnboardingUserId(exactMax), exactMax);
  const overMax = 'a'.repeat(MAX_ONBOARDING_USER_ID_LENGTH + 1);
  assert.equal(normalizePendingOnboardingUserId(overMax), null);
});

test('shouldRequirePostSignupOnboarding returns true only for matching valid user IDs', () => {
  assert.equal(shouldRequirePostSignupOnboarding('user-1', 'user-1'), true);
  assert.equal(shouldRequirePostSignupOnboarding(' user-1 ', 'user-1'), true);

  assert.equal(shouldRequirePostSignupOnboarding('user-1', 'user-2'), false);
  assert.equal(shouldRequirePostSignupOnboarding('user-1', null), false);
  assert.equal(shouldRequirePostSignupOnboarding(null, 'user-1'), false);
  assert.equal(shouldRequirePostSignupOnboarding('', ''), false);
  assert.equal(shouldRequirePostSignupOnboarding(undefined, undefined), false);
});

test('extractFirstName extracts the first token and handles empty or blank values', () => {
  assert.equal(extractFirstName('Arthur'), 'Arthur');
  assert.equal(extractFirstName('Arthur Bonetti'), 'Arthur');
  assert.equal(extractFirstName('   Maria   Clara   Silva  '), 'Maria');
  assert.equal(extractFirstName(''), '');
  assert.equal(extractFirstName('   '), '');
  assert.equal(extractFirstName(null), '');
  assert.equal(extractFirstName(undefined), '');
});

test('shouldShowHomeWelcomeTour requires matching user IDs and completed post-signup onboarding', () => {
  assert.equal(shouldShowHomeWelcomeTour('user-1', 'user-1', false), true);
  assert.equal(shouldShowHomeWelcomeTour(' user-1 ', 'user-1', false), true);

  assert.equal(shouldShowHomeWelcomeTour('user-1', 'user-1', true), false);
  assert.equal(shouldShowHomeWelcomeTour('user-1', 'user-2', false), false);
  assert.equal(shouldShowHomeWelcomeTour('user-1', null, false), false);
  assert.equal(shouldShowHomeWelcomeTour(null, 'user-1', false), false);
  assert.equal(shouldShowHomeWelcomeTour('', '', false), false);
});
