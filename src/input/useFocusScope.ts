import { useCallback, useEffect, useRef, useState } from 'react';
import { useController } from './ControllerProvider';
import type { Direction, FocusScopeConfig, ScopeRef } from './types';

type ScopeInput = Omit<FocusScopeConfig, 'focusedId' | 'setFocusedId'> & {
  initial?: string | null;
};

export type FocusApi = {
  focusedId: string | null;
  focus: (id: string) => void;
  isFocused: (id: string) => boolean;
};

/**
 * Registers a screen-specific focus scope. While this scope is active, the four
 * bike buttons call the handlers supplied here, so every screen defines its own
 * button behaviour.
 */
export function useFocusScope(input: ScopeInput): FocusApi {
  const { registerScope } = useController();
  const [focusedId, setFocusedIdState] = useState<string | null>(input.initial ?? input.order[0] ?? null);
  const { id, priority, order, onEnter, onBack, onMove, onFocusChange } = input;

  const focus = useCallback(
    (next: string) => {
      setFocusedIdState(next);
      onFocusChange?.(next);
    },
    [onFocusChange],
  );

  const scopeRef: ScopeRef = useRef<FocusScopeConfig>({} as FocusScopeConfig);
  scopeRef.current = {
    id,
    priority,
    order,
    focusedId,
    setFocusedId: setFocusedIdState,
    onEnter,
    onBack,
    onMove,
    onFocusChange,
  };

  useEffect(() => registerScope(scopeRef), [registerScope, id, priority]);

  useEffect(() => {
    if (focusedId && !order.includes(focusedId)) setFocusedIdState(order[0] ?? null);
  }, [focusedId, order]);

  return { focusedId, focus, isFocused: (itemId: string) => focusedId === itemId };
}

export type { Direction };
