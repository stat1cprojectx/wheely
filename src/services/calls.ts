import { AppState, Linking, type NativeEventSubscription } from 'react-native';
import { useAppStore } from '../store/appStore';
import { useCallStore } from '../store/callStore';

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
 * Opens the rider's phone app with the number filled in. Expo Go has no
 * CALL_PHONE permission, so the call itself is placed from there.
 */
export async function dialContact({ name, number }: { name: string; number: string }) {
  const dialable = number.replace(/[^\d+*#,;]/g, '');
  if (!dialable) throw new Error('This contact has no number that can be dialled.');
  useCallStore.getState().openDialer();
  watchForReturn();
  try {
    await Linking.openURL(`tel:${dialable.replace(/#/g, '%23')}`);
  } catch {
    stopWatching();
    if (useCallStore.getState().status === 'dialer') useCallStore.getState().end();
    throw new Error('Could not open the phone app.');
  }
  useAppStore.getState().setLastContact({ name, number });
}
