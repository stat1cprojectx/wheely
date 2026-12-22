import { isRunningInExpoGo } from 'expo';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

/**
 * Expo Go detection via Expo's own check (the `ExpoGo` native module). Manifest
 * fields such as `expoGoConfig` also appear in dev builds, and
 * `appOwnership` / `executionEnvironment` are not reliable on SDK 58.
 */
export function isExpoGo(): boolean {
  return Platform.OS !== 'web' && isRunningInExpoGo();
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
