import * as Location from 'expo-location';

export type LatLng = { latitude: number; longitude: number; speed?: number | null; heading?: number | null };

export async function requestLocationPermission() {
  const existing = await Location.getForegroundPermissionsAsync();
  if (existing.granted) return existing;
  return Location.requestForegroundPermissionsAsync();
}

export async function getCurrentLocation() {
  const permission = await requestLocationPermission();
  if (!permission.granted) {
    throw new Error('Location permission is required for navigation.');
  }
  const position = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });
  return toLatLng(position);
}

export function watchLocation(onLocation: (coord: LatLng) => void, onError?: (error: unknown) => void) {
  let subscription: Location.LocationSubscription | null = null;
  let cancelled = false;

  void (async () => {
    try {
      const permission = await requestLocationPermission();
      if (!permission.granted) throw new Error('Location permission is required for navigation.');
      if (cancelled) return;
      subscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 3000,
          distanceInterval: 10,
        },
        (position) => onLocation(toLatLng(position)),
      );
      if (cancelled) {
        subscription.remove();
        subscription = null;
      }
    } catch (error) {
      onError?.(error);
    }
  })();

  return () => {
    cancelled = true;
    subscription?.remove();
  };
}

export function toLatLng(position: Location.LocationObject): LatLng {
  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    speed: position.coords.speed,
    heading: position.coords.heading,
  };
}
