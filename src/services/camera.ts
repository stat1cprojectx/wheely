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

/** Shortest signed angle from north, in [-180, 180). */
export function angleFromNorth(heading: number) {
  return ((heading % 360) + 540) % 360 - 180;
}

export function adaptiveNavCamera(speedMps: number, previousZoom?: number) {
  const kmh = Math.max(0, Number.isFinite(speedMps) ? speedMps * 3.6 : 0);
  let rawZoom: number;
  if (kmh <= 20) rawZoom = 19; // congestion / dense streets
  else if (kmh <= 35) rawZoom = 18.5; // slow urban
  else if (kmh <= 50) rawZoom = 17.5; // urban roads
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
