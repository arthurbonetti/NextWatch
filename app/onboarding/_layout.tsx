import { Redirect, Stack } from 'expo-router';

import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';

export default function OnboardingLayout() {
  const { user, authReady, isPasswordRecovery, needsPostSignupOnboarding } = useAuth();
  const { colors } = useTheme();

  if (!authReady) return null;
  if (isPasswordRecovery) return <Redirect href="/(auth)/reset-password" />;
  if (!user) return <Redirect href="/(auth)/login" />;
  if (!needsPostSignupOnboarding) return <Redirect href="/(tabs)" />;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bgPrimary },
        animation: 'slide_from_right',
      }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="avatar" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="theme" options={{ headerShown: false, gestureEnabled: true }} />
      <Stack.Screen name="streaming" options={{ headerShown: false, gestureEnabled: true }} />
    </Stack>
  );
}
