export const TAU = Math.PI * 2;

export const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const smoothstep = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Round to the nearest multiple of `step` (goal amounts use 10, upgrade prices use 5). */
export const roundTo = (v: number, step: number): number => Math.round(v / step) * step;
