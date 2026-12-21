import { useKeyEventListener, type KeyPressEvent, type KeyReleaseEvent } from 'expo-key-event';
import { useCallback, useEffect, useRef } from 'react';
import { useAppStore } from '../store/appStore';
import { mapKeyEvent } from './keyMap';
import type { ButtonEvent } from './types';

/** Loaded only when the native expo-key-event module is available (dev build). */
export function NativeKeyBridge({ onButton }: { onButton: (event: ButtonEvent) => void }) {
  const enabled = useAppStore((s) => s.hidEnabled);
  const textEditing = useAppStore((s) => s.textEditing);
  const setLastKey = useAppStore((s) => s.setLastKey);

  const handler = useCallback(
    (event: KeyPressEvent | KeyReleaseEvent) => {
      if (event.eventType !== 'press') return;
      setLastKey(event.key);
      if (event.repeat) return;
      const button = mapKeyEvent(event as KeyPressEvent);
      if (button) onButton(button);
    },
    [onButton, setLastKey],
  );

  const controls = useKeyEventListener(handler, { listenOnMount: false });
  const controlsRef = useRef(controls);
  controlsRef.current = controls;

  useEffect(() => {
    // Don't let the native key listener steal focus/time keys while typing.
    if (!enabled || textEditing) {
      controlsRef.current.stopListening();
      return;
    }
    controlsRef.current.startListening();
    return () => controlsRef.current.stopListening();
  }, [enabled, textEditing]);

  return null;
}
