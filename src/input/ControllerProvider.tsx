import * as Haptics from 'expo-haptics';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import { isExpoGo as detectExpoGo } from '../config/runtime';
import { slideLocked } from '../navigation/transitions';
import { playClick } from '../services/media';
import { logEvent } from '../store/logStore';
import { callInputBlocked, isCallLive, releaseRinging, useCallStore, type CallFocus } from '../store/callStore';
import { BikeBridge } from './BikeBridge';
import type { ButtonEvent, ScopeRef } from './types';

type ControllerContextValue = {
  dispatch: (event: ButtonEvent, source?: 'hid' | 'simulator' | 'keyboard') => void;
  registerScope: (ref: ScopeRef) => () => void;
  lastEvent: ButtonEvent | null;
  lastSource: string | null;
  hidAvailable: boolean;
  isExpoGo: boolean;
};

type BridgeProps = { onButton: (event: ButtonEvent) => void };

const ControllerContext = createContext<ControllerContextValue | null>(null);

export function useController() {
  const value = useContext(ControllerContext);
  if (!value) throw new Error('useController must be used inside ControllerProvider');
  return value;
}

class KeyBridgeBoundary extends React.Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function ControllerProvider({ children }: { children: ReactNode }) {
  const scopes = useRef(new Map<string, { ref: ScopeRef; priority: number; seq: number }>());
  const sequence = useRef(0);
  const [lastEvent, setLastEvent] = useState<ButtonEvent | null>(null);
  const [lastSource, setLastSource] = useState<string | null>(null);
  const [hidAvailable, setHidAvailable] = useState(true);
  const [NativeBridge, setNativeBridge] = useState<ComponentType<BridgeProps> | null>(null);
  const isExpoGo = detectExpoGo();

  // expo-key-event throws at import time in Expo Go. Skip it entirely there so
  // the rest of the app (including the on-screen test pad) keeps working.
  useEffect(() => {
    if (isExpoGo) {
      setHidAvailable(false);
      return;
    }
    try {
      const module = require('./NativeKeyBridge') as
        | { NativeKeyBridge?: ComponentType<BridgeProps> }
        | undefined;
      const Bridge = module?.NativeKeyBridge;
      if (!Bridge) {
        setHidAvailable(false);
        return;
      }
      setNativeBridge(() => Bridge);
    } catch {
      setHidAvailable(false);
    }
  }, [isExpoGo]);

  const registerScope = useCallback((ref: ScopeRef) => {
    const id = ref.current.id;
    const entry = { ref, priority: ref.current.priority, seq: sequence.current++ };
    scopes.current.set(id, entry);
    return () => {
      scopes.current.delete(id);
    };
  }, []);

  const dispatch = useCallback((event: ButtonEvent, source = 'hid') => {
    // Arrows/Enter/Back are navigation keys, even while a TextInput is focused.
    // Ordinary typed characters never reach this function (they are not mapped).
    const active = Array.from(scopes.current.values()).sort(
      (a, b) => b.priority - a.priority || b.seq - a.seq,
    )[0];
    const call = useCallStore.getState();
    const onCall = isCallLive(call.status);
    /** Says in the bike log what became of a press. */
    const note = (outcome: string) => {
      if (source === 'hid') logEvent(`press ${event} ${outcome}`);
    };
    if (!active && !onCall) return note('ignored: no screen listening');

    const config = active?.ref.current;
    setLastEvent(event);
    setLastSource(source);

    try {
      void Haptics.impactAsync(
        event === 'enter' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light,
      );
    } catch {
      // Haptics are a nice-to-have on the bike.
    }

    // A double press must not answer then hang up, or hang up then act on the screen.
    if (callInputBlocked()) return note('ignored: call card just changed');
    // The call buttons are handled here, so they behave the same on every screen.
    const onCallButton = onCall && call.focus !== null;
    // Mid-slide, only presses on a call button get through.
    if (slideLocked() && (event === 'back' || !onCallButton)) return note('ignored: screen sliding');
    note(`on ${config?.id ?? 'call card'}`);

    // Silent over a caller's voice, and only for presses that are acted on.
    if (!onCall) playClick(event);

    const focusedId = onCallButton ? `call-${call.focus}` : (config?.focusedId ?? null);

    // Back only changes screen; it never answers or ends a call.
    if (event === 'back') {
      releaseRinging();
      config?.onBack?.();
      return;
    }

    if (event === 'up' || event === 'down') {
      if (!onCallButton && config?.onMove?.(event, config.focusedId) === true) return;
      let order = config?.order ?? [];
      if (onCall) {
        // Screens may place Hang up themselves; otherwise it goes above the bottom button.
        order = [...order];
        if (!order.includes('call-hangup')) {
          const bottom = order.findIndex((id) => id === 'go-back' || id === 'more');
          order.splice(bottom < 0 ? order.length : bottom, 0, 'call-hangup');
        }
        // While ringing the card also has Answer, above Decline.
        if (call.status === 'incoming') order.splice(order.indexOf('call-hangup'), 0, 'call-answer');
      }
      if (order.length === 0) return;
      const current = focusedId ? order.indexOf(focusedId) : -1;
      const step = event === 'down' ? 1 : -1;
      // Coming from a button the call card covers, Down starts at the top.
      const next =
        current < 0
          ? order[step > 0 ? 0 : order.length - 1]
          : order[(current + step + order.length) % order.length];
      if (onCall && next.startsWith('call-')) {
        call.setFocus(next.slice('call-'.length) as CallFocus);
        return;
      }
      if (onCall) call.setFocus(null);
      config?.setFocusedId(next);
      config?.onFocusChange?.(next);
      return;
    }

    if (focusedId === 'call-answer') return call.answer();
    if (focusedId === 'call-hangup') return call.end();
    config?.onEnter?.(config.focusedId);
  }, []);

  const onButton = useCallback((event: ButtonEvent) => dispatch(event, 'hid'), [dispatch]);

  const value = useMemo(
    () => ({ dispatch, registerScope, lastEvent, lastSource, hidAvailable, isExpoGo }),
    [dispatch, registerScope, lastEvent, lastSource, hidAvailable, isExpoGo],
  );

  return (
    <ControllerContext.Provider value={value}>
      {!isExpoGo && <BikeBridge onButton={onButton} />}
      {NativeBridge && (
        <KeyBridgeBoundary>
          <NativeBridge onButton={onButton} />
        </KeyBridgeBoundary>
      )}
      {children}
    </ControllerContext.Provider>
  );
}
