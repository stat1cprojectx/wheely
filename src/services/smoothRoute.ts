import type { LatLng } from './location';

/** A bend sharper than this between two segments is a real corner and stays sharp. Degrees. */
const CORNER = 60;
/** Spacing of the points added along a curve, and the most added to one segment. */
const STEP_METERS = 4;
const MAX_STEPS = 6;

type Vector = [number, number];

/**
 * Curves the route line through its own points, so a roundabout reads as a
 * circle and not a polygon. Every original point is kept; real corners and
 * straight roads are left as they are.
 */
export function smoothRoute(points: LatLng[]): LatLng[] {
  const path = points.filter(
    (p, i) => i === 0 || p.latitude !== points[i - 1].latitude || p.longitude !== points[i - 1].longitude,
  );
  if (path.length < 3) return path;

  // Flat metres around the start; the error is negligible for the shape of a bend.
  const perLat = 111320;
  const perLon = perLat * Math.cos((path[0].latitude * Math.PI) / 180);
  const xy = path.map((p): Vector => [p.longitude * perLon, p.latitude * perLat]);
  const lengths = xy.slice(1).map((b, i) => Math.hypot(b[0] - xy[i][0], b[1] - xy[i][1]));
  const unit = lengths.map((length, i): Vector => [
    (xy[i + 1][0] - xy[i][0]) / length,
    (xy[i + 1][1] - xy[i][1]) / length,
  ]);

  /** Direction of the line through a gently bending point; null at ends and corners. */
  const tangents = xy.map((_, i): Vector | null => {
    if (i === 0 || i === xy.length - 1) return null;
    const [a, b] = [unit[i - 1], unit[i]];
    const bend = (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) * 180) / Math.PI;
    if (bend < 3 || bend > CORNER) return null;
    const length = Math.hypot(a[0] + b[0], a[1] + b[1]);
    return [(a[0] + b[0]) / length, (a[1] + b[1]) / length];
  });

  const result: LatLng[] = [path[0]];
  for (let i = 0; i < lengths.length; i += 1) {
    const [from, to] = [tangents[i], tangents[i + 1]];
    if (from || to) {
      const length = lengths[i];
      // Short handles beside short segments, so a long straight does not bulge.
      const out = Math.min(length, lengths[i - 1] ?? length) / 3;
      const into = Math.min(length, lengths[i + 1] ?? length) / 3;
      const t1 = from ?? unit[i];
      const t2 = to ?? unit[i];
      const [p1, p2] = [xy[i], xy[i + 1]];
      const c1: Vector = [p1[0] + t1[0] * out, p1[1] + t1[1] * out];
      const c2: Vector = [p2[0] - t2[0] * into, p2[1] - t2[1] * into];
      const steps = Math.min(MAX_STEPS, Math.ceil(length / STEP_METERS));
      for (let step = 1; step < steps; step += 1) {
        const t = step / steps;
        const u = 1 - t;
        const at = (axis: 0 | 1) =>
          u * u * u * p1[axis] + 3 * u * u * t * c1[axis] + 3 * u * t * t * c2[axis] + t * t * t * p2[axis];
        result.push({ latitude: at(1) / perLat, longitude: at(0) / perLon });
      }
    }
    result.push(path[i + 1]);
  }
  return result;
}
