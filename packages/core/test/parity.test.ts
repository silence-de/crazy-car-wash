// The port must behave exactly like the web prototype it came from. These tests load the prototype's
// own modules and compare. If the prototype is retuned on purpose, port the change and these pass again.
import { describe, expect, it } from 'vitest';
import * as core from '../src';

const demoConfigPath = '../../../claude-demo/src/config.js';
const demoUtilPath = '../../../claude-demo/src/util.js';

type Any = any;
const demo: Any = await import(demoConfigPath as string);
const util: Any = await import(demoUtilPath as string);

describe('parity with the web prototype', () => {
  it('has the same day plans for the first 40 days', () => {
    for (let d = 1; d <= 40; d++) {
      const a = core.dayPlan(d);
      const b = demo.dayPlan(d);
      expect({ ...a, challenge: a.challenge?.id ?? null }).toEqual({ ...b, challenge: b.challenge?.id ?? null });
    }
  });

  it('has the same arrival gaps and untimed customer counts', () => {
    for (let d = 1; d <= 30; d++) {
      for (const bays of [1, 2, 3]) expect(core.arrivalGap(d, bays)).toBeCloseTo(demo.arrivalGap(d, bays), 10);
      expect(core.customersForDay(d)).toBe(demo.customersForDay(d));
    }
  });

  it('has the same level curve, upgrade prices and apprentice income', () => {
    for (let lv = 0; lv <= 30; lv++) expect(core.xpForLevel(lv)).toBe(demo.xpForLevel(lv));
    for (const u of core.UPGRADES) {
      const du = demo.UPGRADES.find((x: Any) => x.id === u.id);
      for (let lv = 0; lv <= u.max; lv++) expect(core.upgradeCost(u, lv)).toBe(demo.upgradeCost(du, lv));
      for (const lv of [0, 1, 3]) expect(u.desc(lv)).toBe(du.desc(lv));
    }
    for (let lv = 0; lv <= 6; lv++) expect(core.apprenticeRate(lv)).toBe(demo.apprenticeRate(lv));
  });

  it('has the same content tables', () => {
    const strip = (o: Any) => JSON.parse(JSON.stringify(o));
    expect(strip(core.CARS)).toEqual(strip(demo.CARS));
    expect(core.CAR_ORDER).toEqual(demo.CAR_ORDER);
    expect(strip(core.SPECIES)).toEqual(strip(demo.SPECIES));
    expect(strip(core.LINES)).toEqual(strip(demo.LINES));
    expect(strip(core.TOOLS)).toEqual(strip(demo.TOOLS));
    expect(strip(core.PROPS)).toEqual(strip(demo.PROPS));
    expect(strip(core.LEVEL_GIFTS)).toEqual(strip(demo.LEVEL_GIFTS));
    expect(strip(core.CHALLENGES)).toEqual(strip(demo.CHALLENGES));
    expect(strip(core.EVENTS)).toEqual(strip(demo.EVENTS));
    expect(strip(core.TREASURES)).toEqual(strip(demo.TREASURES));
    expect(strip(core.LEVEL_UNLOCKS)).toEqual(strip(demo.LEVEL_UNLOCKS));
    expect(strip(core.DIRT_INFO)).toEqual(strip(demo.DIRT_INFO));
    expect(strip(core.FEATURE_NAMES)).toEqual(strip(demo.FEATURE_NAMES));
    expect(strip(core.PAINTS)).toEqual(strip(demo.PAINTS));
    expect(core.TASK_POOL.map((t) => [t.id, t.stat, [...t.ns], t.text(7), t.needs, t.max])).toEqual(demo.TASK_POOL.map((t: Any) => [t.id, t.stat, t.ns, t.text(7), t.needs, t.max]));
    for (const k of ['partDone', 'queueMax', 'cleanCoins', 'helperBase', 'helperPerApprentice', 'timeAd', 'queuePatience'] as const) expect(core.TUNING[k]).toBe(demo.TUNING[k]);
  });

  it('produces the same random sequences', () => {
    for (const seed of [1, 42, 123456789, 0xdeadbeef]) {
      const a = new core.Rng(seed);
      const b = new util.Rng(seed);
      for (let i = 0; i < 50; i++) expect(a.next()).toBe(b.next());
      expect(a.int(3, 9)).toBe(b.int(3, 9));
      expect(a.pick(['x', 'y', 'z'])).toBe(b.pick(['x', 'y', 'z']));
      expect(a.shuffle([1, 2, 3, 4, 5, 6])).toEqual(b.shuffle([1, 2, 3, 4, 5, 6]));
    }
    expect(core.hashStr('ev7:12345')).toBe(util.hashStr('ev7:12345'));
  });

  it('produces the same noise', () => {
    const a = core.makeNoise(99);
    const b = util.makeNoise(99);
    for (let i = 0; i < 40; i++) {
      const x = i * 0.37;
      const y = i * 0.61;
      expect(a(x, y)).toBeCloseTo(b(x, y), 6);
      expect(core.fbm(a, x, y)).toBeCloseTo(util.fbm(b, x, y), 6);
    }
  });
});
