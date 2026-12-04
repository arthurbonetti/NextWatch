import assert from 'node:assert/strict';
import test from 'node:test';

import {
  clearPendingRecoveryParams,
  consumePendingRecoveryParams,
  formatRecoveryLinkError,
  hasRecoveryPayload,
  isPasswordRecoveryUrl,
  parseRecoveryUrlParams,
  setPendingRecoveryParams,
} from '../utils/recoveryUrl.ts';

process.env.EXPO_PUBLIC_RECOVERY_URL = 'https://app.test/reset-password';

test('parseRecoveryUrlParams extracts implicit hash tokens and recovery type', () => {
  const url =
    'http://localhost:8080/reset-password#access_token=abc.def.ghi&refresh_token=ref123&expires_in=3600&token_type=bearer&type=recovery';
  const parsed = parseRecoveryUrlParams(url);

  assert.equal(parsed.accessToken, 'abc.def.ghi');
  assert.equal(parsed.refreshToken, 'ref123');
  assert.equal(parsed.type, 'recovery');
  assert.equal(hasRecoveryPayload(parsed), true);
  assert.equal(isPasswordRecoveryUrl(url), false);
});

test('only the exact configured HTTPS callback can hand off a recovery link', () => {
  const rootRecoveryUrl =
    'http://localhost:8080/#access_token=tok1&refresh_token=ref1&type=recovery';
  const otpRecoveryUrl =
    'https://nextwatch.app/?token_hash=hash123&type=recovery';
  const normalUrl = 'http://localhost:8080/explore?q=matrix';

  assert.equal(isPasswordRecoveryUrl(rootRecoveryUrl), false);
  assert.equal(isPasswordRecoveryUrl(otpRecoveryUrl), false);
  assert.equal(isPasswordRecoveryUrl('https://app.test/reset-password?code=once'), true);
  assert.equal(isPasswordRecoveryUrl('nextwatch://reset-password?code=once'), false);
  assert.equal(isPasswordRecoveryUrl('https://foreign.test/reset-password?code=once'), false);
  assert.equal(isPasswordRecoveryUrl('https://app.test/reset-password/other?code=once'), false);
  assert.equal(isPasswordRecoveryUrl(normalUrl), false);
});

test('formatRecoveryLinkError maps expired link errors to a friendly message', () => {
  const expiredUrl =
    'https://app.test/reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';
  const parsed = parseRecoveryUrlParams(expiredUrl);

  assert.equal(isPasswordRecoveryUrl(expiredUrl), true);
  assert.equal(parsed.errorCode, 'otp_expired');
  const message = formatRecoveryLinkError(parsed);
  assert.ok(message && message.includes('expirou'));
});

test('pending recovery handoff buffer stores and consumes params once', () => {
  clearPendingRecoveryParams();
  setPendingRecoveryParams({
    accessToken: 'tok-handoff',
    refreshToken: 'ref-handoff',
    type: 'recovery',
  });

  const first = consumePendingRecoveryParams();
  assert.equal(first?.accessToken, 'tok-handoff');
  assert.equal(first?.refreshToken, 'ref-handoff');

  const second = consumePendingRecoveryParams();
  assert.equal(second, null);
});
