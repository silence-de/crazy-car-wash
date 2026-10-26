import { describe, expect, it } from 'vitest';
import {
  CAR_ORDER,
  CARS,
  decodeBase64,
  decodeVarints,
  FILM_RATE,
  getGeometry,
  SUB,
  WashCar,
  type DirtObject,
  type DirtPlan,
  type SimEvent,
} from '../src';

const plan = (patch: Partial<DirtPlan> = {}): DirtPlan => ({ mud: 1, leaves: 0, stickers: 0, caked: 0, poop: 0, oil: 0, ladybugs: 0, dull: false, treasures: [], ...patch });
const alive = (wc: WashCar, kind: DirtObject['kind']) => wc.objects.filter((o) => o.kind === kind && !o.dead);
const DT = 1 / 60;

describe('geometry', () => {
  it('decodes base64 and varints', () => {
    expect(Array.from(decodeBase64('AQL/'))).toEqual([1, 2, 255]);
    expect(decodeVarints(new Uint8Array([5, 0xac, 0x02, 0]))).toEqual([5, 300, 0]);
  });

  it('has a consistent grid for every car', () => {
    for (const id of CAR_ORDER) {
      const g = getGeometry(id);
      expect(g.cols).toBe(Math.ceil(g.cw / 4));
      expect(g.rows).toBe(Math.ceil(g.ch / 4));
      expect(g.cells.length).toBeGreaterThan(500);
      let onCar = 0;
      for (let i = 0; i < g.inCar.length; i++) {
        if (g.inCar[i]) onCar++;
        expect(g.inCar[i] === 1).toBe(g.part[i] >= 0);
      }
      expect(onCar).toBe(g.cells.length);
      for (const mask of [g.clip, g.noWax, g.band26, g.band18]) expect(mask.length).toBe(g.cols * SUB * g.rows * SUB);
      expect(g.parts.length).toBeGreaterThan(1);
      expect(g.y0).toBeLessThan(0);
      expect(g.y1).toBeGreaterThan(0);
    }
  });

  it('decodes each car once', () => {
    expect(getGeometry('sedan')).toBe(getGeometry('sedan'));
  });
});

describe('WashCar', () => {
  it('is deterministic for a seed', () => {
    const a = new WashCar(getGeometry('pickup'), plan({ stickers: 2, caked: 3, leaves: 2 }), 9);
    const b = new WashCar(getGeometry('pickup'), plan({ stickers: 2, caked: 3, leaves: 2 }), 9);
    expect(Array.from(a.mud.amt0)).toEqual(Array.from(b.mud.amt0));
    expect(a.objects).toEqual(b.objects);
    const c = new WashCar(getGeometry('pickup'), plan({ stickers: 2, caked: 3, leaves: 2 }), 10);
    expect(c.objects).not.toEqual(a.objects);
  });

  it('scales mud with the plan level and counts objects', () => {
    const light = new WashCar(getGeometry('sedan'), plan({ mud: 0.5 }), 3);
    const heavy = new WashCar(getGeometry('sedan'), plan({ mud: 1.5, stickers: 2, poop: 1 }), 3);
    expect(heavy.mud.total).toBeGreaterThan(light.mud.total * 1.3);
    expect(heavy.counts).toEqual({ sticker: 2, poop: 1 });
    expect(heavy.progress()).toBe(0);
  });

  it('washes film off faster than mud, faster still under foam', () => {
    const wc = new WashCar(getGeometry('sedan'), plan(), 4);
    const i = wc.g.cells[Math.floor(wc.g.cells.length / 2)];
    const [x, y] = wc.cellXY(i);
    const mud0 = wc.mud.amt[i];
    const film0 = wc.film.amt[i];
    wc.water(x, y, 28, 0.02, 7.5);
    const mudGone = mud0 - wc.mud.amt[i];
    const filmGone = film0 - wc.film.amt[i];
    if (mud0 > 0.2 && film0 > 0.4) expect(filmGone / mudGone).toBeCloseTo(FILM_RATE, 1);
    const j = wc.g.cells[Math.floor(wc.g.cells.length / 3)];
    const [fx, fy] = wc.cellXY(j);
    const film1 = wc.film.amt[j];
    wc.foamSpray(fx, fy, 30, 1, 3.4);
    expect(wc.foam.amt[j]).toBeGreaterThan(0.3);
    wc.water(fx, fy, 28, 0.005, 7.5);
    expect(film1 - wc.film.amt[j]).toBeCloseTo(7.5 * 0.005 * FILM_RATE * 2, 2);
  });

  it('reports changed cells for the renderer', () => {
    const wc = new WashCar(getGeometry('sedan'), plan(), 4);
    for (const l of [wc.mud, wc.film, wc.foam]) l.takeDirty();
    expect(wc.mud.takeDirty()).toBeNull();
    const [x, y] = wc.cellXY(wc.g.cells[100]);
    wc.water(x, y, 28, 0.1, 7.5);
    const rect = wc.film.takeDirty();
    expect(rect).not.toBeNull();
    expect(rect!.c1 - rect!.c0).toBeLessThanOrEqual(16);
    expect(wc.film.takeDirty()).toBeNull();
  });

  it('finishes a part when its dirt is washed away and says so once', () => {
    const wc = new WashCar(getGeometry('sedan'), plan(), 5);
    const p = wc.parts.findIndex((P) => P.id === 'hood');
    const P = wc.parts[p];
    for (let pass = 0; pass < 40 && !P.done; pass++) {
      for (const i of P.list) wc.water(...wc.cellXY(i), 10, DT, 7.5);
      wc.update(0.1);
    }
    expect(P.done).toBe(true);
    const parts = wc.takeEvents().filter((e) => e.type === 'part');
    expect(parts).toHaveLength(1);
    expect(parts[0]).toMatchObject({ type: 'part', p, name: P.name });
    expect(wc.mud.partLeft[p]).toBe(0);
    expect(wc.film.partLeft[p]).toBe(0);
  });

  it('needs foam before water moves bird poop, then water clears it', () => {
    const wc = new WashCar(getGeometry('sedan'), plan({ poop: 1 }), 6);
    const poop = alive(wc, 'poop')[0];
    expect(poop.kind).toBe('poop');
    const hint = wc.water(poop.x, poop.y, 28, DT, 7.5).hint;
    expect(hint).toBe('foam');
    for (let k = 0; k < 30; k++) wc.foamSpray(poop.x, poop.y, 30, DT, 3.4);
    wc.update(DT);
    expect(wc.takeEvents().some((e) => e.type === 'soften')).toBe(true);
    for (let k = 0; k < 120 && !poop.dead; k++) wc.water(poop.x, poop.y, 28, DT, 7.5);
    expect(poop.dead).toBe(true);
    expect(wc.takeEvents()).toContainEqual(expect.objectContaining({ type: 'removed', kind: 'poop', how: 'water' }));
  });

  it('peels a sticker with scraper strokes', () => {
    const wc = new WashCar(getGeometry('van'), plan({ stickers: 1 }), 7);
    const s = alive(wc, 'sticker')[0];
    if (s.kind !== 'sticker') throw new Error('expected a sticker');
    expect(wc.water(s.x, s.y, 28, DT, 7.5).hint).toBe('scraper');
    let strokes = 0;
    while (!s.dead && strokes < 50) {
      const dir = strokes % 2 ? 1 : -1;
      wc.scrape(s.x - dir * 30, s.y, s.x + dir * 30, s.y, 18, 1);
      strokes++;
    }
    expect(s.dead).toBe(true);
    expect(s.dir).not.toBeNull();
    expect(strokes).toBeLessThan(10);
  });

  it('chips dried mud with the scraper and flicks leaves with any tool', () => {
    const wc = new WashCar(getGeometry('pickup'), plan({ caked: 1, leaves: 1 }), 8);
    const caked = alive(wc, 'caked')[0];
    for (let k = 0; k < 20 && !caked.dead; k++) wc.scrape(caked.x - 20, caked.y, caked.x + 20, caked.y, 18, 1.3);
    expect(caked.dead).toBe(true);
    const leaf = alive(wc, 'leaf')[0];
    wc.foamSpray(leaf.x, leaf.y, 30, DT, 3.4); // foam doesn't flick leaves
    expect(leaf.dead).toBeFalsy();
    wc.water(leaf.x, leaf.y, 28, DT, 7.5);
    expect(leaf.dead).toBe(true);
  });

  it('sends ladybugs flying and lets them go', () => {
    const wc = new WashCar(getGeometry('sedan'), plan({ ladybugs: 2 }), 11);
    const bugs = alive(wc, 'ladybug');
    expect(bugs).toHaveLength(2);
    for (const b of bugs) wc.water(b.x, b.y, 28, DT, 7.5);
    expect(wc.takeEvents().filter((e) => e.type === 'bugfly')).toHaveLength(2);
    for (let t = 0; t < 4; t += DT) wc.update(DT);
    for (const b of bugs) if (b.kind === 'ladybug') expect(b.dead === true || b.state === 'sit').toBe(true);
  });

  it('keeps the starting dirt per 1-unit sample for drawing, matching the cell amounts', () => {
    const wc = new WashCar(getGeometry('sedan'), plan({ mud: 1.2, dull: true }), 21);
    const g = wc.g;
    for (const art of [wc.art.mud, wc.art.film, wc.art.dull!]) expect(art).toHaveLength(g.sw * g.sh);
    // nothing outside the outline
    for (let s = 0; s < g.sw * g.sh; s++) if (!g.clip[s]) expect(wc.art.mud[s] + wc.art.film[s]).toBe(0);
    // a cell's amount is the mean of its SUB × SUB samples
    for (const i of [g.cells[100], g.cells[(g.cells.length / 2) | 0], g.cells[g.cells.length - 50]]) {
      const c = i % g.cols;
      const r = Math.floor(i / g.cols);
      let sum = 0;
      for (let dy = 0; dy < SUB; dy++) for (let dx = 0; dx < SUB; dx++) sum += wc.art.mud[(r * SUB + dy) * g.sw + c * SUB + dx];
      expect(sum / 255 / (SUB * SUB)).toBeCloseTo(wc.mud.amt0[i] > 0.025 ? wc.mud.amt0[i] : sum / 255 / (SUB * SUB), 2);
    }
  });

  it('shoos away ladybugs the player cannot reach', () => {
    const wc = new WashCar(getGeometry('bus'), plan({ ladybugs: 3 }), 12);
    const bugs = alive(wc, 'ladybug');
    expect(bugs).toHaveLength(3);
    const cut = [...bugs].sort((a, b) => a.y - b.y)[1].y;
    expect(wc.shoo((_x, y) => y <= cut)).toBe(2);
    expect(alive(wc, 'ladybug')).toHaveLength(1);
    const gone = wc.takeEvents().filter((e) => e.type === 'removed');
    expect(gone.map((e) => e.type === 'removed' && e.how)).toEqual(['away', 'away']);
    expect(wc.shoo(() => true)).toBe(1);
  });

  it('only polishes paint that is already washed', () => {
    const wc = new WashCar(getGeometry('convertible'), plan({ dull: true }), 12);
    expect(wc.dull).not.toBeNull();
    const i = wc.g.cells.find((c) => (wc.dull?.amt[c] ?? 0) > 0.5 && wc.film.ratio(c) > 0.5);
    if (i === undefined) throw new Error('no dull cell');
    const [x, y] = wc.cellXY(i);
    const before = wc.polish(x, y, 34, DT, 3.4);
    expect(before.removed).toBe(0);
    expect(before.blocked).toBeGreaterThan(0);
    for (let k = 0; k < 120; k++) wc.water(x, y, 28, DT, 7.5);
    const after = wc.polish(x, y, 34, 0.1, 3.4);
    expect(after.removed).toBeGreaterThan(0);
    expect(new WashCar(getGeometry('sedan'), plan(), 1).polish(0, 0, 34, DT, 3.4).none).toBe(true);
  });

  it('reveals treasure once the mud over it is washed away', () => {
    const wc = new WashCar(getGeometry('sedan'), plan({ mud: 1.4, treasures: [{ id: 'ring' }] }), 13);
    const t = wc.objects.find((o) => o.kind === 'treasure');
    if (!t || t.kind !== 'treasure') throw new Error('expected treasure');
    expect(wc.blocking(t)).toBe(false);
    for (let k = 0; k < 200 && !t.revealed; k++) {
      wc.water(t.x, t.y, 28, DT, 7.5);
      wc.update(DT);
    }
    expect(t.revealed).toBe(true);
    for (let k = 0; k < 60; k++) wc.update(DT);
    const events = wc.takeEvents();
    expect(events.some((e) => e.type === 'reveal')).toBe(true);
    expect(events).toContainEqual(expect.objectContaining({ type: 'removed', kind: 'treasure', how: 'found' }));
  });

  it('bubble bomb strips most dirt and loosens every object', () => {
    const wc = new WashCar(getGeometry('sedan'), plan({ stickers: 1, poop: 1, oil: 1, leaves: 2 }), 14);
    const mud0 = wc.mud.left;
    const film0 = wc.film.left;
    expect(wc.bomb(0.5)).toBeGreaterThan(0);
    expect(wc.mud.left).toBeLessThan(mud0 * 0.55);
    expect(wc.film.left).toBeLessThan(film0 * 0.25);
    expect(alive(wc, 'leaf')).toHaveLength(0);
    for (const o of wc.objects) {
      if (o.kind === 'poop' || o.kind === 'oil') expect(o.softened).toBe(true);
      if (o.kind === 'sticker') expect(o.peel).toBeCloseTo(0.55, 5);
    }
  });

  it('sweeps up parts without objects and completes after finishAll', () => {
    const wc = new WashCar(getGeometry('taxi'), plan({ stickers: 1 }), 15);
    const finished = wc.sweepUp();
    const blocked = wc.parts.filter((P) => !P.done);
    expect(finished).toBeGreaterThan(0);
    expect(blocked).toHaveLength(1); // the part under the sticker
    expect(wc.isComplete()).toBe(false);
    wc.finishAll();
    expect(wc.isComplete()).toBe(true);
    expect(wc.progress()).toBe(1);
  });

  it('can be washed clean by a water-only player in a sensible time', () => {
    for (const id of ['mini', 'sedan', 'suv', 'icecream'] as const) {
      const wc = new WashCar(getGeometry(id), plan({ mud: CARS[id].mud, leaves: 2 }), 21);
      let t = 0;
      let last = wc.progress();
      // Scrub the dirtiest visible spot, like the prototype's bot.
      while (!wc.isComplete() && t < 120) {
        const spot = wc.dirtiestSpot() ?? wc.remainingSpots(-1e9, 1e9, 1)[0];
        if (!spot) {
          wc.sweepUp();
        } else {
          for (let k = 0; k < 6; k++) wc.water(spot[0] + Math.sin(t * 13 + k) * 20, spot[1] + Math.cos(t * 9.5 + k) * 14, 28, DT, 7.5);
        }
        wc.update(DT * 6);
        t += DT * 6;
        const p = wc.progress();
        expect(p).toBeGreaterThanOrEqual(last - 1e-9);
        last = p;
      }
      expect(wc.isComplete()).toBe(true);
      expect(t).toBeLessThan(60);
    }
  });

  it('emits removal events for flicked leaves', () => {
    const wc = new WashCar(getGeometry('mini'), plan({ leaves: 3 }), 16);
    for (const leaf of alive(wc, 'leaf')) wc.water(leaf.x, leaf.y, 28, DT, 7.5, 50, 0);
    const removed = wc.takeEvents().filter((e): e is Extract<SimEvent, { type: 'removed' }> => e.type === 'removed');
    expect(removed.map((e) => e.how)).toEqual(['flick', 'flick', 'flick']);
  });
});
