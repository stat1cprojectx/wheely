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
  [5, 19.5],
  [12.5, 19.25],
  [20, 18.75],
  [32, 18],
  [47, 17.25],
  [62, 16.5],
  [80, 16],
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

export function adaptiveNavCamera(speedMps: number, previousZoom?: number) {
  const kmh = Math.max(0, Number.isFinite(speedMps) ? speedMps * 3.6 : 0);
  const target = Math.round(interpolate(SPEED_ZOOMS, kmh) * 4) / 4;
  // A quarter step is needed to move, so a steady speed does not make it hunt.
  const zoom = previousZoom != null && Math.abs(target - previousZoom) < 0.25 ? previousZoom : target;

  // Keep the rider about the same distance below the centre on screen at any zoom.
  const metersPerDp = 152500 / 2 ** zoom;
  const lookAheadMeters = Math.round(Math.min(160, Math.max(20, 100 * metersPerDp)));

  return { zoom, lookAheadMeters };
}

/** Geographic accuracy halo radius in meters, clamped for visor legibility. */
export function accuracyHaloRadius(accuracy?: number | null) {
  if (typeof accuracy !== 'number' || !Number.isFinite(accuracy) || accuracy <= 0) return 0;
  return Math.round(Math.min(50, Math.max(8, accuracy)));
}
