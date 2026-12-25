import { GOOGLE_MAPS_KEY, hasGoogleKey } from '../config/maps';
import type { LatLng } from './location';
import { smoothRoute } from './smoothRoute';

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
  /** 'google' is a two-wheeler route; 'osrm' is a car route on OpenStreetMap roads. */
  source: 'google' | 'osrm';
  destination: PlaceResult;
  coordinates: LatLng[];
  distanceMeters: number;
  durationSeconds: number;
  steps: RouteStep[];
  /** Cumulative distance along `coordinates` to each step's maneuver point. */
  stepDistances: number[];
};

export type RouteProjectionOptions = {
  /** GPS course in degrees; disambiguates stacked roads and flyovers. */
  heading?: number | null;
  speed?: number | null;
  /** Previously matched segment index, used for continuity across GPS jitter. */
  previousSegment?: number | null;
  /** Only look at this stretch of the route, in metres from its start. */
  fromMeters?: number;
  toMeters?: number;
  /** Where the rider was; settles ties between two legs passing the same spot. */
  aroundMeters?: number;
};

export type RouteProjection = {
  point: LatLng;
  bearing: number;
  segmentIndex: number;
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
const GOOGLE_ROUTES = 'https://routes.googleapis.com/directions/v2:computeRoutes';
// Only the fields we read; Routes API requires a mask.
const GOOGLE_ROUTES_FIELDS = [
  'routes.distanceMeters',
  'routes.duration',
  'routes.polyline.encodedPolyline',
  'routes.legs.steps.distanceMeters',
  'routes.legs.steps.startLocation',
  'routes.legs.steps.navigationInstruction',
].join(',');
const SEARCH_LIMIT = 8;
const LOCAL_RADIUS_METERS = 50000;
// Hard stops for the personal-use setup: cap billed Google requests per app
// session, cache repeated queries, and time out stalled requests.
const MAX_GOOGLE_SEARCHES_PER_SESSION = 50;
const GOOGLE_SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_GOOGLE_CACHE_ENTRIES = 100;
const GOOGLE_SEARCH_TIMEOUT_MS = 8000;

// Separate budget for live-traffic two-wheeler routes (recalculations happen
// frequently, so cache briefly and never bill indefinitely).
const MAX_GOOGLE_ROUTES_PER_SESSION = 150;
const GOOGLE_ROUTES_CACHE_TTL_MS = 2 * 60 * 1000;
const MAX_GOOGLE_ROUTES_CACHE_ENTRIES = 30;
const GOOGLE_ROUTES_TIMEOUT_MS = 8000;

// Google Roads API is used only for snapping free-form map pins onto Google's
// road graph (India flyovers/service roads often differ from OSM). Keep a small
// session cap and fall back to OSRM /nearest when unavailable.
const GOOGLE_ROADS = 'https://roads.googleapis.com/v1/snapToRoads';
const MAX_GOOGLE_ROADS_PER_SESSION = 10;
const GOOGLE_ROADS_TIMEOUT_MS = 8000;

const IDENTIFY_MIN_INTERVAL_MS = 650;
const IDENTIFY_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_IDENTIFY_CACHE_ENTRIES = 40;

const headers = {
  Accept: 'application/json',
  'User-Agent': 'Wheely/1.0 (motorcycle navigation app)',
};

let googleSearchCalls = 0;
let googleSearchDisabled = false;
const googleSearchCache = new Map<string, { expiresAt: number; results: PlaceResult[] }>();
const googleInFlight = new Map<string, Promise<PlaceResult[]>>();

let googleRoutesCalls = 0;
let googleRoutesDisabled = false;
const googleRoutesCache = new Map<string, { expiresAt: number; plan: RoutePlan }>();
const googleRoutesInFlight = new Map<string, Promise<RoutePlan>>();

let googleRoadsCalls = 0;
let googleRoadsDisabled = false;
const googleRoadsCache = new Map<string, { expiresAt: number; point: LatLng }>();

let lastIdentifyAt = 0;
const identifyCache = new Map<string, { expiresAt: number; place: { name: string; subtitle: string } | null }>();
const identifyInFlight = new Map<string, Promise<{ name: string; subtitle: string } | null>>();

function googleSearchKey(query: string, near?: LatLng) {
  // Round location to ~2 km so small GPS drift doesn't create cache misses.
  const location = near
    ? `${Math.round(near.latitude * 50) / 50},${Math.round(near.longitude * 50) / 50}`
    : 'any';
  return `${query.trim().toLowerCase()}|${location}`;
}

function abortError() {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}

function withTimeout(signal?: AbortSignal, timeoutMs = GOOGLE_SEARCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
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

/** Snap a free-form map pin onto Google's road graph when keyed, else OSRM. */
export async function snapToNearestRoad(point: LatLng): Promise<LatLng> {
  if (hasGoogleKey && !googleRoadsDisabled) {
    try {
      return await snapWithGoogleRoads(point);
    } catch (error) {
      if (isAbortError(error)) throw error;
      // Quota / network / missing Roads API -> fall back to OSRM /nearest.
    }
  }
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

async function snapWithGoogleRoads(point: LatLng): Promise<LatLng> {
  const key = `${point.latitude.toFixed(5)},${point.longitude.toFixed(5)}`;
  const cached = googleRoadsCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.point;
  if (cached) googleRoadsCache.delete(key);
  if (googleRoadsCalls >= MAX_GOOGLE_ROADS_PER_SESSION) {
    googleRoadsDisabled = true;
    throw new Error('Roads API session limit reached');
  }

  const params = new URLSearchParams({
    path: `${point.latitude},${point.longitude}`,
    interpolate: 'false',
    key: GOOGLE_MAPS_KEY,
  });
  const timeout = withTimeout(undefined, GOOGLE_ROADS_TIMEOUT_MS);
  googleRoadsCalls += 1;
  try {
    const response = await fetch(`${GOOGLE_ROADS}?${params.toString()}`, { signal: timeout.signal });
    if (response.status === 402 || response.status === 403 || response.status === 429) {
      googleRoadsDisabled = true;
    }
    if (!response.ok) throw new Error(`Roads snap failed (${response.status})`);
    const data = (await response.json()) as {
      snappedPoints?: Array<{ location?: { latitude?: number; longitude?: number } }>;
    };
    const location = data.snappedPoints?.[0]?.location;
    if (typeof location?.latitude !== 'number' || typeof location?.longitude !== 'number') {
      throw new Error('No snapped road point');
    }
    const snapped = { latitude: location.latitude, longitude: location.longitude };
    if (googleRoadsCache.size >= 40) {
      const oldest = googleRoadsCache.keys().next().value;
      if (oldest !== undefined) googleRoadsCache.delete(oldest);
    }
    googleRoadsCache.set(key, { expiresAt: Date.now() + 10 * 60 * 1000, point: snapped });
    return snapped;
  } finally {
    timeout.clear();
  }
}

/** Best-effort place name for a long-pressed map pin; never blocks route creation. */
export async function reverseGeocodePoint(
  point: LatLng,
  signal?: AbortSignal,
): Promise<{ name: string; subtitle: string; named: boolean } | null> {
  const params = new URLSearchParams({
    format: 'jsonv2',
    lat: String(point.latitude),
    lon: String(point.longitude),
    zoom: '18',
    addressdetails: '1',
  });
  try {
    const response = await fetch(`${NOMINATIM}/reverse?${params.toString()}`, { headers, signal });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      name?: string;
      display_name?: string;
      type?: string;
    };
    const parts = data.display_name?.split(',').map((part) => part.trim()).filter(Boolean) ?? [];
    const featureName = data.name?.trim() ?? '';
    // House numbers / bare building numbers are not "identified places".
    const named = featureName.length > 0 && !/^\d+[a-z]?$/i.test(featureName);
    const name = featureName || parts[0];
    if (!name) return null;
    return { name, subtitle: parts.slice(1, 4).join(', ') || data.type || 'Selected on map', named };
  } catch {
    return null;
  }
}

/**
 * Identifies an already-named feature under a short map tap (throttled + cached
 * to respect public Nominatim limits). Returns null for unnamed points so the
 * caller can keep the long-press pin confirmation flow.
 */
export async function identifyMapPlace(
  point: LatLng,
  signal?: AbortSignal,
): Promise<{ name: string; subtitle: string } | null> {
  if (signal?.aborted) throw abortError();
  const key = `${point.latitude.toFixed(4)},${point.longitude.toFixed(4)}`;
  const cached = identifyCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.place;
  if (cached) identifyCache.delete(key);

  const pending = identifyInFlight.get(key);
  if (pending) return pending;

  const request = (async () => {
    const wait = IDENTIFY_MIN_INTERVAL_MS - (Date.now() - lastIdentifyAt);
    if (wait > 0) {
      await new Promise<void>((resolve, reject) => {
        const onAbort = () => {
          clearTimeout(timer);
          reject(abortError());
        };
        const timer = setTimeout(() => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        }, wait);
        if (signal) {
          if (signal.aborted) {
            clearTimeout(timer);
            reject(abortError());
            return;
          }
          signal.addEventListener('abort', onAbort, { once: true });
        }
      });
    }
    lastIdentifyAt = Date.now();
    if (signal?.aborted) throw abortError();
    const reverse = await reverseGeocodePoint(point, signal);
    const place = reverse?.name ? { name: reverse.name, subtitle: reverse.subtitle } : null;
    if (identifyCache.size >= MAX_IDENTIFY_CACHE_ENTRIES) {
      const oldest = identifyCache.keys().next().value;
      if (oldest !== undefined) identifyCache.delete(oldest);
    }
    identifyCache.set(key, { expiresAt: Date.now() + IDENTIFY_CACHE_TTL_MS, place });
    return place;
  })();

  identifyInFlight.set(key, request);
  try {
    return await request;
  } finally {
    identifyInFlight.delete(key);
  }
}

// Road classes to avoid (gullies, alleys, residential/local grids) vs open
// roads that make for an uninterrupted ride. Neither API exposes traffic-light
// counts, so intersection/step density and short-step frequency are the proxy.
const LOCAL_ROAD_PATTERN =
  /\b(residential|local|gully|service|alley|lane|ln|court|ct|place|pl|terrace|ter|close|cul[- ]?de[- ]?sac|drive|dr(?!\.?\s*[a-z])|private|track|path|walkway|subdivision)\b/i;
const ARTERIAL_PATTERN =
  /\b(highway|freeway|expressway|motorway|parkway|boulevard|blvd|arterial|bypass|ring road|turnpike|trunk|interstate|state route|us route|national highway)\b/i;
const INTERSECTION_MANEUVER_PATTERN =
  /\bturn|u-?turn|roundabout|fork|merge|ramp|exit|traffic circle|rotate|crossroads/i;

/** Lower is better: penalizes signal-dense grids and local/gully roads. */
export function rideQualityPenalty(plan: RoutePlan): number {
  const km = Math.max(0.2, plan.distanceMeters / 1000);
  let intersections = 0;
  let shortSteps = 0;
  let localMeters = 0;
  let arterialMeters = 0;

  for (const step of plan.steps) {
    if (step.maneuver && INTERSECTION_MANEUVER_PATTERN.test(step.maneuver)) intersections += 1;
    if (step.distanceMeters > 0 && step.distanceMeters < 120) shortSteps += 1;
    const road = step.road ?? '';
    if (LOCAL_ROAD_PATTERN.test(road)) localMeters += step.distanceMeters;
    else if (ARTERIAL_PATTERN.test(road)) arterialMeters += step.distanceMeters;
  }

  return (
    intersections * 45 +
    shortSteps * 25 +
    (localMeters / 1000) * 260 -
    (arterialMeters / 1000) * 30 +
    km * 5
  );
}

/**
 * Among routes with effectively the same travel time (within 60 s / 5%),
 * choose the smoother, more open ride — even if it is a bit longer.
 */
export function chooseBestRide(plans: RoutePlan[]): RoutePlan {
  if (plans.length === 0) throw new Error('No route found.');
  const fastest = plans.reduce((a, b) => (b.durationSeconds < a.durationSeconds ? b : a));
  const etaTolerance = Math.max(60, fastest.durationSeconds * 0.05);
  const comparable = plans.filter(
    (plan) =>
      plan.durationSeconds <= fastest.durationSeconds + etaTolerance &&
      plan.distanceMeters <= fastest.distanceMeters * 1.6 + 2000,
  );
  return comparable.reduce(
    (best, plan) => (rideQualityPenalty(plan) < rideQualityPenalty(best) ? plan : best),
    comparable[0],
  );
}

function directionsCacheKey(origin: LatLng, destination: PlaceResult) {
  const round = (value: number) => Math.round(value * 10000) / 10000;
  return `${round(origin.latitude)},${round(origin.longitude)}->${round(destination.coordinate.latitude)},${round(destination.coordinate.longitude)}`;
}

function decodePolyline(encoded: string): LatLng[] {
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    points.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return points;
}

/** Best-effort road name from "Turn left onto X toward Y" style instructions. */
function extractRoadName(instruction: string) {
  const match = instruction.match(/\b(?:onto|on)\s+(?!the\s+(?:left|right)\b)(.+?)(?=\s+toward|$)/i);
  return match?.[1]?.trim() || undefined;
}

/** Cumulative meters along the route geometry to each step's maneuver point. */
function buildStepDistances(coordinates: LatLng[], steps: RouteStep[]): number[] {
  const cumulative: number[] = [0];
  for (let i = 0; i < coordinates.length - 1; i += 1) {
    cumulative.push(cumulative[i] + distanceMeters(coordinates[i], coordinates[i + 1]));
  }
  // Where each step should fall going by step lengths, to tell apart legs that
  // share a stretch of road (the two sides of a U-turn).
  const stepTotal = steps.reduce((sum, step) => sum + step.distanceMeters, 0);
  const scale = stepTotal > 0 ? cumulative[cumulative.length - 1] / stepTotal : 1;
  let expected = 0;
  let last = 0;
  return steps.map((step) => {
    const matches: { meters: number; distance: number }[] = [];
    for (let i = 0; i < coordinates.length - 1; i += 1) {
      const a = coordinates[i];
      const b = coordinates[i + 1];
      const cosLat = Math.cos(((a.latitude + b.latitude) / 2) * Math.PI / 180);
      const dx = (b.longitude - a.longitude) * cosLat;
      const dy = b.latitude - a.latitude;
      const denominator = dx * dx + dy * dy;
      const ratio =
        denominator > 0
          ? Math.min(
              1,
              Math.max(
                0,
                ((step.location.longitude - a.longitude) * cosLat * dx +
                  (step.location.latitude - a.latitude) * dy) /
                  denominator,
              ),
            )
          : 0;
      const projected = {
        latitude: a.latitude + (b.latitude - a.latitude) * ratio,
        longitude: a.longitude + (b.longitude - a.longitude) * ratio,
      };
      const distance = distanceMeters(step.location, projected);
      const meters = cumulative[i] + (cumulative[i + 1] - cumulative[i]) * ratio;
      // Steps run in order, so never match behind the previous one.
      if (meters >= last - 1) matches.push({ meters, distance });
    }
    const nearest = matches.reduce((min, match) => Math.min(min, match.distance), Infinity);
    let best: number | null = null;
    for (const { meters, distance } of matches) {
      if (distance > nearest + 10) continue;
      if (best == null || Math.abs(meters - expected) < Math.abs(best - expected)) best = meters;
    }
    last = Math.max(last, best ?? last);
    expected += step.distanceMeters * scale;
    return last;
  });
}

async function fetchGoogleRoute(
  origin: LatLng,
  destination: PlaceResult,
  signal?: AbortSignal,
  heading?: number,
): Promise<RoutePlan> {
  if (!hasGoogleKey) throw new Error('Google Routes unavailable');
  const facing = heading == null ? undefined : Math.round(heading) % 360;
  const key = `${directionsCacheKey(origin, destination)}@${facing == null ? '' : Math.round(facing / 45) % 8}`;
  const cached = googleRoutesCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.plan;
  if (cached) googleRoutesCache.delete(key);

  const pending = googleRoutesInFlight.get(key);
  if (pending) return pending;

  if (googleRoutesDisabled) throw new Error('Google Routes unavailable');
  if (googleRoutesCalls >= MAX_GOOGLE_ROUTES_PER_SESSION) {
    googleRoutesDisabled = true;
    throw new Error('Google Routes session limit reached');
  }

  // A cancelled request must not be handed to the next caller for the same trip.
  signal?.addEventListener('abort', () => googleRoutesInFlight.delete(key), { once: true });

  const request = (async () => {
    const waypoint = ({ latitude, longitude }: LatLng) => ({ location: { latLng: { latitude, longitude } } });
    const timeout = withTimeout(signal, GOOGLE_ROUTES_TIMEOUT_MS);
    googleRoutesCalls += 1;
    try {
      const response = await fetch(GOOGLE_ROUTES, {
        method: 'POST',
        signal: timeout.signal,
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': GOOGLE_MAPS_KEY,
          'X-Goog-FieldMask': GOOGLE_ROUTES_FIELDS,
        },
        body: JSON.stringify({
          // Heading stops a mid-ride route from starting back the way we came.
          origin: {
            location: {
              latLng: { latitude: origin.latitude, longitude: origin.longitude },
              ...(facing == null ? {} : { heading: facing }),
            },
          },
          destination: waypoint(destination.coordinate),
          travelMode: 'TWO_WHEELER',
          routingPreference: 'TRAFFIC_AWARE',
          computeAlternativeRoutes: true,
          // The default "overview" line cuts corners and drifts off the road.
          polylineQuality: 'HIGH_QUALITY',
          languageCode: 'en-IN',
        }),
      });
      if (response.status === 402 || response.status === 403 || response.status === 429) {
        googleRoutesDisabled = true;
      }
      if (!response.ok) throw new Error(`Routes failed (${response.status})`);
      // Zero values and empty fields are omitted from the JSON.
      const data = (await response.json()) as {
        routes?: Array<{
          distanceMeters?: number;
          duration?: string;
          polyline?: { encodedPolyline?: string };
          legs?: Array<{
            steps?: Array<{
              distanceMeters?: number;
              startLocation?: { latLng?: { latitude: number; longitude: number } };
              navigationInstruction?: { maneuver?: string; instructions?: string };
            }>;
          }>;
        }>;
      };

      const plans = (data.routes ?? []).flatMap((route): RoutePlan[] => {
        const encoded = route.polyline?.encodedPolyline;
        const coordinates = encoded ? smoothRoute(decodePolyline(encoded)) : [];
        const durationSeconds = Number.parseFloat(route.duration ?? '');
        const totalMeters = route.distanceMeters;
        if (coordinates.length < 2 || !Number.isFinite(durationSeconds) || !totalMeters) return [];
        const steps: RouteStep[] = (route.legs ?? []).flatMap((leg) =>
          (leg.steps ?? []).map((step) => {
            // Extra lines ("Pass by ...") don't fit the one-line turn banner.
            const instruction = step.navigationInstruction?.instructions?.split('\n')[0]?.trim() ?? '';
            return {
              instruction: instruction || `Continue toward ${destination.name}`,
              distanceMeters: step.distanceMeters ?? 0,
              location: step.startLocation?.latLng ?? origin,
              maneuver: step.navigationInstruction?.maneuver,
              road: extractRoadName(instruction),
            };
          }),
        );
        const finalSteps =
          steps.length > 0
            ? steps
            : [{ instruction: `Head to ${destination.name}`, distanceMeters: totalMeters, location: origin }];
        return [
          {
            source: 'google',
            destination,
            coordinates,
            distanceMeters: totalMeters,
            durationSeconds,
            steps: finalSteps,
            stepDistances: buildStepDistances(coordinates, finalSteps),
          },
        ];
      });

      const best = chooseBestRide(plans);
      if (googleRoutesCache.size >= MAX_GOOGLE_ROUTES_CACHE_ENTRIES) {
        const oldest = googleRoutesCache.keys().next().value;
        if (oldest !== undefined) googleRoutesCache.delete(oldest);
      }
      googleRoutesCache.set(key, { expiresAt: Date.now() + GOOGLE_ROUTES_CACHE_TTL_MS, plan: best });
      return best;
    } finally {
      timeout.clear();
    }
  })();

  googleRoutesInFlight.set(key, request);
  try {
    return await request;
  } finally {
    googleRoutesInFlight.delete(key);
  }
}

async function fetchOsrmRoute(
  origin: LatLng,
  destination: PlaceResult,
  signal?: AbortSignal,
): Promise<RoutePlan> {
  const coords = `${origin.longitude},${origin.latitude};${destination.coordinate.longitude},${destination.coordinate.latitude}`;
  const params = new URLSearchParams({
    overview: 'full',
    geometries: 'geojson',
    steps: 'true',
    alternatives: 'true',
  });
  const response = await fetch(`${OSRM}/route/v1/driving/${coords}?${params.toString()}`, { headers, signal });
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

  if (data.code !== 'Ok' || !data.routes?.length) throw new Error('No route found.');

  const plans = data.routes.map((route) => {
    const coordinates = smoothRoute(
      route.geometry.coordinates.map(([longitude, latitude]) => ({ latitude, longitude })),
    );
    const steps = route.legs.flatMap((leg) =>
      leg.steps.map((step) => ({
        instruction: formatInstruction(step.maneuver.type, step.maneuver.modifier, step.name),
        distanceMeters: step.distance,
        location: { latitude: step.maneuver.location[1], longitude: step.maneuver.location[0] },
        maneuver: [step.maneuver.type, step.maneuver.modifier].filter(Boolean).join(' '),
        road: step.name,
      })),
    );
    const finalSteps =
      steps.length > 0
        ? steps
        : [{ instruction: `Head to ${destination.name}`, distanceMeters: route.distance, location: origin }];
    return {
      source: 'osrm',
      destination,
      coordinates,
      distanceMeters: route.distance,
      durationSeconds: route.duration,
      steps: finalSteps,
      stepDistances: buildStepDistances(coordinates, finalSteps),
    } satisfies RoutePlan;
  });

  return chooseBestRide(plans);
}

export async function fetchRoute(
  origin: LatLng,
  destination: PlaceResult,
  signal?: AbortSignal,
  /** Direction of travel, when rerouting on the move. */
  heading?: number,
): Promise<RoutePlan> {
  if (hasGoogleKey) {
    try {
      return await fetchGoogleRoute(origin, destination, signal, heading);
    } catch (error) {
      // Only the caller's cancel stops here. A timeout is a failure and falls back.
      if (signal?.aborted) throw error;
      // Fall back to OSRM; the UI labels it as a backup route.
      console.warn('[Wheely] Google route failed, using OSRM:', error instanceof Error ? error.message : error);
    }
  }
  return fetchOsrmRoute(origin, destination, signal);
}

/**
 * Line to show with a displayed route. Google requires a warning on two-wheeler
 * routes; the backup label explains a car route that may sit off Google's roads.
 */
export function routeNotice(plan: RoutePlan | null): string | null {
  if (!hasGoogleKey || !plan) return null;
  return plan.source === 'google'
    ? 'Two-wheeler route (beta) • follow road signs'
    : 'Backup car route • may not match the map';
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

export function headingDeltaDegrees(a: number, b: number) {
  return Math.abs(((a - b + 540) % 360) - 180);
}

/**
 * Projects the rider onto the route polyline using distance, GPS course, and
 * segment continuity. On India's stacked flyovers and dense parallel grids,
 * pure 2D nearest-segment matching can lock onto the wrong level of road; the
 * heading penalty keeps the rider on the road they are actually traveling.
 */
export function projectRoute(
  current: LatLng,
  coordinates: LatLng[],
  options?: RouteProjectionOptions,
): RouteProjection | null {
  if (coordinates.length < 2) return null;

  const moving = typeof options?.speed === 'number' && options.speed > 3;
  const gpsHeading =
    typeof options?.heading === 'number' && Number.isFinite(options.heading) && options.heading >= 0
      ? options.heading
      : null;
  const previousSegment = options?.previousSegment ?? null;

  let bestScore = Infinity;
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
    const from = options?.fromMeters ?? -Infinity;
    const to = options?.toMeters ?? Infinity;
    if (cumulative + segmentLength < from || cumulative > to) {
      cumulative += segmentLength;
      total += segmentLength;
      continue;
    }

    // Local equirectangular projection keeps the math cheap at city scale.
    const cosLat = Math.cos(((a.latitude + b.latitude) / 2) * Math.PI / 180);
    const dx = (b.longitude - a.longitude) * cosLat;
    const dy = b.latitude - a.latitude;
    const px = (current.longitude - a.longitude) * cosLat;
    const py = current.latitude - a.latitude;
    const denominator = dx * dx + dy * dy;
    const rawRatio = denominator > 0 ? (px * dx + py * dy) / denominator : 0;
    const ratio = Math.min(
      1,
      (to - cumulative) / segmentLength,
      Math.max(0, (from - cumulative) / segmentLength, rawRatio),
    );

    const projected = {
      latitude: a.latitude + (b.latitude - a.latitude) * ratio,
      longitude: a.longitude + (b.longitude - a.longitude) * ratio,
    };
    const distance = distanceMeters(current, projected);
    let score = distance;

    if (moving && gpsHeading != null) {
      const delta = headingDeltaDegrees(bearingBetween(a, b), gpsHeading);
      score += delta > 65 ? 25 + (delta - 65) * 1.2 : delta * 0.2;
    }
    if (previousSegment != null) {
      const jump = Math.abs(i - previousSegment);
      if (jump > 3) score += Math.min(jump, 20) * 0.6;
    }
    if (options?.aroundMeters != null) {
      score += Math.max(0, cumulative + segmentLength * ratio - options.aroundMeters) * 0.1;
    }

    if (score < bestScore) {
      bestScore = score;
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

  if (!Number.isFinite(bestScore)) return null;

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
    segmentIndex: bestSegment,
    distanceFromStart: bestDistanceFromStart,
    remainingMeters,
    totalMeters: total,
    ratio: total > 0 ? Math.min(1, Math.max(0, bestDistanceFromStart / total)) : 0,
    distanceToRoute: bestDistance,
    traveled,
    remaining,
  };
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
