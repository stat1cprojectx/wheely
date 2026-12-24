import { Linking, PermissionsAndroid, Platform, type Permission } from 'react-native';
import { create } from 'zustand';
import { getOptionalNativeModule } from '../config/runtime';
import { useAppStore } from '../store/appStore';

export type PhoneState = 'idle' | 'ringing' | 'offhook';

type NativePhoneCalls = {
  start: () => void;
  stop: () => void;
  state: () => PhoneState | null;
  call: (number: string) => boolean;
  answer: () => boolean;
  hangUp: () => boolean;
  contactName: (number: string) => Promise<string | null>;
  lastCall: () => Promise<{ number: string; name: string | null } | null>;
  canDrawOverlays: () => boolean;
  openOverlaySettings: () => boolean;
  addListener(
    event: 'onCall',
    listener: (e: { state: PhoneState; number: string | null }) => void,
  ): { remove: () => void };
};

/** Null in Expo Go and in builds made before the module existed. */
export const phoneCalls = () =>
  Platform.OS === 'android' ? getOptionalNativeModule<NativePhoneCalls>('WheelyPhoneCalls') : null;

const PERMISSIONS = [
  'android.permission.READ_PHONE_STATE',
  'android.permission.READ_CALL_LOG',
  'android.permission.CALL_PHONE',
  'android.permission.ANSWER_PHONE_CALLS',
  'android.permission.READ_CONTACTS',
] as Permission[];

/** What is still missing before real calls work; 'unavailable' without the module. */
export type PhoneSetup = 'unavailable' | 'permissions' | 'overlay' | 'ready';

export const usePhoneStore = create<{ setup: PhoneSetup }>()(() => ({ setup: 'unavailable' }));

export async function checkPhoneSetup() {
  const phone = phoneCalls();
  if (!phone) return;
  const granted = await Promise.all(PERMISSIONS.map((permission) => PermissionsAndroid.check(permission)));
  const setup = !granted.every(Boolean) ? 'permissions' : !phone.canDrawOverlays() ? 'overlay' : 'ready';
  usePhoneStore.setState({ setup });
}

/** Asks for the next missing piece. Needs a touch on the phone, once. */
export async function setUpPhoneCalls() {
  const phone = phoneCalls();
  if (!phone) return;
  if (usePhoneStore.getState().setup === 'overlay') {
    phone.openOverlaySettings();
    return;
  }
  const result = await PermissionsAndroid.requestMultiple(PERMISSIONS);
  // Android stops asking after two refusals; the app's settings page still can.
  if (Object.values(result).includes(PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN)) await Linking.openSettings();
  await checkPhoneSetup();
}

/** Takes "last contacted" from the phone's call log, so it covers all calls. */
export async function refreshLastContact() {
  const phone = phoneCalls();
  const entry = await phone?.lastCall();
  if (!phone || !entry) return;
  const name = entry.name || (await phone.contactName(entry.number)) || entry.number;
  useAppStore.getState().setLastContact({ name, number: entry.number });
}
