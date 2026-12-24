import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { isExpoGo } from './runtime';

/** For example "0.4.0 (2) preview": version, Android build number, build profile. */
export function buildLabel() {
  // Expo Go and older dev builds have no build number of their own to show.
  const application = isExpoGo()
    ? null
    : requireOptionalNativeModule<{ nativeBuildVersion?: string }>('ExpoApplication');
  const build = application?.nativeBuildVersion;
  return [
    Constants.expoConfig?.version,
    build ? `(${build})` : null,
    process.env.EXPO_PUBLIC_BUILD_PROFILE,
  ]
    .filter(Boolean)
    .join(' ');
}
