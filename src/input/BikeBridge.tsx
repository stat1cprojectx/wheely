import { useEffect } from 'react';
import { PermissionsAndroid, Platform, type Permission } from 'react-native';
import { getOptionalNativeModule } from '../config/runtime';
import { useAppStore } from '../store/appStore';
import { BIKE_BUTTONS, type BikeState } from './bikeButtons';
import type { ButtonEvent } from './types';

type NativeBikeButtons = {
  start: () => void;
  stop: () => void;
  // Missing from builds made before Preview 11.
  setUp?: () => void;
  addListener(event: 'onSetup', listener: (e: { step: string }) => void): { remove: () => void };
  addListener(event: 'onButton', listener: (e: { value: number }) => void): { remove: () => void };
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

/** Feeds the handlebar buttons into the controller. Does nothing without the native module. */
export function BikeBridge({ onButton }: { onButton: (event: ButtonEvent) => void }) {
  const enabled = useAppStore((s) => s.hidEnabled);

  useEffect(() => {
    const bike = bikeModule();
    if (!bike || !enabled) return;
    const { setBikeState, setLastKey, addBikeStep } = useAppStore.getState();
    let cancelled = false;
    const buttons = bike.addListener('onButton', ({ value }) => {
      // A press is proof of the link, even if a state report was missed.
      setBikeState('listening');
      setLastKey(`0x${value.toString(16).padStart(2, '0').toUpperCase()}`);
      const button = BIKE_BUTTONS[value];
      if (button) onButton(button);
    });
    const states = bike.addListener('onState', ({ state }) => setBikeState(state));
    const steps = bike.addListener('onSetup', ({ step }) => addBikeStep(step));
    allowBluetooth()
      .then((allowed) => {
        if (cancelled) return;
        if (allowed) bike.start();
        else setBikeState('no-permission');
      })
      .catch(() => setBikeState('no-permission'));
    return () => {
      cancelled = true;
      bike.stop();
      buttons.remove();
      states.remove();
      steps.remove();
      setBikeState(null);
    };
  }, [enabled, onButton]);

  return null;
}
