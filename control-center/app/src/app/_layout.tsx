import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LockScreen } from '../components/LockScreen';
import { ToastHost } from '../components/Toast';
import { pushSupported } from '../services/push';
import { deviceAuthInfo } from '../services/security';
import { noteActivity, useAppRuntime } from '../services/useAppRuntime';
import { app, initApp, useApp } from '../state/app';
import { ThemeProvider, useTheme } from '../theme/ThemeProvider';

export default function RootLayout() {
  useEffect(() => {
    void deviceAuthInfo().then((i) => initApp(i.secured));
  }, []);
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Gate />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function Gate() {
  const { c, scheme } = useTheme();
  const ready = useApp((s) => s.ready);
  const paired = useApp((s) => !!s.serverUrl);
  const locked = useApp((s) => s.locked);
  useAppRuntime();

  // After pairing, explain and ask for notification permission once.
  useEffect(() => {
    if (ready && paired && pushSupported && !app.get().settings.pushPrompted) {
      const t = setTimeout(() => router.push('/push-intro'), 300);
      return () => clearTimeout(t);
    }
  }, [ready, paired]);

  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={c.primary} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }} onTouchStart={noteActivity}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Protected guard={!paired}>
          <Stack.Screen name="pair" />
        </Stack.Protected>
        <Stack.Protected guard={paired}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="approval/[id]/index" />
          <Stack.Screen name="approval/[id]/confirm" options={{ presentation: 'fullScreenModal' }} />
          <Stack.Screen name="event/[id]" />
          <Stack.Screen name="team/[team]" />
          <Stack.Screen name="activity" />
          <Stack.Screen name="control" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="push-intro" options={{ presentation: 'modal' }} />
        </Stack.Protected>
      </Stack>
      <ToastHost />
      {paired && locked ? <LockScreen /> : null}
    </View>
  );
}
