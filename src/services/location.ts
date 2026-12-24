import * as Location from 'expo-location';

export type LatLng = {
  latitude: number;
  longitude: number;
  speed?: number | null;
  heading?: number | null;
  accuracy?: number | null;
};

export function isMeaningfulHeading(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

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
    accuracy: Location.Accuracy.Highest,
  });
  return toLatLng(position);
}

/** A position older than this is where the rider was, not where they are. */
const FRESH_MAX_AGE_MS = 5000;
const FRESH_GOOD_ACCURACY = 30;
const FRESH_WAIT_MS = 6000;

/**
 * Where the rider is now, for starting a route. Android can hand out a
 * remembered position first, so old fixes are skipped and a rough one is given a
 * few seconds to improve.
 */
export async function getFreshLocation(signal?: AbortSignal): Promise<LatLng> {
  const permission = await requestLocationPermission();
  if (!permission.granted) {
    throw new Error('Location permission is required for navigation.');
  }
  const accuracyOf = (position: Location.LocationObject) => position.coords.accuracy ?? Infinity;
  const fresh = await new Promise<Location.LocationObject | null>((resolve) => {
    let best: Location.LocationObject | null = null;
    let subscription: Location.LocationSubscription | null = null;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', finish);
      subscription?.remove();
      resolve(best);
    };
    const timer = setTimeout(finish, FRESH_WAIT_MS);
    signal?.addEventListener('abort', finish);
    if (signal?.aborted) return finish();
    Location.watchPositionAsync(
      { accuracy: Location.Accuracy.Highest, timeInterval: 500, distanceInterval: 0 },
      (position) => {
        if (done || Date.now() - position.timestamp > FRESH_MAX_AGE_MS) return;
        if (!best || accuracyOf(position) <= accuracyOf(best)) best = position;
        if (accuracyOf(best) <= FRESH_GOOD_ACCURACY) finish();
      },
    )
      .then((created) => {
        if (done) created.remove();
        else subscription = created;
      })
      .catch(finish);
  });
  return fresh ? toLatLng(fresh) : getCurrentLocation();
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
          accuracy: Location.Accuracy.Highest,
          timeInterval: 1000,
          // Standing still must still report, or speed and zoom stay at their old values.
          distanceInterval: 0,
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

/** Compass heading is a desk-test fallback when GPS speed/course is unavailable. */
export function watchHeading(onHeading: (heading: number) => void) {
  let subscription: Location.LocationSubscription | null = null;
  let cancelled = false;

  void (async () => {
    try {
      const permission = await requestLocationPermission();
      if (!permission.granted || cancelled) return;
      subscription = await Location.watchHeadingAsync((heading) => {
        const value = isMeaningfulHeading(heading.trueHeading)
          ? heading.trueHeading
          : heading.magHeading;
        if (Number.isFinite(value)) onHeading((value + 360) % 360);
      });
      if (cancelled) {
        subscription.remove();
        subscription = null;
      }
    } catch {
      // Optional: heading is best-effort.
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
    accuracy: position.coords.accuracy,
  };
}
