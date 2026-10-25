// Shape helpers shared by dirt painting and grime objects. blobPoints draws from the random generator
// in exactly the prototype's order, which keeps dirt layouts and object positions identical to it.
import { TAU } from '../util/math';
import type { Rng } from '../util/rng';

export type Point = [number, number];

/** Irregular blob outline: n points around (cx, cy) with radius jittered by ±jitter. */
export function blobPoints(rng: Rng, cx: number, cy: number, r: number, n = 9, jitter = 0.35): Point[] {
  const pts: Point[] = [];
  const off = rng.range(0, TAU);
  for (let i = 0; i < n; i++) {
    const a = off + (i / n) * TAU;
    const rr = r * (1 - jitter + rng.next() * jitter * 2);
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return pts;
}

/**
 * The closed Catmull-Rom curve through `pts` (as the prototype's smoothClosedPath draws it),
 * flattened into a polygon with `steps` points per segment.
 */
export function smoothPolygon(pts: readonly Point[], k = 1, steps = 6): Point[] {
  const n = pts.length;
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const c1x = p1[0] + ((p2[0] - p0[0]) / 6) * k;
    const c1y = p1[1] + ((p2[1] - p0[1]) / 6) * k;
    const c2x = p2[0] - ((p3[0] - p1[0]) / 6) * k;
    const c2y = p2[1] - ((p3[1] - p1[1]) / 6) * k;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const u = 1 - t;
      out.push([
        u * u * u * p1[0] + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * p2[0],
        u * u * u * p1[1] + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * p2[1],
      ]);
    }
  }
  return out;
}
