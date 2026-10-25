// The business day's rules against the prototype's own WashScene: customer generation (same seed, same
// customers), car layout and par times. The prototype's modules are loaded with a tiny DOM stand-in
// (carArt.js asks for a canvas when it loads; nothing here draws).
import { describe, expect, it } from 'vitest';
import * as core from '../src';

type Any = any;
const g = globalThis as Any;
g.document ??= { createElement: () => ({ getContext: () => ({}) }) };
const wash: Any = await import('../../../claude-demo/src/wash.js' as string);
const save: Any = await import('../../../claude-demo/src/save.js' as string);
const util: Any = await import('../../../claude-demo/src/util.js' as string);
const config: Any = await import('../../../claude-demo/src/config.js' as string);
const proto = wash.WashScene.prototype;

interface Setup {
  name: string;
  day: number;
  level: number;
  /** Cars already in the album. */
  album?: core.CarId[];
  items?: core.TreasureId[];
  species?: Partial<Record<core.SpeciesId, number>>;
  seen?: string[];
  upgrades?: Partial<Record<core.UpgradeId, number>>;
  cars?: number;
  event?: core.EventId;
}

const SETUPS: Setup[] = [
  { name: 'tutorial', day: 1, level: 1 },
  { name: 'day 2, new player', day: 2, level: 2, album: ['mini', 'sedan', 'taxi'], cars: 3 },
  { name: 'day 4, rain', day: 4, level: 3, album: ['mini', 'sedan', 'taxi', 'pickup'], seen: ['tutorial', 'd_sticker'], cars: 20, event: 'rain' },
  { name: 'mud race', day: 5, level: 4, album: ['mini', 'sedan', 'taxi', 'pickup', 'scooter', 'suv'], seen: ['tutorial', 'd_sticker', 'd_caked', 'd_poop'], cars: 30 },
  { name: 'day 8, birds, upgrades', day: 8, level: 7, album: core.CAR_ORDER.slice(0, 10), items: ['duck', 'shell'], species: { cat: 3, dog: 2 }, seen: ['tutorial', 'd_sticker', 'd_caked', 'd_poop', 'd_ladybug', 'd_oil'], upgrades: { neon: 2, sofa: 1 }, cars: 70, event: 'birds' },
  { name: 'VIP day before VIPs unlock', day: 10, level: 8, album: core.CAR_ORDER.slice(0, 12), seen: ['tutorial', 'd_sticker', 'd_caked', 'd_poop', 'd_ladybug', 'd_oil', 'd_dull'], cars: 110 },
  { name: 'storm, late game', day: 15, level: 12, album: [...core.CAR_ORDER], species: { panda: 5, fox: 1, frog: 2 }, seen: ['tutorial', 'd_sticker', 'd_caked', 'd_poop', 'd_ladybug', 'd_oil', 'd_dull'], upgrades: { neon: 4, sofa: 3, coffee: 2 }, cars: 300, event: 'influencer' },
];

function coreSave(st: Setup): core.SaveData {
  const s = core.freshSave(0, 1);
  s.day = st.day;
  s.level = st.level;
  for (const id of st.album ?? []) s.album.cars[id] = 1;
  for (const id of st.items ?? []) s.album.items[id] = 1;
  Object.assign(s.album.species, st.species ?? {});
  for (const k of st.seen ?? []) s.seen[k] = true;
  Object.assign(s.upgrades, st.upgrades ?? {});
  s.stats.cars = st.cars ?? 0;
  return s;
}

function protoSave(st: Setup): Any {
  const s = save.freshSave();
  s.day = st.day;
  s.level = st.level;
  for (const id of st.album ?? []) s.album.cars[id] = 1;
  for (const id of st.items ?? []) s.album.items[id] = 1;
  Object.assign(s.album.species, st.species ?? {});
  for (const k of st.seen ?? []) s.seen[k] = true;
  Object.assign(s.upgrades, st.upgrades ?? {});
  s.stats.cars = st.cars ?? 0;
  return s;
}

describe.each(SETUPS.map((st) => [st.name, st] as const))('customers: %s', (_name, st) => {
  it('brings the same 30 customers from the same seed', () => {
    for (const seed of [7, 2024, 987654321]) {
      const s = coreSave(st);
      const plan = core.dayPlan(st.day);
      const event = core.EVENTS.find((e) => e.id === (st.event ?? 'sunny'))!;
      const mods = core.mergeMods(event.mods, plan.challenge?.mods);
      const rng = new core.Rng(seed);
      const tutorial = st.day === 1 && s.stats.cars === 0;
      const ctx: core.CustomerContext = { save: s, rng, timed: plan.timed, day: st.day, tutorial, mods, challenge: plan.challenge, speciesPool: rng.shuffle([...core.SPECIES_ORDER]), introduced: new Set(), freshUsed: new Set() };

      save.store.s = protoSave(st);
      const pplan = config.dayPlan(st.day);
      const pevent = config.EVENTS.find((e: Any) => e.id === (st.event ?? 'sunny'));
      const prng = new util.Rng(seed);
      const scene: Any = { rng: prng, timed: pplan.timed, day: st.day, tutorial, challenge: pplan.challenge, mods: core.mergeMods(pevent.mods, pplan.challenge?.mods), introduced: new Set(), freshUsed: new Set() };
      scene.speciesPool = prng.shuffle([...config.SPECIES_ORDER]);

      const n = tutorial ? 3 : 30;
      for (let k = 0; k < n; k++) {
        const a = core.makeCustomer(ctx, k);
        const b = proto.makeCustomer.call(scene, k);
        expect({ ...a, patience0: 0, patience: 0, lost: a.lost?.id ?? null }).toEqual({ ...b, patience0: 0, patience: 0, lost: b.lost?.id ?? null });
        expect(a.patience0).toBeCloseTo(b.patience0, 9);
      }
      expect([...ctx.introduced]).toEqual([...scene.introduced]);
    }
  });
});

describe('car layout', () => {
  const viewports: core.BayViewport[] = [core.REFERENCE_VIEWPORT, core.REFERENCE_VIEWPORT_BAYS, { width: 343, height: 651, top: 161.5, bottom: 473 }, { width: 398, height: 916, top: 206, bottom: 724 }];
  it('matches the prototype for every car and screen', () => {
    for (const vp of viewports) {
      const scene = { game: { W: vp.width }, ui: { bayRect: () => ({ top: vp.top, bottom: vp.bottom }) } };
      for (const id of core.CAR_ORDER) {
        const geo = core.getGeometry(id);
        const a = core.layoutCar(geo, vp);
        const b = proto.layout.call(scene, { W: geo.W, L: geo.L, y0: geo.y0, y1: geo.y1 });
        expect(a.s).toBeCloseTo(b.s, 10);
        expect(a.cy).toBeCloseTo(b.cy, 8);
        expect(a.segs).toEqual(b.segs);
      }
    }
  });

  // Measured in the prototype at 390 × 844 (headless Chromium): the scales the v0.3 balance was tuned with.
  it('puts long vehicles through in sections on the reference phone', () => {
    const segs = (id: core.CarId, vp: core.BayViewport) => core.layoutCar(core.getGeometry(id), vp).segs?.length ?? 1;
    expect(core.CAR_ORDER.filter((id) => segs(id, core.REFERENCE_VIEWPORT) > 1)).toEqual(['bus', 'firetruck', 'limo']);
    expect(core.CAR_ORDER.filter((id) => segs(id, core.REFERENCE_VIEWPORT_BAYS) > 1)).toEqual(['bus', 'vintage', 'firetruck', 'limo']);
    expect(core.layoutCar(core.getGeometry('sedan'), core.REFERENCE_VIEWPORT).s).toBeCloseTo(1.033, 3);
    expect(core.layoutCar(core.getGeometry('sedan'), core.REFERENCE_VIEWPORT_BAYS).s).toBeCloseTo(0.931, 3);
  });
});

describe('par time', () => {
  it('matches the prototype', () => {
    const plans: [core.CarId, number, core.DirtPlan][] = [
      ['sedan', 11, { mud: 1, leaves: 3, stickers: 3, caked: 0, poop: 2, oil: 0, ladybugs: 0, dull: false, treasures: [] }],
      ['pickup', 12, { mud: 1.4, leaves: 0, stickers: 0, caked: 4, poop: 0, oil: 2, ladybugs: 2, dull: false, treasures: [] }],
      ['vintage', 13, { mud: 0.9, leaves: 1, stickers: 2, caked: 0, poop: 1, oil: 0, ladybugs: 0, dull: true, treasures: [] }],
      ['bus', 14, { mud: 1.05, leaves: 4, stickers: 5, caked: 2, poop: 2, oil: 1, ladybugs: 1, dull: false, treasures: [] }],
    ];
    for (const [id, seed, plan] of plans) {
      const car = new core.WashCar(core.getGeometry(id), plan, seed);
      const fake = { mud: { total: car.mud.total }, film: { total: car.film.total }, dull: car.dull ? { total: car.dull.total } : null, counts: car.counts };
      for (const s of [0.8, 1.033]) {
        for (const cars of [0, 5]) {
          for (const req of [null, 'vip'] as const) {
            save.store.s.stats.cars = cars;
            expect(core.estimatePar(car, req, s, cars)).toBe(proto.estimatePar.call({}, fake, { request: req ? { id: req } : null }, s));
          }
        }
      }
    }
  });
});
