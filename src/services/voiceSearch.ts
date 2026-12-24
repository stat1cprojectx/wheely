import { getOptionalNativeModule, hasNativeModule, isExpoGo } from '../config/runtime';
import type {
  ExpoSpeechRecognitionErrorEvent,
  ExpoSpeechRecognitionOptions,
  ExpoSpeechRecognitionResultEvent,
} from 'expo-speech-recognition';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import { setVoiceListening } from './media';

export type VoiceAvailability = 'ready' | 'expo-go' | 'stale-build';

type NativeBluetoothMic = {
  isBluetoothHeadsetConnected(): boolean;
  startBluetoothSco(): boolean;
  stopBluetoothSco(): void;
};

type SpeechModule = {
  isRecognitionAvailable(): boolean;
  requestPermissionsAsync(): Promise<{ granted: boolean }>;
  start(options: ExpoSpeechRecognitionOptions): void;
  stop(): void;
  abort(): void;
  addListener(eventName: string, listener: (event: any) => void): { remove(): void };
};

let cachedMic: NativeBluetoothMic | null | undefined;
let cachedSpeech: SpeechModule | null | undefined;

function getBluetoothMic(): NativeBluetoothMic | null {
  if (cachedMic !== undefined) return cachedMic;
  if (Platform.OS !== 'android' || isExpoGo() || !hasNativeModule('BluetoothMicModule')) {
    cachedMic = null;
    return null;
  }
  cachedMic = getOptionalNativeModule<NativeBluetoothMic>('BluetoothMicModule');
  return cachedMic;
}

export function getVoiceAvailability(): VoiceAvailability {
  if (isExpoGo()) return 'expo-go';
  if (!hasNativeModule('ExpoSpeechRecognition')) return 'stale-build';
  return 'ready';
}

/**
 * `expo-speech-recognition` calls requireNativeModule at import time, which
 * throws in Expo Go or an outdated dev client. Check the native module first so
 * we never even evaluate that JS package when it isn't installed.
 */
function getSpeechModule(): SpeechModule | null {
  if (cachedSpeech !== undefined) return cachedSpeech;
  if (Platform.OS === 'web' || getVoiceAvailability() !== 'ready') {
    cachedSpeech = null;
    return null;
  }
  try {
    cachedSpeech = (require('expo-speech-recognition') as { ExpoSpeechRecognitionModule: SpeechModule })
      .ExpoSpeechRecognitionModule;
  } catch {
    cachedSpeech = null;
  }
  return cachedSpeech;
}

export function isVoiceSearchSupported() {
  try {
    return getVoiceAvailability() === 'ready' && (getSpeechModule()?.isRecognitionAvailable() ?? false);
  } catch {
    return false;
  }
}

type VoiceSearchOptions = {
  onPartial: (transcript: string) => void;
  onFinal: (transcript: string) => void;
};

export function useVoiceSearch({ onPartial, onFinal }: VoiceSearchOptions) {
  const [listening, setListening] = useState(false);

  useEffect(() => {
    setVoiceListening(listening);
    return () => setVoiceListening(false);
  }, [listening]);
  const [headsetConnected, setHeadsetConnected] = useState(false);
  const [bluetoothMic, setBluetoothMic] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [availability] = useState(getVoiceAvailability);
  const [supported] = useState(isVoiceSearchSupported);
  const callbacksRef = useRef({ onPartial, onFinal });
  callbacksRef.current = { onPartial, onFinal };
  const scoActiveRef = useRef(false);

  const releaseSco = useCallback(() => {
    if (!scoActiveRef.current) return;
    scoActiveRef.current = false;
    try {
      getBluetoothMic()?.stopBluetoothSco();
    } catch {
      // Best-effort cleanup.
    }
  }, []);

  const stop = useCallback(() => {
    try {
      getSpeechModule()?.stop();
    } catch {
      releaseSco();
      setListening(false);
    }
  }, [releaseSco]);

  const abort = useCallback(() => {
    try {
      getSpeechModule()?.abort();
    } catch {
      // Ignore when no session is active.
    }
    releaseSco();
    setListening(false);
  }, [releaseSco]);

  const start = useCallback(async () => {
    const speech = getSpeechModule();
    if (availability === 'expo-go') {
      setError('Voice search requires a dev build. Run npm run android, then open search in the installed app.');
      return;
    }
    if (availability === 'stale-build') {
      setError('Rebuild the app to enable voice search (npm run android).');
      return;
    }
    if (!speech || !supported) {
      setError('Voice recognition is unavailable on this device.');
      return;
    }
    setError(null);
    try {
      const permission = await speech.requestPermissionsAsync();
      if (!permission.granted) {
        setError('Microphone permission is required for voice search.');
        return;
      }
    } catch {
      setError('Microphone permission is required for voice search.');
      return;
    }

    const mic = getBluetoothMic();
    const connected = mic?.isBluetoothHeadsetConnected() ?? false;
    setHeadsetConnected(connected);
    setBluetoothMic(false);
    if (connected && mic) {
      if (Platform.OS === 'android' && Number(Platform.Version) >= 31) {
        try {
          await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT);
        } catch {
          // SCO start below falls back to the phone mic when denied.
        }
      }
      try {
        const scoStarted = mic.startBluetoothSco();
        scoActiveRef.current = scoStarted;
        setBluetoothMic(scoStarted);
      } catch {
        scoActiveRef.current = false;
      }
    }

    try {
      speech.start({
        lang: 'en-IN',
        interimResults: true,
        continuous: false,
        maxAlternatives: 1,
        // Requests transient exclusive audio focus (ducks/pauses media while listening).
        androidAudioFocus: true,
        androidIntent: 'android.speech.action.VOICE_SEARCH_HANDS_FREE',
      });
      setListening(true);
    } catch {
      releaseSco();
      setListening(false);
      setError('Could not start voice search. Try again.');
    }
  }, [availability, releaseSco, supported]);

  const toggle = useCallback(() => {
    if (listening) stop();
    else void start();
  }, [listening, start, stop]);

  useEffect(() => {
    try {
      setHeadsetConnected(getBluetoothMic()?.isBluetoothHeadsetConnected() ?? false);
    } catch {
      setHeadsetConnected(false);
    }
  }, []);

  useEffect(() => {
    const speech = getSpeechModule();
    if (!speech) return;
    const onResult = (event: ExpoSpeechRecognitionResultEvent) => {
      const transcript = event.results[0]?.transcript?.trim() ?? '';
      if (!transcript) return;
      if (event.isFinal) {
        callbacksRef.current.onFinal(transcript);
        releaseSco();
        setListening(false);
      } else {
        callbacksRef.current.onPartial(transcript);
      }
    };
    const onError = (event: ExpoSpeechRecognitionErrorEvent) => {
      releaseSco();
      setListening(false);
      if (event.error === 'no-speech') {
        setError('No speech heard. Tap the mic and speak again.');
      } else if (event.error !== 'aborted') {
        setError(event.message || 'Voice search failed. Try again.');
      }
    };
    const onEnd = () => {
      releaseSco();
      setListening(false);
    };
    const subscriptions = [
      speech.addListener('result', onResult),
      speech.addListener('error', onError),
      speech.addListener('end', onEnd),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [releaseSco]);

  useEffect(() => abort, [abort]);

  return {
    listening,
    headsetConnected,
    bluetoothMic,
    availability,
    supported,
    error,
    clearError: () => setError(null),
    toggle,
    stop,
    abort,
  };
}
