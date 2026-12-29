/**
 * Speed-adaptive navigation camera.
 *
 * Mirrors standard turn-by-turn practice (Mapbox Navigation viewport data
 * source / Google Maps style): zoom in at low speed where streets, buildings,
 * and turn detail matter; zoom out on highways so more of the route is visible.
 * Zoom is quantized to quarter steps to avoid restlessness.
 */
/** At this zoom or closer, the route is widened to hold Google road names. */
export const ROAD_NAME_MIN_ZOOM = 18;

/** [km/h, map zoom]; the camera glides between these. Higher zoom is closer. */
const SPEED_ZOOMS = [
  [10, 20],
  [20, 19.5],
  [30, 19],
  [50, 18.25],
  [65, 17.25],
  [80, 16.5],
  [100, 15.5],
] as const;

/** [map zoom, route line width in dp]; thin when zoomed out so two carriageways stay apart. */
const ROUTE_WIDTHS = [
  [13, 4],
  [16, 6],
  [17, 9],
  [17.5, 12],
  [ROAD_NAME_MIN_ZOOM, 18],
  [19, 20],
  [19.5, 22],
] as const;

function interpolate(stops: readonly (readonly [number, number])[], at: number) {
  let [fromAt, fromValue] = stops[0];
  for (const [toAt, toValue] of stops) {
    if (at <= toAt) {
      const t = toAt === fromAt ? 1 : Math.max(0, (at - fromAt) / (toAt - fromAt));
      return fromValue + (toValue - fromValue) * t;
    }
    [fromAt, fromValue] = [toAt, toValue];
  }
  return fromValue;
}

/** Route line width for the map's actual zoom, interpolated between the stops. */
export function routeWidthForZoom(zoom: number) {
  return interpolate(ROUTE_WIDTHS, zoom);
}

/** Shortest signed angle from north, in [-180, 180). */
export function angleFromNorth(heading: number) {
  return ((heading % 360) + 540) % 360 - 180;
}

/** How far below the camera's centre the rider sits, as a share of the map's visible height. */
const RIDER_DROP = 0.28;
/** While moving the rider sits this much higher than when stopped, in dp. */
const MOVING_LIFT = 20;
/** [km/h to switch on, km/h to switch off]; the gap stops flickering at the limit. */
const MOVING_KMH = [5, 3] as const;
const FAST_KMH = [60, 57] as const;
/** Nearly top-down when stopped, leaning further when moving and at speed. Degrees. */
export const NAV_PITCH = 20;
const MOVING_PITCH = 36;
const FAST_PITCH = 43;
/** The tilts RIDER_DROP and MOVING_LIFT were tuned at; steeper ones keep the same screen position. */
const TUNED_MOVING_PITCH = 28;
const TUNED_FAST_PITCH = 35;
/** Camera distance from the map centre, in map heights (Google's 30 degree field of view). */
const CAMERA_DISTANCE = 1 / (2 * Math.tan((15 * Math.PI) / 180));

export type NavCamera = {
  zoom: number;
  lookAheadMeters: number;
  pitch: number;
  moving: boolean;
};

/**
 * The ground distance behind the camera's centre to use at `pitch`, so the rider
 * appears where `drop` put them at `tunedPitch`. Tilting more would otherwise
 * push the rider up the screen. All distances in dp.
 */
function dropAtPitch(drop: number, tunedPitch: number, pitch: number, cameraDistance: number) {
  const tuned = (tunedPitch * Math.PI) / 180;
  const actual = (pitch * Math.PI) / 180;
  const onScreen = (drop * Math.cos(tuned)) / (1 - (drop * Math.sin(tuned)) / cameraDistance);
  return onScreen / (Math.cos(actual) + (onScreen * Math.sin(actual)) / cameraDistance);
}

export function adaptiveNavCamera(speedMps: number, visibleHeight: number, previous?: NavCamera): NavCamera {
  const kmh = Math.max(0, Number.isFinite(speedMps) ? speedMps * 3.6 : 0);
  const target = Math.round(interpolate(SPEED_ZOOMS, kmh) * 4) / 4;
  // A quarter step is needed to move, so a steady speed does not make it hunt.
  const zoom = previous && Math.abs(target - previous.zoom) < 0.25 ? previous.zoom : target;
  const moving = kmh > MOVING_KMH[previous?.moving ? 1 : 0];
  const pitch = kmh > FAST_KMH[previous?.pitch === FAST_PITCH ? 1 : 0] ? FAST_PITCH : moving ? MOVING_PITCH : NAV_PITCH;

  // Keep the rider at the same place low on the screen at any zoom, so most of
  // the map shows the road ahead.
  const metersPerDp = 152500 / 2 ** zoom;
  const dropDp = Math.min(200, Math.max(90, visibleHeight * RIDER_DROP)) - (moving ? MOVING_LIFT : 0);
  const tunedPitch = pitch === FAST_PITCH ? TUNED_FAST_PITCH : pitch === MOVING_PITCH ? TUNED_MOVING_PITCH : pitch;
  const groundDp = dropAtPitch(dropDp, tunedPitch, pitch, visibleHeight * CAMERA_DISTANCE);
  const lookAheadMeters = Math.round(groundDp * metersPerDp);

  return { zoom, lookAheadMeters, pitch, moving };
}

/** Geographic accuracy halo radius in meters, clamped for visor legibility. */
export function accuracyHaloRadius(accuracy?: number | null) {
  if (typeof accuracy !== 'number' || !Number.isFinite(accuracy) || accuracy <= 0) return 0;
  return Math.round(Math.min(50, Math.max(8, accuracy)));
}
