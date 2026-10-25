// Where a car sits in the wash bay. Long vehicles are shown larger and roll through the bay in
// sections, like a tunnel wash. Tools have a fixed size on screen, so the scale chosen here also
// decides how much scrubbing a car takes.
import type { CarGeometry } from '../sim';

/** The screen area the wash bay may use, in the presentation's logical pixels. */
export interface BayViewport {
  /** Screen width and height. Cars drive in from below the bottom edge and leave over the top. */
  width: number;
  height: number;
  /** Free band between the customer card (or the bay tabs) and the part chips. */
  top: number;
  bottom: number;
}

/**
 * The phone the v0.3 balance was tuned on: the prototype's 358 × 828 stage in a 390 × 844 viewport.
 * The bay tabs of a multi-bay shop push the top down. Used by the balance bots.
 */
export const REFERENCE_VIEWPORT: Readonly<BayViewport> = { width: 358, height: 828, top: 161.546875, bottom: 636 };
export const REFERENCE_VIEWPORT_BAYS: Readonly<BayViewport> = { width: 358, height: 828, top: 206, bottom: 636 };

export interface CarSegment {
  /** Car-unit band this section covers; the first and last run out past the car's ends. */
  y0: number;
  y1: number;
  /** Screen y of the car's centre while this section is in the bay. */
  cy: number;
}

export interface CarLayout {
  /** Screen pixels per car unit. */
  s: number;
  cx: number;
  cy: number;
  /** Sections of a long vehicle, null when the whole car fits. */
  segs: CarSegment[] | null;
}

export function layoutCar(g: Pick<CarGeometry, 'W' | 'L' | 'y0' | 'y1'>, vp: BayViewport): CarLayout {
  const top = vp.top + 16;
  const bottom = vp.bottom - 8;
  const bayH = bottom - top;
  const mid = (top + bottom) / 2;
  // fit everything that can get dirty, not just the body: a spare wheel hidden under the UI can never be cleaned
  const e0 = g.y0;
  const e1 = g.y1;
  const ext = e1 - e0 + 16;
  const sW = Math.min((vp.width - 112) / (g.W + 24), 1.35);
  const sFit = Math.min(sW, bayH / ext);
  if (sFit >= sW * 0.78) return { s: sFit, cx: vp.width / 2, cy: mid - ((e0 + e1) / 2) * sFit, segs: null };
  const s = Math.min(sW, 1.15);
  const n = Math.max(2, Math.ceil(ext / ((bayH / s) * 0.95)));
  const len = (e1 - e0) / n;
  const segs: CarSegment[] = [];
  for (let i = 0; i < n; i++) {
    const y0 = e0 + i * len;
    const y1 = y0 + len;
    segs.push({ y0: i ? y0 : -2 * g.L, y1: i === n - 1 ? 2 * g.L : y1, cy: mid - ((y0 + y1) / 2) * s });
  }
  return { s, cx: vp.width / 2, cy: segs[0].cy, segs };
}
