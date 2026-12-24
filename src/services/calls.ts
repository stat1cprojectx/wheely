import { AppState, Linking, PermissionsAndroid, type NativeEventSubscription } from 'react-native';
import { useAppStore } from '../store/appStore';
import { isCallLive, useCallStore } from '../store/callStore';
import { phoneCalls } from './phone';

let returnWatch: NativeEventSubscription | null = null;

function stopWatching() {
  returnWatch?.remove();
  returnWatch = null;
}

/** Ends the music pause once the rider comes back from the phone app. */
function watchForReturn() {
  stopWatching();
  let left = false;
  returnWatch = AppState.addEventListener('change', (state) => {
    if (state !== 'active') {
      left = true;
      return;
    }
    if (!left) return;
    stopWatching();
    if (useCallStore.getState().status === 'dialer') useCallStore.getState().end();
  });
}

/** Comparable form of a number: digits only, ignoring the country/trunk prefix. */
export function phoneKey(number: string) {
  return number.replace(/\D/g, '').slice(-10);
}

/**
 * Calls straight away when Wheely has the permission. Otherwise (Expo Go, or
 * calls not set up) opens the rider's phone app with the number filled in.
 */
export async function dialContact({ name, number }: { name: string; number: string }) {
  const dialable = number.replace(/[^\d+*#,;]/g, '');
  if (!dialable) throw new Error('This contact has no number that can be dialled.');
  if (isCallLive(useCallStore.getState().status)) throw new Error('Already on a call.');
  const phone = phoneCalls();
  if (phone && (await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.CALL_PHONE))) {
    useCallStore.getState().setDialled({ name, number });
    if (!phone.call(dialable)) throw new Error('Could not place the call.');
  } else {
    useCallStore.getState().openDialer();
    watchForReturn();
    try {
      await Linking.openURL(`tel:${dialable.replace(/#/g, '%23')}`);
    } catch {
      stopWatching();
      if (useCallStore.getState().status === 'dialer') useCallStore.getState().end();
      throw new Error('Could not open the phone app.');
    }
  }
  useAppStore.getState().setLastContact({ name, number });
}
