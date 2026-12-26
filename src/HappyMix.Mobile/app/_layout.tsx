import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ApiError } from '../src/api';
import { forgetScreens, keepScreens, restore } from '../src/keep';
import { start, useSettings } from '../src/session';
import { useTheme } from '../src/theme';
import { ToastProvider } from '../src/ui';

void SplashScreen.preventAutoHideAsync();

const queries = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      // Going back to a screen shows it as it was at once, while it asks whether something changed.
      gcTime: 2 * 3_600_000,
      // The server's "no" stays a no; only a bad connection is worth another try.
      retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
});

export default function Root() {
  const { status } = useSettings();
  const { dark, colors } = useTheme();
  useEffect(() => {
    void restore(queries).then(start);
    if (Platform.OS === 'web') return;
    const watch = AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
    return () => watch.remove();
  }, []);
  useEffect(() => {
    if (status !== 'starting') void SplashScreen.hideAsync();
    // Nothing of one person stays for the next one.
    if (status === 'out') {
      queries.clear();
      forgetScreens();
    }
    if (status === 'in') return keepScreens(queries);
  }, [status]);
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.bg);
  }, [colors.bg]);
  if (status === 'starting') return null;
  return (
    <GestureHandlerRootView>
      <SafeAreaProvider>
        <QueryClientProvider client={queries}>
          <ToastProvider>
            <StatusBar style={dark ? 'light' : 'dark'} />
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
              <Stack.Protected guard={status === 'in'}>
                <Stack.Screen name="(server)" />
              </Stack.Protected>
              <Stack.Protected guard={status === 'out'}>
                <Stack.Screen name="sign-in" />
              </Stack.Protected>
              <Stack.Screen name="signed-in" />
            </Stack>
          </ToastProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
