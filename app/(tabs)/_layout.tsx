import { Image } from 'expo-image';
import { Redirect, Tabs, usePathname } from 'expo-router';
import { ComponentProps, useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';

import { BottomFadeScrim } from '@/components/atoms/BottomFadeScrim';
import { UserAvatar } from '@/components/atoms/UserAvatar';
import { Theme } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { HomeTourTargetsProvider, useHomeTourTargets } from '@/contexts/HomeTourTargetsContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useProfile } from '@/hooks/useProfile';
import { TAB_BAR_GAP, TAB_BAR_ITEM_HEIGHT, TAB_BAR_VERTICAL_PADDING } from '@/hooks/useTabBarClearance';
import { isPasswordRecoveryUrl } from '@/utils/recoveryUrl';

const TAB_ITEMS = [
  {
    name: 'index',
    title: 'Início',
    outline: require('@/assets/icons/tabs/home.svg'),
    solid: require('@/assets/icons/tabs/home-solid.svg'),
  },
  {
    name: 'subscriptions',
    title: 'Assinaturas',
    outline: require('@/assets/icons/tabs/subscriptions.svg'),
    solid: require('@/assets/icons/tabs/subscriptions-solid.svg'),
  },
  {
    name: 'explore',
    title: 'Explorar',
    outline: require('@/assets/icons/tabs/explore.svg'),
    solid: require('@/assets/icons/tabs/explore-solid.svg'),
  },
  {
    name: 'my-list',
    title: 'Minhas Listas',
    outline: require('@/assets/icons/tabs/lists.svg'),
    solid: require('@/assets/icons/tabs/lists-solid.svg'),
  },
  {
    name: 'profile',
    title: 'Perfil',
    outline: require('@/assets/icons/tabs/profile.svg'),
    solid: require('@/assets/icons/tabs/profile-solid.svg'),
  },
] as const;

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

function TabBar({ state, descriptors, navigation, insets }: TabBarProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { tabBarDockRef } = useHomeTourTargets();
  const { profile } = useProfile();
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  if (keyboardVisible) return null;

  const bottomOffset = insets.bottom + TAB_BAR_GAP;

  return (
    <View
      style={[
        styles.bar,
        {
          paddingLeft: insets.left + 14,
          paddingRight: insets.right + 14,
          paddingBottom: bottomOffset,
        },
      ]}>
      <BottomFadeScrim color={colors.bgPrimary} height={bottomOffset + 80} style={styles.scrim} />
      <View ref={tabBarDockRef} collapsable={false} style={styles.dock} accessibilityRole="tablist">
        {state.routes.map((route, index) => {
          const item = TAB_ITEMS.find(({ name }) => name === route.name);
          if (!item) return null;

          const focused = state.index === index;
          const { options } = descriptors[route.key];
          const color = focused ? colors.tabBarActiveTint : colors.tabBarInactiveTint;
          const hasAvatar = item.name === 'profile' &&
            (profile?.avatarType === 'preset' || Boolean(profile?.avatarUrl));

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          };

          const onLongPress = () => {
            navigation.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              onLongPress={onLongPress}
              accessibilityRole="tab"
              aria-selected={focused}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? item.title}
              style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}>
              <View style={styles.iconPlate}>
                {focused && <View style={styles.iconPlateActive} />}
                {hasAvatar ? (
                  <UserAvatar
                    name={profile?.name}
                    avatarType={profile?.avatarType}
                    avatarPreset={profile?.avatarPreset}
                    avatarUrl={profile?.avatarUrl}
                    size={28}
                    borderWidth={focused ? 2 : 1}
                    borderColor={color}
                  />
                ) : (
                  <Image
                    source={focused ? item.solid : item.outline}
                    style={styles.icon}
                    tintColor={color}
                    accessible={false}
                  />
                )}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabLayout() {
  const { user, authReady, isPasswordRecovery, needsPostSignupOnboarding } = useAuth();
  const { colors } = useTheme();
  const pathname = usePathname();
  const webRecoveryPending =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    isPasswordRecoveryUrl(window.location.href);

  if (!authReady || webRecoveryPending) return null;
  if (isPasswordRecovery) return <Redirect href="/(auth)/reset-password" />;
  if (!user) {
    if (pathname === '/reset-password') return null;
    return <Redirect href="/(auth)/login" />;
  }
  if (needsPostSignupOnboarding) {
    return <Redirect href="/onboarding/avatar" />;
  }

  return (
    <HomeTourTargetsProvider>
      <Tabs
        tabBar={(props) => <TabBar {...props} />}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.bgPrimary },
        }}>
        {TAB_ITEMS.map(({ name, title }) => (
          <Tabs.Screen key={name} name={name} options={{ title }} />
        ))}
      </Tabs>
    </HomeTourTargetsProvider>
  );
}

const createStyles = (theme: Theme) => ({
  bar: {
    ...StyleSheet.absoluteFill,
    top: undefined,
    pointerEvents: 'box-none' as const,
    alignItems: 'center' as const,
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    top: undefined,
  },
  dock: {
    width: '100%' as const,
    maxWidth: 400,
    flexDirection: 'row' as const,
    paddingVertical: TAB_BAR_VERTICAL_PADDING,
    paddingHorizontal: 4,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: theme.colors.tabBarBorder,
    backgroundColor: theme.colors.tabBarBg,
    boxShadow: theme.isDark ? '0px 6px 18px rgba(0, 0, 0, 0.45)' : '0px 6px 18px rgba(24, 34, 48, 0.18)',
  },
  item: {
    flex: 1,
    minHeight: TAB_BAR_ITEM_HEIGHT,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  iconPlate: {
    width: 64,
    maxWidth: '94%' as const,
    height: 38,
    borderRadius: 19,
    overflow: 'hidden' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  iconPlateActive: {
    ...StyleSheet.absoluteFill,
    backgroundColor: theme.colors.tabBarActiveBg,
  },
  itemPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.96 }],
  },
  icon: { width: 26, height: 26 },
});
