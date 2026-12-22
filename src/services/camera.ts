/**
 * Speed-adaptive navigation camera.
 *
 * Mirrors standard turn-by-turn practice (Mapbox Navigation viewport data
 * source / Google Maps style): zoom in at low speed where streets, buildings,
 * and turn detail matter; zoom out on highways so more of the route is visible.
 * All values are clamped and quantized to half-zoom steps to avoid restlessness.
 */
const MIN_ZOOM = 15;
const MAX_ZOOM = 19;
/** At this zoom or closer, the route is widened to hold Google road names. */
export const ROAD_NAME_MIN_ZOOM = 17.5;

/** [map zoom, route line width in dp]; 17.5 and up is wide enough to hold road names. */
const ROUTE_WIDTHS = [
  [13, 5],
  [16, 10],
  [ROAD_NAME_MIN_ZOOM, 18],
  [19, 22],
] as const;

/** Route line width for the map's actual zoom, interpolated between the stops. */
export function routeWidthForZoom(zoom: number) {
  let [fromZoom, fromWidth]: readonly number[] = ROUTE_WIDTHS[0];
  for (const [toZoom, toWidth] of ROUTE_WIDTHS) {
    if (zoom <= toZoom) {
      const t = toZoom === fromZoom ? 1 : Math.max(0, (zoom - fromZoom) / (toZoom - fromZoom));
      return fromWidth + (toWidth - fromWidth) * t;
    }
    [fromZoom, fromWidth] = [toZoom, toWidth];
  }
  return fromWidth;
}

/** Shortest signed angle from north, in [-180, 180). */
export function angleFromNorth(heading: number) {
  return ((heading % 360) + 540) % 360 - 180;
}

export function adaptiveNavCamera(speedMps: number, previousZoom?: number) {
  const kmh = Math.max(0, Number.isFinite(speedMps) ? speedMps * 3.6 : 0);
  // Leaving the close zoom takes 55 km/h and returning to it takes 45 km/h.
  const closeLimit = previousZoom == null ? 50 : previousZoom >= ROAD_NAME_MIN_ZOOM ? 55 : 45;
  let rawZoom: number;
  if (kmh <= 20) rawZoom = 19; // congestion / dense streets
  else if (kmh <= 35) rawZoom = 18.5; // slow urban
  else if (kmh <= closeLimit) rawZoom = ROAD_NAME_MIN_ZOOM; // urban roads
  else if (kmh <= 70) rawZoom = 16.5; // arterials
  else if (kmh <= 90) rawZoom = 16; // fast arterials / motorways
  else if (kmh <= 110) rawZoom = 15.5; // highways
  else rawZoom = 15; // high-speed highways

  const targetZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, rawZoom));
  // Require a full half-zoom step before leaving the current level.
  const zoom =
    previousZoom != null && Math.abs(targetZoom - previousZoom) < 0.5 ? previousZoom : targetZoom;

  // Push the rider lower on screen with more road ahead as speed increases.
  const lookAheadMeters = Math.round(Math.min(130, Math.max(40, 40 + kmh * 0.7)));

  return { zoom, lookAheadMeters };
}

/** Geographic accuracy halo radius in meters, clamped for visor legibility. */
export function accuracyHaloRadius(accuracy?: number | null) {
  if (typeof accuracy !== 'number' || !Number.isFinite(accuracy) || accuracy <= 0) return 0;
  return Math.round(Math.min(50, Math.max(8, accuracy)));
}
