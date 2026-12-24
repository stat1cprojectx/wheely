import { useEffect } from 'react';
import { AppState } from 'react-native';
import { syncPlaying } from '../services/media';

/** Android has no permission-free "music changed" event, so it is checked. */
const CHECK_MS = 1000;

/** Keeps the media card in step with the phone's music. Renders nothing. */
export function MediaBridge() {
  useEffect(() => {
    syncPlaying();
    const timer = setInterval(syncPlaying, CHECK_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncPlaying();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);

  return null;
}
