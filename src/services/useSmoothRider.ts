import { useEffect, useRef, useState } from 'react';
import type { LatLng } from './location';
import { bearingBetween, distanceMeters, offsetCoordinate } from './routing';
import type { createRouteSampler } from './simulation';

const TICK_MS = 120;
/** Stop predicting if fixes stop arriving. */
const MAX_PREDICT_SECONDS = 1.5;
/** Further than this from where the arrow is, jump rather than glide. */
const SNAP_METERS = 60;

export type RiderTarget = {
  /** The GPS fix this came from; a new object means a new fix. */
  fix: LatLng;
  point: LatLng;
  heading: number;
  /** Progress along the route when on it, so the arrow glides along the road. */
  meters: number | null;
};

export type SmoothRider = { point: LatLng; heading: number; meters: number | null };

function turnToward(from: number, to: number, amount: number) {
  return (from + (((to - from + 540) % 360) - 180) * amount + 360) % 360;
}

/**
 * GPS reports about once a second. This moves the arrow between fixes, carrying
 * it forward at the last speed and easing out any error when the next fix lands.
 * Returns null when there is nothing to smooth.
 */
export function useSmoothRider(
  target: RiderTarget | null,
  sampler: ReturnType<typeof createRouteSampler> | null,
): SmoothRider | null {
  const [rider, setRider] = useState<SmoothRider | null>(null);
  const targetRef = useRef<RiderTarget | null>(target);
  const samplerRef = useRef(sampler);
  const fixAtRef = useRef(0);
  if (target?.fix !== targetRef.current?.fix) fixAtRef.current = Date.now();
  targetRef.current = target;
  samplerRef.current = sampler;
  const active = !!target;

  useEffect(() => {
    if (!active) return;
    let shown: SmoothRider | null = null;
    fixAtRef.current = Date.now();
    const timer = setInterval(() => {
      const goal = targetRef.current;
      if (!goal) return;
      const age = Math.min(MAX_PREDICT_SECONDS, (Date.now() - fixAtRef.current) / 1000);
      const speed = (goal.fix.speed ?? 0) > 1 ? (goal.fix.speed as number) : 0;
      const route = samplerRef.current;
      let next: SmoothRider;

      if (goal.meters != null && route) {
        const predicted = goal.meters + speed * age;
        const previous = shown?.meters ?? goal.meters;
        let meters = predicted;
        if (Math.abs(predicted - previous) <= SNAP_METERS) {
          const carried = previous + speed * (TICK_MS / 1000);
          // Never slide backwards: after hard braking the arrow waits instead.
          meters = Math.max(previous, carried + (predicted - carried) * 0.25);
        }
        const sample = route.sample(meters);
        next = {
          point: { latitude: sample.latitude, longitude: sample.longitude, accuracy: goal.fix.accuracy },
          heading: turnToward(shown?.heading ?? sample.heading, sample.heading, 0.35),
          meters: Math.min(meters, route.length),
        };
      } else {
        const ahead = offsetCoordinate(goal.point, goal.heading, speed * age);
        const from = shown?.point;
        const point =
          from && distanceMeters(from, ahead) <= SNAP_METERS
            ? {
                latitude: from.latitude + (ahead.latitude - from.latitude) * 0.3,
                longitude: from.longitude + (ahead.longitude - from.longitude) * 0.3,
              }
            : ahead;
        const moved = from && speed > 0 && distanceMeters(from, point) > 0.5;
        next = {
          point: { ...point, accuracy: goal.fix.accuracy },
          heading: turnToward(shown?.heading ?? goal.heading, moved ? bearingBetween(from, point) : goal.heading, 0.35),
          meters: null,
        };
      }

      // Standing still: leave the map alone.
      if (
        shown &&
        distanceMeters(shown.point, next.point) < 0.2 &&
        Math.abs(((next.heading - shown.heading + 540) % 360) - 180) < 0.5
      ) {
        return;
      }
      shown = next;
      setRider(next);
    }, TICK_MS);
    return () => {
      clearInterval(timer);
      setRider(null);
    };
  }, [active]);

  return active ? rider : null;
}
