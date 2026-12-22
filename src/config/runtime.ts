import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

/**
 * Expo Go detection that doesn't depend solely on deprecated `appOwnership`
 * (Expo SDK 58 can report null even inside Expo Go).
 */
export function isExpoGo(): boolean {
  if (Platform.OS === 'web') return false;
  return Constants.appOwnership === 'expo' || !!Constants.expoGoConfig;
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
