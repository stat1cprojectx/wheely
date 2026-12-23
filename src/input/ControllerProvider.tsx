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
import { callInputBlocked, isCallLive, useCallStore, type CallFocus } from '../store/callStore';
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
    if (!active && !onCall) return;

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
    if (callInputBlocked()) return;
    if (!onCall && slideLocked()) return;

    // A live call is handled here, so it behaves the same on every screen.
    // Ringing takes all buttons; once answered, Hang up joins the screen's order.
    const ringing = call.status === 'incoming';
    const focusedId = call.focus ? `call-${call.focus}` : (config?.focusedId ?? null);

    if (event === 'back') {
      if (onCall) call.end();
      else config?.onBack?.();
      return;
    }

    if (event === 'up' || event === 'down') {
      if (!onCall && config?.onMove?.(event, config.focusedId) === true) return;
      let order = config?.order ?? [];
      if (ringing) order = ['call-answer', 'call-hangup'];
      // Screens may place Hang up themselves; otherwise it comes last.
      else if (onCall && !order.includes('call-hangup')) order = [...order, 'call-hangup'];
      if (order.length === 0) return;
      const current = focusedId ? order.indexOf(focusedId) : -1;
      const step = event === 'down' ? 1 : -1;
      const next = order[(current + step + order.length) % order.length];
      if (onCall && next.startsWith('call-')) {
        call.setFocus(next.slice('call-'.length) as CallFocus);
        return;
      }
      if (onCall) call.setFocus(null);
      config?.setFocusedId(next);
      config?.onFocusChange?.(next);
      return;
    }

    if (onCall) {
      if (focusedId === 'call-answer') return call.answer();
      if (focusedId === 'call-hangup') return call.end();
      if (ringing) return;
    }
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
