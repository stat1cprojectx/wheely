import {
  AtkinsonHyperlegible_400Regular,
  AtkinsonHyperlegible_700Bold,
} from '@expo-google-fonts/atkinson-hyperlegible';
import { GeistMono_500Medium, GeistMono_600SemiBold } from '@expo-google-fonts/geist-mono';
import { Lexend_600SemiBold, Lexend_700Bold } from '@expo-google-fonts/lexend';
import { useFonts } from 'expo-font';
import { useKeepAwake } from 'expo-keep-awake';
import { Stack } from 'expo-router/js-stack';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AppErrorBoundary } from '../src/components/AppErrorBoundary';
import { CallHost } from '../src/components/CallHost';
import { MediaBridge } from '../src/components/MediaBridge';
import { MusicAppPicker } from '../src/components/MusicAppPicker';
import { PhoneBridge } from '../src/components/PhoneBridge';
import { ControllerProvider } from '../src/input/ControllerProvider';
import {
  lockSlide,
  moreFromBottom,
  revealFromLeft,
  transitionSpec,
} from '../src/navigation/transitions';

console.log('[Wheely] app/_layout module evaluated');

// Keep the native splash up only until the first React render. If fonts fail or
// hang, the app still renders with fallbacks and we hide the splash ourselves.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  console.log('[Wheely] RootLayout render');
  // A dashboard stays lit: the screen never times out while Wheely is in front.
  useKeepAwake();
  const [fontsLoaded, fontError] = useFonts({
    Lexend_600SemiBold,
    Lexend_700Bold,
    AtkinsonHyperlegible_400Regular,
    AtkinsonHyperlegible_700Bold,
    GeistMono_500Medium,
    GeistMono_600SemiBold,
  });

  useEffect(() => {
    console.log('[Wheely] root layout mounted');
    SplashScreen.hideAsync().catch(() => {});
    const fallback = setTimeout(() => SplashScreen.hideAsync().catch(() => {}), 1500);
    return () => clearTimeout(fallback);
  }, []);

  if (fontError) console.warn('[Wheely] font load failed, using fallback fonts:', fontError);
  if (!fontsLoaded && !fontError) console.log('[Wheely] fonts still loading, rendering with fallbacks');

  return (
    <AppErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <ControllerProvider>
          <Stack
            screenListeners={{ transitionStart: lockSlide }}
            screenOptions={{
              headerShown: false,
              gestureEnabled: false,
              transitionSpec,
              cardStyleInterpolator: revealFromLeft,
            }}
          >
            <Stack.Screen name="index" />
            <Stack.Screen name="navigation" />
            <Stack.Screen name="more" options={{ cardStyleInterpolator: moreFromBottom, cardOverlayEnabled: true }} />
            <Stack.Screen name="contacts" />
            <Stack.Screen name="settings" />
            <Stack.Screen name="controller" />
          </Stack>
          <MusicAppPicker />
          <CallHost />
          <MediaBridge />
          <PhoneBridge />
        </ControllerProvider>
      </GestureHandlerRootView>
    </AppErrorBoundary>
  );
}
