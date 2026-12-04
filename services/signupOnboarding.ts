import {
  clearPendingHomeTourUserId,
  clearPendingOnboardingUserId,
  readPendingHomeTourUserId,
  readPendingOnboardingUserId,
  writePendingHomeTourUserId,
  writePendingOnboardingUserId,
} from '@/services/onboardingStorage';
import { initializeUserProfile } from '@/services/repositories/profileRepo';
import type { AuthUser } from '@/types/auth';
import { shouldRequirePostSignupOnboarding, shouldShowHomeWelcomeTour } from '@/utils/onboarding';

export {
  clearPendingHomeTourUserId as finishHomeWelcomeTour,
  clearPendingOnboardingUserId as finishSignupOnboarding,
  writePendingHomeTourUserId as rememberHomeWelcomeTour,
  writePendingOnboardingUserId as rememberPendingSignup,
};

export async function restoreSignupOnboarding(user: AuthUser | null) {
  const [pendingUserId, pendingTourUserId] = await Promise.all([
    readPendingOnboardingUserId(),
    readPendingHomeTourUserId(),
  ]);
  const pending = shouldRequirePostSignupOnboarding(user?.id, pendingUserId);
  const pendingTour = shouldShowHomeWelcomeTour(user?.id, pendingTourUserId, pending);
  if (!pendingTour && pendingTourUserId && !pending) {
    await clearPendingHomeTourUserId();
  }
  if (pending && user) void initializeUserProfile(user.id, user.name);
  return { pending, pendingTour };
}

export async function prepareSignupOnboarding(user: AuthUser, isSignup: boolean): Promise<boolean> {
  const pending = isSignup || shouldRequirePostSignupOnboarding(
    user.id,
    await readPendingOnboardingUserId(),
  );
  if (isSignup) await writePendingOnboardingUserId(user.id);
  if (pending) await initializeUserProfile(user.id, user.name);
  await clearPendingHomeTourUserId();
  return pending;
}
