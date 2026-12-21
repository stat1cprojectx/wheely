import type { LatLng } from './location';
import { bearingBetween, distanceMeters } from './routing';

export const SIMULATION_SPEED_MPS = 12;

export type SimulatedSample = LatLng & {
  speed: number;
  heading: number;
  done: boolean;
};

type Segment = {
  from: LatLng;
  to: LatLng;
  start: number;
  length: number;
};

/**
 * Samples a smooth position along an OSRM route geometry. Used by the
 * Simulate Ride toggle so camera bearing/pitch and turn banners can be
 * verified without moving the phone.
 */
export function createRouteSampler(coordinates: LatLng[]) {
  const segments: Segment[] = [];
  let cumulative = 0;

  for (let i = 0; i < coordinates.length - 1; i += 1) {
    const from = coordinates[i];
    const to = coordinates[i + 1];
    const length = distanceMeters(from, to);
    if (length <= 0) continue;
    segments.push({ from, to, start: cumulative, length });
    cumulative += length;
  }

  const length = cumulative;
  const last = coordinates[coordinates.length - 1];
  const fallbackHeading = segments.length
    ? bearingBetween(segments[segments.length - 1].from, segments[segments.length - 1].to)
    : 0;

  return {
    length,
    sample(meters: number): SimulatedSample {
      const target = Math.max(0, Math.min(meters, length));
      for (const segment of segments) {
        if (target > segment.start + segment.length && segment !== segments[segments.length - 1]) continue;
        const ratio = segment.length > 0 ? Math.min(1, Math.max(0, (target - segment.start) / segment.length)) : 1;
        return {
          latitude: segment.from.latitude + (segment.to.latitude - segment.from.latitude) * ratio,
          longitude: segment.from.longitude + (segment.to.longitude - segment.from.longitude) * ratio,
          speed: SIMULATION_SPEED_MPS,
          heading: bearingBetween(segment.from, segment.to),
          done: target >= length,
        };
      }
      return {
        latitude: last.latitude,
        longitude: last.longitude,
        speed: 0,
        heading: fallbackHeading,
        done: true,
      };
    },
  };
}
