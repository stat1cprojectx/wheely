import Constants, { ExecutionEnvironment } from 'expo-constants';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

/**
 * Expo Go detection. Don't use `expoGoConfig` truthiness alone: embedded/dev
 * manifests can expose it and would wrongly force the Expo Go fallback.
 */
export function isExpoGo(): boolean {
  if (Platform.OS === 'web') return false;
  if (Constants.appOwnership === 'expo' || Constants.appOwnership === 'guest') return true;
  return Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
}

/** Checks native module availability without throwing when it isn't linked. */
export function hasNativeModule(name: string): boolean {
  try {
    return requireOptionalNativeModule(name) !== null;
  } catch {
    return false;
  }
}

/** Checks native module availability as a typed module. */
export function getOptionalNativeModule<T>(name: string): T | null {
  try {
    return requireOptionalNativeModule<T>(name);
  } catch {
    return null;
  }
}
