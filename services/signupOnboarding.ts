import {
  clearPendingOnboardingUserId,
  readPendingOnboardingUserId,
  writePendingOnboardingUserId,
} from '@/services/onboardingStorage';
import { initializeUserProfile } from '@/services/repositories/profileRepo';
import type { AuthUser } from '@/types/auth';
import { shouldRequirePostSignupOnboarding } from '@/utils/onboarding';

export {
  clearPendingOnboardingUserId as finishSignupOnboarding,
  writePendingOnboardingUserId as rememberPendingSignup,
};

export async function restoreSignupOnboarding(user: AuthUser | null) {
  const pending = shouldRequirePostSignupOnboarding(user?.id, await readPendingOnboardingUserId());
  if (pending && user) void initializeUserProfile(user.id, user.name);
  return pending;
}

export async function prepareSignupOnboarding(user: AuthUser, isSignup: boolean): Promise<boolean> {
  const pending = isSignup || shouldRequirePostSignupOnboarding(
    user.id,
    await readPendingOnboardingUserId(),
  );
  if (isSignup) await writePendingOnboardingUserId(user.id);
  if (pending) await initializeUserProfile(user.id, user.name);
  return pending;
}
