import Constants, { AppOwnership, ExecutionEnvironment } from 'expo-constants';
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
import { useAppStore } from '../store/appStore';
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

/** SDK 58 deprecates appOwnership, so check every Expo Go signal. */
function detectExpoGo() {
  const constants = Constants as typeof Constants & {
    expoGoConfig?: unknown;
    expoVersion?: string | null;
  };
  return (
    constants.appOwnership === AppOwnership.Expo ||
    constants.expoGoConfig != null ||
    constants.expoVersion != null
  );
}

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

  console.log('[Wheely] controller env', {
    appOwnership: Constants.appOwnership,
    executionEnvironment: Constants.executionEnvironment,
    isStoreClient: Constants.executionEnvironment === ExecutionEnvironment.StoreClient,
    isExpoGo,
  });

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
    // While typing a destination, let keys reach the TextInput instead of the focus engine.
    if (source === 'hid' && useAppStore.getState().textEditing && event !== 'back') return;

    const active = Array.from(scopes.current.values()).sort(
      (a, b) => b.priority - a.priority || b.seq - a.seq,
    )[0];
    if (!active) return;

    const config = active.ref.current;
    setLastEvent(event);
    setLastSource(source);

    try {
      void Haptics.impactAsync(
        event === 'enter' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light,
      );
    } catch {
      // Haptics are a nice-to-have on the bike.
    }

    if (event === 'back') {
      config.onBack?.();
      return;
    }

    if (event === 'up' || event === 'down') {
      if (config.onMove?.(event, config.focusedId) === true) return;
      const order = config.order;
      if (order.length === 0) return;
      const current = config.focusedId ? order.indexOf(config.focusedId) : -1;
      const step = event === 'down' ? 1 : -1;
      const nextIndex = (current + step + order.length) % order.length;
      const next = order[nextIndex];
      config.setFocusedId(next);
      config.onFocusChange?.(next);
      return;
    }

    config.onEnter?.(config.focusedId);
  }, []);

  const onButton = useCallback((event: ButtonEvent) => dispatch(event, 'hid'), [dispatch]);

  const value = useMemo(
    () => ({ dispatch, registerScope, lastEvent, lastSource, hidAvailable, isExpoGo }),
    [dispatch, registerScope, lastEvent, lastSource, hidAvailable, isExpoGo],
  );

  return (
    <ControllerContext.Provider value={value}>
      {NativeBridge && (
        <KeyBridgeBoundary>
          <NativeBridge onButton={onButton} />
        </KeyBridgeBoundary>
      )}
      {children}
    </ControllerContext.Provider>
  );
}
