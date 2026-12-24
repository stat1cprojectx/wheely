import { useEffect } from 'react';
import { AppState } from 'react-native';
import { checkPhoneSetup, phoneCalls, refreshLastContact, usePhoneStore } from '../services/phone';
import { useCallStore } from '../store/callStore';

/** The call log is written a moment after the call ends. */
const CALL_LOG_DELAY_MS = 1500;

/** Feeds real phone calls into the call screens. Renders nothing. */
export function PhoneBridge() {
  const setup = usePhoneStore((s) => s.setup);
  const listening = setup === 'overlay' || setup === 'ready';

  useEffect(() => {
    const refresh = () => {
      checkPhoneSetup()
        .then(refreshLastContact)
        .catch(() => undefined);
      // A call that ended while Wheely wasn't listening must not stay on screen.
      if (phoneCalls()?.state() === 'idle') useCallStore.getState().phoneIdle();
    };
    refresh();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const phone = phoneCalls();
    if (!phone || !listening) return;
    let latest = 0;
    let logTimer: ReturnType<typeof setTimeout> | undefined;
    const sub = phone.addListener('onCall', async ({ state, number }) => {
      const event = ++latest;
      if (state === 'idle') {
        useCallStore.getState().phoneIdle();
        logTimer = setTimeout(() => refreshLastContact().catch(() => undefined), CALL_LOG_DELAY_MS);
        return;
      }
      const name = number ? await phone.contactName(number).catch(() => null) : null;
      // The call may have moved on while the name was being looked up.
      if (event !== latest) return;
      const calls = useCallStore.getState();
      if (state === 'ringing') calls.ring(name, number, true);
      else calls.phoneConnected(name, number);
    });
    phone.start();
    return () => {
      clearTimeout(logTimer);
      sub.remove();
      phone.stop();
    };
  }, [listening]);

  return null;
}
