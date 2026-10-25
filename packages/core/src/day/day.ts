// One business day: arrivals and the queue, one or more wash bays, tools, props, scoring and the
// end of the day. Ported from the prototype's WashScene without drawing, sound or DOM.
//
// The presentation calls update(dt) every frame, feeds pointer input in its own logical pixels (the
// space of the BayViewport), draws from the public state, and reacts to takeEvents(). The save is
// changed in place (coins, stats, album, XP, props, daily tasks); write it to storage on 'save' events.
import {
  EVENTS,
  FLOW_MILESTONES,
  LEVEL_GIFTS,
  LINES,
  NEW_DIRT,
  SPECIES_ORDER,
  TOOLS,
  TREASURES,
  TUNING,
  arrivalGap,
  customersForDay,
  dayPlan,
  type CarId,
  type ChallengeDef,
  type DayMods,
  type DayPlan,
  type DirtKind,
  type EventDef,
  type PropBundle,
  type PropId,
  type TaskStat,
  type ToolId,
} from '../content';
import { carXp, dayXp, addXP } from '../economy/level';
import { payout, starsFor, type Payout, type Stars } from '../economy/pay';
import { bayCount, econ, helperRate, toolStats, type ToolStats } from '../economy/stats';
import { toolUnlocked } from '../economy/unlocks';
import { trackStat } from '../save/daily';
import type { SaveData } from '../save/schema';
import { addCoins, addProps, adsLeft, useProp } from '../save/wallet';
import { FILM_W, getGeometry, visibleAmt, WashCar, type ObjectKind, type Point, type SimEvent, type TreasureObject } from '../sim';
import { clamp, lerp } from '../util/math';
import { Rng } from '../util/rng';
import { makeCustomer, mergeMods, type Customer, type CustomerContext } from './customer';
import type { BestCar, CoachKey, CoinSource, DayEvent, DayResults, DaySummary, HintKind } from './events';
import { layoutCar, type BayViewport, type CarLayout } from './layout';
import { BASE_TOOLS, estimatePar } from './par';

/** Seconds for each car animation; the clock keeps running through them. */
export const CAR_TIMING = { arrive: 1.05, shift: 0.9, finale: 1.9, leave: 0.85, slide: 0.26 } as const;

export type BayState = 'idle' | 'arriving' | 'washing' | 'shifting' | 'finishing' | 'leaving';

export interface Bay {
  car: WashCar | null;
  cur: Customer | null;
  state: BayState;
  /** Seconds in the current state. */
  stateT: number;
  layout: CarLayout | null;
  /** Screen position of the car's centre, and where it rests. */
  carPos: { x: number; y: number };
  carHome: { x: number; y: number };
  /** Long vehicles: the section in the bay, and the share of its grime still visible. */
  segIdx: number;
  segLeft: number;
  segCheckT: number;
  shiftFrom: number;
  /** Seconds spent on this car (half speed while the player is in another bay); sets the stars. */
  washT: number;
  par: number;
  /** Seconds without progress, for the coach. */
  idleT: number;
  lastProgress: number;
  /** For the before/after share card: the dirtiest car of the day. */
  dirtScore: number;
  /** Part of the fare that pops out of the dirt while washing, paid in `coinSprites` steps. */
  coinPool: number;
  coinSprites: number;
  spritesPaid: number;
  /** Unattended bays: where the spray head aims. */
  helpAt: Point | null;
  helpT: number;
  /** Seconds of scrubbing an almost clean car, for the auto sweep. */
  tailT: number;
  payout: Payout | null;
}

const emptyBay = (): Bay => ({
  car: null,
  cur: null,
  state: 'idle',
  stateT: 0,
  layout: null,
  carPos: { x: 0, y: 0 },
  carHome: { x: 0, y: 0 },
  segIdx: 0,
  segLeft: 1,
  segCheckT: 0,
  shiftFrom: 0,
  washT: 0,
  par: 0,
  idleT: 0,
  lastProgress: 0,
  dirtScore: 0,
  coinPool: 0,
  coinSprites: 1,
  spritesPaid: 0,
  helpAt: null,
  helpT: 0,
  tailT: 0,
  payout: null,
});

/** What the last tool stroke did, for spray, foam and spark effects. */
export interface Stroke {
  tool: ToolId;
  removed: number;
  rinsed: number;
  added: number;
  peeled: number;
  chipped: number;
}

export interface DayOptions {
  save: SaveData;
  /** Calendar day for daily tasks and the ad budget: todayKey(now). */
  today: string;
  /** Seeds customers, arrivals and the queue. */
  seed: number;
  /** Today's weather (forecastEvent); sunny when left out. */
  event?: EventDef;
  viewport: BayViewport;
}

type PropAvailability = Record<PropId, boolean>;

export class BusinessDay {
  readonly save: SaveData;
  readonly today: string;
  readonly day: number;
  readonly plan: DayPlan;
  readonly timed: boolean;
  readonly challenge: ChallengeDef | null;
  readonly event: EventDef;
  readonly mods: DayMods;
  /** Day 1 for a brand-new player: three easy cars and the first coaching. */
  readonly tutorial: boolean;
  readonly rng: Rng;
  viewport: BayViewport;

  /** Seconds since opening, and until closing (timed days). */
  time = 0;
  timeLeft: number;
  /** Coins earned today, fractions included. */
  earned = 0;
  /** Time ran out short of the goal: waiting for useTimeCard(), extend() or end(false). */
  closing = false;
  ended = false;
  bays: Bay[];
  /** The bay on screen. */
  active = 0;
  queue: Customer[] = [];
  /** Queue customer the player tapped to go next. */
  nextPick: number | null = null;
  served = 0;
  lost = 0;
  combo = 0;
  bestCombo = 0;
  /** High-pressure charge (0–1), and seconds of high pressure left. */
  rush = 0;
  rushT = 0;
  rushDur = 6;
  /** Uninterrupted scrubbing: count, accumulated work, seconds before it lapses. */
  readonly flow = { n: 0, acc: 0, t: 0, best: 0 };
  tool: ToolId = 'water';
  stats: ToolStats;
  coachKey: CoachKey | null = null;
  /** Tool the coach asks for. */
  needTool: ToolId | null = null;
  /** Seconds left of the slide after switching bays; tools pause meanwhile. */
  slideT = 0;
  readonly pointer = { down: false, x: 0, y: 0, px: 0, py: 0 };
  stroke: Stroke | null = null;
  readonly res: DayResults = { base: 0, tips: 0, combo: 0, treasure: 0, bits: 0, perfect: 0, stars: [], found: [], stickers: 0, poops: 0, leaves: 0, waxed: 0, rush: 0, props: 0, bestFlow: 0 };
  readonly levelUps: number[] = [];
  extendUsed = 0;
  summary: DaySummary | null = null;

  private readonly ctx: CustomerContext;
  private events: DayEvent[] = [];
  private pending: { k: number; arriveAt: number }[];
  private nextArrival = 0.4;
  private readonly gap: number;
  /** Customers on an untimed day. */
  readonly total: number;
  private custN = 0;
  /** Fraction of a coin earned but not yet in the wallet. */
  private carry = 0;
  private readonly hintT: Partial<Record<HintKind, number>> = {};
  private best: BestCar | null = null;

  constructor(opts: DayOptions) {
    const s = (this.save = opts.save);
    this.today = opts.today;
    this.viewport = opts.viewport;
    this.day = s.day;
    this.rng = new Rng(opts.seed >>> 0);
    this.plan = dayPlan(this.day);
    this.timed = this.plan.timed;
    this.timeLeft = this.plan.time;
    this.challenge = this.plan.challenge;
    this.event = opts.event ?? EVENTS[0];
    this.mods = mergeMods(this.event.mods, this.challenge?.mods);
    this.tutorial = s.day === 1 && s.stats.cars === 0;
    this.ctx = {
      save: s,
      rng: this.rng,
      timed: this.timed,
      day: this.day,
      tutorial: this.tutorial,
      mods: this.mods,
      challenge: this.challenge,
      speciesPool: this.rng.shuffle([...SPECIES_ORDER]),
      introduced: new Set<DirtKind>(),
      freshUsed: new Set<CarId>(),
    };
    this.gap = arrivalGap(this.day, bayCount(s));
    if (this.timed) {
      this.total = 0;
      this.pending = [];
    } else {
      this.total = this.tutorial ? 3 : customersForDay(this.day);
      let t = 0.4;
      this.pending = Array.from({ length: this.total }, (_, k) => {
        const p = { k, arriveAt: t };
        t += 18 * this.rng.range(0.8, 1.2);
        return p;
      });
    }
    this.bays = Array.from({ length: bayCount(s) }, emptyBay);
    this.stats = toolStats(s);
  }

  /** The bay on screen. */
  get bay(): Bay {
    return this.bays[this.active];
  }

  /** Hands over everything that happened since the last call. */
  takeEvents(): DayEvent[] {
    return this.events.splice(0, this.events.length);
  }

  private emit(e: DayEvent): void {
    this.events.push(e);
  }

  private track(stat: TaskStat, n = 1): void {
    trackStat(this.save, stat, n, this.today);
  }

  // ---------------------------------------------------------------- coordinates

  toCar(b: Bay, x: number, y: number): Point {
    const s = b.layout?.s ?? 1;
    return [(x - b.carPos.x) / s, (y - b.carPos.y) / s];
  }

  toScreen(b: Bay, x: number, y: number): Point {
    const s = b.layout?.s ?? 1;
    return [b.carPos.x + x * s, b.carPos.y + y * s];
  }

  /** Car-unit band of the active car that is on screen (the rest of a long vehicle is outside the bay). */
  visibleRange(b: Bay = this.bay): [number, number] {
    return [this.toCar(b, 0, this.viewport.top)[1], this.toCar(b, 0, this.viewport.bottom)[1]];
  }

  /** Re-lays out every car, e.g. after a resize or when the bay tabs appear. */
  setViewport(vp: BayViewport): void {
    this.viewport = vp;
    for (const b of this.bays) {
      if (!b.car || !b.layout) continue;
      const L = layoutCar(b.car.g, vp);
      b.layout = L;
      b.segIdx = Math.min(b.segIdx, L.segs ? L.segs.length - 1 : 0);
      b.carHome = { x: L.cx, y: L.segs ? L.segs[b.segIdx].cy : L.cy };
      if (b.state === 'washing' || b.state === 'finishing') b.carPos = { ...b.carHome };
    }
  }

  private belowScreen(b: Bay): number {
    return this.viewport.height + (b.car!.g.L * b.layout!.s) / 2 + 30;
  }

  // ---------------------------------------------------------------- input

  pointerDown(x: number, y: number): void {
    if (this.ended || this.closing) return;
    const p = this.pointer;
    p.down = true;
    p.x = p.px = x;
    p.y = p.py = y;
  }

  pointerMove(x: number, y: number): void {
    this.pointer.x = x;
    this.pointer.y = y;
  }

  pointerUp(): void {
    this.pointer.down = false;
    this.stroke = null;
  }

  selectTool(id: ToolId): boolean {
    if (!toolUnlocked(this.save, id)) {
      this.emit({ type: 'locked', tool: id, level: TOOLS.find((t) => t.id === id)?.unlock ?? 99 });
      return false;
    }
    this.tool = id;
    if (this.needTool === id) this.needTool = null;
    this.emit({ type: 'tool', id });
    return true;
  }

  /** The tapped queue customer drives into the bay on screen next. */
  pick(customerId: number): void {
    this.nextPick = customerId;
  }

  switchBay(i: number, auto = false): boolean {
    if (i === this.active || i < 0 || i >= this.bays.length || this.closing || this.ended) return false;
    const from = this.bay.state;
    if (from !== 'idle' && from !== 'washing') return false;
    const target = this.bays[i];
    if (target.state !== 'idle' && target.state !== 'washing') return false;
    this.pointerUp();
    this.active = i;
    this.slideT = CAR_TIMING.slide;
    target.helpAt = null;
    if (this.coachKey) {
      this.coachKey = null;
      this.emit({ type: 'coach', key: null });
    }
    this.needTool = null;
    this.emit({ type: 'bay', index: i, auto });
    return true;
  }

  // ---------------------------------------------------------------- props

  propAvailable(): PropAvailability {
    const b = this.bay;
    return {
      time: this.timed && !this.closing && !this.ended && this.timeLeft > 0,
      bomb: b.state === 'washing' && !!b.car,
      rush: b.state === 'washing' && this.rushT <= 0,
      calm: this.queue.length > 0,
    };
  }

  /** Uses a prop the player owns. (Granting one for a rewarded ad first is the host's job.) */
  applyProp(id: PropId): boolean {
    if (this.ended || !this.propAvailable()[id] || !useProp(this.save, id)) return false;
    this.res.props++;
    if (id === 'time') this.timeLeft += TUNING.timeAd;
    else if (id === 'bomb') this.bay.car?.bomb(0.55);
    else if (id === 'rush') this.startRush(8);
    else if (id === 'calm') for (const c of this.queue) c.patience = c.patience0;
    this.emit({ type: 'prop', id });
    this.emit({ type: 'save' });
    return true;
  }

  // ---------------------------------------------------------------- closing time

  /** Back from the time-up offer with more time. */
  extend(seconds: number, viaAd: boolean): void {
    if (this.ended) return;
    this.timeLeft = seconds;
    this.closing = false;
    if (viaAd) this.extendUsed++;
    this.emit({ type: 'extend', seconds, viaAd });
  }

  /** At the time-up offer: spends a time card for 30 more seconds. */
  useTimeCard(): boolean {
    if (!this.closing || !useProp(this.save, 'time')) return false;
    this.extend(TUNING.timeAd, false);
    this.emit({ type: 'save' });
    return true;
  }

  /** The time-up offer may show the ad button: once a day, within the daily ad budget. */
  canExtendWithAd(): boolean {
    return this.extendUsed === 0 && adsLeft(this.save, this.today) > 0;
  }

  dayStars(): number {
    if (!this.timed) return this.served ? 3 : 0;
    return this.plan.stars.filter((v) => this.earned >= v).length;
  }

  // ---------------------------------------------------------------- frame

  update(dt: number): void {
    if (this.ended || this.closing) return;
    this.time += dt;
    if (this.slideT > 0) this.slideT = Math.max(0, this.slideT - dt);
    if (this.timed) {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) this.timeUp();
      if (this.closing || this.ended) return;
    }
    this.updateArrivals(dt);
    this.updateQueue(dt);
    if (this.rushT > 0) {
      this.rushT -= dt;
      if (this.rushT <= 0) {
        this.rushT = 0;
        this.emit({ type: 'rush', on: false, duration: this.rushDur, first: false });
      }
    }
    if (this.flow.t > 0) {
      this.flow.t -= dt;
      if (this.flow.t <= 0) {
        this.flow.n = 0;
        this.flow.acc = 0;
      }
    }
    const b = this.bay;
    b.stateT += dt;
    switch (b.state) {
      case 'idle':
        if (this.queue.length) this.callNext();
        else {
          const other = this.bayIndexWithCar();
          if (other >= 0) this.switchBay(other, true);
          else if (!this.timed && !this.pending.length && this.bays.every((x, i) => i === this.active || x.state === 'idle')) {
            this.end(true);
            return;
          }
        }
        break;
      case 'arriving': {
        const k = clamp(b.stateT / CAR_TIMING.arrive);
        b.carPos.y = lerp(this.belowScreen(b), b.carHome.y, 1 - Math.pow(1 - k, 3));
        if (k >= 1) {
          b.state = 'washing';
          b.stateT = 0;
          this.onCarReady();
        }
        break;
      }
      case 'washing':
        this.updateWash(dt);
        break;
      case 'shifting': {
        const k = clamp(b.stateT / CAR_TIMING.shift);
        b.carPos.y = lerp(b.shiftFrom, b.carHome.y, k * k * (3 - 2 * k));
        b.car!.update(dt);
        this.handleCarEvents(this.active);
        if (k >= 1) {
          b.state = 'washing';
          b.stateT = 0;
        }
        break;
      }
      case 'finishing':
        if (b.stateT > CAR_TIMING.finale) {
          b.state = 'leaving';
          b.stateT = 0;
        }
        break;
      case 'leaving': {
        const k = clamp(b.stateT / CAR_TIMING.leave);
        b.carPos.y = lerp(b.carHome.y, -(b.car!.g.L * b.layout!.s) / 2 - 60, k * k * k);
        if (k >= 1) {
          this.bays[this.active] = emptyBay();
          this.emit({ type: 'carOut', bay: this.active });
        }
        break;
      }
    }
    // the bay on screen gets the next customer first; the others fill up afterwards
    for (let i = 0; i < this.bays.length; i++) if (i !== this.active) this.updateBackgroundBay(i, dt);
  }

  // ---------------------------------------------------------------- customers

  private updateArrivals(dt: number): void {
    if (this.timed) {
      const allIdle = this.bay.state === 'idle' && this.queue.length === 0 && this.bays.every((b, i) => i === this.active || b.state === 'idle');
      this.nextArrival -= dt;
      if ((this.nextArrival <= 0 || allIdle) && this.timeLeft > 12) {
        if (this.queue.length < TUNING.queueMax) this.addToQueue(makeCustomer(this.ctx, this.custN++));
        this.nextArrival = this.gap * this.rng.range(0.75, 1.25);
      }
      return;
    }
    for (let i = 0; i < this.pending.length; i++) {
      const c = this.pending[i];
      const free = this.bay.state === 'idle' && this.queue.length === 0;
      if (c.arriveAt <= this.time || (free && i === 0)) {
        this.pending.splice(i, 1);
        i--;
        this.addToQueue(makeCustomer(this.ctx, c.k));
      }
    }
  }

  private addToQueue(c: Customer): void {
    this.queue.push(c);
    this.emit({ type: 'queue', customer: c });
  }

  private updateQueue(dt: number): void {
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const c = this.queue[i];
      c.patience -= dt;
      if (c.patience > 0) continue;
      this.queue.splice(i, 1);
      this.lost++;
      this.combo = 0;
      this.save.stats.lost++;
      this.emit({ type: 'walkout', customer: c, line: this.rng.pick(LINES.angry) });
    }
  }

  /** The bay on screen honours the customer the player tapped; background bays leave them alone. */
  private takeFromQueue(preferPick: boolean): Customer {
    let idx = preferPick ? this.queue.findIndex((c) => c.id === this.nextPick) : this.queue.findIndex((c) => c.id !== this.nextPick);
    if (idx < 0) idx = 0;
    const c = this.queue.splice(idx, 1)[0];
    if (preferPick) this.nextPick = null;
    return c;
  }

  private prepareBay(c: Customer, state: BayState): Bay {
    const g = getGeometry(c.type);
    const L = layoutCar(g, this.viewport);
    const car = new WashCar(g, c.plan, c.seed);
    const par = estimatePar(car, c.request?.id ?? null, L.s, this.save.stats.cars);
    if (c.request?.id === 'rush') c.request.limit = Math.round(par * 0.9);
    const sp = this.save.album.species;
    sp[c.species] = (sp[c.species] ?? 0) + 1;
    return {
      ...emptyBay(),
      car,
      cur: c,
      state,
      layout: L,
      carHome: { x: L.cx, y: L.cy },
      carPos: { x: L.cx, y: L.cy },
      par,
      dirtScore: car.work0 * (c.golden ? 1.5 : 1),
      coinPool: c.price * TUNING.cleanCoins,
      coinSprites: clamp(Math.round(c.price * 0.8), 12, 70),
    };
  }

  /** The bay on screen: the car drives in. */
  private callNext(): void {
    const c = this.takeFromQueue(true);
    const b = (this.bays[this.active] = this.prepareBay(c, 'arriving'));
    b.carPos = { x: b.carHome.x, y: this.belowScreen(b) };
    this.emit({ type: 'carIn', bay: this.active, customer: c, background: false });
  }

  /** A background bay: the car is simply there next time the player looks. */
  private seatInBay(i: number): void {
    const c = this.takeFromQueue(false);
    this.bays[i] = this.prepareBay(c, 'washing');
    this.emit({ type: 'carIn', bay: i, customer: c, background: true });
  }

  private onCarReady(): void {
    const s = this.save;
    const b = this.bay;
    const car = b.car!;
    this.emit({ type: 'carReady', bay: this.active, customer: b.cur! });
    if (s.stats.cars === 0 && !s.seen.tutorial) {
      this.setCoach('first');
      return;
    }
    for (const k of Object.keys(NEW_DIRT) as DirtKind[]) {
      const has = k === 'dull' ? !!car.dull : car.counts[k as ObjectKind];
      if (has && !s.seen[`d_${k}`]) {
        this.setCoach(k);
        this.needTool = NEW_DIRT[k]?.tool ?? null;
        break;
      }
    }
  }

  private setCoach(key: CoachKey): void {
    this.coachKey = key;
    this.emit({ type: 'coach', key });
  }

  private clearCoach(key: CoachKey): void {
    if (this.coachKey !== key) return;
    this.save.seen[`d_${key}`] = true;
    this.coachKey = null;
    this.needTool = null;
    this.emit({ type: 'coach', key: null, cleared: key });
  }

  // ---------------------------------------------------------------- bays

  private bayIndexWithCar(): number {
    let best = -1;
    let bp = -1;
    this.bays.forEach((b, i) => {
      if (i === this.active || b.state !== 'washing' || !b.car) return;
      const p = b.lastProgress + (b.car.progress() > 0.85 ? 1 : 0);
      if (p > bp) {
        bp = p;
        best = i;
      }
    });
    return best;
  }

  /** Unattended bays: the clock runs at half speed and the spray head pre-rinses the dirtiest spot. */
  private updateBackgroundBay(i: number, dt: number): void {
    const b = this.bays[i];
    if (b.state === 'idle') {
      if (this.queue.length) this.seatInBay(i);
      return;
    }
    if (b.state !== 'washing' || !b.car) return;
    const car = b.car;
    b.washT += dt * 0.5;
    const help = helperRate(this.save);
    if (help > 0) {
      b.helpT -= dt;
      if (b.helpT <= 0 || !b.helpAt) {
        b.helpT = 0.7;
        b.helpAt = car.dirtiestSpot();
      }
      if (b.helpAt) {
        const r = 30 / b.layout!.s;
        const k = this.time * 2.6 + i;
        car.water(b.helpAt[0] + Math.sin(k) * r, b.helpAt[1] + Math.cos(k * 1.3) * r, r, dt, BASE_TOOLS.waterRate * help);
      }
    }
    car.update(dt);
    for (const e of car.takeEvents()) {
      this.emit({ type: 'sim', bay: i, e });
      if (e.type === 'part') this.gain(2, 'helper', i, e.x, e.y);
      else if (e.type === 'removed' && e.kind === 'treasure') this.onTreasure(i, e.o as TreasureObject);
    }
    b.lastProgress = car.progress();
    this.payCleanCoins(i);
    if (car.isComplete()) this.finishBackground(i);
  }

  private finishBackground(i: number): void {
    const b = this.bays[i];
    const c = b.cur!;
    b.car!.finishAll();
    const pay = this.computePay(c, starsFor(b.washT, b.par), b.washT, false);
    this.res.tips += pay.tip;
    this.res.treasure += c.bonus;
    const levels = this.recordCar(i, pay.stars);
    this.gain(pay.total, 'pay', i);
    this.emit({ type: 'finish', bay: i, customer: c, payout: pay, background: true, levels, washT: b.washT, par: b.par });
    this.bays[i] = emptyBay();
    this.emit({ type: 'carOut', bay: i });
    this.emit({ type: 'save' });
  }

  // ---------------------------------------------------------------- washing

  private updateWash(dt: number): void {
    const b = this.bay;
    const car = b.car!;
    b.washT += dt;
    if (this.pointer.down && this.slideT <= 0) this.applyTool(dt);
    car.update(dt);
    // a ladybug that settles on a section that has already rolled out of the bay would block the car for good
    if (b.segIdx > 0) {
      const top = this.visibleRange(b)[0] + 8;
      car.shoo((_x, y) => y < top);
    }
    this.handleCarEvents(this.active);
    const prog = car.progress();
    if (prog > b.lastProgress + 0.004) {
      b.lastProgress = prog;
      b.idleT = 0;
    } else b.idleT += dt;
    this.payCleanCoins(this.active);
    if (this.coachKey === 'first' && prog > 0.12) {
      this.coachKey = null;
      this.save.seen.tutorial = true;
      this.emit({ type: 'coach', key: null, cleared: 'first' });
    }
    if (car.isComplete()) this.finishCar();
    else {
      const segs = b.layout?.segs;
      if (segs && b.segIdx < segs.length - 1) {
        b.segCheckT -= dt;
        if (b.segCheckT <= 0) {
          b.segCheckT = 0.2;
          b.segLeft = this.segmentLeft(b);
          if (b.segLeft < 0.05) this.advanceSegment();
        }
      }
    }
    if (b.state === 'washing') this.updateTail(dt, prog);
  }

  /**
   * Safety net: the player keeps scrubbing an almost clean car but a sliver nobody can find is left.
   * After a few seconds of scrubbing the car (or section) is finished for them.
   */
  private updateTail(dt: number, prog: number): void {
    const b = this.bay;
    const segs = b.layout?.segs;
    const midSeg = !!segs && b.segIdx < segs.length - 1;
    const near = midSeg ? b.segLeft < 0.1 : prog > 0.975;
    if (!near || !this.pointer.down) return;
    b.tailT += dt;
    if (b.tailT < 3.5) return;
    b.tailT = 0;
    if (midSeg) this.advanceSegment();
    else b.car!.sweepUp();
  }

  /** Share of the current section's grime that is still visible (1 while grime objects remain in it). */
  private segmentLeft(b: Bay): number {
    const car = b.car!;
    const g = car.g;
    const seg = b.layout!.segs![b.segIdx];
    if (car.objects.some((o) => car.blocking(o) && o.y >= seg.y0 && o.y <= seg.y1)) return 1;
    let left = 0;
    let total = 0;
    for (const i of g.cells) {
      const y = g.oy + (Math.floor(i / g.cols) + 0.5) * g.cs;
      if (y < seg.y0 || y > seg.y1) continue;
      total += car.mud.amt0[i] + car.film.amt0[i] * FILM_W + (car.dull ? car.dull.amt0[i] : 0);
      left += visibleAmt(car.mud, i) + visibleAmt(car.film, i) * FILM_W + (car.dull ? visibleAmt(car.dull, i) : 0) + car.foam.amt[i] * 0.5;
    }
    return total < 1 ? 0 : left / total;
  }

  private advanceSegment(): void {
    const b = this.bay;
    const car = b.car!;
    const g = car.g;
    const segs = b.layout!.segs!;
    const seg = segs[b.segIdx];
    for (const i of g.cells) {
      const y = g.oy + (Math.floor(i / g.cols) + 0.5) * g.cs;
      if (y < seg.y0 || y > seg.y1 - 20) continue;
      car.mud.set(i, 0);
      car.film.set(i, 0);
      car.foam.set(i, 0);
      car.dull?.set(i, 0);
    }
    car.mud.markAll();
    car.film.markAll();
    car.foam.markAll();
    car.dull?.markAll();
    b.segIdx++;
    b.segLeft = 1;
    b.tailT = 0;
    b.shiftFrom = b.carPos.y;
    b.carHome = { x: b.carHome.x, y: segs[b.segIdx].cy };
    b.state = 'shifting';
    b.stateT = 0;
    this.pointerUp();
    this.emit({ type: 'segment', bay: this.active, index: b.segIdx, count: segs.length });
  }

  private applyTool(dt: number): void {
    const b = this.bay;
    const car = b.car!;
    const p = this.pointer;
    const st = this.stats;
    const rush = this.rushT > 0;
    const s = b.layout!.s;
    const [x1, y1] = this.toCar(b, p.x, p.y);
    const [x0, y0] = this.toCar(b, p.px, p.py);
    const vx = (x1 - x0) / Math.max(dt, 1e-3);
    const vy = (y1 - y0) / Math.max(dt, 1e-3);
    const d = Math.hypot(x1 - x0, y1 - y0);
    const stroke: Stroke = { tool: this.tool, removed: 0, rinsed: 0, added: 0, peeled: 0, chipped: 0 };
    let work = 0;
    switch (this.tool) {
      case 'water': {
        const r = (st.waterR * (rush ? TUNING.rushBoost.radius : 1)) / s;
        const rate = st.waterRate * (rush ? TUNING.rushBoost.rate : 1);
        const steps = Math.max(1, Math.min(48, Math.ceil(d / (r * 0.35))));
        let hint: HintKind | null = null;
        for (let k = 1; k <= steps; k++) {
          const t = k / steps;
          const res = car.water(lerp(x0, x1, t), lerp(y0, y1, t), r, dt / steps, rate, vx, vy);
          stroke.removed += res.removed;
          stroke.rinsed += res.rinsed;
          hint = res.hint ?? hint;
        }
        work = stroke.removed + stroke.rinsed * 0.25;
        if (hint) this.hint(hint);
        break;
      }
      case 'foam': {
        const r = (st.foamR * (rush ? TUNING.rushBoost.radius : 1)) / s;
        const rate = st.foamRate * (rush ? TUNING.rushBoost.rate : 1);
        const steps = Math.max(1, Math.min(48, Math.ceil(d / (r * 0.4))));
        for (let k = 1; k <= steps; k++) {
          const t = k / steps;
          stroke.added += car.foamSpray(lerp(x0, x1, t), lerp(y0, y1, t), r, dt / steps, rate).added;
        }
        work = stroke.added * 0.05;
        break;
      }
      case 'polisher': {
        const r = st.polishR / s;
        const rate = st.polishRate * (rush ? TUNING.rushBoost.rate : 1);
        const steps = Math.max(1, Math.min(48, Math.ceil(d / (r * 0.4))));
        let blocked = 0;
        let none = false;
        for (let k = 1; k <= steps; k++) {
          const t = k / steps;
          const res = car.polish(lerp(x0, x1, t), lerp(y0, y1, t), r, dt / steps, rate, vx, vy);
          stroke.removed += res.removed;
          blocked += res.blocked;
          none = !!res.none;
        }
        work = stroke.removed * 0.6;
        if (blocked > 6 && stroke.removed < 0.01) this.hint('polishMud');
        if (none) this.hint('noWax');
        break;
      }
      case 'scraper': {
        const res = car.scrape(x0, y0, x1, y1, st.scraperR / s, st.blade * (rush ? 1.6 : 1));
        stroke.removed = res.removed;
        stroke.peeled = res.peeled;
        stroke.chipped = res.chipped;
        if (res.hint) this.hint(res.hint);
        work = res.removed + res.peeled * 0.4 + res.chipped * 0.3;
        break;
      }
    }
    this.stroke = stroke;
    this.addFlow(work);
    this.addRush(work * 0.00026 * (1 + this.flow.n / 60));
    p.px = p.x;
    p.py = p.y;
  }

  private hint(kind: HintKind): void {
    const last = this.hintT[kind];
    if (last !== undefined && this.time - last < 5) return;
    this.hintT[kind] = this.time;
    this.emit({ type: 'hint', kind });
  }

  /** "连洗": uninterrupted cleaning builds a counter, with coin bonuses at milestones. */
  private addFlow(work: number): void {
    const f = this.flow;
    if (work <= 0.12) return;
    f.t = 0.55;
    f.acc += work;
    const n = Math.floor(f.acc / 25);
    if (n <= f.n) return;
    const prev = f.n;
    f.n = n;
    f.best = Math.max(f.best, n);
    this.res.bestFlow = Math.max(this.res.bestFlow, n);
    // every milestone passed counts, even when a long frame jumps the counter over one
    for (const [m, text, coins] of FLOW_MILESTONES) {
      if (m <= prev || m > n) continue;
      this.emit({ type: 'flow', n: m, text, coins });
      this.gain(coins, 'flow');
    }
  }

  private addRush(v: number): void {
    if (this.rushT > 0) return;
    this.rush = Math.min(1, this.rush + v * this.stats.rushFill);
    if (this.rush >= 1) this.startRush();
  }

  private startRush(dur?: number): void {
    this.rush = 0;
    this.rushDur = dur || this.stats.rushTime;
    this.rushT = this.rushDur;
    this.res.rush++;
    this.save.stats.rush++;
    this.track('rush');
    const first = !this.save.seen.rush;
    this.save.seen.rush = true;
    this.emit({ type: 'rush', on: true, duration: this.rushDur, first });
  }

  private handleCarEvents(i: number): void {
    const b = this.bays[i];
    const car = b.car!;
    for (const e of car.takeEvents()) {
      this.emit({ type: 'sim', bay: i, e });
      if (e.type === 'part') {
        b.tailT = 0;
        const coins = this.rushT > 0 ? 2 : 1;
        this.res.bits += coins;
        this.gain(coins, 'part', i, e.x, e.y);
        this.addRush(0.025);
        if (this.coachKey === 'dull' && car.dull && car.dull.left < 1) this.clearCoach('dull');
      } else if (e.type === 'removed') this.onRemoved(i, e);
      else if (e.type === 'bugfly') this.clearCoach('ladybug');
    }
  }

  private onRemoved(i: number, e: Extract<SimEvent, { type: 'removed' }>): void {
    const s = this.save;
    switch (e.kind) {
      case 'sticker':
        this.gain(1, 'object', i, e.x, e.y);
        this.res.stickers++;
        s.stats.stickers++;
        this.track('stickers');
        this.addRush(0.03);
        this.clearCoach('sticker');
        break;
      case 'caked':
        this.gain(1, 'object', i, e.x, e.y);
        this.addRush(0.03);
        this.clearCoach('caked');
        break;
      case 'poop':
      case 'oil':
        this.gain(1, 'object', i, e.x, e.y);
        if (e.kind === 'poop') {
          this.res.poops++;
          s.stats.poops++;
          this.track('poops');
        }
        this.addRush(0.03);
        this.clearCoach(e.kind);
        break;
      case 'leaf':
        this.res.leaves++;
        s.stats.leaves++;
        this.track('leaves');
        break;
      case 'treasure':
        this.onTreasure(i, e.o as TreasureObject);
        break;
      default:
        break;
    }
  }

  private onTreasure(i: number, o: TreasureObject): void {
    const s = this.save;
    const c = this.bays[i].cur!;
    this.res.found.push(o.id);
    s.stats.treasures++;
    this.track('treasures');
    if (o.id === 'coin') {
      this.res.treasure += o.value;
      this.gain(o.value, 'treasure', i, o.x, o.y);
      this.emit({ type: 'treasure', bay: i, id: 'coin', kind: 'coin', value: o.value, first: false, x: o.x, y: o.y });
      return;
    }
    const first = !s.album.items[o.id];
    s.album.items[o.id] = (s.album.items[o.id] ?? 0) + 1;
    if (o.tkind === 'lost') {
      const reward = TREASURES.find((t) => t.id === o.id)?.reward ?? 50;
      c.bonus += reward;
      this.emit({ type: 'treasure', bay: i, id: o.id, kind: 'lost', value: reward, first, x: o.x, y: o.y });
    } else this.emit({ type: 'treasure', bay: i, id: o.id, kind: 'collect', value: 0, first, x: o.x, y: o.y });
  }

  /** Coins pop out of the dirt as the car gets cleaner: a share of the fare, paid as you go. */
  private payCleanCoins(i: number): void {
    const b = this.bays[i];
    const due = Math.floor(b.car!.progress() * b.coinSprites) - b.spritesPaid;
    if (due <= 0) return;
    b.spritesPaid += due;
    this.gain((due * b.coinPool) / b.coinSprites, 'clean', i, undefined, undefined, due);
  }

  /**
   * Every coin earned today goes through here, so the day goal stays in sync. The wallet takes whole
   * coins and carries fractions over (a clean coin is often worth less than 1; the prototype rounded
   * each one away).
   */
  private gain(v: number, source: CoinSource, bay: number | null = null, x?: number, y?: number, n?: number): void {
    if (v <= 0) return;
    this.carry += v;
    const whole = Math.floor(this.carry);
    if (whole > 0) {
      addCoins(this.save, whole, this.today);
      this.carry -= whole;
    }
    const before = this.earned;
    this.earned += v;
    this.emit({ type: 'coins', amount: v, source, bay, x, y, n });
    if (!this.timed) return;
    const marks = this.plan.stars;
    for (let i = 0; i < 3; i++) {
      if (before < marks[i] && this.earned >= marks[i]) this.emit({ type: 'goalStar', index: i as 0 | 1 | 2, next: i < 2 ? marks[i + 1] : null });
    }
  }

  private computePay(c: Customer, stars: Stars, washT: number, comboEligible: boolean): Payout {
    const pay = payout({ price: c.price, bonus: c.bonus, request: c.request, washT, stars, tipMul: econ(this.save).tipMul, modTip: this.mods.tip, combo: this.combo, comboEligible });
    if (comboEligible) {
      this.combo = pay.combo;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      this.save.stats.bestCombo = Math.max(this.save.stats.bestCombo, this.combo);
      this.track('combo', this.combo);
    }
    return pay;
  }

  private recordCar(i: number, stars: Stars): number[] {
    const s = this.save;
    const b = this.bays[i];
    const c = b.cur!;
    this.res.base += c.price;
    this.res.stars.push(stars);
    if (stars === 3) {
      this.res.perfect++;
      s.stats.perfect++;
      this.track('perfect');
    }
    if (b.car?.dull) {
      this.res.waxed++;
      s.stats.waxed++;
      this.track('waxed');
    }
    this.served++;
    s.stats.cars++;
    this.track('cars');
    s.album.cars[c.type] = (s.album.cars[c.type] ?? 0) + 1;
    if (c.golden) s.album.golden[c.type] = true;
    const levels = addXP(s, carXp(stars, c.price));
    this.levelUps.push(...levels);
    for (const level of levels) this.emit({ type: 'levelUp', level });
    if (!this.best || b.dirtScore > this.best.dirtScore) {
      this.best = { customerId: c.id, type: c.type, name: c.name, species: c.species, color: c.color, golden: c.golden, dirtScore: b.dirtScore, t: Math.round(b.washT), stars };
    }
    return levels;
  }

  /** The car on screen is clean: it is paid at once, celebrated, and drives off. */
  private finishCar(): void {
    const i = this.active;
    const b = this.bay;
    const c = b.cur!;
    b.state = 'finishing';
    b.stateT = 0;
    this.pointerUp();
    b.car!.finishAll();
    const pay = this.computePay(c, starsFor(b.washT, b.par), b.washT, true);
    this.res.tips += pay.tip;
    this.res.combo += pay.comboBonus;
    this.res.treasure += c.bonus;
    b.payout = pay;
    const levels = this.recordCar(i, pay.stars);
    this.gain(pay.total, 'pay', i);
    this.emit({ type: 'finish', bay: i, customer: c, payout: pay, background: false, levels, washT: b.washT, par: b.par });
    if (this.coachKey) {
      this.coachKey = null;
      this.needTool = null;
      this.emit({ type: 'coach', key: null });
    }
    this.emit({ type: 'save' });
  }

  // ---------------------------------------------------------------- end of day

  private timeUp(): void {
    this.timeLeft = 0;
    if (this.earned >= this.plan.goal) {
      this.end(true);
      return;
    }
    this.closing = true;
    this.pointerUp();
    const goal = this.plan.goal;
    this.emit({ type: 'timeUp', goal, earned: Math.floor(this.earned), missing: Math.ceil(goal - this.earned), adUsed: this.extendUsed > 0, timeCards: this.save.props.time ?? 0 });
  }

  /** Props for every level reached today, handed out with the results. */
  private grantGifts(): PropBundle {
    const gifts: PropBundle = {};
    for (const lv of this.levelUps) {
      for (const [k, n] of Object.entries(LEVEL_GIFTS[lv] ?? {}) as [PropId, number][]) gifts[k] = (gifts[k] ?? 0) + n;
    }
    addProps(this.save, gifts);
    return gifts;
  }

  /** Closes the day: day XP, challenge prize, level gifts, and the next day unlocked when passed. */
  end(passed: boolean): DaySummary {
    if (this.summary) return this.summary;
    const s = this.save;
    this.ended = true;
    this.closing = false;
    this.pointerUp();
    const abandoned = this.bays.filter((b) => b.car && (b.state === 'arriving' || b.state === 'washing' || b.state === 'shifting')).length;
    this.bays = this.bays.map(() => emptyBay());
    this.active = 0;
    const stars = passed ? Math.max(1, this.dayStars()) : 0;
    const xp = dayXp(passed, stars, !!this.challenge);
    this.levelUps.push(...addXP(s, xp));
    let reward: DaySummary['reward'] = null;
    if (passed && this.challenge) {
      reward = { coins: this.challenge.reward.coins, props: { ...this.challenge.reward.props } };
      addCoins(s, reward.coins, this.today);
      addProps(s, reward.props);
    }
    const gifts = this.grantGifts();
    if (passed) {
      s.dayStars[this.day] = Math.max(s.dayStars[this.day] ?? 0, stars);
      s.day++;
      s.stats.days++;
      s.lastFail = null;
    } else s.lastFail = { day: this.day, missing: Math.ceil(this.plan.goal - this.earned) };
    const summary: DaySummary = {
      day: this.day,
      passed,
      timed: this.timed,
      goal: this.plan.goal,
      goals: this.plan.stars,
      earned: Math.floor(this.earned),
      challenge: this.challenge?.id ?? null,
      reward,
      served: this.served,
      lost: this.lost,
      abandoned,
      bestCombo: this.bestCombo,
      dayStars: stars,
      dayXP: xp,
      levelUps: [...this.levelUps],
      gifts,
      adExtensions: this.extendUsed,
      best: this.best,
      res: this.res,
    };
    this.summary = summary;
    this.emit({ type: 'dayEnd', summary });
    this.emit({ type: 'save' });
    return summary;
  }

  /** Leaves mid-day from the pause menu: what was earned is kept, the day is not counted. */
  quit(): void {
    if (this.ended) return;
    this.ended = true;
    this.closing = false;
    this.pointerUp();
    this.bays = this.bays.map(() => emptyBay());
    this.active = 0;
    this.grantGifts();
    this.emit({ type: 'save' });
  }

  // ---------------------------------------------------------------- hints for the presentation

  /** Badges for the tool bar (work left per tool) and the tool the player should switch to, if any. */
  toolAdvice(): { badges: { scraper: number; foam: number; polisher: number }; need: ToolId | null } {
    const b = this.bay;
    const car = b.car;
    const badges = { scraper: 0, foam: 0, polisher: 0 };
    let need = this.needTool;
    if (car && b.state === 'washing') {
      const r = car.remaining();
      const softenable = car.objects.filter((o) => !o.dead && (o.kind === 'poop' || o.kind === 'oil'));
      const unsoft = softenable.filter((o) => !(o as { softened: boolean }).softened).length;
      badges.scraper = r.sticker + r.caked;
      badges.foam = unsoft;
      badges.polisher = car.dull && r.dull > 0.02 ? 1 : 0;
      if (!need) {
        const waterWork = r.mud > 0.035 || r.foam > 2 || softenable.length > unsoft;
        const toolDone =
          (this.tool === 'water' && !waterWork) ||
          (this.tool === 'scraper' && !badges.scraper) ||
          (this.tool === 'foam' && !unsoft) ||
          (this.tool === 'polisher' && !badges.polisher);
        if (toolDone && b.idleT > 0.6) {
          if (waterWork) need = 'water';
          else if (badges.scraper) need = 'scraper';
          else if (unsoft && toolUnlocked(this.save, 'foam')) need = 'foam';
          else if (badges.polisher) need = 'polisher';
        }
      }
    }
    return { badges, need };
  }
}
