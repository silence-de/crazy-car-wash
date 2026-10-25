// One kind of dirt on a car (mud, grime film, foam, oxidised paint): an amount per cell,
// totals per part, and a dirty rectangle so the renderer only re-uploads what changed.
import type { CarGeometry } from './geometry';

/** Amounts below this are treated as no dirt at all. */
export const EPS = 0.025;

export interface CellRect {
  c0: number;
  r0: number;
  c1: number;
  r1: number;
}

export class Layer {
  readonly amt: Float32Array;
  readonly amt0: Float32Array;
  readonly partLeft: Float32Array;
  readonly partTotal: Float32Array;
  left = 0;
  total = 0;
  private dirty: CellRect | null = null;

  constructor(
    private readonly g: CarGeometry,
    readonly kind: 'mud' | 'film' | 'foam' | 'dull',
  ) {
    const n = g.cols * g.rows;
    this.amt = new Float32Array(n);
    this.amt0 = new Float32Array(n);
    this.partLeft = new Float32Array(g.parts.length);
    this.partTotal = new Float32Array(g.parts.length);
  }

  /** Sets the starting amounts; with `startFull` false the layer starts empty (foam). */
  init(amt0: Float32Array, startFull: boolean): void {
    this.partLeft.fill(0);
    this.partTotal.fill(0);
    this.left = 0;
    this.total = 0;
    const part = this.g.part;
    for (let i = 0; i < amt0.length; i++) {
      const a = amt0[i] > EPS ? amt0[i] : 0;
      this.amt0[i] = a;
      this.amt[i] = startFull ? a : 0;
      const p = part[i];
      if (p >= 0) this.partTotal[p] += a;
      this.total += a;
      if (startFull) {
        if (p >= 0) this.partLeft[p] += a;
        this.left += a;
      }
    }
    this.markAll();
  }

  /** Share of the starting amount still left in a cell (0 when it never had any). */
  ratio(i: number): number {
    const a0 = this.amt0[i];
    return a0 > EPS ? this.amt[i] / a0 : 0;
  }

  /** Sets a cell's amount, keeping the totals in step. Returns the change. */
  set(i: number, na: number): number {
    const d = na - this.amt[i];
    if (d === 0) return 0;
    this.amt[i] = na;
    const p = this.g.part[i];
    if (p >= 0) this.partLeft[p] += d;
    this.left += d;
    return d;
  }

  /**
   * Call after every cell of part `p` was set to 0: clears the float drift the running totals
   * pick up from thousands of small updates, so "done" parts read exactly zero.
   */
  resyncCleanPart(p: number): void {
    this.left -= this.partLeft[p];
    this.partLeft[p] = 0;
  }

  mark(c0: number, r0: number, c1: number, r1: number): void {
    const d = this.dirty;
    if (!d) this.dirty = { c0, r0, c1, r1 };
    else {
      if (c0 < d.c0) d.c0 = c0;
      if (r0 < d.r0) d.r0 = r0;
      if (c1 > d.c1) d.c1 = c1;
      if (r1 > d.r1) d.r1 = r1;
    }
  }

  markAll(): void {
    this.dirty = { c0: 0, r0: 0, c1: this.g.cols - 1, r1: this.g.rows - 1 };
  }

  /** The cells changed since the last call (null when nothing changed), for the renderer. */
  takeDirty(): CellRect | null {
    const d = this.dirty;
    this.dirty = null;
    return d;
  }

  /**
   * Radial brush over cells on the car. `fn(i, falloff)` returns the new amount, or undefined to skip.
   * Falloff is (1 − d²)^1.5 from the centre to the radius. Returns the total change.
   */
  brush(x: number, y: number, r: number, fn: (i: number, falloff: number) => number | undefined): number {
    const g = this.g;
    const gx = (x - g.ox) / g.cs - 0.5;
    const gy = (y - g.oy) / g.cs - 0.5;
    const rc = r / g.cs;
    const c0 = Math.max(0, Math.floor(gx - rc));
    const c1 = Math.min(g.cols - 1, Math.ceil(gx + rc));
    const r0 = Math.max(0, Math.floor(gy - rc));
    const r1 = Math.min(g.rows - 1, Math.ceil(gy + rc));
    if (c0 > c1 || r0 > r1) return 0;
    const inv = 1 / (rc * rc);
    let total = 0;
    for (let rr = r0; rr <= r1; rr++) {
      for (let cc = c0; cc <= c1; cc++) {
        const dx = cc - gx;
        const dy = rr - gy;
        const d2 = (dx * dx + dy * dy) * inv;
        if (d2 >= 1) continue;
        const i = rr * g.cols + cc;
        if (!g.inCar[i]) continue;
        const f = 1 - d2;
        const na = fn(i, f * Math.sqrt(f));
        if (na === undefined) continue;
        total += this.set(i, na);
      }
    }
    if (total !== 0) this.mark(c0, r0, c1, r1);
    return total;
  }
}

/** Residue the eye can pick up: enough of the cell left for the noise mask to show solid specks. */
export const visibleAmt = (layer: Layer, i: number): number => (layer.amt[i] > 0.06 && layer.ratio(i) > 0.3 ? layer.amt[i] : 0);
