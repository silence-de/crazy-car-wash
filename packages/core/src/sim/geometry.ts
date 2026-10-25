// Car geometry baked from the prototype's procedural art (packages/tools/bake-geometry.mjs):
// the cleaning grid, which part every cell belongs to, wheel boxes, and 1-unit masks for painting dirt.
import type { CarId } from '../content';
import { GEOMETRY_DATA } from './geometry-data';

/** Logical cell size in car units. */
export const CS = 4;
/** Paint samples per cell edge: masks and starting dirt are worked out on a 1-unit grid. */
export const SUB = 4;

export interface WheelRect {
  x: number;
  y: number;
  w: number;
  h: number;
  big?: boolean;
}

/** As stored in geometry-data.ts. */
export interface BakedGeometry {
  W: number;
  L: number;
  cw: number;
  ch: number;
  cols: number;
  rows: number;
  y0: number;
  y1: number;
  parts: { id: string; name: string }[];
  wheels: WheelRect[];
  /** Per cell, as value/run pairs: 0 outside the car, otherwise part index + 2. */
  cells: string;
  /** Sample masks, each row XORed with the row above, as alternating 0/1 run lengths. */
  /** Inside the outline and not in a no-dirt area: everything painted is clipped to this. */
  clip: string;
  /** Glass, cockpits, open cargo beds and wheels: never oxidised. */
  noWax: string;
  /** The prototype's 26- and 18-unit strokes along the compound outline, clipped to the inside. */
  band26: string;
  band18: string;
}

export interface CarGeometry {
  id: CarId;
  /** Body width and length. */
  W: number;
  L: number;
  /** Canvas size: the body plus padding. */
  cw: number;
  ch: number;
  cols: number;
  rows: number;
  cs: number;
  /** Car coordinates of the grid's top-left corner. */
  ox: number;
  oy: number;
  /** Vertical extent of everything that can get dirty. */
  y0: number;
  y1: number;
  parts: readonly { id: string; name: string }[];
  wheels: readonly WheelRect[];
  inCar: Uint8Array;
  /** Part index per cell, -1 outside. */
  part: Int8Array;
  /** Indices of the cells on the car, row by row. */
  cells: Int32Array;
  /** Sample grid: (cols × SUB) by (rows × SUB). */
  sw: number;
  sh: number;
  clip: Uint8Array;
  noWax: Uint8Array;
  band26: Uint8Array;
  band18: Uint8Array;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_INDEX = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64.length; i++) t[B64.charCodeAt(i)] = i;
  return t;
})();

/** Base64 to bytes, without relying on atob (not every mini-game runtime has it). */
export function decodeBase64(s: string): Uint8Array {
  const clean = s.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let buf = 0;
  let bits = 0;
  let o = 0;
  for (let i = 0; i < clean.length; i++) {
    const v = B64_INDEX[clean.charCodeAt(i)];
    if (v < 0) throw new Error('bad base64');
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (buf >> bits) & 0xff;
    }
  }
  return out;
}

/** Unsigned LEB128 varints. */
export function decodeVarints(bytes: Uint8Array): number[] {
  const out: number[] = [];
  let v = 0;
  let mul = 1;
  for (const b of bytes) {
    v += (b & 0x7f) * mul;
    if (b & 0x80) mul *= 128;
    else {
      out.push(v);
      v = 0;
      mul = 1;
    }
  }
  return out;
}

/** Expands row-XORed alternating 0/1 run lengths back into a width × height bit mask. */
function unpackBits(packed: string, width: number, height: number): Uint8Array {
  const runs = decodeVarints(decodeBase64(packed));
  const out = new Uint8Array(width * height);
  let o = 0;
  let v = 0;
  for (const n of runs) {
    if (v) out.fill(1, o, o + n);
    o += n;
    v ^= 1;
  }
  if (o !== out.length) throw new Error(`mask runs cover ${o} of ${out.length} samples`);
  for (let i = width; i < out.length; i++) out[i] ^= out[i - width];
  return out;
}

/** Expands [value, count, value, count, …] into a byte array of the given length. */
function unpackRuns(packed: string, length: number): Uint8Array {
  const runs = decodeVarints(decodeBase64(packed));
  const out = new Uint8Array(length);
  let o = 0;
  for (let k = 0; k < runs.length; k += 2) {
    out.fill(runs[k], o, o + runs[k + 1]);
    o += runs[k + 1];
  }
  if (o !== length) throw new Error(`geometry runs cover ${o} of ${length} entries`);
  return out;
}

export function decodeGeometry(id: CarId, b: BakedGeometry): CarGeometry {
  const n = b.cols * b.rows;
  const raw = unpackRuns(b.cells, n);
  const inCar = new Uint8Array(n);
  const part = new Int8Array(n).fill(-1);
  const cells: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!raw[i]) continue;
    inCar[i] = 1;
    part[i] = raw[i] - 2;
    cells.push(i);
  }
  const sw = b.cols * SUB;
  const sh = b.rows * SUB;
  return {
    id,
    W: b.W,
    L: b.L,
    cw: b.cw,
    ch: b.ch,
    cols: b.cols,
    rows: b.rows,
    cs: CS,
    ox: -b.cw / 2,
    oy: -b.ch / 2,
    y0: b.y0,
    y1: b.y1,
    parts: b.parts,
    wheels: b.wheels,
    inCar,
    part,
    cells: Int32Array.from(cells),
    sw,
    sh,
    clip: unpackBits(b.clip, sw, sh),
    noWax: unpackBits(b.noWax, sw, sh),
    band26: unpackBits(b.band26, sw, sh),
    band18: unpackBits(b.band18, sw, sh),
  };
}

const cache = new Map<CarId, CarGeometry>();

export function getGeometry(id: CarId): CarGeometry {
  let g = cache.get(id);
  if (!g) {
    const b = GEOMETRY_DATA[id];
    if (!b) throw new Error(`no baked geometry for ${id}`);
    g = decodeGeometry(id, b);
    cache.set(id, g);
  }
  return g;
}
