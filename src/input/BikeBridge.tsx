import { useEffect } from 'react';
import { AppState, PermissionsAndroid, Platform, type Permission } from 'react-native';
import { getOptionalNativeModule } from '../config/runtime';
import { useAppStore } from '../store/appStore';
import { useCallStore } from '../store/callStore';
import { logEvent } from '../store/logStore';
import { BIKE_BUTTONS, type BikeState } from './bikeButtons';
import { createScreenReclaim } from './bikeScreen';
import type { ButtonEvent } from './types';

type NativeBikeButtons = {
  start: () => void;
  stop: () => void;
  // Missing from builds made before Preview 11.
  setUp?: () => void;
  // Missing from builds made before Preview 13.
  phoneScreen?: () => void;
  addListener(event: 'onLog', listener: (e: { text: string }) => void): { remove: () => void };
  addListener(event: 'onSetup', listener: (e: { step: string }) => void): { remove: () => void };
  addListener(event: 'onButton', listener: (e: { value: number; at?: number }) => void): { remove: () => void };
  addListener(event: 'onState', listener: (e: { state: BikeState }) => void): { remove: () => void };
};

async function allowBluetooth() {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 31) return true;
  const wanted = ['android.permission.BLUETOOTH_CONNECT', 'android.permission.BLUETOOTH_SCAN'] as Permission[];
  const result = await PermissionsAndroid.requestMultiple(wanted);
  return wanted.every((permission) => result[permission] === PermissionsAndroid.RESULTS.GRANTED);
}

const bikeModule = () => getOptionalNativeModule<NativeBikeButtons>('WheelyBikeButtons');

/** Runs the button setup again on the current connection. */
export function setUpBikeAgain() {
  bikeModule()?.setUp?.();
}

/** The bike's own events: it now shows the phone screen, or its own. */
const PHONE_MODE = 0x09;
const BIKE_MODE = 0x0a;
/** The bike can change screens a little after a call does. */
const ASK_AGAIN_MS = 2500;

/** Feeds the handlebar buttons into the controller. Does nothing without the native module. */
export function BikeBridge({ onButton }: { onButton: (event: ButtonEvent) => void }) {
  const enabled = useAppStore((s) => s.hidEnabled);

  useEffect(() => {
    const bike = bikeModule();
    if (!bike || !enabled) return;
    const { setBikeState, setLastKey, addBikeStep } = useAppStore.getState();
    let cancelled = false;
    let again: ReturnType<typeof setTimeout> | undefined;
    const askForButtons = () => {
      logEvent('asking the bike for the phone screen');
      bike.phoneScreen?.();
    };
    const screen = createScreenReclaim({
      askForScreen: () => bike.phoneScreen?.(),
      runSetup: () => bike.setUp?.(),
      log: logEvent,
    });
    const buttons = bike.addListener('onButton', ({ value, at }) => {
      const hex = value.toString(16).padStart(2, '0').toUpperCase();
      setLastKey(`0x${hex}`);
      // The wait is how long the press took to get from Bluetooth to the app.
      const wait = at ? ` (+${Math.max(0, Math.round(Date.now() - at))} ms)` : '';
      const mode = value === PHONE_MODE ? ' phone screen' : value === BIKE_MODE ? ' bike screen' : '';
      logEvent(`bike ${hex}${mode}${wait}`);
      const button = BIKE_BUTTONS[value];
      if (value === BIKE_MODE) screen.left();
      else if (value === PHONE_MODE || button) screen.back();
      // A press is proof of the link, even if a state report was missed.
      setBikeState(screen.isAway() ? 'bike-screen' : 'listening');
      if (button) onButton(button);
    });
    const states = bike.addListener('onState', ({ state }) => {
      // A setup run on the same link reports "listening" before the screen is back.
      if (state !== 'listening') screen.reset();
      const next = screen.isAway() ? 'bike-screen' : state;
      if (next !== useAppStore.getState().bikeState) logEvent(`link: ${next}`);
      setBikeState(next);
    });
    const steps = bike.addListener('onSetup', ({ step }) => {
      logEvent(`setup: ${step}`);
      addBikeStep(step);
      screen.setupStep(step);
    });
    const notes = bike.addListener('onLog', ({ text }) => logEvent(text));
    const calls = useCallStore.subscribe((call, previous) => {
      if (call.status === previous.status) return;
      logEvent(`call: ${call.status}`);
      clearTimeout(again);
      askForButtons();
      again = setTimeout(askForButtons, ASK_AGAIN_MS);
    });
    const front = AppState.addEventListener('change', (state) => logEvent(`app: ${state}`));
    logEvent('app: bike controls started');
    allowBluetooth()
      .then((allowed) => {
        if (cancelled) return;
        if (allowed) bike.start();
        else setBikeState('no-permission');
      })
      .catch(() => setBikeState('no-permission'));
    return () => {
      cancelled = true;
      clearTimeout(again);
      screen.reset();
      calls();
      front.remove();
      bike.stop();
      buttons.remove();
      states.remove();
      steps.remove();
      notes.remove();
      setBikeState(null);
    };
  }, [enabled, onButton]);

  return null;
}
