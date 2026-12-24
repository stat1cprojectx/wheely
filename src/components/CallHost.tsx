import { usePathname } from 'expo-router';
import { useEffect } from 'react';
import { Keyboard } from 'react-native';
import { releaseRinging, useCallStore } from '../store/callStore';

type Speech = typeof import('expo-speech');

/** Loaded on demand: a dev build made before this module was added lacks it. */
function speech(): Speech | null {
  try {
    return require('expo-speech') as Speech;
  } catch {
    return null;
  }
}

/** App-wide effects of a call. Renders nothing. */
export function CallHost() {
  const status = useCallStore((s) => s.status);
  const ringId = useCallStore((s) => s.ringId);
  const pathname = usePathname();

  // Say who is calling while it rings, so the rider needn't look down.
  useEffect(() => {
    if (status !== 'incoming') return;
    // An open keyboard would keep the bike buttons from reaching the call.
    Keyboard.dismiss();
    const tts = speech();
    tts?.speak(`Call from ${useCallStore.getState().name}`, { language: 'en-IN' });
    return () => {
      void tts?.stop();
    };
  }, [status, ringId]);

  // Answer is offered once; a new screen starts on its own button.
  useEffect(() => releaseRinging(), [pathname]);

  return null;
}
