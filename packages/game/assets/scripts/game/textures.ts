// Textures the game writes itself: the dirt data of each car and the shared threshold noise.
import { SpriteFrame, Texture2D } from 'cc';
import { Rng } from '../lib/core/index';

/** An RGBA8 texture filled from a byte array, also usable as a sprite frame. */
export class DataTexture {
  readonly texture = new Texture2D();
  readonly frame = new SpriteFrame();
  readonly data: Uint8Array;

  constructor(
    readonly width: number,
    readonly height: number,
    repeat = false,
  ) {
    this.data = new Uint8Array(width * height * 4);
    this.texture.reset({ width, height, format: Texture2D.PixelFormat.RGBA8888 });
    this.texture.setFilters(Texture2D.Filter.LINEAR, Texture2D.Filter.LINEAR);
    const wrap = repeat ? Texture2D.WrapMode.REPEAT : Texture2D.WrapMode.CLAMP_TO_EDGE;
    this.texture.setWrapMode(wrap, wrap);
    this.frame.texture = this.texture;
  }

  upload(): void {
    this.texture.uploadData(this.data);
  }

  destroy(): void {
    this.frame.destroy();
    this.texture.destroy();
  }
}

/** Texels of the noise tile; one texel is one car unit. */
export const NOISE_SIZE = 128;

/**
 * Tileable version of the prototype's threshold noise: soft blobs about 17 units across plus fine
 * grain, remapped the same way. Three independent channels.
 */
export function makeNoise(): DataTexture {
  const tex = new DataTexture(NOISE_SIZE, NOISE_SIZE, true);
  const N = NOISE_SIZE;
  const lattice = (rng: Rng, period: number): Float32Array => {
    const v = new Float32Array(period * period);
    for (let i = 0; i < v.length; i++) v[i] = rng.next();
    return v;
  };
  const sample = (lat: Float32Array, period: number, px: number, py: number): number => {
    const x = (px / N) * period;
    const y = (py / N) * period;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const at = (a: number, b: number): number => lat[(b % period) * period + (a % period)];
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
    const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return top + (bottom - top) * sy;
  };
  for (let ch = 0; ch < 3; ch++) {
    const rng = new Rng(9127 + ch * 4441);
    const base = Math.round(N / 17);
    const octaves = [base, base * 2, base * 4].map((p) => ({ p, lat: lattice(rng, p) }));
    const finePeriod = Math.round(N / 3.1);
    const fine = lattice(rng, finePeriod);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        let f = 0;
        let w = 0.5;
        let norm = 0;
        for (const o of octaves) {
          f += w * sample(o.lat, o.p, x, y);
          norm += w;
          w *= 0.5;
        }
        const v = 0.68 * (f / norm) + 0.32 * sample(fine, finePeriod, x, y);
        tex.data[(y * N + x) * 4 + ch] = Math.round(Math.min(1, Math.max(0, (v - 0.24) / 0.52)) * 255);
      }
    }
  }
  for (let i = 3; i < tex.data.length; i += 4) tex.data[i] = 255;
  tex.upload();
  return tex;
}
