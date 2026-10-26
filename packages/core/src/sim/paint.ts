// Starting dirt for one car, ported from the prototype's paintMud / paintFilm / paintFoam / paintDull.
// Every random draw happens in the prototype's order, including draws that only chose a colour or a
// texture fleck, so the dirt layout and everything spawned afterwards match the prototype.
import { clamp, TAU } from '../util/math';
import type { Rng } from '../util/rng';
import type { CarGeometry } from './geometry';
import { Coverage } from './raster';
import { blobPoints, smoothPolygon } from './shapes';

const MUD_COLORS = 5; // the prototype picked one of five mud browns per blob

/** A mud blob plus its lighter core, as the prototype's blob() draws them. */
function blob(cov: Coverage, rng: Rng, x: number, y: number, r: number, alpha: number): void {
  cov.polygon(smoothPolygon(blobPoints(rng, x, y, r, 9, 0.36)), alpha);
  if (r > 9) cov.polygon(smoothPolygon(blobPoints(rng, x - r * 0.18, y - r * 0.2, r * 0.52, 7, 0.3)), alpha * 0.5);
}

const pickColor = (rng: Rng): void => void rng.int(0, MUD_COLORS - 1);

/** A painted layer: amounts per cell for the rules, opacity per 1-unit sample for drawing. */
export interface Painted {
  cells: Float32Array;
  samples: Uint8Array;
}

export function paintMud(g: CarGeometry, rng: Rng, level: number): Painted {
  const cov = new Coverage(g);
  const { W, L } = g;
  const centers: [number, number, number][] = [];
  const films = Math.round(5 + 6 * level);
  for (let i = 0; i < films; i++) {
    const x = rng.range(-W * 0.62, W * 0.62);
    const y = rng.range(-L * 0.56, L * 0.56);
    const r = rng.range(36, 100);
    const a = rng.range(0.14, 0.3) * Math.min(1.25, level);
    cov.radial(x, y, r, (t) => (t < 0.65 ? a - (a * 0.35 * t) / 0.65 : a * 0.65 * (1 - (t - 0.65) / 0.35)));
  }
  cov.fillMask(g.band26, 0.3 * Math.min(1.3, level));
  for (const w of g.wheels) {
    const cx = w.x + w.w / 2;
    const cy = w.y + w.h / 2;
    const side = cx === 0 ? 0 : Math.sign(cx);
    cov.roundRect(w.x, w.y, w.w, w.h, 8, 0.72);
    const n = Math.round((6 + 5 * level) * (w.big ? 1.8 : 1));
    for (let k = 0; k < n; k++) {
      const bx = cx - side * rng.range(-4, 48) + (side === 0 ? rng.range(-30, 30) : 0);
      const by = cy + rng.range(-w.h * 0.5, w.h * 1.5);
      const r = rng.range(7, 21) * (w.big ? 1.35 : 1);
      pickColor(rng);
      blob(cov, rng, bx, by, r, rng.range(0.82, 0.96));
      centers.push([bx, by, r]);
    }
    for (let k = 0; k < 4; k++) {
      pickColor(rng);
      const ex = cx - side * rng.range(8, 42);
      const ey = cy + rng.range(36, 96);
      const rx = rng.range(3, 6);
      const ry = rng.range(12, 34);
      cov.ellipse(ex, ey, rx, ry, 0, 0.5);
    }
  }
  const extra = Math.round(4 + 8 * level);
  for (let k = 0; k < extra; k++) {
    const x = rng.range(-W * 0.45, W * 0.45);
    const y = rng.range(-L * 0.46, L * 0.46);
    const r = rng.range(6, 17);
    pickColor(rng);
    blob(cov, rng, x, y, r, rng.range(0.78, 0.95));
    centers.push([x, y, r]);
  }
  const specks = Math.round(220 + 260 * level);
  for (let k = 0; k < specks; k++) {
    let x: number;
    let y: number;
    if (centers.length && rng.chance(0.75)) {
      const c = rng.pick(centers);
      const a = rng.range(0, TAU);
      const d = c[2] * (0.8 + Math.pow(rng.next(), 2) * 2.6);
      x = c[0] + Math.cos(a) * d;
      y = c[1] + Math.sin(a) * d;
    } else {
      x = rng.range(-W * 0.6, W * 0.6);
      y = rng.range(-L * 0.55, L * 0.55);
    }
    pickColor(rng);
    const alpha = rng.range(0.55, 0.95);
    cov.circle(x, y, rng.range(0.8, 3.4), alpha);
  }
  // Texture flecks drawn with source-atop: they recolour but never change opacity.
  for (let k = 0; k < 1600; k++) {
    rng.next();
    rng.next();
    rng.next();
    rng.next();
  }
  return { cells: cov.cellAmounts(), samples: cov.samples() };
}

/** The full-coverage road-grime coat: every stroke reveals bright paint. */
export function paintFilm(g: CarGeometry, rng: Rng, level: number): Painted {
  const cov = new Coverage(g);
  const { W, L } = g;
  cov.fillAll(clamp(0.66 + 0.12 * level, 0.62, 0.84));
  for (let i = 0; i < 16; i++) {
    const x = rng.range(-W * 0.6, W * 0.6);
    const y = rng.range(-L * 0.55, L * 0.55);
    const r = rng.range(40, 120);
    const a = rng.chance(0.55) ? 0.32 : 0.26;
    cov.radial(x, y, r, (t) => a * (1 - t));
  }
  for (let i = 0; i < 30; i++) {
    const a = rng.chance(0.6) ? 0.18 : 0.14;
    const x = rng.range(-W / 2, W / 2);
    const y = rng.range(-L / 2, L / 2);
    const rx = rng.range(2, 5);
    const ry = rng.range(18, 70);
    const rot = rng.range(-0.15, 0.15);
    cov.ellipse(x, y, rx, ry, rot, a);
  }
  cov.fillMask(g.band18, 0.3);
  // Texture flecks, then the glass tint: both drawn with source-atop, so they never add opacity.
  for (let k = 0; k < 1800; k++) {
    rng.next();
    rng.next();
    rng.next();
    rng.next();
  }
  return { cells: cov.cellAmounts(), samples: cov.samples() };
}

/** Foam starts empty; this only advances the random sequence past the prototype's foam texture. */
export function skipFoam(g: CarGeometry, rng: Rng): void {
  const n = Math.round((g.cw * g.ch) / 52);
  for (let i = 0; i < n * 4; i++) rng.next();
}

/** Oxidised paint in blotches (never on glass, wheels or open cargo areas). */
export function paintDull(g: CarGeometry, rng: Rng): Painted {
  const cov = new Coverage(g);
  const { W, L } = g;
  const n = Math.round(5 + (W * L) / 14000);
  for (let i = 0; i < n; i++) {
    const x = rng.range(-W * 0.45, W * 0.45);
    const y = rng.range(-L * 0.46, L * 0.46);
    const r = rng.range(34, 70);
    cov.polygon(smoothPolygon(blobPoints(rng, x, y, r, 11, 0.32)), 0.9);
  }
  // Flecks and arcs drawn with source-atop: random draws only.
  for (let i = 0; i < 1100 * 3 + 46 * 5; i++) rng.next();
  return { cells: cov.cellAmounts(g.noWax), samples: cov.samples(g.noWax) };
}
