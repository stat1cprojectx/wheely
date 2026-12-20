import type { KeyPressEvent } from 'expo-key-event';
import type { ButtonEvent } from './types';

export const KEY_MAP: Record<string, ButtonEvent> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  Enter: 'enter',
  NumpadEnter: 'enter',
  Space: 'enter',
  Escape: 'back',
  Backspace: 'back',
  Delete: 'back',
};

/** Maps a BLE HID keyboard event (or any hardware key) to a bike button. */
export function mapKeyEvent(event: KeyPressEvent): ButtonEvent | null {
  return KEY_MAP[event.key] ?? null;
}
