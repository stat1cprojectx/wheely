import type { LatLng } from './location';
import { distanceMeters, headingDeltaDegrees, projectRoute, type RouteProjection } from './routing';

/** How far behind and ahead of the last position the rider is looked for. */
const BEHIND_METERS = 40;
const AHEAD_METERS = 120;
const AHEAD_SECONDS = 8;
/** A match further along than the window needs this many fixes to agree. */
const JUMP_FIXES = 3;
const JUMP_MAX_DISTANCE = 25;
const JUMP_MAX_HEADING = 45;

/**
 * Follows the rider along one route. Out-and-back routes pass the same spot
 * twice, so the nearest point alone is not enough: progress only moves on from
 * where it was, unless several moving fixes agree on somewhere else.
 */
export function createRouteTracker(coordinates: LatLng[]) {
  let progress = 0;
  let jumpFixes = 0;
  let jumpAt = 0;
  let lastFix: LatLng | null = null;
  let last: RouteProjection | null = null;

  return {
    reset(meters: number) {
      progress = meters;
      jumpFixes = 0;
      lastFix = null;
      last = null;
    },
    /** Safe to call again with the same fix; it only counts once. */
    update(fix: LatLng): RouteProjection | null {
      if (fix === lastFix) return last;
      lastFix = fix;
      const speed = fix.speed ?? 0;
      const options = { heading: fix.heading, speed };
      let match = projectRoute(fix, coordinates, {
        ...options,
        fromMeters: progress - BEHIND_METERS,
        toMeters: progress + Math.max(AHEAD_METERS, speed * AHEAD_SECONDS),
        aroundMeters: progress,
      });
      const anywhere = projectRoute(fix, coordinates, options);

      const elsewhere =
        !!match &&
        !!anywhere &&
        match.distanceToRoute > JUMP_MAX_DISTANCE &&
        anywhere.distanceToRoute <= JUMP_MAX_DISTANCE &&
        speed > 3 &&
        fix.heading != null &&
        headingDeltaDegrees(anywhere.bearing, fix.heading) <= JUMP_MAX_HEADING;
      if (elsewhere && anywhere) {
        // Consecutive fixes must also agree with each other.
        const agrees = jumpFixes > 0 && distanceMeters(anywhere.point, fix) <= JUMP_MAX_DISTANCE &&
          anywhere.distanceFromStart >= jumpAt - BEHIND_METERS;
        jumpFixes = agrees ? jumpFixes + 1 : 1;
        jumpAt = anywhere.distanceFromStart;
        if (jumpFixes >= JUMP_FIXES) {
          match = anywhere;
          jumpFixes = 0;
        }
      } else {
        jumpFixes = 0;
      }

      // Riding away from the route must not drag progress along with it.
      if (match && match.distanceToRoute <= JUMP_MAX_DISTANCE * 2) progress = match.distanceFromStart;
      last = match;
      return match;
    },
  };
}

/** The route cut at `meters` from its start, for the ridden and remaining lines. */
export function splitRoute(coordinates: LatLng[], meters: number) {
  let cumulative = 0;
  for (let i = 0; i < coordinates.length - 1; i += 1) {
    const a = coordinates[i];
    const b = coordinates[i + 1];
    const length = distanceMeters(a, b);
    if (length > 0 && cumulative + length >= meters) {
      const ratio = Math.max(0, (meters - cumulative) / length);
      const point = {
        latitude: a.latitude + (b.latitude - a.latitude) * ratio,
        longitude: a.longitude + (b.longitude - a.longitude) * ratio,
      };
      return { point, traveled: [...coordinates.slice(0, i + 1), point], remaining: [point, ...coordinates.slice(i + 1)] };
    }
    cumulative += length;
  }
  return { point: coordinates[coordinates.length - 1] ?? null, traveled: coordinates, remaining: [] as LatLng[] };
}
