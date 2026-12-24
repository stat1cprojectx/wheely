import { useEffect } from 'react';
import { BackHandler, Keyboard } from 'react-native';
import { consumeCallBack, useCallStore } from '../store/callStore';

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
  const changedAt = useCallStore((s) => s.changedAt);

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

  // For screens without a Back handler of their own. Handlers added later run
  // first, so screens that have one call consumeCallBack themselves.
  const called = changedAt > 0;
  useEffect(() => {
    if (!called) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', consumeCallBack);
    return () => sub.remove();
  }, [called]);

  return null;
}
