// The ported cleaning simulation against the prototype's own WashCar (scenes recorded by
// packages/tools/bake-geometry.mjs). Object positions must match exactly: that proves the random
// sequence through dirt painting and spawning is the prototype's. Dirt amounts are rasterised
// differently (no canvas), so they match within a small tolerance.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getGeometry, WashCar, type CarId, type DirtPlan } from '../src';

interface Fixture {
  car: CarId;
  seed: number;
  plan: DirtPlan;
  cells: number;
  totals: { mud: number; film: number; dull: number };
  partTotals: { mud: number[]; film: number[]; dull: number[] };
  blocks: { mud: number[]; film: number[]; dull: number[] };
  work0: number;
  objects: { kind: string; x: number; y: number; r: number; id?: string }[];
}

const fixtures: Fixture[] = JSON.parse(readFileSync(new URL('./fixtures/dirt-parity.json', import.meta.url), 'utf8'));

function blockSums(wc: WashCar, amt0: Float32Array): number[] {
  const B = 8;
  const { cols, rows, cells } = wc.g;
  const bc = Math.ceil(cols / B);
  const out = new Array(bc * Math.ceil(rows / B)).fill(0);
  for (const i of cells) out[Math.floor(Math.floor(i / cols) / B) * bc + Math.floor((i % cols) / B)] += amt0[i];
  return out;
}

describe.each(fixtures.map((f) => [`${f.car} #${f.seed}`, f] as const))('parity: %s', (_name, f) => {
  const wc = new WashCar(getGeometry(f.car), f.plan, f.seed);

  it('has the same cells', () => {
    expect(wc.g.cells.length).toBe(f.cells);
  });

  it('places every object exactly where the prototype did', () => {
    expect(wc.objects.map((o) => o.kind)).toEqual(f.objects.map((o) => o.kind));
    wc.objects.forEach((o, k) => {
      expect(o.x).toBeCloseTo(f.objects[k].x, 2);
      expect(o.y).toBeCloseTo(f.objects[k].y, 2);
      expect(o.r).toBeCloseTo(f.objects[k].r, 2);
      if (o.kind === 'treasure') expect(o.id).toBe(f.objects[k].id ?? 'coin');
    });
  });

  it('starts with the same amount of dirt (within 1%)', () => {
    const close = (a: number, b: number): void => {
      if (b === 0) expect(a).toBe(0);
      else expect(Math.abs(a / b - 1)).toBeLessThan(0.01);
    };
    close(wc.mud.total, f.totals.mud);
    close(wc.film.total, f.totals.film);
    close(wc.dull?.total ?? 0, f.totals.dull);
    close(wc.work0, f.work0);
  });

  it('spreads it the same way over parts and the car', () => {
    for (const layer of ['mud', 'film', 'dull'] as const) {
      const L = wc[layer];
      if (!L) {
        expect(f.partTotals[layer]).toEqual([]);
        continue;
      }
      L.partTotal.forEach((v, p) => {
        const ref = f.partTotals[layer][p];
        expect(Math.abs(v - ref)).toBeLessThanOrEqual(Math.max(ref * 0.03, 8));
      });
      blockSums(wc, L.amt0).forEach((v, k) => expect(Math.abs(v - f.blocks[layer][k])).toBeLessThanOrEqual(3));
    }
  });
});
