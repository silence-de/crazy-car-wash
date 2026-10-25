import { describe, expect, it } from 'vitest';
import {
  addXP,
  albumReady,
  bayCount,
  buyUpgrade,
  carXp,
  claimAlbumMilestone,
  customerPatience,
  customerPrice,
  dayXp,
  econ,
  forecastEvent,
  freshSave,
  helperRate,
  payout,
  starsFor,
  toolStats,
  upgradeCost,
  upgradeDef,
  upgradeInfo,
  xpProgress,
  type SaveData,
} from '../src';

const save = (patch: Partial<SaveData> = {}): SaveData => Object.assign(freshSave(0, 777), patch);
const TODAY = '2026-10-25';

describe('levels', () => {
  it('reports every level crossed by one XP gain', () => {
    const s = save();
    expect(addXP(s, 49)).toEqual([]);
    expect(addXP(s, 1)).toEqual([2]);
    expect(addXP(s, 650)).toEqual([3, 4, 5]);
    expect(s.level).toBe(5);
    expect(xpProgress(s)).toEqual({ cur: 50, need: 300, frac: 50 / 300 });
  });

  it('gives XP per car and per day like the prototype', () => {
    expect(carXp(3, 110)).toBe(Math.round(4 + 6 + 110 / 12));
    expect(dayXp(true, 2, false)).toBe(45);
    expect(dayXp(true, 3, true)).toBe(100);
    expect(dayXp(false, 0, true)).toBe(10);
  });
});

describe('pay', () => {
  it('rates by par time', () => {
    expect(starsFor(20, 20)).toBe(3);
    expect(starsFor(32, 20)).toBe(2);
    expect(starsFor(32.1, 20)).toBe(1);
  });

  it('multiplies fares for golden, VIP and wax orders', () => {
    expect(customerPrice({ carPrice: 100, priceMul: 1, golden: false, vip: false, wax: false })).toBe(100);
    expect(customerPrice({ carPrice: 100, priceMul: 1.1, modPrice: 1.1, golden: true, vip: true, wax: true })).toBe(Math.round(100 * 1.1 * 1.1 * 3 * 2 * 1.35));
  });

  it('makes later timed days a little less patient, but never below 70%', () => {
    const base = { patienceMul: 1, timed: true, vip: false, roll: 1 };
    expect(customerPatience({ ...base, day: 2 })).toBe(55);
    expect(customerPatience({ ...base, day: 12 })).toBeCloseTo(55 * 0.8, 10);
    expect(customerPatience({ ...base, day: 40 })).toBeCloseTo(55 * 0.7, 10);
  });

  it('pays tips by stars and grows the ★★★ streak', () => {
    const base = { price: 100, bonus: 0, request: null, washT: 10, tipMul: 1, combo: 0, comboEligible: true } as const;
    const first = payout({ ...base, stars: 3 });
    expect(first).toEqual({ stars: 3, tip: 50, comboBonus: 0, total: 150, rushOk: false, combo: 1 });
    const second = payout({ ...base, stars: 3, combo: first.combo });
    expect(second.comboBonus).toBe(Math.round(150 * 0.05));
    expect(second.combo).toBe(2);
    const broken = payout({ ...base, stars: 2, combo: 5 });
    expect(broken).toMatchObject({ tip: 25, comboBonus: 0, combo: 0 });
    const capped = payout({ ...base, stars: 3, combo: 30 });
    expect(capped.comboBonus).toBe(Math.round(150 * 0.05 * 10));
  });

  it('doubles the tip for a rush order finished in time and leaves the streak alone in background bays', () => {
    const rush = payout({ price: 100, bonus: 7, request: { id: 'rush', limit: 12 }, washT: 12, stars: 3, tipMul: 1, combo: 4, comboEligible: false });
    expect(rush).toEqual({ stars: 3, tip: 100, comboBonus: 0, total: 207, rushOk: true, combo: 4 });
    const late = payout({ price: 100, bonus: 0, request: { id: 'rush', limit: 12 }, washT: 13, stars: 3, tipMul: 1, combo: 0, comboEligible: true });
    expect(late.tip).toBe(50);
    const vip = payout({ price: 100, bonus: 0, request: { id: 'vip' }, washT: 5, stars: 3, tipMul: 1.3, modTip: 1.2, combo: 0, comboEligible: true });
    expect(vip.tip).toBe(Math.round(100 * 0.5 * 1.3 * 1.2 * 1.5));
  });
});

describe('upgrades and derived stats', () => {
  it('prices levels rounded to ¥5', () => {
    const nozzle = upgradeDef('nozzle');
    expect([0, 1, 2, 3].map((lv) => upgradeCost(nozzle, lv))).toEqual([45, 75, 125, 215]);
  });

  it('buys only when unlocked, not maxed and affordable', () => {
    const s = save({ coins: 100 });
    expect(buyUpgrade(s, 'sofa')).toBe(false); // unlocks at Lv.2
    expect(buyUpgrade(s, 'nozzle')).toBe(true);
    expect(s.coins).toBe(55);
    expect(s.upgrades.nozzle).toBe(1);
    expect(buyUpgrade(s, 'nozzle')).toBe(false); // ¥75 now
    const maxed = save({ coins: 1e6, level: 10, upgrades: { bay2: 1 } });
    expect(upgradeInfo(maxed, upgradeDef('bay2'))).toMatchObject({ maxed: true, cost: 0, affordable: false });
  });

  it('derives tool strength, economy, bays and helper rate', () => {
    const s = save({ level: 5, upgrades: { nozzle: 2, pump: 1, neon: 1, coffee: 2, sofa: 1, bay2: 1, apprentice: 2, rush: 3 } });
    const t = toolStats(s);
    expect(t.waterR).toBeCloseTo(28 * 1.16, 10);
    expect(t.waterRate).toBeCloseTo(7.5 * 1.12, 10);
    expect(t.rushTime).toBe(9);
    const e = econ(s);
    expect(e.priceMul).toBeCloseTo(1.1 * 1.16, 10);
    expect(e.tipMul).toBeCloseTo(1.3, 10);
    expect(e.patienceMul).toBeCloseTo(1.2, 10);
    expect(bayCount(s)).toBe(2);
    expect(helperRate(s)).toBeCloseTo(0.16 + 0.12, 10);
    expect(helperRate(save())).toBe(0);
  });
});

describe('forecast', () => {
  it('is sunny on days 1–2 and stable once picked', () => {
    expect(forecastEvent(save({ day: 2 })).id).toBe('sunny');
    const s = save({ day: 6, level: 6 });
    const first = forecastEvent(s).id;
    expect(s.forecast).toEqual({ day: 6, id: first });
    expect(forecastEvent(s).id).toBe(first);
  });

  it('only rolls events whose dirt or feature is unlocked', () => {
    for (let day = 3; day < 200; day++) {
      const id = forecastEvent(save({ day, level: 1 })).id;
      expect(['birds', 'flyers', 'influencer']).not.toContain(id);
    }
  });
});

describe('album milestones', () => {
  it('pays each milestone once', () => {
    const s = save({ album: { cars: { mini: 1, sedan: 1, taxi: 1, pickup: 2, suv: 1 }, golden: {}, species: {}, items: {} } });
    expect(albumReady(s)).toEqual([5]);
    expect(claimAlbumMilestone(s, 5, TODAY)).toBe(300);
    expect(claimAlbumMilestone(s, 5, TODAY)).toBe(0);
    expect(claimAlbumMilestone(s, 10, TODAY)).toBe(0);
    expect(s.coins).toBe(300);
  });
});
