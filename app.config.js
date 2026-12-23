/**
 * Adds the Google Maps Android key (dev and release builds only; Expo Go brings
 * its own). For EAS builds the variable must also exist in the EAS environment.
 */
module.exports = ({ config }) => {
  const key = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!key) return config;
  return {
    ...config,
    plugins: [...(config.plugins ?? []), ['react-native-maps', { androidGoogleMapsApiKey: key }]],
  };
};
