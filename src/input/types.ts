import type { MutableRefObject } from 'react';

export type ButtonEvent = 'up' | 'down' | 'enter' | 'back';
export type Direction = 'up' | 'down';

/**
 * Each screen (or overlay) registers one of these. The controller sends button
 * events to the highest-priority scope only, which is how the same four buttons
 * get different meanings on different screens.
 */
export type FocusScopeConfig = {
  id: string;
  priority: number;
  order: string[];
  focusedId: string | null;
  setFocusedId: (id: string | null) => void;
  onEnter?: (id: string | null) => void;
  /** Return true when back was consumed (e.g. overlay closed). */
  onBack?: () => boolean | void;
  /** Return true to override normal up/down focus movement. */
  onMove?: (direction: Direction, focusedId: string | null) => boolean | void;
  onFocusChange?: (id: string) => void;
};

export type ScopeRef = MutableRefObject<FocusScopeConfig>;
