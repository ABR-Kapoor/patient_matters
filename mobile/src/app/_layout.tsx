import '../lib/cryptoPolyfill';
import { useFonts, DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold } from '@expo-google-fonts/dm-sans';
import { ClerkProvider, ClerkLoaded, useAuth } from '@clerk/expo';
import { Slot, useRouter, useSegments } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect } from 'react';
import { ActivityIndicator, View, Platform, Text, AppState, StatusBar } from 'react-native';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import {
  configureDoseNotifications,
  ensureNotificationPermission,
  subscribeToDoseNotificationTaps,
} from '../lib/doseNotifications';
import { LanguageProvider } from '../lib/LanguageContext';
import { NotificationProvider } from '../lib/NotificationContext';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { CallProvider } from '../components/CallProvider';
import { registerPushNotifications, subscribeToPushTokenChanges } from '../lib/pushNotifications';
import { toMobileNotificationHref } from '../lib/notificationRoute';
import VoiceSearchDialog from '../components/VoiceSearchDialog';

export { ErrorBoundary };

const tokenCache = {
  async getToken(key: string) {
    try {
      if (Platform.OS === 'web') return null;
      return await SecureStore.getItemAsync(key);
    } catch (err) {
      return null;
    }
  },
  async saveToken(key: string, value: string) {
    try {
      if (Platform.OS === 'web') return;
      return await SecureStore.setItemAsync(key, value);
    } catch (err) {
      return;
    }
  },
  async clearToken(key: string) {
    try {
      if (Platform.OS === 'web') return;
      return await SecureStore.deleteItemAsync(key);
    } catch (err) {
      return;
    }
  },
};

const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;

SplashScreen.setOptions({ duration: 0, fade: false });

function RootLayoutNav() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!isLoaded) return;
    const inDashboard = segments[0] === '(dashboard)';
    const inAuthOrOnboarding = segments[0] === 'sign-in' || segments[0] === 'onboarding' || segments.length === 0;
    if (isSignedIn && !inDashboard) {
      router.replace('/(dashboard)');
    } else if (!isSignedIn && inDashboard) {
      router.replace('/sign-in');
    }
  }, [isSignedIn, isLoaded, segments]);

  // Initialize notifications asynchronously without blocking startup
  useEffect(() => {
    configureDoseNotifications().catch(() => {});
    ensureNotificationPermission().catch(() => {});
  }, []);

  // Register the Expo push token once the Clerk session is available. The
  // server stores it against the patient uid and uses it for background pushes.
  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    void registerPushNotifications(getToken);
    return subscribeToPushTokenChanges(getToken);
  }, [getToken, isLoaded, isSignedIn]);

  // Push tokens can rotate while the app is killed, and a first registration
  // can fail before the patient profile exists. Retry on every foreground so
  // background/terminated delivery recovers without a reinstall.
  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void registerPushNotifications(getToken);
    });
    return () => subscription.remove();
  }, [getToken, isLoaded, isSignedIn]);

  // Tapping a dose reminder or lifecycle push opens the matching mobile route.
  useEffect(() => {
    if (!isLoaded) return;
    return subscribeToDoseNotificationTaps((url, data) => {
      const href = toMobileNotificationHref(url, data);
      if (href) router.push(href as any);
    });
  }, [isLoaded, router]);


  if (!isLoaded) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f6f7f3' }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return <Slot />;
}

import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

function GlobalStatusBar() {
  const insets = useSafeAreaInsets();
  return (
    <>
      <ExpoStatusBar style="light" />
      {Platform.OS === 'android' && (
        <StatusBar barStyle="light-content" backgroundColor="#048256" translucent={false} />
      )}
      {insets.top > 0 && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: insets.top,
            backgroundColor: '#048256',
            zIndex: 9999,
            elevation: 9999,
          }}
        />
      )}
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
  });

  if (fontError) {
    console.error("Font load error:", fontError);
  }

  if (!fontsLoaded && !fontError) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f6f7f3' }}>
        <ActivityIndicator size="large" color="#048256" />
      </View>
    );
  }

  if (!publishableKey) {
    return (
      <SafeAreaProvider>
        <GlobalStatusBar />
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f6f7f3', padding: 32 }}>
          <Text style={{ fontSize: 18, fontWeight: '700', color: '#0F172A', marginBottom: 8, textAlign: 'center' }}>
            Configuration Error
          </Text>
          <Text style={{ fontSize: 14, color: '#64748B', textAlign: 'center', lineHeight: 20 }}>
            Missing Clerk publishable key (EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY).{'\n\n'}
            Add this key to your EAS build secrets and rebuild the app.
          </Text>
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
          <ClerkLoaded>
            <LanguageProvider>
              <NotificationProvider>
                <CallProvider>
                  <RootLayoutNav />
                  <VoiceSearchDialog />
                </CallProvider>
              </NotificationProvider>
            </LanguageProvider>
          </ClerkLoaded>
        </ClerkProvider>
      </ErrorBoundary>
      <GlobalStatusBar />
    </SafeAreaProvider>
  );
}
