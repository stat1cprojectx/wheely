import { GOOGLE_MAPS_KEY, hasGoogleKey } from '../config/maps';
import type { LatLng } from './location';

export type PlaceResult = {
  id: string;
  name: string;
  subtitle: string;
  coordinate: LatLng;
  /** Nearest drivable road point when a raw map pin needs snapping for routing. */
  routeCoordinate?: LatLng;
};

export type RouteStep = {
  instruction: string;
  distanceMeters: number;
  location: LatLng;
  maneuver?: string;
  road?: string;
};

export type RoutePlan = {
  destination: PlaceResult;
  coordinates: LatLng[];
  distanceMeters: number;
  durationSeconds: number;
  steps: RouteStep[];
};

export type RouteProjection = {
  point: LatLng;
  bearing: number;
  distanceFromStart: number;
  remainingMeters: number;
  totalMeters: number;
  ratio: number;
  distanceToRoute: number;
  traveled: LatLng[];
  remaining: LatLng[];
};

const NOMINATIM = 'https://nominatim.openstreetmap.org';
const OSRM = 'https://router.project-osrm.org';
const GOOGLE_PLACES_SEARCH = 'https://places.googleapis.com/v1/places:searchText';
const SEARCH_LIMIT = 8;
const LOCAL_RADIUS_METERS = 50000;
// Hard stops for the personal-use setup: cap billed Google requests per app
// session, cache repeated queries, and time out stalled requests.
const MAX_GOOGLE_SEARCHES_PER_SESSION = 50;
const GOOGLE_SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_GOOGLE_CACHE_ENTRIES = 100;
const GOOGLE_SEARCH_TIMEOUT_MS = 8000;

const headers = {
  Accept: 'application/json',
  'User-Agent': 'Wheely/1.0 (motorcycle navigation app)',
};

let googleSearchCalls = 0;
let googleSearchDisabled = false;
const googleSearchCache = new Map<string, { expiresAt: number; results: PlaceResult[] }>();
const googleInFlight = new Map<string, Promise<PlaceResult[]>>();

function googleSearchKey(query: string, near?: LatLng) {
  // Round location to ~2 km so small GPS drift doesn't create cache misses.
  const location = near
    ? `${Math.round(near.latitude * 50) / 50},${Math.round(near.longitude * 50) / 50}`
    : 'any';
  return `${query.trim().toLowerCase()}|${location}`;
}

function withTimeout(signal?: AbortSignal) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), GOOGLE_SEARCH_TIMEOUT_MS);
  return {
    signal: controller.signal,
    clear: () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    },
  };
}

export function isAbortError(error: unknown) {
  return error instanceof Error && error.name === 'AbortError';
}

function normalizePlace(place: PlaceResult, near?: LatLng): PlaceResult & { distance?: number } {
  const distance = near ? distanceMeters(near, place.coordinate) : undefined;
  return { ...place, distance };
}

function sortPlacesByDistance(places: PlaceResult[], near?: LatLng) {
  if (!near) return places;
  return [...places]
    .map((place) => normalizePlace(place, near))
    .sort((a, b) => (a.distance ?? Number.POSITIVE_INFINITY) - (b.distance ?? Number.POSITIVE_INFINITY))
    .map(({ distance: _distance, ...place }) => place);
}

function dedupePlaces(places: PlaceResult[]) {
  const seen = new Set<string>();
  const out: PlaceResult[] = [];
  for (const place of places) {
    const key = `${place.name.toLowerCase()}|${place.coordinate.latitude.toFixed(4)}|${place.coordinate.longitude.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(place);
  }
  return out;
}

async function searchGooglePlaces(query: string, near?: LatLng, signal?: AbortSignal): Promise<PlaceResult[]> {
  if (!hasGoogleKey || googleSearchDisabled) return [];

  const key = googleSearchKey(query, near);
  const cached = googleSearchCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.results;
  if (cached) googleSearchCache.delete(key);

  const pending = googleInFlight.get(key);
  if (pending) return pending;

  if (googleSearchCalls >= MAX_GOOGLE_SEARCHES_PER_SESSION) {
    googleSearchDisabled = true;
    return [];
  }

  const request = (async () => {
    const body: Record<string, unknown> = {
      textQuery: query,
      pageSize: SEARCH_LIMIT,
      // Return nearby matches first when we know the rider location.
      ...(near
        ? {
            locationBias: {
              circle: {
                center: { latitude: near.latitude, longitude: near.longitude },
                radius: LOCAL_RADIUS_METERS,
              },
            },
            rankPreference: 'DISTANCE',
          }
        : {}),
    };

    const timeout = withTimeout(signal);
    googleSearchCalls += 1;
    try {
      const response = await fetch(GOOGLE_PLACES_SEARCH, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': GOOGLE_MAPS_KEY,
          // Keep the response small and cheap (Basic fields only).
          'X-Goog-FieldMask':
            'places.id,places.displayName,places.formattedAddress,places.shortFormattedAddress,places.location',
        },
        body: JSON.stringify(body),
        signal: timeout.signal,
      });

      // Don't keep hitting a quota/billing/key-restricted endpoint this session.
      if (response.status === 402 || response.status === 403 || response.status === 429) {
        googleSearchDisabled = true;
      }
      if (!response.ok) {
        throw new Error(`Google Places search failed (${response.status})`);
      }

      const data = (await response.json()) as {
        places?: Array<{
          id?: string;
          displayName?: { text?: string };
          formattedAddress?: string;
          shortFormattedAddress?: string;
          location?: { latitude?: number; longitude?: number };
        }>;
      };

      const places = (data.places ?? [])
        .map((item) => {
          const latitude = item.location?.latitude;
          const longitude = item.location?.longitude;
          const name = item.displayName?.text?.trim();
          if (!name || typeof latitude !== 'number' || typeof longitude !== 'number') return null;
          const subtitle =
            item.shortFormattedAddress?.trim() ||
            item.formattedAddress?.trim() ||
            'Location';
          return {
            id: item.id ? `google:${item.id}` : `google:${name}:${latitude}:${longitude}`,
            name,
            subtitle,
            coordinate: { latitude, longitude },
          } satisfies PlaceResult;
        })
        .filter((place): place is PlaceResult => place !== null);

      const results = sortPlacesByDistance(dedupePlaces(places), near).slice(0, SEARCH_LIMIT);
      // Cache empty results briefly too so a no-match query isn't rebilled on retry.
      const ttl = results.length > 0 ? GOOGLE_SEARCH_CACHE_TTL_MS : 2 * 60 * 1000;
      if (googleSearchCache.size >= MAX_GOOGLE_CACHE_ENTRIES) {
        const oldest = googleSearchCache.keys().next().value;
        if (oldest !== undefined) googleSearchCache.delete(oldest);
      }
      googleSearchCache.set(key, { expiresAt: Date.now() + ttl, results });
      return results;
    } finally {
      timeout.clear();
    }
  })();

  googleInFlight.set(key, request);
  try {
    return await request;
  } finally {
    googleInFlight.delete(key);
  }
}

async function searchNominatim(query: string, near?: LatLng, bounded = false, signal?: AbortSignal): Promise<PlaceResult[]> {
  const params = new URLSearchParams({
    q: query,
    format: 'jsonv2',
    addressdetails: '1',
    limit: String(SEARCH_LIMIT),
  });
  if (near) {
    // Smaller local box for nearby-first results; global fallback uses a wider bias.
    const delta = bounded ? 0.35 : 0.8;
    params.set('viewbox', `${near.longitude - delta},${near.latitude + delta},${near.longitude + delta},${near.latitude - delta}`);
    params.set('bounded', bounded ? '1' : '0');
  }

  const response = await fetch(`${NOMINATIM}/search?${params.toString()}`, { headers, signal });
  if (!response.ok) throw new Error(`Search failed (${response.status})`);
  const data = (await response.json()) as Array<{
    place_id: number;
    display_name: string;
    lat: string;
    lon: string;
    name?: string;
    type?: string;
  }>;

  const places = data.map((item) => {
    const parts = item.display_name.split(',').map((part) => part.trim()).filter(Boolean);
    const name = item.name || parts[0] || query;
    const subtitle = parts.slice(1, 4).join(', ') || item.type || 'Location';
    return {
      id: `osm:${item.place_id}`,
      name,
      subtitle,
      coordinate: { latitude: Number(item.lat), longitude: Number(item.lon) },
    } satisfies PlaceResult;
  });

  return sortPlacesByDistance(dedupePlaces(places), near).slice(0, SEARCH_LIMIT);
}

export async function searchPlaces(
  query: string,
  near?: LatLng,
  signal?: AbortSignal,
): Promise<PlaceResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  if (signal?.aborted) {
    const error = new Error('Aborted');
    error.name = 'AbortError';
    throw error;
  }

  if (hasGoogleKey) {
    try {
      const googleResults = await searchGooglePlaces(trimmed, near, signal);
      if (googleResults.length > 0) return googleResults;
    } catch (error) {
      if (isAbortError(error) || signal?.aborted) throw error;
      // Fall back to OSM search when Google Places is unavailable/misconfigured.
    }
  }

  // Nearby-first OSM fallback: prefer local bounded matches, then global bias.
  if (near) {
    try {
      const local = await searchNominatim(trimmed, near, true, signal);
      if (local.length > 0) return local;
    } catch (error) {
      if (isAbortError(error) || signal?.aborted) throw error;
      // Continue to global fallback below.
    }
  }

  return searchNominatim(trimmed, near, false, signal);
}

/** Snap a free-form map pin to the nearest point on the OSRM road graph. */
export async function snapToNearestRoad(point: LatLng): Promise<LatLng> {
  const params = new URLSearchParams({ number: '1' });
  const response = await fetch(
    `${OSRM}/nearest/v1/driving/${point.longitude},${point.latitude}?${params.toString()}`,
    { headers },
  );
  if (!response.ok) throw new Error('No road near that point. Pick closer to a road.');
  const data = (await response.json()) as {
    code?: string;
    waypoints?: Array<{ location?: [number, number] }>;
  };
  const location = data.code === 'Ok' ? data.waypoints?.[0]?.location : undefined;
  if (!location || location.length < 2) {
    throw new Error('No road near that point. Pick closer to a road.');
  }
  return { latitude: location[1], longitude: location[0] };
}

/** Best-effort place name for a long-pressed map pin; never blocks route creation. */
export async function reverseGeocodePoint(point: LatLng): Promise<{ name: string; subtitle: string } | null> {
  const params = new URLSearchParams({
    format: 'jsonv2',
    lat: String(point.latitude),
    lon: String(point.longitude),
    zoom: '18',
    addressdetails: '1',
  });
  try {
    const response = await fetch(`${NOMINATIM}/reverse?${params.toString()}`, { headers });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      name?: string;
      display_name?: string;
      type?: string;
    };
    const parts = data.display_name?.split(',').map((part) => part.trim()).filter(Boolean) ?? [];
    const name = data.name?.trim() || parts[0];
    if (!name) return null;
    return { name, subtitle: parts.slice(1, 4).join(', ') || data.type || 'Selected on map' };
  } catch {
    return null;
  }
}

export async function fetchRoute(origin: LatLng, destination: PlaceResult): Promise<RoutePlan> {
  const coords = `${origin.longitude},${origin.latitude};${destination.coordinate.longitude},${destination.coordinate.latitude}`;
  const params = new URLSearchParams({
    overview: 'full',
    geometries: 'geojson',
    steps: 'true',
  });
  const response = await fetch(`${OSRM}/route/v1/driving/${coords}?${params.toString()}`, { headers });
  if (!response.ok) throw new Error(`Route failed (${response.status})`);
  const data = (await response.json()) as {
    code?: string;
    routes?: Array<{
      distance: number;
      duration: number;
      geometry: { coordinates: [number, number][] };
      legs: Array<{
        steps: Array<{
          distance: number;
          maneuver: { type: string; modifier?: string; location: [number, number] };
          name?: string;
        }>;
      }>;
    }>;
  };

  const route = data.routes?.[0];
  if (data.code !== 'Ok' || !route) throw new Error('No route found.');

  const coordinates = route.geometry.coordinates.map(([longitude, latitude]) => ({ latitude, longitude }));
  const steps = route.legs.flatMap((leg) =>
    leg.steps.map((step) => ({
      instruction: formatInstruction(step.maneuver.type, step.maneuver.modifier, step.name),
      distanceMeters: step.distance,
      location: { latitude: step.maneuver.location[1], longitude: step.maneuver.location[0] },
      maneuver: [step.maneuver.type, step.maneuver.modifier].filter(Boolean).join(' '),
      road: step.name,
    })),
  );

  return {
    destination,
    coordinates,
    distanceMeters: route.distance,
    durationSeconds: route.duration,
    steps: steps.length > 0 ? steps : [{ instruction: `Head to ${destination.name}`, distanceMeters: route.distance, location: origin }],
  };
}

export function formatDistance(meters: number, units: 'US' | 'METRIC') {
  if (units === 'US') {
    const miles = meters / 1609.344;
    if (miles < 0.2) return `${Math.round(meters * 3.28084)} ft`;
    return `${miles.toFixed(miles < 10 ? 1 : 0)} mi`;
  }
  if (meters < 1000) return `${Math.round(meters / 10) * 10} m`;
  const km = meters / 1000;
  return `${km.toFixed(km < 10 ? 1 : 0)} km`;
}

export function formatDuration(seconds: number) {
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes ? `${hours} hr ${minutes} min` : `${hours} hr`;
}

export function formatEta(secondsFromNow: number) {
  const date = new Date(Date.now() + secondsFromNow * 1000);
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function formatSpeed(metersPerSecond: number | null | undefined, units: 'US' | 'METRIC') {
  if (metersPerSecond == null || Number.isNaN(metersPerSecond) || metersPerSecond < 0) return units === 'US' ? '0' : '0';
  const value = units === 'US' ? metersPerSecond * 2.236936 : metersPerSecond * 3.6;
  return String(Math.round(value));
}

export function distanceMeters(a: LatLng, b: LatLng) {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Compass bearing in degrees (0 = north, 90 = east) from a to b. */
export function bearingBetween(a: LatLng, b: LatLng) {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const degrees = (Math.atan2(y, x) * 180) / Math.PI;
  return (degrees + 360) % 360;
}

/** Point `meters` away from `origin` along `bearingDeg`. Used to bias the camera ahead of the rider. */
export function offsetCoordinate(origin: LatLng, bearingDeg: number, meters: number): LatLng {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const toDeg = (v: number) => (v * 180) / Math.PI;
  const angular = meters / 6371000;
  const bearing = toRad(bearingDeg);
  const lat1 = toRad(origin.latitude);
  const lon1 = toRad(origin.longitude);
  const lat2 = Math.asin(
    Math.min(1, Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(bearing)),
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(bearing) * Math.sin(angular) * Math.cos(lat1),
      Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2),
    );
  return { latitude: toDeg(lat2), longitude: toDeg(lon2) };
}

/**
 * Projects the rider onto the route polyline. One result drives route progress,
 * road-aligned heading, the arrow polygon, and the traveled/remaining split.
 */
export function projectRoute(current: LatLng, coordinates: LatLng[]): RouteProjection | null {
  if (coordinates.length < 2) return null;

  let bestDistance = Infinity;
  let bestSegment = 0;
  let bestRatio = 0;
  let bestDistanceFromStart = 0;
  let bestBearing = 0;
  let cumulative = 0;
  let total = 0;

  for (let i = 0; i < coordinates.length - 1; i += 1) {
    const a = coordinates[i];
    const b = coordinates[i + 1];
    const segmentLength = distanceMeters(a, b);
    if (segmentLength <= 0) continue;

    // Local equirectangular projection keeps the math cheap at city scale.
    const cosLat = Math.cos(((a.latitude + b.latitude) / 2) * Math.PI / 180);
    const dx = (b.longitude - a.longitude) * cosLat;
    const dy = b.latitude - a.latitude;
    const px = (current.longitude - a.longitude) * cosLat;
    const py = current.latitude - a.latitude;
    const denominator = dx * dx + dy * dy;
    const rawRatio = denominator > 0 ? (px * dx + py * dy) / denominator : 0;
    const ratio = Math.min(1, Math.max(0, rawRatio));

    const projected = {
      latitude: a.latitude + (b.latitude - a.latitude) * ratio,
      longitude: a.longitude + (b.longitude - a.longitude) * ratio,
    };
    const distance = distanceMeters(current, projected);

    if (distance < bestDistance) {
      bestDistance = distance;
      bestSegment = i;
      bestRatio = ratio;
      bestDistanceFromStart = cumulative + segmentLength * ratio;
      const useNextBearing = ratio > 0.98 && i < coordinates.length - 2;
      bestBearing = useNextBearing
        ? bearingBetween(coordinates[i + 1], coordinates[i + 2])
        : bearingBetween(a, b);
    }

    cumulative += segmentLength;
    total += segmentLength;
  }

  if (!Number.isFinite(bestDistance)) return null;

  const a = coordinates[bestSegment];
  const b = coordinates[bestSegment + 1];
  const point = {
    latitude: a.latitude + (b.latitude - a.latitude) * bestRatio,
    longitude: a.longitude + (b.longitude - a.longitude) * bestRatio,
  };
  const traveled = [...coordinates.slice(0, bestSegment + 1), point];
  const remaining = [point, ...coordinates.slice(bestSegment + 1)];
  const remainingMeters = Math.max(0, total - bestDistanceFromStart);

  return {
    point,
    bearing: bestBearing,
    distanceFromStart: bestDistanceFromStart,
    remainingMeters,
    totalMeters: total,
    ratio: total > 0 ? Math.min(1, Math.max(0, bestDistanceFromStart / total)) : 0,
    distanceToRoute: bestDistance,
    traveled,
    remaining,
  };
}

/** Closed geographic ring for a flat rider arrow (points north at bearing 0). */
export function createRiderArrowRing(
  center: LatLng,
  headingDeg: number,
  lengthMeters = 18,
  widthMeters = 12,
): LatLng[] {
  const bearing = ((headingDeg % 360) + 360) % 360;
  const forward = (meters: number) => offsetCoordinate(center, bearing, meters);
  const side = (origin: LatLng, meters: number, right: boolean) =>
    offsetCoordinate(origin, bearing + (right ? 90 : -90), meters);

  const tip = forward(lengthMeters / 2);
  const shoulderRight = side(forward(lengthMeters / 6), widthMeters / 2, true);
  const tailRight = side(forward(-lengthMeters / 2), widthMeters / 2, true);
  const notch = forward(-lengthMeters / 4);
  const tailLeft = side(forward(-lengthMeters / 2), widthMeters / 2, false);
  const shoulderLeft = side(forward(lengthMeters / 6), widthMeters / 2, false);

  return [tip, shoulderRight, tailRight, notch, tailLeft, shoulderLeft, tip];
}

function formatInstruction(type: string, modifier: string | undefined, road: string | undefined) {
  const roadText = road ? ` onto ${road}` : '';
  const mod = modifier?.replace(/_/g, ' ');
  switch (type) {
    case 'depart':
      return `Head ${mod ?? 'out'}${roadText}`.trim();
    case 'arrive':
      return 'Arrive at destination';
    case 'turn':
      return `Turn ${mod ?? ''}${roadText}`.trim();
    case 'merge':
      return `Merge ${mod ?? ''}${roadText}`.trim();
    case 'on ramp':
    case 'off ramp':
      return `Take the ramp${roadText}`;
    case 'fork':
      return `Keep ${mod ?? ''}${roadText}`.trim();
    case 'roundabout':
      return `Enter roundabout${roadText}`;
    case 'continue':
      return `Continue${roadText}`;
    case 'new name':
      return `Continue${roadText}`;
    default:
      return `${type}${mod ? ` ${mod}` : ''}${roadText}`.trim().replace(/^./, (m) => m.toUpperCase());
  }
}
