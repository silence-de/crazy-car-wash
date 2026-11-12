// v4 洗车肉鸽 (docs/game-design-v0.5-wash-roguelite.md). A run is one shift: cars keep coming, faster and
// dirtier; after every car the player picks one of three boosts that stack, combine and evolve, so the
// washing grows bigger and louder until three customers walk out or the shop closes.
//
// v7 is NOT another mode: it constructs this same Run with the V7 tuning table from rogue-tuning.js.
// Same hooks, same perks, same drawing, same controls -- only the numbers and the pacing differ.
import { CARS, LINES, PAINTS, SPECIES } from './config.js';
import { store, playVersion } from './save.js';
import { Worker } from './staff.js';
import { sound } from './audio.js';
import { clamp, lerp, roundRect, TAU } from './util.js';
import { V4, makePerks, tuningFor } from './rogue-tuning.js';

/** v4's original constants, still exported for the home screen and existing imports. */
export const RUN_TIME = V4.runTime;
export const MAX_BAD = V4.maxBad;
export const PERKS = makePerks(V4);
export const currentTuning = () => tuningFor(playVersion());

/** A tip instead of a boost, for when everything on offer is maxed. */
const CASH = { id: 'cash', icon: '🧧', name: '红包', tier: 'white', max: 99, desc: () => '立刻 +¥50' };

// Cars come in by how far into the shift it is: small ones first, long and heavy ones late.
const CARS_BY_STAGE = [
  ['mini', 'sedan', 'taxi', 'scooter'],
  ['pickup', 'suv', 'van', 'icecream'],
  ['convertible', 'vintage'],
  ['bus', 'tractor', 'limo'],
];

/** Records kept between runs (in the save of whichever version link is open). */
export function rogueMeta() {
  const s = store.s;
  if (!s.rogue) s.rogue = { best: 0, runs: 0, unlocked: [...currentTuning().startPerks] };
  return s.rogue;
}

/** A dirt type ramps in by progress; v4's gates and v7's curves both live in the tuning table. */
function rollDirt(spec, p, rng) {
  const s = spec.at(p);
  return s && rng.chance(s.chance) ? rng.int(s.n[0], s.n[1]) : 0;
}

export class Run {
  constructor(scene, tuning) {
    this.sc = scene;
    this.T = tuning || currentTuning();
    this.perkList = makePerks(this.T);
    this.PERK = Object.fromEntries(this.perkList.map((p) => [p.id, p]));
    this.meta = rogueMeta();
    this.perks = {};
    this.picks = [];
    this.bossSpawned = false;
    this.bossT = 0;
    this.splatT = 0;
    this.drops = [];
    this.dropAcc = 0;
    this.burstAcc = 0;
    this.blasts = [];
    this.bombs = [];
    this.bombT = 0;
    this.robots = [];
    this.forkPts = null;
    this.toolWant = null;
    this.toolT = 0;
    this.ended = false;
    this.base = { rushFill: scene.stats.rushFill, rushTime: scene.stats.rushTime };
  }

  level(id) {
    return this.perks[id] || 0;
  }

  /** How far into the shift we are, 0–1. */
  progress() {
    return clamp(1 - this.sc.timeLeft / this.T.runTime);
  }

  /** Called from startDay: the shift replaces the business day's clock, goal and customers. */
  setup() {
    const sc = this.sc;
    const T = this.T;
    sc.timed = true;
    sc.tutorial = false;
    sc.timeLeft = T.runTime;
    sc.challenge = null;
    sc.mods = {};
    sc.pending = [];
    sc.nextArrival = 0.4;
    // v4 races the best run so far (which makes the very first shift trivially easy and later
    // ones swing wildly). v7 uses a slow, capped ladder so every run has a comparable target.
    const G = T.goal;
    const goal = G.mode === 'ladder'
      ? Math.round(G.min + Math.min(G.maxAdd, G.step * this.meta.runs))
      : Math.max(G.min, this.meta.best);
    sc.plan = {
      timed: true,
      time: T.runTime,
      goal,
      stars: G.stars.map((m) => Math.round(goal * m)),
      challenge: null,
      deferThirdStar: !!G.deferThirdStar,
    };
    sc.ui.setTimer(true, sc.timeLeft, sc.day);
    sc.ui.setGoal(sc.plan, 0);
    this.hud();
  }

  hud() {
    const sc = this.sc;
    sc.ui.setDay(this.meta.runs + 1, 0, this.T.maxBad, sc.lost, '局');
    const next = this.carsToPick();
    sc.ui.setPerks(
      Object.keys(this.perks).map((id) => ({ icon: this.PERK[id].icon, lv: this.perks[id], tier: this.PERK[id].tier })),
      next ? `再洗 ${next} 辆选强化` : '',
    );
  }

  // ---------------------------------------------------------------- customers

  arrivals(dt) {
    const sc = this.sc;
    const T = this.T;
    // part-way through the shift, the boss pushes to the front of the queue
    if (!this.bossSpawned && T.runTime - sc.timeLeft >= T.boss.at) {
      this.bossSpawned = true;
      sc.queue.unshift(this.makeCustomer(sc.custN++, 'boss'));
      sc.ui.setQueue(sc.queue, sc.nextPick);
      sc.ui.banner('BOSS 来了！', `泥又厚又会甩 · ${T.boss.limit} 秒内洗完换金色强化`, 'rush');
      sound.honk();
      sc.game.shake(6, 0.3);
    }
    // while the boss is in the bay nobody else pulls in: everyone is watching
    if (sc.cur?.boss) return;
    // now and then a convoy pulls in together
    const elapsed = T.runTime - sc.timeLeft;
    this.convoys = this.convoys ?? [...T.convoys];
    if (this.convoys.length && elapsed >= this.convoys[0].at) {
      const { n } = this.convoys.shift();
      for (let i = 0; i < n && sc.queue.length < T.arrival.queueMax + 1; i++) {
        const c = this.makeCustomer(sc.custN++);
        // the cars at the back of the convoy know they are in for a wait
        c.patience0 += T.convoy.patienceStep * i;
        c.patience = c.patience0;
        sc.queue.push(c);
      }
      // a burst, not extra cars: the regular arrivals wait for it to clear
      sc.nextArrival += n * this.gap() * T.convoy.delay;
      sc.ui.setQueue(sc.queue, sc.nextPick);
      sc.ui.banner('车队来了！', `${n} 辆车一起到，抓紧洗`, 'rush');
      sound.honk();
    }
    const idle = sc.state === 'idle' && !sc.queue.length;
    sc.nextArrival -= dt;
    if ((sc.nextArrival <= 0 || idle) && sc.timeLeft > T.arrival.lastSecs) {
      if (sc.queue.length < T.arrival.queueMax) sc.addToQueue(this.makeCustomer(sc.custN++));
      sc.nextArrival = this.gap() * sc.rng.range(...T.arrival.jitter);
    }
  }

  /** Seconds between arrivals: v4 14 -> 4, v7 13 -> 6.5. */
  gap() {
    return lerp(this.T.arrival.from, this.T.arrival.to, this.progress());
  }

  /** How fast the queue loses patience: not at all while the boss is in the bay. */
  queueDrain() {
    return this.sc.cur?.boss ? 0 : 1;
  }

  /** Cars still to wash before the next pick, or null when the run has no more picks. */
  carsToPick() {
    const next = this.T.pickAt.find((n) => n > this.sc.served);
    return next === undefined ? null : next - this.sc.served;
  }

  makeCustomer(k, kind = k % this.T.eliteEvery === this.T.eliteEvery - 1 ? 'elite' : 'normal') {
    const sc = this.sc;
    const T = this.T;
    const rng = sc.rng;
    const p = this.progress();
    const S = T.stages;
    const stage = p < S[0] ? 1 : p < S[1] ? 2 : p < S[2] ? 3 : 4;
    const type = kind === 'boss' ? 'firetruck' : rng.pick(CARS_BY_STAGE.slice(0, stage).flat());
    const car = CARS[type];
    const species = rng.pick(Object.keys(SPECIES));
    const sp = SPECIES[species];
    const golden = kind === 'normal' && rng.chance(T.price.goldenChance);
    const mud = T.dirt.mud;
    const plan = {
      mud: kind === 'boss' ? T.boss.mud : clamp((mud.base + mud.gain * p) * car.mud * rng.range(...mud.jitter) * (kind === 'elite' ? mud.elite : 1), mud.min, mud.max),
      leaves: rng.int(...T.dirt.leaves),
      stickers: rollDirt(T.dirt.stickers, p, rng),
      caked: rollDirt(T.dirt.caked, p, rng),
      poop: rollDirt(T.dirt.poop, p, rng),
      oil: rollDirt(T.dirt.oil, p, rng),
      ladybugs: rollDirt(T.dirt.ladybugs, p, rng),
      dull: false,
      treasures: rng.chance(T.dirt.treasure.chance) ? [{ id: 'coin', value: rng.int(...T.dirt.treasure.n) }] : [],
    };
    if (kind === 'elite') {
      plan.stickers += T.dirt.elite.stickers;
      plan.caked += T.dirt.elite.caked;
    }
    if (kind === 'boss') Object.assign(plan, { leaves: T.boss.plan.leaves, stickers: T.boss.plan.stickers, caked: T.boss.plan.caked, poop: T.boss.plan.poop, oil: T.boss.plan.oil });
    const price = Math.round(car.price * (1 + T.price.gain * p) * (golden ? T.price.golden : 1) * (kind === 'elite' ? T.price.elite : kind === 'boss' ? T.price.boss : 1));
    // customers get less patient as the shift wears on
    const patience0 = kind === 'boss' ? 999 : lerp(T.patience.from, T.patience.to, p) * (1 + T.patience.coffee * this.level('coffee')) * rng.range(...T.patience.jitter);
    const label = { boss: '👹 BOSS', elite: '💪 精英' }[kind];
    const line = kind === 'boss' ? `刚从工地回来，全是泥！${T.boss.limit} 秒内能洗完吗？` : kind === 'elite' ? '这车脏得我都不好意思开过来……' : golden ? rng.pick(LINES.golden) : rng.pick(LINES.arrive);
    return {
      id: k + 1,
      type,
      species,
      name: `${sp.name}·${rng.pick(sp.names)}`,
      color: rng.pick(sp.colors),
      paint: golden ? '#FFD54A' : PAINTS[rng.pick(car.paints)],
      golden,
      plan,
      price,
      patience0,
      patience: patience0,
      request: label ? { id: kind, label } : null,
      boss: kind === 'boss',
      lost: null,
      line,
      seed: rng.int(1, 1e9),
      bonus: 0,
    };
  }

  /** A customer walked out of the queue: one more bad review. */
  onLost() {
    const T = this.T;
    // the others saw that and settle in for a bit, so walk-outs never come all at once
    for (const c of this.sc.queue) c.patience = Math.min(c.patience0, c.patience + T.patience.lostRelief);
    if (T.patience.lostArrivalGrace) this.sc.nextArrival += T.patience.lostArrivalGrace;
    this.hud();
    if (this.sc.lost >= T.maxBad) this.end(false);
  }

  // ---------------------------------------------------------------- boosts

  /** Three cards to pick from: an evolution first when one is ready, gold ones after the boss. */
  offer(kind) {
    const rng = this.sc.rng;
    const T = this.T;
    const can = (p) => this.level(p.id) < p.max;
    const ready = this.perkList.filter((p) => p.tier === 'evo' && can(p) && p.needs.every((n) => this.level(n) >= T.evolveAt));
    const normal = this.perkList.filter((p) => (p.tier === 'white' || p.tier === 'blue') && this.meta.unlocked.includes(p.id) && can(p));
    const pool = kind === 'gold' ? this.perkList.filter((p) => p.tier === 'gold' && can(p)) : normal;
    const cards = ready.slice(0, 1);
    const draw = (from) => {
      const rest = from.filter((p) => !cards.includes(p));
      while (cards.length < 3 && rest.length) {
        const p = rng.weighted(rest, (q) => (q.tier === 'blue' ? T.blueWeight : 1));
        cards.push(p);
        rest.splice(rest.indexOf(p), 1);
      }
    };
    draw(pool);
    if (kind === 'gold') draw(normal.filter((p) => p.tier === 'blue'));
    draw(normal);
    if (!cards.length) cards.push(CASH);
    return cards.map((p) => ({ ...p, lv: this.level(p.id), hint: this.evoHint(p) }));
  }

  /** "进化还差 …" under a boost that is half of an evolution. */
  evoHint(p) {
    const T = this.T;
    const evo = this.perkList.find((e) => e.tier === 'evo' && e.needs?.includes(p.id) && !this.level(e.id));
    if (!evo || !this.meta.unlocked.includes(evo.needs.find((n) => n !== p.id))) return '';
    const missing = evo.needs.filter((n) => this.level(n) + (n === p.id ? 1 : 0) < T.evolveAt).map((n) => `${this.PERK[n].name} Lv.${T.evolveAt}`);
    return missing.length ? `进化「${evo.name}」还差：${missing.join('、')}` : `选了就能进化成「${evo.name}」！`;
  }

  /** The opening boost: v7 guarantees at least one perk that changes the feel of the spray. */
  offerStart() {
    const T = this.T;
    const cards = this.offer('normal');
    if (T.startGuarantee?.length && !cards.some((c) => T.startGuarantee.includes(c.id))) {
      const pool = this.perkList.filter((p) => T.startGuarantee.includes(p.id) && this.level(p.id) < p.max);
      if (pool.length) {
        const p = this.sc.rng.pick(pool);
        cards[cards.length - 1] = { ...p, lv: this.level(p.id), hint: this.evoHint(p) };
      }
    }
    this.ask('开局强化', '先选一个，这局就靠它起步', 'normal', cards);
  }

  ask(title, sub, kind, cards) {
    this.sc.game.onPerkOffer({ title, sub, cards: cards || this.offer(kind) }, (id) => this.pick(id));
  }

  pick(id) {
    const sc = this.sc;
    const T = this.T;
    if (id === 'cash') {
      sc.gain(T.cash);
      sound.cash();
      return;
    }
    const p = this.PERK[id];
    if (!p || this.level(id) >= p.max) return;
    this.perks[id] = this.level(id) + 1;
    this.picks.push(id);
    if (id === 'coffee') {
      const mul = 1 + T.perks.coffee.per;
      for (const c of sc.queue) {
        c.patience *= mul;
        c.patience0 *= mul;
      }
    }
    if (id === 'rush') {
      sc.stats.rushFill = this.base.rushFill * (1 + T.perks.rush.per * this.level('rush'));
      sc.stats.rushTime = this.base.rushTime + T.perks.rush.perSec * this.level('rush');
    }
    if (id === 'robot' || id === 'legion') this.makeRobots();
    if (p.tier === 'evo') {
      sc.ui.banner('进化！', `${p.icon} ${p.name}`, 'gold');
      sound.levelUp();
      sc.game.shake(5, 0.25);
    } else sound.pop();
    this.hud();
  }

  // ---------------------------------------------------------------- per frame

  /** Spray strength and width from the boosts, read by the scene's tool code. */
  sprayMods() {
    const T = this.T;
    const k = T.perks;
    const flowBonus = Math.min(k.flow.cap, k.flow.per * this.level('flow') * Math.floor(this.sc.flow.n / 10));
    const gold = this.level('goldgun') ? 1 : 0;
    if (T.spray.multiplicative) {
      const g = gold ? k.goldgun.r : 1;
      return { r: (1 + k.wide.per * this.level('wide')) * (1 + flowBonus) * g, rate: (1 + k.pump.per * this.level('pump')) * g };
    }
    // v7: additive with ceilings, so a lucky hand cannot multiply into a one-tap clear.
    return {
      r: clamp(1 + k.wide.per * this.level('wide') + flowBonus + gold * (k.goldgun.r - 1), 1, T.spray.rCap),
      rate: clamp(1 + k.pump.per * this.level('pump') + gold * (k.goldgun.rate - 1), 1, T.spray.rateCap),
    };
  }

  update(dt) {
    const sc = this.sc;
    const T = this.T;
    const m = this.sprayMods();
    sc.sprayRMul = m.r;
    sc.sprayMul = m.rate * (sc.cur?.boss ? T.boss.armor : 1);
    const washing = sc.state === 'washing' && sc.car && sc.slideT <= 0;
    // flying droplets, bubble bombs and chained blasts finish even between frames of input
    for (const d of this.drops) d.t += dt;
    for (const d of this.drops.filter((d) => d.t >= d.dur)) this.land(d);
    this.drops = this.drops.filter((d) => d.t < d.dur);
    for (const b of this.bombs) b.t += dt;
    for (const b of this.bombs.filter((b) => b.t >= b.dur)) this.popBomb(b);
    this.bombs = this.bombs.filter((b) => b.t < b.dur);
    for (const b of this.blasts) b.t -= dt;
    for (const b of this.blasts.filter((b) => b.t <= 0)) this.chain(b);
    this.blasts = this.blasts.filter((b) => b.t > 0);
    if (!washing) return;
    const bomb = this.level('bomb');
    if (bomb) {
      this.bombT += dt;
      if (this.bombT >= Math.max(T.perks.bomb.min, T.perks.bomb.base - bomb)) {
        this.bombT = 0;
        const spot = sc.car.dirtiestSpot(...sc.visibleRange());
        if (spot) this.bombs.push({ x: spot[0], y: spot[1], t: 0, dur: 0.45, r: (48 + 6 * bomb) / sc.carScale });
      }
    }
    for (const w of this.robots) w.update(sc, dt, sc.time);
    if (sc.cur?.boss) this.updateBoss(dt);
  }

  /** v4/v7 pick the tool for whatever is under the finger: a run is about the build, not the tool bar. */
  autoTool(x, y, dt) {
    const sc = this.sc;
    const [cx, cy] = sc.toCar(x, y);
    const r = sc.stats.waterR / sc.carScale;
    let want = 'water';
    for (const o of sc.car.objects) {
      if (o.dead || Math.hypot(o.x - cx, o.y - cy) > r + o.r) continue;
      if (o.kind === 'sticker' || o.kind === 'caked') want = 'scraper';
      else if ((o.kind === 'poop' || o.kind === 'oil') && !o.softened) want = 'foam';
      if (want !== 'water') break;
    }
    if (want === sc.tool) {
      this.toolWant = null;
      return;
    }
    if (want !== this.toolWant) {
      this.toolWant = want;
      this.toolT = 0;
    }
    this.toolT += dt;
    if (this.toolT >= 0.08) sc.setTool(want);
  }

  /** After the main water spray: the side jets, flying droplets and the blasts it charges up. */
  onWater(x0, y0, x1, y1, r, rate, removed, dt) {
    const sc = this.sc;
    const T = this.T;
    const car = sc.car;
    const s = sc.carScale;
    const fork = this.level('fork');
    this.forkPts = null;
    if (fork) {
      let dx = x1 - x0;
      let dy = y1 - y0;
      const d = Math.hypot(dx, dy);
      if (d > 0.5) {
        this.dir = [dx / d, dy / d];
      }
      [dx, dy] = this.dir || [0, -1];
      const k = T.perks.fork.base + T.perks.fork.per * (fork - 1);
      this.forkPts = [-1, 1].map((side) => {
        const px = x1 - dy * side * r * 1.7;
        const py = y1 + dx * side * r * 1.7;
        car.water(px, py, r * 0.8, dt, rate * k);
        return sc.toScreen(px, py);
      });
    }
    const splash = this.level('splash');
    if (splash) {
      this.dropAcc += dt * T.perks.splash.per * splash;
      const [sx, sy] = sc.toScreen(x1, y1);
      while (this.dropAcc >= 1) {
        this.dropAcc -= 1;
        const a = sc.rng.range(0, TAU);
        const dist = sc.rng.range(30, 90);
        this.drops.push({ x0: sx, y0: sy, x1: sx + Math.cos(a) * dist, y1: sy + Math.sin(a) * dist, t: 0, dur: 0.32 });
      }
    }
    const burst = this.level('burst');
    if (burst) {
      this.burstAcc += removed;
      const need = T.perks.burst.need - T.perks.burst.per * burst;
      if (this.burstAcc >= need) {
        this.burstAcc = 0;
        const spot = this.dirtiestNear(x1, y1, 90 / s) || [x1, y1];
        this.blast(spot[0], spot[1], (36 + 6 * burst) / s, this.level('chain') ? 3 : 0);
      }
    }
  }

  /** A droplet lands and rinses a small patch. */
  land(d) {
    const sc = this.sc;
    const T = this.T;
    if (!sc.car || sc.state !== 'washing') return;
    const [cx, cy] = sc.toCar(d.x1, d.y1);
    sc.car.water(cx, cy, T.land.r / sc.carScale, T.land.dur, sc.stats.waterRate * sc.sprayMul);
    sc.game.particles.spawn({ kind: 'drop', x: d.x1, y: d.y1, vx: sc.rng.range(-30, 30), vy: -sc.rng.range(20, 60), g: 300, size: 3, color: '#BDE8FF', life: 0.35 });
  }

  /** Blows the dirt off a round patch at (x, y) in car units; `left` more blasts follow in a chain. */
  blast(x, y, r, left) {
    const sc = this.sc;
    const car = sc.car;
    if (!car) return;
    car.water(x, y, r, 1, 4);
    for (const o of car.objects) {
      if (!o.dead && (o.kind === 'poop' || o.kind === 'oil') && Math.hypot(o.x - x, o.y - y) < r + o.r) o.softened = true;
    }
    const [sx, sy] = sc.toScreen(x, y);
    const rs = r * sc.carScale;
    const fx = sc.game.particles;
    fx.spawn({ kind: 'ring', x: sx, y: sy, size: rs * 0.5, grow: rs * 3, color: '#FFFFFF', life: 0.35, drag: 0 });
    fx.spawn({ kind: 'ring', x: sx, y: sy, size: rs * 0.3, grow: rs * 2.2, color: '#8B6440', life: 0.3, drag: 0 });
    for (let i = 0; i < 10; i++) {
      const a = sc.rng.range(0, TAU);
      const v = sc.rng.range(120, 300);
      fx.spawn({ kind: 'chunk', x: sx, y: sy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, size: sc.rng.range(2.5, 5), color: sc.rng.pick(['#6B4A2F', '#8B6440', '#5E412A']), life: 0.5, drag: 3, rot: sc.rng.range(0, TAU), vr: 12 });
    }
    sc.game.shake(left ? 4 : 3, 0.14);
    sound.chip();
    if (left > 0) this.blasts.push({ t: 0.14, x, y, r, left: left - 1 });
  }

  chain(b) {
    if (!this.sc.car) return;
    const spot = this.dirtiestNear(b.x, b.y, 140 / this.sc.carScale);
    if (spot) this.blast(spot[0], spot[1], b.r, b.left);
  }

  popBomb(b) {
    const sc = this.sc;
    if (!sc.car) return;
    this.blast(b.x, b.y, b.r, 0);
    const [sx, sy] = sc.toScreen(b.x, b.y);
    for (let i = 0; i < 14; i++) sc.game.particles.spawn({ kind: 'bubble', x: sx + sc.rng.range(-20, 20), y: sy + sc.rng.range(-20, 20), vx: sc.rng.range(-60, 60), vy: -sc.rng.range(40, 120), size: sc.rng.range(4, 10), life: sc.rng.range(0.5, 1), drag: 1, rot: sc.rng.range(0, TAU), vr: 4 });
    sound.bubbles();
  }

  /** The dirtiest cell within r of (x, y), car units, or null when it is all clean there. */
  dirtiestNear(x, y, r) {
    const car = this.sc.car;
    const g = car.g;
    let best = null;
    let bv = 0.12;
    for (let k = 0; k < g.cells.length; k += 2) {
      const i = g.cells[k];
      const cx = g.ox + ((i % g.cols) + 0.5) * g.cs;
      const cy = g.oy + (Math.floor(i / g.cols) + 0.5) * g.cs;
      if (Math.hypot(cx - x, cy - y) > r) continue;
      const v = car.mud.amt[i] + car.film.amt[i] * 0.6;
      if (v > bv) {
        bv = v;
        best = [cx, cy];
      }
    }
    return best;
  }

  makeRobots() {
    const T = this.T;
    const n = this.level('legion') ? 3 : this.level('robot') ? 1 : 0;
    const power = T.perks.robot.base + T.perks.robot.per * (this.level('robot') - 1);
    this.robots = Array.from({ length: n }, (_, k) => {
      const w = new Worker({ id: `robot${k}`, species: 'robot', name: '机器人', unlock: k * 2.3, tools: ['water'] });
      w.power = power;
      return w;
    });
  }

  // ---------------------------------------------------------------- the boss

  updateBoss(dt) {
    const sc = this.sc;
    const T = this.T;
    this.bossT += dt;
    this.splatT += dt;
    // it keeps shaking fresh mud loose from its wheel arches
    if (this.splatT >= T.boss.splatEvery) {
      this.splatT = 0;
      this.splat();
    }
    if (this.bossT >= T.boss.limit) {
      // too slow: the truck drives off unwashed, and that is a bad review
      sc.pointerUp();
      sc.state = 'leaving';
      sc.stateT = 0;
      sc.lost++;
      sc.ui.banner('大泥车开走了', '没洗完 · 差评 +1', '');
      sound.grumble();
      this.bossT = 0;
      this.onLost();
    }
  }

  splat() {
    const sc = this.sc;
    const car = sc.car;
    const g = car.g;
    const [y0, y1] = sc.visibleRange();
    const cand = [];
    for (let k = 0; k < g.cells.length; k += 3) {
      const i = g.cells[k];
      const y = g.oy + (Math.floor(i / g.cols) + 0.5) * g.cs;
      const part = car.parts[g.part[i]];
      if (y > y0 && y < y1 && part && !part.done && car.mud.amt0[i] > 0.25 && car.mud.amt[i] < car.mud.amt0[i] * 0.3) cand.push(i);
    }
    if (!cand.length) return;
    const c = sc.rng.pick(cand);
    const cx = g.ox + ((c % g.cols) + 0.5) * g.cs;
    const cy = g.oy + (Math.floor(c / g.cols) + 0.5) * g.cs;
    for (const i of g.cells) {
      const x = g.ox + ((i % g.cols) + 0.5) * g.cs;
      const y = g.oy + (Math.floor(i / g.cols) + 0.5) * g.cs;
      if (Math.hypot(x - cx, y - cy) < 28 && car.mud.amt0[i] > 0) car.mud.set(i, Math.max(car.mud.amt[i], car.mud.amt0[i] * 0.8));
    }
    car.mud.markAll();
    const [sx, sy] = sc.toScreen(cx, cy);
    for (let i = 0; i < 8; i++) sc.game.particles.spawn({ kind: 'mud', x: sx + sc.rng.range(-20, 20), y: sy - 60, vx: sc.rng.range(-40, 40), vy: sc.rng.range(150, 260), g: 600, size: sc.rng.range(3, 6), color: '#6B4A2F', life: 0.35, rot: sc.rng.range(0, TAU) });
    sound.splat();
  }

  // ---------------------------------------------------------------- around each car

  /** A car is ready to wash: the wash arch takes the first layer off. */
  onCarReady() {
    const sc = this.sc;
    const T = this.T;
    if (sc.cur?.boss) {
      this.bossT = 0;
      this.splatT = 0;
      sc.ui.toast('排队的客人都跑来围观了，这会儿不会走', '', 2200);
    }
    const arch = this.level('arch');
    if (!arch || !sc.car) return;
    const keep = 1 - Math.min(T.perks.arch.cap, T.perks.arch.per * arch);
    const car = sc.car;
    for (const i of car.g.cells) {
      car.mud.set(i, car.mud.amt[i] * keep);
      car.film.set(i, car.film.amt[i] * keep);
    }
    car.mud.markAll();
    car.film.markAll();
    car.addWholeSweep(0.8);
    sc.ui.toast(`🚿 进场冲洗 −${Math.round((1 - keep) * 100)}%`, '', 1200);
  }

  /** Coins popping out of the dirt: maybe a critical hit. */
  onCoins(value, x, y) {
    const sc = this.sc;
    const T = this.T;
    const crit = this.level('crit');
    if (!crit || !sc.rng.chance(T.perks.crit.per * crit)) return;
    sc.gain(value);
    sc.burstCoins(x, y, value, 4, { vz: 260 });
    sc.game.floaters.add('暴击 ×2', x, y - 70, { size: 20, color: '#FFD35C', vy: -60, life: 0.9 });
    sound.coinChain();
  }

  /** The car has gone: pay the rain of coins, then the next pick (gold after the boss). */
  afterCar(c) {
    const sc = this.sc;
    const T = this.T;
    if (this.level('rain')) {
      const v = Math.round(c.price * T.perks.rain.share);
      sc.gain(v);
      for (let i = 0; i < 4; i++) sc.burstCoins(sc.rng.range(60, sc.game.W - 60), 170, v / 4, 4, { vz: 80, spread: 120 });
      sc.game.floaters.add(`金币雨 +¥${v}`, sc.game.W / 2, 220, { size: 22, color: '#FFD35C', vy: -40, life: 1.2 });
    }
    if (this.ended) return;
    if (c.boss) this.ask('打败 BOSS！', '金色强化，只有这时候有', 'gold');
    else if (T.pickAt.includes(sc.served)) {
      const next = this.carsToPick();
      this.ask('选一个强化', `已经洗了 ${sc.served} 辆${next ? ` · 再洗 ${next} 辆选下一个` : ''}`, 'normal');
    }
    this.hud();
  }

  // ---------------------------------------------------------------- drawing

  draw(ctx) {
    const sc = this.sc;
    const T = this.T;
    const t = sc.time;
    // the extra jets from the fork
    if (this.forkPts && sc.pointer.down && sc.tool === 'water') {
      const r = sc.stats.waterR * sc.sprayRMul * 0.8;
      ctx.save();
      for (const [x, y] of this.forkPts) {
        ctx.fillStyle = 'rgba(200,238,255,0.35)';
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, r * (0.9 + Math.sin(t * 40) * 0.05), 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(200,238,255,0.8)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(sc.pointer.x + 34, sc.pointer.y + 56);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
      ctx.restore();
    }
    // droplets on their hop
    ctx.save();
    for (const d of this.drops) {
      const k = d.t / d.dur;
      const x = lerp(d.x0, d.x1, k);
      const y = lerp(d.y0, d.y1, k) - Math.sin(Math.PI * k) * 24;
      ctx.fillStyle = '#BDE8FF';
      ctx.strokeStyle = 'rgba(35,55,77,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
    // bubble bombs swelling before they pop
    for (const b of this.bombs) {
      const k = b.t / b.dur;
      const [x, y] = sc.toScreen(b.x, b.y);
      const r = b.r * sc.carScale * (0.25 + 0.75 * k);
      ctx.fillStyle = `rgba(255,255,255,${0.25 + 0.3 * k})`;
      ctx.strokeStyle = '#F49AC0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
    // robots at work
    const st = sc.stats;
    for (const w of this.robots) {
      if (w.car !== sc.car) continue;
      const [x, y] = sc.toScreen(w.x, w.y);
      ctx.fillStyle = 'rgba(200,238,255,0.45)';
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, st.waterR * 0.8, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#DCE3EA';
      ctx.strokeStyle = '#23374D';
      ctx.lineWidth = 2.5;
      roundRect(ctx, x - 12, y - 30, 24, 20, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#23374D';
      roundRect(ctx, x - 8, y - 25, 16, 8, 3);
      ctx.fill();
      ctx.fillStyle = '#67C2EE';
      ctx.fillRect(x - 6, y - 23, 3, 4);
      ctx.fillRect(x + 3, y - 23, 3, 4);
      ctx.strokeStyle = '#23374D';
      ctx.beginPath();
      ctx.moveTo(x, y - 30);
      ctx.lineTo(x, y - 36);
      ctx.stroke();
      ctx.fillStyle = '#FF7F66';
      ctx.beginPath();
      ctx.arc(x, y - 37, 2.5, 0, TAU);
      ctx.fill();
    }
    // the boss's clock above the car
    if (sc.cur?.boss && sc.state === 'washing') {
      const left = Math.max(0, Math.ceil(T.boss.limit - this.bossT));
      const top = sc.ui.bayRect().top + 16;
      ctx.font = '900 18px ui-rounded,"PingFang SC",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#23374D';
      const text = `BOSS 还剩 ${left} 秒`;
      ctx.strokeText(text, sc.game.W / 2, top);
      ctx.fillStyle = left <= 15 ? '#FF7F66' : '#FFD35C';
      ctx.fillText(text, sc.game.W / 2, top);
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- the end

  end(cleared) {
    if (this.ended) return;
    this.ended = true;
    const sc = this.sc;
    const T = this.T;
    sc.closing = true;
    sc.pointerUp();
    sound.stopLoops();
    sound.setRushMusic(false);
    const meta = this.meta;
    const score = Math.floor(sc.earned);
    // A closed-early shift is not graded. A cleared one is compared with the three marks;
    // for v7 the third star is deliberately only handed out here, at closing time.
    const stars = cleared ? sc.plan.stars.filter((v) => score >= v).length : 0;
    const record = score > meta.best;
    if (record) meta.best = score;
    meta.runs++;
    const unlock = T.unlockOrder.find((id) => !meta.unlocked.includes(id)) || null;
    if (unlock) meta.unlocked.push(unlock);
    store.save();
    sc.game.onRunEnd({
      cleared,
      score,
      stars,
      goal: sc.plan.goal,
      goal3: sc.plan.stars[2],
      deferThirdStar: !!sc.plan.deferThirdStar,
      record,
      best: meta.best,
      run: meta.runs,
      cars: sc.served,
      lost: sc.lost,
      bestFlow: sc.flow.best,
      perks: Object.keys(this.perks).map((id) => ({ icon: this.PERK[id].icon, name: this.PERK[id].name, lv: this.perks[id], tier: this.PERK[id].tier })),
      unlock: unlock ? this.PERK[unlock] : null,
    });
  }
}
