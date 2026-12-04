import { Fraunces_600SemiBold } from '@expo-google-fonts/fraunces/600SemiBold';
import { Fraunces_700Bold } from '@expo-google-fonts/fraunces/700Bold';
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { QueryClientProvider } from '@tanstack/react-query';
import { FontDisplay, useFonts } from 'expo-font';
import * as Linking from 'expo-linking';
import { router, Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef } from 'react';
import { Platform, StatusBar, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import 'react-native-reanimated';

import { ModalPortalProvider } from '@/components/atoms/ModalPortal';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { RenewalRemindersProvider } from '@/contexts/RenewalRemindersContext';
import { ThemeProvider, useTheme } from '@/contexts/ThemeContext';
import '@/services/personalRatingCache';
import { queryClient } from '@/services/queryClient';
import { patchWebScrollViewRejectionWarning } from '@/utils/patchWebScrollView';
import {
  isPasswordRecoveryUrl,
  parseRecoveryUrlParams,
  setPendingRecoveryParams,
} from '@/utils/recoveryUrl';

patchWebScrollViewRejectionWarning();
if (Platform.OS !== 'web') {
  void SplashScreen.preventAutoHideAsync().catch(() => {});
}

const APP_FONTS = {
  ...MaterialIcons.font,
  Fraunces_600SemiBold: { uri: Fraunces_600SemiBold, display: FontDisplay.SWAP },
  Fraunces_700Bold: { uri: Fraunces_700Bold, display: FontDisplay.SWAP },
  PlusJakartaSans_400Regular: { uri: PlusJakartaSans_400Regular, display: FontDisplay.SWAP },
  PlusJakartaSans_500Medium: { uri: PlusJakartaSans_500Medium, display: FontDisplay.SWAP },
  PlusJakartaSans_600SemiBold: { uri: PlusJakartaSans_600SemiBold, display: FontDisplay.SWAP },
  PlusJakartaSans_700Bold: { uri: PlusJakartaSans_700Bold, display: FontDisplay.SWAP },
};

export const unstable_settings = {
  anchor: '(tabs)',
};

function RecoveryLinkGuard() {
  const { isPasswordRecovery, authReady } = useAuth();
  const pathname = usePathname();
  const incomingUrl = Linking.useURL();
  const handledUrl = useRef<string | null>(null);

  useEffect(() => {
    const webHref = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : null;
    const candidateUrl = incomingUrl ?? webHref;

    if (candidateUrl !== handledUrl.current && isPasswordRecoveryUrl(candidateUrl)) {
      handledUrl.current = candidateUrl;
      if (pathname === '/reset-password') return;
      const parsed = parseRecoveryUrlParams(candidateUrl);
      setPendingRecoveryParams(parsed);
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        try {
          window.history.replaceState(null, '', '/reset-password');
        } catch {
          // Ignora falha ao atualizar URL
        }
      }
      router.replace('/(auth)/reset-password');
      return;
    }

    if (authReady && isPasswordRecovery && pathname !== '/reset-password') {
      router.replace('/(auth)/reset-password');
    }
  }, [authReady, incomingUrl, isPasswordRecovery, pathname]);

  return null;
}

function RootLayoutShell() {
  const { colors, isDark, themeReady } = useTheme();
  const isWeb = Platform.OS === 'web';
  const [fontsLoaded, fontError] = useFonts(APP_FONTS);

  useEffect(() => {
    if (!isWeb && (fontsLoaded || fontError) && themeReady) {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError, isWeb, themeReady]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const root = document.documentElement;
    root.lang = 'pt-BR';
    root.style.setProperty('-webkit-font-smoothing', 'antialiased');
    root.style.setProperty('-moz-osx-font-smoothing', 'grayscale');

    const styleId = 'nextwatch-web-focus-styles';
    if (!document.getElementById(styleId)) {
      const styleEl = document.createElement('style');
      styleEl.id = styleId;
      styleEl.textContent = `
        :root {
          --nw-focus-ring: #9C5A14;
        }
        @media (prefers-color-scheme: dark) {
          :root {
            --nw-focus-ring: #F2AE30;
          }
        }
        *:focus:not(:focus-visible) {
          outline: none !important;
        }
        input:focus,
        textarea:focus {
          outline: none !important;
        }
        button:focus-visible,
        a:focus-visible,
        [role="button"]:focus-visible,
        [role="tab"]:focus-visible,
        [role="radio"]:focus-visible,
        [role="checkbox"]:focus-visible,
        [role="switch"]:focus-visible {
          outline: 2px solid var(--nw-focus-ring, #9C5A14);
          outline-offset: 2px;
        }
        [role="button"]:not([aria-disabled="true"]),
        [role="tab"]:not([aria-disabled="true"]),
        [role="radio"]:not([aria-disabled="true"]),
        [role="checkbox"]:not([aria-disabled="true"]),
        [role="switch"]:not([aria-disabled="true"]) {
          cursor: pointer;
        }
        [aria-disabled="true"] {
          cursor: not-allowed;
        }
      `;
      document.head.appendChild(styleEl);
    }
  }, []);

  if (!isWeb && ((!fontsLoaded && !fontError) || !themeReady)) {
    return null;
  }

  return (
    <GestureHandlerRootView style={[styles.root, { backgroundColor: colors.bgPrimary }]}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <RecoveryLinkGuard />
            <RenewalRemindersProvider>
              <ModalPortalProvider>
                <Stack
                  screenOptions={{
                    headerShown: false,
                    contentStyle: { backgroundColor: colors.bgPrimary },
                  }}>
                  <Stack.Screen name="(auth)/login" options={{ headerShown: false }} />
                  <Stack.Screen name="(auth)/register" options={{ headerShown: false }} />
                  <Stack.Screen name="(auth)/reset-password" options={{ headerShown: false }} />
                  <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
                  <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                  <Stack.Screen name="draw-history" options={{ headerShown: false }} />
                  <Stack.Screen name="edit-profile" options={{ headerShown: false }} />
                  <Stack.Screen name="title/[id]" options={{ headerShown: false }} />
                </Stack>
              </ModalPortalProvider>
            </RenewalRemindersProvider>
          </AuthProvider>
        </QueryClientProvider>
        <StatusBar
          barStyle={isDark ? 'light-content' : 'dark-content'}
          backgroundColor={colors.bgPrimary}
        />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <RootLayoutShell />
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
