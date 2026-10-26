// A tiny software rasteriser for starting dirt. The prototype painted dirt on a canvas and read the
// opacity back per cell; here the same shapes are accumulated straight onto a 1-unit sample grid.
// Under normal (source-over) drawing, opacity combines as 1 − Π(1 − aᵢ), so the drawing order
// doesn't matter, only which shapes exist, and those come from the same random sequence.
import { SUB, type CarGeometry } from './geometry';
import type { Point } from './shapes';

export class Coverage {
  /** Transparency per sample: 1 = nothing painted yet. */
  private readonly T: Float32Array;

  constructor(private readonly g: CarGeometry) {
    this.T = new Float32Array(g.sw * g.sh).fill(1);
  }

  /** Sample index range whose centres lie in [a, b] (sample s sits at origin + s + 0.5). */
  private range(a: number, b: number, origin: number, size: number): [number, number] {
    return [Math.max(0, Math.ceil(a - origin - 0.5)), Math.min(size - 1, Math.floor(b - origin - 0.5))];
  }

  /** Paints alphaAt(x, y) over the box [x0, x1] × [y0, y1]. */
  private shade(x0: number, y0: number, x1: number, y1: number, alphaAt: (x: number, y: number) => number): void {
    const { ox, oy, sw, sh } = this.g;
    const [sx0, sx1] = this.range(x0, x1, ox, sw);
    const [sy0, sy1] = this.range(y0, y1, oy, sh);
    for (let sy = sy0; sy <= sy1; sy++) {
      const y = oy + sy + 0.5;
      const row = sy * sw;
      for (let sx = sx0; sx <= sx1; sx++) {
        const a = alphaAt(ox + sx + 0.5, y);
        if (a > 0) this.T[row + sx] *= 1 - a;
      }
    }
  }

  circle(x: number, y: number, r: number, a: number): void {
    const r2 = r * r;
    this.shade(x - r, y - r, x + r, y + r, (px, py) => ((px - x) ** 2 + (py - y) ** 2 <= r2 ? a : 0));
  }

  /** Radial gradient from the centre to `r`; `alphaAtT` maps t = distance / r (0–1) to opacity. */
  radial(x: number, y: number, r: number, alphaAtT: (t: number) => number): void {
    this.shade(x - r, y - r, x + r, y + r, (px, py) => {
      const t = Math.hypot(px - x, py - y) / r;
      return t < 1 ? alphaAtT(t) : 0;
    });
  }

  ellipse(x: number, y: number, rx: number, ry: number, rot: number, a: number): void {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const ext = Math.max(rx, ry);
    this.shade(x - ext, y - ext, x + ext, y + ext, (px, py) => {
      const dx = px - x;
      const dy = py - y;
      const u = (dx * c + dy * s) / rx;
      const v = (-dx * s + dy * c) / ry;
      return u * u + v * v <= 1 ? a : 0;
    });
  }

  roundRect(x: number, y: number, w: number, h: number, radius: number, a: number): void {
    const rr = Math.min(radius, w / 2, h / 2);
    this.shade(x, y, x + w, y + h, (px, py) => {
      const cx = px < x + rr ? x + rr : px > x + w - rr ? x + w - rr : px;
      const cy = py < y + rr ? y + rr : py > y + h - rr ? y + h - rr : py;
      return (px - cx) ** 2 + (py - cy) ** 2 <= rr * rr ? a : 0;
    });
  }

  /** Fills a closed polygon (even-odd) with scanlines. */
  polygon(pts: readonly Point[], a: number): void {
    const { ox, oy, sw, sh } = this.g;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
    const [sy0, sy1] = this.range(minY, maxY, oy, sh);
    const xs: number[] = [];
    for (let sy = sy0; sy <= sy1; sy++) {
      const y = oy + sy + 0.5;
      xs.length = 0;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if (yi > y !== yj > y) xs.push(xi + ((y - yi) * (xj - xi)) / (yj - yi));
      }
      xs.sort((p, q) => p - q);
      const row = sy * sw;
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const [sx0, sx1] = this.range(xs[k], xs[k + 1], ox, sw);
        for (let sx = sx0; sx <= sx1; sx++) this.T[row + sx] *= 1 - a;
      }
    }
  }

  /** Covers everything (painting is clipped to the car at the end). */
  fillAll(a: number): void {
    for (let i = 0; i < this.T.length; i++) this.T[i] *= 1 - a;
  }

  fillMask(mask: Uint8Array, a: number): void {
    for (let i = 0; i < this.T.length; i++) if (mask[i]) this.T[i] *= 1 - a;
  }

  /** Opacity per sample (0–255), clipped to the car: what the presentation draws the dirt from. */
  samples(erase?: Uint8Array): Uint8Array {
    const { clip } = this.g;
    const out = new Uint8Array(this.T.length);
    for (let s = 0; s < out.length; s++) if (clip[s] && !(erase && erase[s])) out[s] = Math.round((1 - this.T[s]) * 255);
    return out;
  }

  /** Average opacity per cell, clipped to the car; `erase` marks samples painted over with destination-out. */
  cellAmounts(erase?: Uint8Array): Float32Array {
    const { cols, rows, sw, clip, inCar } = this.g;
    const out = new Float32Array(cols * rows);
    const inv = 1 / (SUB * SUB);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = r * cols + c;
        if (!inCar[cell]) continue;
        let sum = 0;
        for (let dy = 0; dy < SUB; dy++) {
          const row = (r * SUB + dy) * sw + c * SUB;
          for (let dx = 0; dx < SUB; dx++) {
            const s = row + dx;
            if (clip[s] && !(erase && erase[s])) sum += 1 - this.T[s];
          }
        }
        out[cell] = sum * inv;
      }
    }
    return out;
  }
}
