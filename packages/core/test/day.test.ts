// The business day as a whole: tutorial, timed days and closing time, props, several bays, long
// vehicles, and that the same seed and the same input replay exactly.
import { describe, expect, it } from 'vitest';
import { BusinessDay, freshSave, REFERENCE_VIEWPORT, REFERENCE_VIEWPORT_BAYS, type Bay, type DayEvent, type SaveData, type ToolId } from '../src';

const TODAY = '2026-10-26';

function newDay(s: SaveData, seed = 1, viewport = s.upgrades.bay2 ? REFERENCE_VIEWPORT_BAYS : REFERENCE_VIEWPORT): BusinessDay {
  return new BusinessDay({ save: s, today: TODAY, seed, viewport });
}

/** Where a quick player would scrub next, in car units. */
function target(day: BusinessDay, b: Bay): { tool: ToolId; x: number; y: number } | null {
  const car = b.car!;
  const [y0, y1] = day.visibleRange(b);
  const live = car.objects.filter((o) => !o.dead && o.kind !== 'treasure' && o.y > y0 && o.y < y1);
  for (const o of live) if ((o.kind === 'poop' || o.kind === 'oil') && !o.softened) return { tool: 'foam', x: o.x, y: o.y };
  for (const o of live) if (o.kind === 'sticker' || o.kind === 'caked') return { tool: 'scraper', x: o.x, y: o.y };
  for (const o of live) if (o.kind === 'poop' || o.kind === 'oil') return { tool: 'water', x: o.x, y: o.y };
  const spot = car.dirtiestSpot(y0, y1);
  if (spot) return { tool: 'water', x: spot[0], y: spot[1] };
  for (const o of live) if (o.kind === 'ladybug' || o.kind === 'leaf') return { tool: 'water', x: o.x, y: o.y };
  if (car.dull && car.dull.left > 0.3) {
    const spots = car.remainingSpots(y0, y1, 1);
    if (spots.length) return { tool: 'polisher', x: spots[0][0], y: spots[0][1] };
  }
  const spots = car.remainingSpots(y0, y1, 1);
  return spots.length ? { tool: 'water', x: spots[0][0], y: spots[0][1] } : null;
}

/** Plays until the day ends or `maxT` seconds pass; at closing time it gives up unless `onTimeUp` says otherwise. */
function play(day: BusinessDay, opts: { dt?: number; maxT?: number; onTimeUp?: (day: BusinessDay) => void; onEvent?: (e: DayEvent) => void } = {}): DayEvent[] {
  const dt = opts.dt ?? 0.05;
  const all: DayEvent[] = [];
  let k = 0;
  for (let t = 0; !day.ended && t < (opts.maxT ?? 900); t += dt, k++) {
    if (day.closing) {
      if (opts.onTimeUp) opts.onTimeUp(day);
      else day.end(false);
      continue;
    }
    const b = day.bay;
    if (b.state === 'washing' && b.car && day.slideT <= 0) {
      const tg = target(day, b);
      if (tg) {
        if (day.tool !== tg.tool && !day.selectTool(tg.tool)) day.selectTool('water');
        const [sx, sy] = day.toScreen(b, tg.x, tg.y);
        const x = sx + Math.sin(k * 0.9) * 18;
        const y = sy + Math.cos(k * 0.7) * 12;
        if (day.pointer.down) day.pointerMove(x, y);
        else day.pointerDown(x, y);
      } else day.pointerUp();
    }
    day.update(dt);
    for (const e of day.takeEvents()) {
      all.push(e);
      opts.onEvent?.(e);
    }
  }
  return all;
}

const count = (events: DayEvent[], type: DayEvent['type']): number => events.filter((e) => e.type === type).length;

describe('tutorial day', () => {
  it('brings three easy cars, coaches the first one and ends once they are washed', () => {
    const s = freshSave(0, 1);
    const day = newDay(s);
    expect(day.tutorial).toBe(true);
    expect(day.timed).toBe(false);
    const events = play(day);
    const sum = day.summary!;
    expect(sum.passed).toBe(true);
    expect(sum.served).toBe(3);
    expect(sum.lost).toBe(0);
    expect(events.filter((e) => e.type === 'carIn').map((e) => (e as { customer: { type: string } }).customer.type)).toEqual(['mini', 'sedan', 'taxi']);
    expect(events.some((e) => e.type === 'coach' && e.key === 'first')).toBe(true);
    expect(events.some((e) => e.type === 'coach' && e.cleared === 'first')).toBe(true);
    expect(s.seen.tutorial).toBe(true);
    expect(s.day).toBe(2);
    expect(s.stats.cars).toBe(3);
    expect(s.album.cars).toEqual({ mini: 1, sedan: 1, taxi: 1 });
    // fares, tips and coins found all reach the wallet
    expect(s.coins).toBe(s.stats.earned);
    expect(Math.abs(s.coins - sum.earned)).toBeLessThanOrEqual(1);
    // three cars and a full day of XP reach level 2, whose gift comes with the results
    expect(s.level).toBe(2);
    expect(sum.levelUps).toContain(2);
    expect(sum.gifts).toEqual({ time: 1, bomb: 2, rush: 1, calm: 1 });
    expect(s.props).toEqual({ time: 1, bomb: 2, rush: 1, calm: 1 });
    expect(count(events, 'save')).toBeGreaterThanOrEqual(4);
  });
});

describe('a timed day', () => {
  function dayTwo(): SaveData {
    const s = freshSave(0, 1);
    s.day = 2;
    s.level = 2;
    s.xp = 60;
    s.stats.cars = 3;
    s.album.cars = { mini: 1, sedan: 1, taxi: 1 };
    s.seen.tutorial = true;
    return s;
  }

  it('is passed by a quick player, with goal stars announced on the way', () => {
    const s = dayTwo();
    const day = newDay(s, 5);
    const events = play(day);
    const sum = day.summary!;
    expect(sum.passed).toBe(true);
    expect(sum.earned).toBeGreaterThanOrEqual(day.plan.goal);
    expect(events.filter((e) => e.type === 'goalStar').length).toBe(sum.dayStars);
    expect(s.day).toBe(3);
    expect(s.dayStars[2]).toBe(sum.dayStars);
    // the first car after stickers unlock is sure to bring some, with a coaching bubble
    expect(events.some((e) => e.type === 'coach' && e.key === 'sticker')).toBe(true);
    expect(s.seen.d_sticker).toBe(true);
    expect(sum.res.stickers).toBeGreaterThanOrEqual(3);
    expect(sum.served).toBeGreaterThanOrEqual(5);
  });

  it('replays exactly from the same seed and input', () => {
    const a = dayTwo();
    const b = dayTwo();
    const da = newDay(a, 77);
    const db = newDay(b, 77);
    play(da);
    play(db);
    expect(db.summary).toEqual(da.summary);
    expect(b).toEqual(a);
  });

  it('stops at closing time short of the goal and continues after a time card', () => {
    const s = dayTwo();
    s.props.time = 1;
    const day = newDay(s, 9);
    const seen: DayEvent[] = [];
    // nobody washes: customers queue up and leave
    for (let t = 0; t < 200 && !day.closing; t += 0.05) {
      day.update(0.05);
      seen.push(...day.takeEvents());
    }
    expect(day.closing).toBe(true);
    const up = seen.find((e) => e.type === 'timeUp');
    expect(up).toMatchObject({ type: 'timeUp', goal: 300, adUsed: false, timeCards: 1 });
    expect(day.lost).toBeGreaterThan(0);
    expect(s.stats.lost).toBe(day.lost);
    // while the offer is open nothing moves
    const t0 = day.time;
    day.update(1);
    expect(day.time).toBe(t0);
    expect(day.useTimeCard()).toBe(true);
    expect(s.props.time).toBe(0);
    expect(day.closing).toBe(false);
    expect(day.timeLeft).toBe(30);
    expect(day.canExtendWithAd()).toBe(true);
    for (let t = 0; t < 40 && !day.closing; t += 0.05) day.update(0.05);
    expect(day.closing).toBe(true);
    expect(day.useTimeCard()).toBe(false);
    day.extend(30, true);
    expect(day.canExtendWithAd()).toBe(false);
    for (let t = 0; t < 40 && !day.closing; t += 0.05) day.update(0.05);
    const sum = day.end(false);
    expect(sum.passed).toBe(false);
    expect(sum.adExtensions).toBe(1);
    expect(s.day).toBe(2);
    expect(s.lastFail).toEqual({ day: 2, missing: Math.ceil(300 - day.earned) });
    expect(day.end(true)).toBe(sum);
  });

  it('lets props help: bubble bomb, high pressure, calm coffee and a time card', () => {
    const s = dayTwo();
    s.props = { time: 1, bomb: 1, rush: 1, calm: 1 };
    const day = newDay(s, 11);
    expect(day.propAvailable()).toEqual({ time: true, bomb: false, rush: false, calm: false });
    expect(day.applyProp('bomb')).toBe(false);
    for (let t = 0; t < 3; t += 0.05) day.update(0.05);
    expect(day.bay.state).toBe('washing');
    const before = day.bay.car!.progress();
    expect(day.applyProp('bomb')).toBe(true);
    day.update(0.05);
    expect(day.bay.car!.progress()).toBeGreaterThan(before + 0.3);
    expect(day.applyProp('rush')).toBe(true);
    expect(day.rushT).toBe(8);
    expect(day.applyProp('rush')).toBe(false);
    const left = day.timeLeft;
    expect(day.applyProp('time')).toBe(true);
    expect(day.timeLeft).toBeCloseTo(left + 30, 6);
    for (let t = 0; t < 20 && !day.queue.length; t += 0.05) day.update(0.05);
    expect(day.queue.length).toBeGreaterThan(0);
    day.queue[0].patience = 1;
    expect(day.applyProp('calm')).toBe(true);
    expect(day.queue[0].patience).toBe(day.queue[0].patience0);
    expect(s.props).toEqual({ time: 0, bomb: 0, rush: 0, calm: 0 });
    expect(day.res.props).toBe(4);
  });
});

describe('frame rate', () => {
  // The same continuous finger path, sampled at 120, 60, 30 and 20 frames a second.
  function sweep(dt: number): { progress: number; earned: number; flow: number } {
    const s = freshSave(0, 1);
    s.day = 2;
    s.level = 2;
    s.stats.cars = 10;
    s.seen.tutorial = true;
    s.album.cars = { mini: 1, sedan: 1, taxi: 1 };
    const day = newDay(s, 5);
    let flow = 0;
    for (let t = 0; t < 30; t += dt) {
      const b = day.bay;
      if (b.state === 'washing' && b.layout) {
        const x = b.carPos.x + Math.sin(t * 2.1) * 0.42 * b.car!.g.W * b.layout.s;
        const y = b.carPos.y + Math.sin(t * 0.37) * 0.45 * b.car!.g.L * b.layout.s;
        if (day.pointer.down) day.pointerMove(x, y);
        else day.pointerDown(x, y);
      }
      day.update(dt);
      day.takeEvents();
      flow = Math.max(flow, day.flow.n);
    }
    return { progress: day.bay.car!.progress(), earned: day.earned, flow };
  }

  it('does not change how fast a car gets clean or what it pays', () => {
    const ref = sweep(1 / 60);
    expect(ref.flow).toBeGreaterThan(50);
    for (const dt of [1 / 120, 1 / 30, 1 / 20]) {
      const r = sweep(dt);
      expect(Math.abs(r.progress - ref.progress)).toBeLessThan(0.005);
      expect(Math.abs(r.earned - ref.earned)).toBeLessThan(1.5);
    }
  });
});

describe('several bays', () => {
  it('seats waiting customers in the free bay, where the spray head pre-rinses and finishes plain mud', () => {
    const s = freshSave(0, 1);
    s.day = 6;
    s.level = 1;
    s.seen.tutorial = true;
    s.stats.cars = 10;
    s.album.cars = { mini: 1, sedan: 1, taxi: 1 };
    s.upgrades = { bay2: 1, apprentice: 5 };
    const day = newDay(s, 21);
    expect(day.bays.length).toBe(2);
    // the player stands still: bay 1 gets the first car, bay 2 the next one
    const events: DayEvent[] = [];
    for (let t = 0; t < 120 && !day.closing; t += 0.05) {
      day.update(0.05);
      events.push(...day.takeEvents());
    }
    const seated = events.filter((e) => e.type === 'carIn');
    expect(seated[0]).toMatchObject({ bay: 0, background: false });
    expect(seated.some((e) => e.type === 'carIn' && e.bay === 1 && e.background)).toBe(true);
    const done = events.find((e) => e.type === 'finish' && e.background);
    expect(done).toBeDefined();
    expect(events.some((e) => e.type === 'coins' && e.source === 'helper')).toBe(true);
    expect(day.served).toBeGreaterThanOrEqual(1);
  });

  it('switches bays only between cars that are standing still', () => {
    const s = freshSave(0, 1);
    s.day = 3;
    s.level = 3;
    s.seen.tutorial = true;
    s.stats.cars = 10;
    s.upgrades = { bay2: 1 };
    const day = newDay(s, 4);
    expect(day.switchBay(1)).toBe(true);
    expect(day.active).toBe(1);
    expect(day.slideT).toBeGreaterThan(0);
    expect(day.switchBay(1)).toBe(false);
    expect(day.switchBay(5)).toBe(false);
    day.update(0.05);
    expect(day.bay.state).toBe('arriving');
    expect(day.switchBay(0)).toBe(false);
  });
});

describe('long vehicles', () => {
  it('roll through the bay in sections', () => {
    const s = freshSave(0, 1);
    s.day = 3;
    s.level = 6;
    s.seen = { tutorial: true, d_sticker: true, d_caked: true, d_poop: true, d_ladybug: true, d_oil: true, d_dull: true };
    s.stats.cars = 40;
    // every other car washed already, so the bus comes first as the one never washed
    s.album.cars = { mini: 1, sedan: 1, taxi: 1, pickup: 1, scooter: 1, suv: 1, van: 1, icecream: 1, convertible: 1 };
    const day = newDay(s, 31);
    const events = play(day, { maxT: 90 });
    const bus = events.find((e) => e.type === 'carIn');
    expect(bus).toMatchObject({ customer: { type: 'bus' } });
    expect(events.some((e) => e.type === 'segment' && e.bay === 0 && e.index === 1 && e.count === 2)).toBe(true);
    expect(events.some((e) => e.type === 'finish' && e.customer.type === 'bus')).toBe(true);
  });
});
