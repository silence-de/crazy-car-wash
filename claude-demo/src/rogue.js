// v4 洗车肉鸽 (docs/game-design-v0.5-wash-roguelite.md). A run is one shift: cars keep coming, faster and
// dirtier; after every car the player picks one of three boosts that stack, combine and evolve, so the
// washing grows bigger and louder until three customers walk out or the shop closes.
//
// The run sits next to the wash scene: the scene calls the hooks below at fixed points (setting up the
// day, making customers, spraying water, paying coins, finishing a car) and the run does the rest.
import { CARS, LINES, PAINTS, SPECIES, TUNING } from './config.js';
import { store, toolStats } from './save.js';
import { Worker } from './staff.js';
import { sound } from './audio.js';
import { clamp, lerp, roundRect, TAU } from './util.js';

/** Seconds in a shift, when the boss turns up, and how many walk-outs close the shop. */
export const RUN_TIME = 270;
const BOSS_AT = 180;
const BOSS_LIMIT = 60;
/** The boss's caked-on mud: every spray works at this share on it. */
const BOSS_ARMOR = 0.6;
export const MAX_BAD = 3;
/** Cars washed at which a pick comes up: every car at first, then further apart (15–20 a run). */
const PICK_AT = [1, 2, 3, 4, 5, 7, 9, 11, 13, 15, 18, 21, 24, 27, 30, 34, 38, 42, 46, 50];
/** Convoys: `n` cars pull in together `at` seconds into the shift. */
const CONVOYS = [
  { at: 90, n: 2 },
  { at: 150, n: 3 },
  { at: 225, n: 3 },
];

// `desc(l)` describes the boost at level l (the level the player would get by picking it).
export const PERKS = [
  { id: 'wide', icon: '💦', name: '宽口喷嘴', tier: 'white', max: 5, desc: (l) => `水柱半径 +${18 * l}%` },
  { id: 'pump', icon: '⚡', name: '高压水泵', tier: 'white', max: 5, desc: (l) => `冲洗力度 +${25 * l}%` },
  { id: 'splash', icon: '💧', name: '水花溅射', tier: 'white', max: 5, desc: (l) => `冲洗时每秒溅出 ${2 * l} 颗水珠，落到哪冲到哪` },
  { id: 'arch', icon: '🚿', name: '进场冲洗', tier: 'white', max: 5, desc: (l) => `每辆车开进来先冲掉 ${12 * l}% 的泥和污垢膜` },
  { id: 'crit', icon: '💰', name: '金币暴击', tier: 'white', max: 5, desc: (l) => `蹦金币时 ${12 * l}% 概率翻倍` },
  { id: 'coffee', icon: '☕', name: '耐心咖啡', tier: 'white', max: 5, desc: (l) => `排队客人耐心 +${25 * l}%` },
  { id: 'fork', icon: '🔱', name: '分叉水柱', tier: 'blue', max: 5, desc: (l) => `两侧多出两股水柱，力度 ${40 + 12 * (l - 1)}%` },
  { id: 'burst', icon: '💥', name: '泥块爆裂', tier: 'blue', max: 5, desc: (l) => `冲掉的泥攒够了，就在附近炸开一圈（${l} 级：更频繁、更大）` },
  { id: 'bomb', icon: '🫧', name: '泡泡炸弹', tier: 'blue', max: 5, desc: (l) => `每 ${9 - l} 秒在最脏处炸一团泡泡，顺便软化鸟屎` },
  { id: 'robot', icon: '🤖', name: '洒水机器人', tier: 'blue', max: 5, desc: (l) => `一个机器人自己在车上冲洗，力度 ${35 + 10 * (l - 1)}%` },
  { id: 'flow', icon: '🌀', name: '连洗增幅', tier: 'blue', max: 5, desc: (l) => `每 10 连洗水柱 +${3 * l}%（最多 +60%）` },
  { id: 'rush', icon: '🔥', name: '超压引擎', tier: 'blue', max: 5, desc: (l) => `超压充能 +${30 * l}%，持续 +${l} 秒` },
  { id: 'goldgun', icon: '👑', name: '金色喷枪', tier: 'gold', max: 1, desc: () => '水柱半径和力度 ×1.5' },
  { id: 'rain', icon: '🌧', name: '金币雨', tier: 'gold', max: 1, desc: () => '每洗完一辆车，天上掉一阵金币（车价 30%）' },
  { id: 'chain', icon: '🌋', name: '连环泥爆', tier: 'evo', max: 1, needs: ['burst', 'splash'], desc: () => '泥爆会接着在下一处最脏的地方炸，最多连炸 3 次' },
  { id: 'legion', icon: '🤖', name: '机器人军团', tier: 'evo', max: 1, needs: ['robot', 'fork'], desc: () => '机器人变成 3 个' },
];
const PERK = Object.fromEntries(PERKS.map((p) => [p.id, p]));
/** A tip instead of a boost, for when everything on offer is maxed. */
const CASH = { id: 'cash', icon: '🧧', name: '红包', tier: 'white', max: 99, desc: () => '立刻 +¥50' };

const START_PERKS = ['wide', 'pump', 'splash', 'crit', 'coffee', 'fork', 'burst', 'bomb'];
/** One more boost joins the pool after each finished run. */
const UNLOCK_ORDER = ['robot', 'arch', 'flow', 'rush'];
const EVOLVE_AT = 3;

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
  if (!s.rogue) s.rogue = { best: 0, runs: 0, unlocked: [...START_PERKS] };
  return s.rogue;
}

export class Run {
  constructor(scene) {
    this.sc = scene;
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
    return clamp(1 - this.sc.timeLeft / RUN_TIME);
  }

  /** Called from startDay: the shift replaces the business day's clock, goal and customers. */
  setup() {
    const sc = this.sc;
    sc.timed = true;
    sc.tutorial = false;
    sc.timeLeft = RUN_TIME;
    sc.challenge = null;
    sc.mods = {};
    sc.pending = [];
    sc.nextArrival = 0.4;
    // the bar at the top races the best run so far
    const goal = Math.max(200, this.meta.best);
    sc.plan = { timed: true, time: RUN_TIME, goal, stars: [Math.round(goal * 0.6), goal, Math.round(goal * 1.4)], challenge: null };
    sc.ui.setTimer(true, sc.timeLeft, sc.day);
    sc.ui.setGoal(sc.plan, 0);
    this.hud();
  }

  hud() {
    const sc = this.sc;
    sc.ui.setDay(this.meta.runs + 1, 0, MAX_BAD, sc.lost, '局');
    const next = this.carsToPick();
    sc.ui.setPerks(
      Object.keys(this.perks).map((id) => ({ icon: PERK[id].icon, lv: this.perks[id], tier: PERK[id].tier })),
      next ? `再洗 ${next} 辆选强化` : '',
    );
  }

  // ---------------------------------------------------------------- customers

  arrivals(dt) {
    const sc = this.sc;
    // three minutes in, the boss pushes to the front of the queue
    if (!this.bossSpawned && RUN_TIME - sc.timeLeft >= BOSS_AT) {
      this.bossSpawned = true;
      sc.queue.unshift(this.makeCustomer(sc.custN++, 'boss'));
      sc.ui.setQueue(sc.queue, sc.nextPick);
      sc.ui.banner('BOSS 来了！', `泥又厚又会甩 · ${BOSS_LIMIT} 秒内洗完换金色强化`, 'rush');
      sound.honk();
      sc.game.shake(6, 0.3);
    }
    // while the boss is in the bay nobody else pulls in: everyone is watching
    if (sc.cur?.boss) return;
    // now and then a convoy pulls in together
    const elapsed = RUN_TIME - sc.timeLeft;
    this.convoys = this.convoys ?? [...CONVOYS];
    if (this.convoys.length && elapsed >= this.convoys[0].at) {
      const { n } = this.convoys.shift();
      for (let i = 0; i < n && sc.queue.length < TUNING.queueMax + 1; i++) {
        const c = this.makeCustomer(sc.custN++);
        // the cars at the back of the convoy know they are in for a wait
        c.patience0 += 8 * i;
        c.patience = c.patience0;
        sc.queue.push(c);
      }
      // a burst, not extra cars: the regular arrivals wait for it to clear
      sc.nextArrival += n * this.gap() * 0.8;
      sc.ui.setQueue(sc.queue, sc.nextPick);
      sc.ui.banner('车队来了！', `${n} 辆车一起到，抓紧洗`, 'rush');
      sound.honk();
    }
    const idle = sc.state === 'idle' && !sc.queue.length;
    sc.nextArrival -= dt;
    if ((sc.nextArrival <= 0 || idle) && sc.timeLeft > 12) {
      if (sc.queue.length < TUNING.queueMax) sc.addToQueue(this.makeCustomer(sc.custN++));
      sc.nextArrival = this.gap() * sc.rng.range(0.8, 1.2);
    }
  }

  /** Seconds between arrivals: 14 at the start of the shift, 4 at the end. */
  gap() {
    return lerp(14, 4, this.progress());
  }

  /** How fast the queue loses patience: not at all while the boss is in the bay. */
  queueDrain() {
    return this.sc.cur?.boss ? 0 : 1;
  }

  /** Cars still to wash before the next pick, or null when the run has no more picks. */
  carsToPick() {
    const next = PICK_AT.find((n) => n > this.sc.served);
    return next === undefined ? null : next - this.sc.served;
  }

  makeCustomer(k, kind = k % 6 === 5 ? 'elite' : 'normal') {
    const sc = this.sc;
    const rng = sc.rng;
    const p = this.progress();
    const stage = p < 0.2 ? 1 : p < 0.45 ? 2 : p < 0.7 ? 3 : 4;
    const type = kind === 'boss' ? 'firetruck' : rng.pick(CARS_BY_STAGE.slice(0, stage).flat());
    const car = CARS[type];
    const species = rng.pick(Object.keys(SPECIES));
    const sp = SPECIES[species];
    const golden = kind === 'normal' && rng.chance(0.05);
    const plan = {
      mud: kind === 'boss' ? 1.9 : clamp((0.5 + 0.7 * p) * car.mud * rng.range(0.85, 1.15) * (kind === 'elite' ? 1.35 : 1), 0.45, 1.9),
      leaves: rng.int(0, 4),
      stickers: p > 0.15 && rng.chance(0.4) ? rng.int(2, 4) : 0,
      caked: p > 0.3 && rng.chance(0.35) ? rng.int(2, 4) : 0,
      poop: p > 0.35 && rng.chance(0.4) ? rng.int(1, 3) : 0,
      oil: p > 0.55 && rng.chance(0.25) ? rng.int(1, 2) : 0,
      ladybugs: p > 0.4 && rng.chance(0.25) ? rng.int(1, 2) : 0,
      dull: false,
      treasures: rng.chance(0.42) ? [{ id: 'coin', value: rng.int(3, 9) }] : [],
    };
    if (kind === 'elite') {
      plan.stickers += 2;
      plan.caked += 2;
    }
    if (kind === 'boss') Object.assign(plan, { leaves: 5, stickers: 4, caked: 6, poop: 2, oil: 1 });
    const price = Math.round(car.price * (1 + 0.8 * p) * (golden ? 3 : 1) * (kind === 'elite' ? 1.5 : kind === 'boss' ? 3 : 1));
    // customers get less patient as the shift wears on
    const patience0 = kind === 'boss' ? 999 : lerp(40, 26, p) * (1 + 0.25 * this.level('coffee')) * rng.range(0.9, 1.1);
    const label = { boss: '👹 BOSS', elite: '💪 精英' }[kind];
    const line = kind === 'boss' ? `刚从工地回来，全是泥！${BOSS_LIMIT} 秒内能洗完吗？` : kind === 'elite' ? '这车脏得我都不好意思开过来……' : golden ? rng.pick(LINES.golden) : rng.pick(LINES.arrive);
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
    // the others saw that and settle in for a bit, so walk-outs never come all at once
    for (const c of this.sc.queue) c.patience = Math.min(c.patience0, c.patience + 6);
    this.hud();
    if (this.sc.lost >= MAX_BAD) this.end(false);
  }

  // ---------------------------------------------------------------- boosts

  /** Three cards to pick from: an evolution first when one is ready, gold ones after the boss. */
  offer(kind) {
    const rng = this.sc.rng;
    const can = (p) => this.level(p.id) < p.max;
    const ready = PERKS.filter((p) => p.tier === 'evo' && can(p) && p.needs.every((n) => this.level(n) >= EVOLVE_AT));
    const normal = PERKS.filter((p) => (p.tier === 'white' || p.tier === 'blue') && this.meta.unlocked.includes(p.id) && can(p));
    const pool = kind === 'gold' ? PERKS.filter((p) => p.tier === 'gold' && can(p)) : normal;
    const cards = ready.slice(0, 1);
    const draw = (from) => {
      const rest = from.filter((p) => !cards.includes(p));
      while (cards.length < 3 && rest.length) {
        const p = rng.weighted(rest, (q) => (q.tier === 'blue' ? 0.65 : 1));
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
    const evo = PERKS.find((e) => e.tier === 'evo' && e.needs?.includes(p.id) && !this.level(e.id));
    if (!evo || !this.meta.unlocked.includes(evo.needs.find((n) => n !== p.id))) return '';
    const missing = evo.needs.filter((n) => this.level(n) + (n === p.id ? 1 : 0) < EVOLVE_AT).map((n) => `${PERK[n].name} Lv.${EVOLVE_AT}`);
    return missing.length ? `进化「${evo.name}」还差：${missing.join('、')}` : `选了就能进化成「${evo.name}」！`;
  }

  /** The opening boost, before the first car. */
  offerStart() {
    this.ask('开局强化', '先选一个，这局就靠它起步', 'normal');
  }

  ask(title, sub, kind) {
    const cards = this.offer(kind);
    this.sc.game.onPerkOffer({ title, sub, cards }, (id) => this.pick(id));
  }

  pick(id) {
    const sc = this.sc;
    if (id === 'cash') {
      sc.gain(50);
      sound.cash();
      return;
    }
    const p = PERK[id];
    if (!p || this.level(id) >= p.max) return;
    this.perks[id] = this.level(id) + 1;
    this.picks.push(id);
    if (id === 'coffee') {
      for (const c of sc.queue) {
        c.patience *= 1.25;
        c.patience0 *= 1.25;
      }
    }
    if (id === 'rush') {
      sc.stats.rushFill = this.base.rushFill * (1 + 0.3 * this.level('rush'));
      sc.stats.rushTime = this.base.rushTime + this.level('rush');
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
    const flow = 1 + Math.min(0.6, 0.03 * this.level('flow') * Math.floor(this.sc.flow.n / 10));
    const gold = this.level('goldgun') ? 1.5 : 1;
    return { r: (1 + 0.18 * this.level('wide')) * flow * gold, rate: (1 + 0.25 * this.level('pump')) * gold };
  }

  update(dt) {
    const sc = this.sc;
    const m = this.sprayMods();
    sc.sprayRMul = m.r;
    sc.sprayMul = m.rate * (sc.cur?.boss ? BOSS_ARMOR : 1);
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
      if (this.bombT >= Math.max(4, 9 - bomb)) {
        this.bombT = 0;
        const spot = sc.car.dirtiestSpot(...sc.visibleRange());
        if (spot) this.bombs.push({ x: spot[0], y: spot[1], t: 0, dur: 0.45, r: (48 + 6 * bomb) / sc.carScale });
      }
    }
    for (const w of this.robots) w.update(sc, dt, sc.time);
    if (sc.cur?.boss) this.updateBoss(dt);
  }

  /** v4 picks the tool for whatever is under the finger: a run is about the build, not the tool bar. */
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
      const k = 0.4 + 0.12 * (fork - 1);
      this.forkPts = [-1, 1].map((side) => {
        const px = x1 - dy * side * r * 1.7;
        const py = y1 + dx * side * r * 1.7;
        car.water(px, py, r * 0.8, dt, rate * k);
        return sc.toScreen(px, py);
      });
    }
    const splash = this.level('splash');
    if (splash) {
      this.dropAcc += dt * 2 * splash;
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
      const need = 60 - 8 * burst;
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
    if (!sc.car || sc.state !== 'washing') return;
    const [cx, cy] = sc.toCar(d.x1, d.y1);
    sc.car.water(cx, cy, 13 / sc.carScale, 0.5, sc.stats.waterRate * sc.sprayMul);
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
    const n = this.level('legion') ? 3 : this.level('robot') ? 1 : 0;
    const power = 0.35 + 0.1 * (this.level('robot') - 1);
    this.robots = Array.from({ length: n }, (_, k) => {
      const w = new Worker({ id: `robot${k}`, species: 'robot', name: '机器人', unlock: k * 2.3, tools: ['water'] });
      w.power = power;
      return w;
    });
  }

  // ---------------------------------------------------------------- the boss

  updateBoss(dt) {
    const sc = this.sc;
    this.bossT += dt;
    this.splatT += dt;
    // it keeps shaking fresh mud loose from its wheel arches
    if (this.splatT >= 4) {
      this.splatT = 0;
      this.splat();
    }
    if (this.bossT >= BOSS_LIMIT) {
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
    if (sc.cur?.boss) {
      this.bossT = 0;
      this.splatT = 0;
      sc.ui.toast('排队的客人都跑来围观了，这会儿不会走', '', 2200);
    }
    const arch = this.level('arch');
    if (!arch || !sc.car) return;
    const keep = 1 - Math.min(0.6, 0.12 * arch);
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
    const crit = this.level('crit');
    if (!crit || !sc.rng.chance(0.12 * crit)) return;
    sc.gain(value);
    sc.burstCoins(x, y, value, 4, { vz: 260 });
    sc.game.floaters.add('暴击 ×2', x, y - 70, { size: 20, color: '#FFD35C', vy: -60, life: 0.9 });
    sound.coinChain();
  }

  /** The car has gone: pay the rain of coins, then the next pick (gold after the boss). */
  afterCar(c) {
    const sc = this.sc;
    if (this.level('rain')) {
      const v = Math.round(c.price * 0.3);
      sc.gain(v);
      for (let i = 0; i < 4; i++) sc.burstCoins(sc.rng.range(60, sc.game.W - 60), 170, v / 4, 4, { vz: 80, spread: 120 });
      sc.game.floaters.add(`金币雨 +¥${v}`, sc.game.W / 2, 220, { size: 22, color: '#FFD35C', vy: -40, life: 1.2 });
    }
    if (this.ended) return;
    if (c.boss) this.ask('打败 BOSS！', '金色强化，只有这时候有', 'gold');
    else if (PICK_AT.includes(sc.served)) {
      const next = this.carsToPick();
      this.ask('选一个强化', `已经洗了 ${sc.served} 辆${next ? ` · 再洗 ${next} 辆选下一个` : ''}`, 'normal');
    }
    this.hud();
  }

  // ---------------------------------------------------------------- drawing

  draw(ctx) {
    const sc = this.sc;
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
      const left = Math.max(0, Math.ceil(BOSS_LIMIT - this.bossT));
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
    sc.closing = true;
    sc.pointerUp();
    sound.stopLoops();
    sound.setRushMusic(false);
    const meta = this.meta;
    const score = Math.floor(sc.earned);
    const record = score > meta.best;
    if (record) meta.best = score;
    meta.runs++;
    const unlock = UNLOCK_ORDER.find((id) => !meta.unlocked.includes(id)) || null;
    if (unlock) meta.unlocked.push(unlock);
    store.save();
    sc.game.onRunEnd({
      cleared,
      score,
      record,
      best: meta.best,
      run: meta.runs,
      cars: sc.served,
      lost: sc.lost,
      bestFlow: sc.flow.best,
      perks: Object.keys(this.perks).map((id) => ({ icon: PERK[id].icon, name: PERK[id].name, lv: this.perks[id], tier: PERK[id].tier })),
      unlock: unlock ? PERK[unlock] : null,
    });
  }
}
