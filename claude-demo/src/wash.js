// One business day: arrivals and queue, one or more wash bays, tools, props, scoring and juice.
import { CARS, CAR_ORDER, SPECIES, SPECIES_ORDER, LINES, TREASURES, EVENTS, TUNING, PAINTS, TOOLS, LEVEL_UNLOCKS, DIRT_INFO, customersForDay, dayPlan, arrivalGap } from './config.js';
import { store, toolStats, econ, addCoins, addXP, track, dirtUnlocked, featureUnlocked, carUnlocked, toolUnlocked, bayCount, helperRate, useProp, playVersion, isRogueVersion, isTunedVersion } from './save.js';
import { buildCar } from './carArt.js';
import { WashCar, FILM_W } from './dirt.js';
import { sound } from './audio.js';
import { Rng, clamp, lerp, easeInCubic, TAU, makeCanvas, roundRect, blobPoints, smoothClosedPath } from './util.js';
import { rainbow } from './particles.js';
import { Nozzle, STICK_R } from './nozzle.js';
import { STAFF, staffUnlocked, Worker, NEED_TEXT } from './staff.js';
import { Run } from './rogue.js';
import { JetFx } from './v7-jet.js';
import { LevelRun } from './v5.js';
import { drawAvatar } from './avatar.js';

const BASE_STATS = { waterR: 28, waterRate: 7.5, polishR: 34, polishRate: 3.4 };
/** v3: seconds a car waits on a stuck employee before its owner gives up and pays half. */
const STUCK_LIMIT = 20;
const COLLECTIBLES = TREASURES.filter((t) => t.kind === 'collect');
const LOST = TREASURES.filter((t) => t.kind === 'lost');
const FLOW_MILESTONES = [
  [20, '好爽！', 2],
  [50, '停不下来！', 5],
  [100, '超神了！', 10],
  [200, '洗车之神！', 20],
  [400, '传说级洗车工！', 40],
];

const NEW_DIRT = {
  sticker: { tool: 'scraper', title: '新污渍：小广告', text: '选【刮刀】，在小广告上来回划，<b>撕下来</b>超解压！' },
  caked: { tool: 'scraper', title: '新污渍：干泥块', text: '用【刮刀】刮碎它，水枪也能慢慢冲掉。' },
  poop: { tool: 'foam', title: '新污渍：鸟屎', text: '水冲不动！先用【泡沫】盖住软化，再用水冲掉。' },
  oil: { tool: 'foam', title: '新污渍：油污', text: '和鸟屎一样：<b>泡沫软化 → 水枪冲走</b>。' },
  ladybug: { tool: null, title: '小瓢虫来串门', text: '靠近它们就会飞走，有的还会飞回来，追上去！' },
  dull: { tool: 'polisher', title: '打蜡订单', text: '先冲干净，再用【抛光】来回擦，让车漆闪闪发亮。' },
};

// With the self-driving nozzle the tools switch by themselves, so the coaching says so.
const NEW_DIRT_NOZZLE = {
  sticker: '点一下小广告，泡泡碰到会自动换【刮刀】撕下来！',
  caked: '泡泡碰到干泥块会自动换【刮刀】刮碎。',
  poop: '泡泡会先喷【泡沫】软化，再用水冲掉。点它就行！',
  oil: '和鸟屎一样：泡泡会自动先软化，再冲走。',
  dull: '泥巴冲干净后，泡泡会自动【抛光】，让车漆闪闪发亮。',
};

// Everything that belongs to one wash bay. The active bay's values live directly on the scene
// (so the per-frame code reads this.car, this.cur…); the others wait in this.bays[i].
const BAY_KEYS = ['car', 'cur', 'state', 'stateT', 'carPos', 'carHome', 'carScale', 'segs', 'segIdx', 'segCheckT', 'shiftFrom', 'washT', 'squash', 'mood', 'idleT', 'lastProgress', 'payout', 'spots', 'spotT', 'spritesPaid', 'helpAt', 'helpT', 'tailT', 'segLeft'];
const emptyBay = () => ({ car: null, cur: null, state: 'idle', stateT: 0, carPos: { x: 0, y: 0 }, carHome: { x: 0, y: 0 }, carScale: 1, segs: null, segIdx: 0, segCheckT: 0, shiftFrom: 0, washT: 0, squash: 0, mood: 'idle', idleT: 0, lastProgress: 0, payout: null, spots: null, spotT: 0, spritesPaid: 0, helpAt: null, helpT: 0, tailT: 0, segLeft: 1 });

export class WashScene {
  constructor(game) {
    this.game = game;
    this.tool = 'water';
    this.pointer = { down: false, x: 0, y: 0, px: 0, py: 0, id: null, hover: false };
    this.nozzle = new Nozzle(this);
    this.wasNozzle = this.nozzleMode;
    // v7 only: layered jet feedback. Every other version leaves this null.
    this.jet = null;
    // the nozzle's spray strength and width relative to the player's tool stats
    this.sprayMul = 1;
    this.sprayRMul = 1;
    this.time = 0;
    this.active = false;
    this.bays = [emptyBay()];
    this.bi = 0;
    this.loadBay(0);
  }

  get ui() {
    return this.game.ui;
  }

  /** v2: tap-and-steer controls with the self-driving nozzle. v1 and v3 scrub by dragging. */
  get nozzleMode() {
    return playVersion() === 'v2';
  }

  /** v3: staff wash every bay on their own; the player runs the shop and steps in as the boss. */
  get shopMode() {
    return playVersion() === 'v3';
  }

  /** v4 and its v7 rebalance: a run of the car-wash roguelite (rogue.js) instead of a business day. */
  get rogueMode() {
    return isRogueVersion();
  }

  /** v7 only: the tuned numbers and the layered water-jet feedback. */
  get tunedMode() {
    return isTunedVersion() || playVersion() === 'v8';
  }

  /** v5: one level, one stroke at a time (v5.js). Not a business day, not a run. */
  get levelMode() {
    return playVersion() === 'v5';
  }

  // ---------------------------------------------------------------- day setup

  startDay(event) {
    const s = store.s;
    this.active = true;
    this.ended = false;
    this.closing = false;
    this.day = s.day;
    this.rng = new Rng((Date.now() ^ (s.day * 7919)) >>> 0);
    this.plan = dayPlan(this.day);
    this.timed = this.plan.timed;
    this.timeLeft = this.plan.time;
    this.challenge = this.plan.challenge;
    this.event = event || EVENTS[0];
    this.mods = mergeMods(this.event.mods, this.challenge?.mods);
    this.tutorial = s.day === 1 && s.stats.cars === 0;
    this.earned = 0;
    this.extendUsed = 0;
    this.lastTick = -1;
    this.speciesPool = this.rng.shuffle([...SPECIES_ORDER]);
    this.introduced = new Set();
    this.freshUsed = new Set();
    this.custN = 0;
    if (this.timed) {
      this.pending = [];
      this.nextArrival = 0.4;
      this.gap = arrivalGap(this.day, bayCount());
    } else {
      this.total = this.tutorial ? 3 : customersForDay(this.day);
      let t = 0.4;
      this.pending = Array.from({ length: this.total }, (_, k) => {
        const p = { k, arriveAt: t };
        t += 18 * this.rng.range(0.8, 1.2);
        return p;
      });
    }
    for (const b of this.bays) if (b.car) b.car.dispose();
    if (this.car) this.car.dispose();
    this.bays = Array.from({ length: bayCount() }, emptyBay);
    this.loadBay(0);
    this.queue = [];
    this.time = 0;
    this.served = 0;
    this.lost = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.rush = 0;
    this.rushT = 0;
    this.rushDur = 6;
    this.nextPick = null;
    this.levelUps = [];
    this.best = null;
    this.flow = { n: 0, acc: 0, t: 0, pop: 0, best: 0 };
    this.res = { base: 0, tips: 0, combo: 0, treasure: 0, bits: 0, perfect: 0, stars: [], found: [], stickers: 0, poops: 0, leaves: 0, waxed: 0, rush: 0, props: 0, bestFlow: 0 };
    this.stats = toolStats();
    this.tool = 'water';
    this.hintT = {};
    this.coachKey = null;
    this.coachHand = false;
    this.needTool = null;
    this.splats = [];
    this.slideT = 0;
    this.ui.setCustomer(null);
    this.ui.setQueue([]);
    this.ui.setCombo(0);
    this.ui.setParts([]);
    this.ui.setProgress(0);
    this.ui.setRush(0, false, 0);
    this.ui.setTimer(this.timed, this.timeLeft, this.day);
    this.ui.setGoal(this.timed ? this.plan : null, 0);
    this.ui.setDay(this.day, 0, this.timed ? 0 : this.total, 0);
    // v3: staff take their bays and the day opens on the whole-shop view
    this.wasShop = this.shopMode;
    this.shopView = this.shopMode;
    this.wantShop = false;
    this.selStaff = null;
    this.setupCrew();
    this.ui.setShopMode(this.shopMode, this.shopView);
    // v4/v7: the shift's own clock, customers and boosts take over (v7 injects its tuning table)
    this.run = this.rogueMode ? new Run(this) : null;
    this.jet = this.tunedMode ? new JetFx(this) : null;
    this.ui.setRogueMode(!!this.run);
    if (this.run) this.run.setup();
    // v5: a level replaces the business day; main.js calls level.setup(id) right after startDay().
    this.level = this.levelMode ? new LevelRun(this) : null;
    this.ui.setV5Mode?.(this.levelMode);
    this.refreshTools();
    this.updateBayTabs(true);
    this.refreshProps();
    this.makeBackground();
    if (this.shopMode && this.tutorial) this.ui.coach('员工会自己洗车。<b>点一个工位</b>，老板亲自上手，洗得更快、小费更多！', { pos: 'mid' });
  }

  // ---------------------------------------------------------------- v3: staff and the whole-shop view

  /** Who works in which bay: kept from the last day where possible; newly unlocked staff fill empty bays. */
  setupCrew() {
    const s = store.s;
    const ids = staffUnlocked().map((d) => d.id);
    const crew = new Array(this.bays.length).fill(null);
    (s.crew || []).forEach((id, i) => {
      if (i < crew.length && ids.includes(id) && !crew.includes(id)) crew[i] = id;
    });
    for (const id of ids) {
      const free = crew.indexOf(null);
      if (!crew.includes(id) && free >= 0) crew[free] = id;
    }
    s.crew = crew;
    this.workers = crew.map((id) => (id ? new Worker(STAFF.find((d) => d.id === id)) : null));
  }

  /** Unlocked staff without a bay, resting on the bench under the lanes. */
  bench() {
    const crew = store.s.crew || [];
    return staffUnlocked().filter((d) => !crew.includes(d.id));
  }

  /** Puts an employee in bay i; whoever worked there swaps to the employee's old place (or the bench). */
  assignStaff(id, i) {
    const crew = store.s.crew;
    const from = crew.indexOf(id);
    const other = crew[i];
    crew[i] = id;
    if (from >= 0) crew[from] = other;
    this.workers = crew.map((sid, k) => {
      const w = this.workers[k];
      return sid ? (w && w.def.id === sid ? w : new Worker(STAFF.find((d) => d.id === sid))) : null;
    });
    store.save();
    sound.pop();
  }

  /** The boss steps into bay i and washes by hand; its employee waits until the boss leaves. */
  enterBay(i) {
    if (!this.shopView || this.closing || i < 0 || i >= this.bays.length) return;
    const b = this.bays[i];
    if (b.state === 'idle' && !this.queue.length) {
      this.ui.toast(`工位${i + 1} 还空着，等客人来`, '', 1200);
      return;
    }
    b.stuckT = 0;
    this.shopView = false;
    this.wantShop = false;
    this.selStaff = null;
    this.loadBay(i);
    this.slideT = 0.26;
    this.slideDir = 1;
    this.helpAt = null;
    this.needTool = null;
    this.ui.setShopMode(true, false);
    this.ui.coach(null);
    this.showBay();
    sound.click();
    if (!store.s.seen.boss) {
      store.s.seen.boss = true;
      this.ui.coach('<b>按住车身来回拖动</b>：老板亲手洗更快，洗完小费 +30%！左上角“全店”随时回去。', { pos: 'mid' });
      setTimeout(() => this.ui.coach(null), 3800);
    }
  }

  /** Back to the whole shop; the employee in the boss's bay carries on where the boss left off. */
  enterShop() {
    if (this.shopView) return;
    this.pointerUp();
    this.saveBay();
    this.shopView = true;
    this.wantShop = false;
    this.coachHand = false;
    this.ui.coach(null);
    this.ui.setShopMode(true, true);
    this.ui.setCustomer(null);
    sound.stopLoops();
    this.updateBayTabs(true);
  }

  /** The way back asked for from the boss's bay: right away unless a car is driving in or out. */
  requestShop() {
    if (this.state === 'washing' || this.state === 'idle') this.enterShop();
    else this.wantShop = true;
  }

  updateShop() {
    // the tutorial day (no clock) closes once every customer has been served
    if (!this.timed && !this.pending.length && !this.queue.length && !this.ended && this.bays.every((b) => b.state === 'idle')) this.endDay(true);
    // the first time a resting employee could unstick a bay, say how to send them there
    this.workers.forEach((w, i) => {
      if (!w || !w.need || this.coachKey) return;
      const key = `swap_${w.need}`;
      if (store.s.seen[key]) return;
      const fit = this.bench().find((d) => d.tools.includes(w.need));
      if (!fit) return;
      store.s.seen[key] = true;
      this.ui.coach(`${w.def.name}${NEED_TEXT[w.need].replace('要', '不会用')}！点下面的<b>${fit.name}</b>，再点<b>工位 ${i + 1}</b>，换${fit.name}来`, { pos: 'mid' });
      setTimeout(() => this.ui.coach(null), 5000);
    });
  }

  /** Lanes of the whole-shop view, top to bottom, in screen pixels. */
  laneRects() {
    const { W, H } = this.game;
    const top = this.ui.shopTop();
    const bench = this.bench().length ? 64 : 0;
    const bottom = H - 16 - bench;
    const n = this.bays.length;
    const gap = 10;
    const h = Math.min(190, (bottom - top - gap * (n - 1)) / n);
    return this.bays.map((_, i) => ({ x: 12, y: top + i * (h + gap), w: W - 24, h }));
  }

  /** What a bay is asking for, if anything: [text, kind] with kind stuck / boss / empty. */
  bayPrompt(i) {
    const b = this.bays[i];
    const w = this.workers[i];
    // a bay without staff takes no cars by itself: the boss can fetch the next customer
    if (b.state === 'idle') return !w && this.queue.length ? ['点我接客', 'boss'] : null;
    if (b.state !== 'washing' || !b.car || !b.cur) return null;
    // the last seconds before a waiting owner gives up are counted down
    const clock = b.stuckT > STUCK_LIMIT / 2 ? ` ${Math.ceil(STUCK_LIMIT - b.stuckT)}s` : '';
    if (w && w.need) return [`${NEED_TEXT[w.need] || '要帮忙'}${clock}`, 'stuck'];
    if (!w) return [`没人洗${clock}`, 'empty'];
    const c = b.cur;
    if (c.request?.id === 'vip') return ['VIP', 'boss'];
    if (c.golden) return ['稀有车', 'boss'];
    if (c.request?.id === 'rush') return ['赶时间', 'boss'];
    if (c.request?.id === 'lost') return ['找失物', 'boss'];
    return null;
  }

  /** Taps in the whole-shop view: an employee to move, or a bay to step into. */
  shopTap(x, y) {
    const hit = (this.staffHits || []).find((h) => Math.hypot(h.x - x, h.y - y) <= h.r + 6);
    if (hit) {
      if (this.selStaff === hit.id) this.selStaff = null;
      else if (this.selStaff && hit.lane >= 0) {
        this.assignStaff(this.selStaff, hit.lane);
        this.selStaff = null;
      } else {
        this.selStaff = hit.id;
        this.ui.toast(`点一个工位，把${STAFF.find((d) => d.id === hit.id).name}调过去`, '', 1600);
        sound.click();
      }
      return;
    }
    const lanes = this.laneRects();
    const i = lanes.findIndex((L) => x >= L.x && x <= L.x + L.w && y >= L.y && y <= L.y + L.h);
    if (i < 0) {
      this.selStaff = null;
      return;
    }
    if (this.selStaff) {
      this.assignStaff(this.selStaff, i);
      this.selStaff = null;
      return;
    }
    this.enterBay(i);
  }

  /** v3 was switched on or off in the middle of a day. */
  switchShopMode() {
    this.wasShop = this.shopMode;
    if (this.shopMode) {
      if (!this.workers || this.workers.length !== this.bays.length) this.setupCrew();
      if (this.state === 'washing' || this.state === 'idle') {
        this.saveBay();
        this.shopView = true;
      }
    } else if (this.shopView) {
      this.loadBay(this.bi);
      this.shopView = false;
      this.showBay();
    }
    this.ui.setShopMode(this.shopMode, this.shopView);
  }

  makeCustomer(k) {
    if (this.run) return this.run.makeCustomer(k);
    const s = store.s;
    const lvl = s.level;
    const rng = this.rng;
    const ev = this.mods;
    let unlocked = CAR_ORDER.filter(carUnlocked);
    if (this.challenge?.cars) {
      const pool = unlocked.filter((id) => this.challenge.cars.includes(id));
      if (pool.length) unlocked = pool;
    }
    const fresh = unlocked.filter((id) => !s.album.cars[id] && !this.freshUsed.has(id));
    const tutorial = this.tutorial;
    let type;
    if (tutorial) type = ['mini', 'sedan', 'taxi'][k];
    else if (fresh.length) type = fresh[0];
    else type = rng.weighted(unlocked, (id) => (CARS[id].unlock === lvl ? 2.2 : lvl - CARS[id].unlock >= 4 ? 0.55 : 1) * (id === 'scooter' ? 0.7 : 1));
    this.freshUsed.add(type);
    const car = CARS[type];
    const species = this.speciesPool[k % this.speciesPool.length];
    const sp = SPECIES[species];
    const golden = !tutorial && featureUnlocked('golden') && rng.chance(0.05 * (ev.golden || 1));
    let request = null;
    // a challenge's own rule works at any level (VIP day brings VIPs even before they unlock normally)
    if (!tutorial && ev.vip && (featureUnlocked('vip') || this.challenge?.mods.vip) && rng.chance(ev.vip)) request = { id: 'vip' };
    else if (!tutorial && featureUnlocked('requests') && rng.chance(0.38)) {
      const opts = [{ id: 'rush', w: 3 }];
      if (dirtUnlocked('dull')) opts.push({ id: 'wax', w: 2 });
      if (featureUnlocked('lost')) opts.push({ id: 'lost', w: 2 });
      if (featureUnlocked('vip')) opts.push({ id: 'vip', w: 1.2 });
      request = { id: rng.weighted(opts, (o) => o.w).id };
    }
    const lvF = clamp((lvl - 1) / 8);
    const plan = {
      mud: clamp((0.62 + 0.38 * lvF) * car.mud * (ev.mud || 1) * rng.range(0.85, 1.15), 0.45, 1.7),
      leaves: Math.round(rng.int(0, 4) * (ev.leaves || 1)),
      stickers: 0,
      caked: 0,
      poop: 0,
      oil: 0,
      ladybugs: 0,
      dull: false,
      treasures: [],
    };
    if (dirtUnlocked('sticker') && rng.chance(type === 'bus' || type === 'van' ? 0.85 : 0.5)) plan.stickers = Math.round(rng.int(2, type === 'bus' ? 6 : 4) * (ev.sticker || 1));
    if (dirtUnlocked('caked') && rng.chance(['tractor', 'pickup', 'suv'].includes(type) ? 0.85 : 0.35)) plan.caked = Math.round((rng.int(2, 4) + (type === 'tractor' ? 3 : 0)) * (ev.caked || 1));
    if (dirtUnlocked('poop') && rng.chance(0.45)) plan.poop = Math.round(rng.int(1, 3) * (ev.poop || 1));
    if (dirtUnlocked('ladybug') && rng.chance(0.28)) plan.ladybugs = rng.int(1, 3);
    if (dirtUnlocked('oil') && rng.chance(type === 'pickup' || type === 'tractor' ? 0.5 : 0.25)) plan.oil = rng.int(1, 2);
    if (dirtUnlocked('dull') && (request?.id === 'wax' || (['convertible', 'vintage', 'limo'].includes(type) && rng.chance(0.55)))) plan.dull = true;
    if (rng.chance(0.42)) plan.treasures.push({ id: 'coin', value: rng.int(3, 9) });
    if (rng.chance(0.12)) {
      const unfound = COLLECTIBLES.filter((t) => !s.album.items[t.id]);
      plan.treasures.push({ id: rng.pick(unfound.length ? unfound : COLLECTIBLES).id });
    }
    let lost = null;
    if (request?.id === 'lost') {
      lost = rng.pick(LOST);
      plan.treasures.push({ id: lost.id });
    }
    if (tutorial) {
      Object.assign(plan, { mud: [0.5, 0.62, 0.72][k], leaves: [0, 3, 4][k], stickers: 0, caked: 0, poop: 0, oil: 0, ladybugs: 0, dull: false });
      plan.treasures = k === 2 ? [{ id: 'coin', value: 8 }] : [];
    }
    const newDirt = Object.keys(NEW_DIRT).find((d) => dirtUnlocked(d) && !s.seen[`d_${d}`] && !this.introduced.has(d));
    if (newDirt && !tutorial) {
      this.introduced.add(newDirt);
      if (newDirt === 'sticker') plan.stickers = Math.max(plan.stickers, 3);
      if (newDirt === 'caked') plan.caked = Math.max(plan.caked, 3);
      if (newDirt === 'poop') plan.poop = Math.max(plan.poop, 2);
      if (newDirt === 'oil') plan.oil = Math.max(plan.oil, 1);
      if (newDirt === 'ladybug') plan.ladybugs = Math.max(plan.ladybugs, 2);
      if (newDirt === 'dull') plan.dull = true;
    }
    const vip = request?.id === 'vip';
    const wax = plan.dull;
    const price = Math.round(car.price * econ().priceMul * (ev.price || 1) * (golden ? 3 : 1) * (vip ? 2 : 1) * (wax ? 1.35 : 1));
    const fade = this.timed ? Math.max(0.7, 1 - 0.02 * (this.day - 2)) : 1;
    const patience0 = TUNING.queuePatience * econ().patienceMul * (ev.patience || 1) * fade * (vip ? 1.25 : 1) * rng.range(0.9, 1.1);
    let line;
    if (tutorial && k === 0) line = LINES.first[0];
    else if (request?.id === 'rush') line = rng.pick(LINES.rush);
    else if (request?.id === 'wax' || wax) line = rng.pick(LINES.wax);
    else if (request?.id === 'lost') line = LINES.lost[LOST.indexOf(lost)] || rng.pick(LINES.lost);
    else if (request?.id === 'vip') line = rng.pick(LINES.vip);
    else if (golden) line = rng.pick(LINES.golden);
    else if (plan.stickers >= 3) line = rng.pick(LINES.sticker);
    else if (plan.poop >= 2) line = rng.pick(LINES.poop);
    else if (plan.oil) line = rng.pick(LINES.oil);
    else if (plan.ladybugs) line = rng.pick(LINES.ladybug);
    else if (plan.leaves >= 4) line = rng.pick(LINES.leaves);
    else line = (s.album.species[species] || 0) >= 2 && rng.chance(0.35) ? '又来啦！老规矩，洗亮一点~' : rng.pick(LINES.arrive);
    const label = { rush: '⏱ 赶时间', wax: '✨ 打蜡', lost: '🔍 找失物', vip: '👑 VIP' };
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
      request: request ? { ...request, label: label[request.id] } : null,
      lost,
      line,
      seed: rng.int(1, 1e9),
      bonus: 0,
    };
  }

  // ---------------------------------------------------------------- layout & background

  // Long vehicles are shown larger and roll through the bay in sections, like a tunnel wash.
  layout(model) {
    const { W } = this.game;
    const rect = this.ui.bayRect();
    const top = rect.top + 16;
    const bottom = rect.bottom - 8;
    const bayH = bottom - top;
    const mid = (top + bottom) / 2;
    // fit everything that can get dirty, not just the body: a spare wheel hidden under the UI can never be cleaned
    const e0 = model.y0 ?? -model.L / 2;
    const e1 = model.y1 ?? model.L / 2;
    const ext = e1 - e0 + 16;
    const sW = Math.min((W - 112) / (model.W + 24), 1.35);
    const sFit = Math.min(sW, bayH / ext);
    if (sFit >= sW * 0.78) return { s: sFit, cx: W / 2, cy: mid - ((e0 + e1) / 2) * sFit, segs: null };
    const s = Math.min(sW, 1.15);
    const n = Math.max(2, Math.ceil(ext / ((bayH / s) * 0.95)));
    const len = (e1 - e0) / n;
    const segs = [];
    for (let i = 0; i < n; i++) {
      const y0 = e0 + i * len;
      const y1 = y0 + len;
      segs.push({ y0: i ? y0 : -2 * model.L, y1: i === n - 1 ? 2 * model.L : y1, cy: mid - ((y0 + y1) / 2) * s });
    }
    return { s, cx: W / 2, cy: segs[0].cy, segs };
  }

  makeBackground() {
    const { W, H, dpr } = this.game;
    const c = makeCanvas(W * dpr, H * dpr);
    const ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#DCE9EC');
    g.addColorStop(0.5, '#E9F1F1');
    g.addColorStop(1, '#E2ECEE');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(35,55,77,0.07)';
    ctx.lineWidth = 2;
    const ts = 46;
    for (let x = (W / 2) % ts; x < W; x += ts) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y < H; y += ts) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    const laneW = Math.min(W - 70, 300);
    ctx.fillStyle = 'rgba(35,55,77,0.045)';
    roundRect(ctx, (W - laneW) / 2, -20, laneW, H + 40, 28);
    ctx.fill();
    ctx.setLineDash([18, 14]);
    ctx.strokeStyle = 'rgba(255,211,92,0.9)';
    ctx.lineWidth = 5;
    for (const x of [(W - laneW) / 2 + 8, (W + laneW) / 2 - 8]) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.fillStyle = '#B8C6CC';
    roundRect(ctx, W / 2 - 60, H * 0.5 - 7, 120, 14, 7);
    ctx.fill();
    ctx.fillStyle = '#8FA0A8';
    for (let x = W / 2 - 52; x < W / 2 + 52; x += 9) ctx.fillRect(x, H * 0.5 - 4, 4, 8);
    for (const side of [0, 1]) {
      const x = side ? W - 14 : 0;
      ctx.fillStyle = '#9ED8F5';
      ctx.fillRect(x, 0, 14, H);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, 0, 14, H);
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 6;
      for (let y = -20; y < H + 20; y += 26) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 14, y + 14);
        ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = 'rgba(35,55,77,0.25)';
      ctx.fillRect(side ? x - 2 : x + 14, 0, 2, H);
    }
    const reel = (x, y, col) => {
      ctx.beginPath();
      ctx.arc(x, y, 15, 0, TAU);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#23374D';
      ctx.stroke();
      ctx.strokeStyle = 'rgba(35,55,77,0.35)';
      ctx.lineWidth = 2;
      for (const r of [5, 10]) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.stroke();
      }
    };
    reel(24, H * 0.32, '#FF7F66');
    reel(W - 24, H * 0.62, '#FFD35C');
    ctx.fillStyle = 'rgba(103,194,238,0.18)';
    for (const [x, y, rx, ry] of [[W * 0.2, H * 0.72, 40, 14], [W * 0.82, H * 0.28, 32, 11], [W * 0.5, H * 0.5 + 18, 70, 16]]) {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
      ctx.fill();
    }
    const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgba(35,55,77,0)');
    v.addColorStop(1, 'rgba(35,55,77,0.16)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
    this.bg = c;
    // mud that flies off the car lands here and gets hosed away between cars
    this.floor = makeCanvas(W, H);
    this.floorCtx = this.floor.getContext('2d');
    this.floorFade = 0;
  }

  resize() {
    this.makeBackground();
    this.saveBay();
    for (const b of this.bays) {
      if (!b.car) continue;
      const L = this.layout(b.car.m);
      b.carScale = L.s;
      b.segs = L.segs;
      b.segIdx = Math.min(b.segIdx || 0, b.segs ? b.segs.length - 1 : 0);
      b.carHome = { x: L.cx, y: b.segs ? b.segs[b.segIdx].cy : L.cy };
      if (b.state === 'washing' || b.state === 'finishing') b.carPos = { ...b.carHome };
    }
    this.loadBay(this.bi);
  }

  // ---------------------------------------------------------------- bays

  saveBay() {
    const b = this.bays[this.bi];
    if (!b) return;
    for (const k of BAY_KEYS) b[k] = this[k];
  }

  loadBay(i) {
    this.bi = i;
    const b = this.bays[i];
    for (const k of BAY_KEYS) this[k] = b[k];
  }

  bayIndexWithCar() {
    let best = -1;
    let bp = -1;
    this.bays.forEach((b, i) => {
      if (i === this.bi || b.state !== 'washing' || !b.car) return;
      const p = b.lastProgress + (b.car.progress() > 0.85 ? 1 : 0);
      if (p > bp) {
        bp = p;
        best = i;
      }
    });
    return best;
  }

  switchBay(i, auto = false) {
    if (i === this.bi || i < 0 || i >= this.bays.length || this.closing) return false;
    if (this.state !== 'idle' && this.state !== 'washing') return false;
    const target = this.bays[i];
    if (target.state !== 'idle' && target.state !== 'washing') return false;
    const dir = i > this.bi ? 1 : -1;
    this.pointerUp();
    this.saveBay();
    this.loadBay(i);
    this.slideT = 0.26;
    this.slideDir = dir;
    this.helpAt = null;
    this.coachHand = false;
    if (this.coachKey) {
      this.coachKey = null;
      this.ui.coach(null);
    }
    this.needTool = null;
    if (!auto) sound.click();
    this.showBay();
    return true;
  }

  showBay() {
    if (this.cur && this.car) {
      this.ui.setCustomer(this.cur);
      this.ui.setParts(this.car.parts.filter((p) => p.list.length).map((p) => ({ name: p.name, done: p.done })));
      this.ui.setProgress(this.car.progress());
    } else {
      this.ui.setCustomer(null);
      this.ui.setParts([]);
      this.ui.setProgress(0);
    }
    this.refreshTools();
    this.updateBayTabs(true);
  }

  updateBayTabs(force = false) {
    this.tabT = (this.tabT || 0) - 1;
    if (!force && this.tabT > 0) return;
    this.tabT = 8;
    if (this.bays.length < 2) {
      this.ui.setBays(null);
      return;
    }
    const help = helperRate() > 0;
    this.ui.setBays(
      this.bays.map((b, i) => {
        const live = i === this.bi ? this : b;
        const car = live.car;
        const prog = car ? (live.state === 'washing' ? car.progress() : 1) : 0;
        const stars = live.cur && live.cur.par ? this.starsFor(live.washT, live.cur.par) : 3;
        return { busy: !!car, cur: live.cur, progress: prog, stars, helping: help && i !== this.bi && live.state === 'washing' && live.car && live.car.remaining().mud > 0.02, ready: live.state === 'washing' && prog > 0.85 };
      }),
      this.bi,
    );
  }

  // Build everything a bay needs for a new customer.
  prepareCar(c) {
    const model = buildCar(c.type, { paint: c.paint, golden: c.golden, species: c.species, speciesColor: c.color });
    const L = this.layout(model);
    const res = Math.min(2.6, L.s * this.game.dpr);
    const car = new WashCar(model, c.plan, c.seed, res);
    // v5 uses a hand-authored stroke par, never the "seconds of continuous spraying" estimate.
    c.par = this.levelMode && this.level ? this.level.par : this.estimatePar(car, c, L.s);
    c.dirtScore = car.work0 * (c.golden ? 1.5 : 1);
    c.before = car.snapshot(110, 190, 'wait');
    c.coinPool = c.price * TUNING.cleanCoins;
    c.coinSprites = clamp(Math.round(c.price * 0.8), 12, 70);
    if (c.request?.id === 'rush') c.request.limit = Math.round(c.par * 0.9);
    const sp = store.s.album.species;
    sp[c.species] = (sp[c.species] || 0) + 1;
    return { ...emptyBay(), car, cur: c, carScale: L.s, carHome: { x: L.cx, y: L.cy }, carPos: { x: L.cx, y: L.cy }, segs: L.segs, state: 'washing' };
  }

  // The active bay honours the customer you tapped in the queue; background bays leave them alone.
  takeFromQueue(preferPick) {
    let idx = preferPick ? this.queue.findIndex((c) => c.id === this.nextPick) : this.queue.findIndex((c) => c.id !== this.nextPick);
    if (idx < 0) idx = 0;
    const c = this.queue.splice(idx, 1)[0];
    if (preferPick) this.nextPick = null;
    return c;
  }

  // Active bay: the car drives in with an animation.
  callNext() {
    const c = this.takeFromQueue(true);
    const prepared = this.prepareCar(c);
    for (const k of BAY_KEYS) this[k] = prepared[k];
    this.carPos = { x: this.carHome.x, y: this.game.H + (this.car.m.L * this.carScale) / 2 + 30 };
    this.state = 'arriving';
    this.stateT = 0;
    this.floorFade = 1;
    this.ui.setCustomer(c);
    this.ui.setQueue(this.queue, this.nextPick);
    this.ui.setParts(this.car.parts.filter((p) => p.list.length).map((p) => ({ name: p.name, done: p.done })));
    this.ui.setProgress(0);
    this.ui.setMood(c, 1, 3, 'idle');
    sound.engine(true);
    this.refreshTools();
    this.updateBayTabs(true);
  }

  // Background bay: the car is simply there next time you look. In v3 every bay fills itself, the
  // customer you tapped in the queue first, and the whole-shop view shows the car arriving.
  seatInBay(i) {
    const c = this.takeFromQueue(this.shopMode);
    Object.assign(this.bays[i], this.prepareCar(c));
    this.ui.setQueue(this.queue, this.nextPick);
    if (!this.shopView) this.ui.toast(`工位${i + 1} 开进来一辆${CARS[c.type].name}`, '', 1600);
    this.updateBayTabs(true);
  }

  // Unattended bays: the clock runs at half speed and the spray head pre-rinses the dirtiest spot.
  updateBackgroundBay(i, dt) {
    const b = this.bays[i];
    if (b.state === 'idle') {
      // v3: only bays with an employee take cars by themselves; an empty one waits for the boss
      if (this.queue.length && !this.closing && (!this.shopMode || this.workers[i])) this.seatInBay(i);
      return;
    }
    if (b.state !== 'washing' || !b.car) return;
    const car = b.car;
    // the clock of an unattended car runs at half speed: staff are rated against twice the boss's par
    b.washT += dt * 0.5;
    const help = helperRate();
    if (this.shopMode) {
      const w = this.workers[i];
      if (w) w.update(b, dt, this.time);
      // left stuck (or left by the boss with nobody to finish it), the owner drives off and pays half
      b.stuckT = !w || w.need ? (b.stuckT || 0) + dt : 0;
      if (b.stuckT > STUCK_LIMIT) {
        this.finishBackground(i, true);
        return;
      }
    } else if (help > 0) {
      b.helpT -= dt;
      if (b.helpT <= 0 || !b.helpAt) {
        b.helpT = 0.7;
        b.helpAt = car.dirtiestSpot();
      }
      if (b.helpAt) {
        const r = 30 / b.carScale;
        const k = this.time * 2.6 + i;
        car.water(b.helpAt[0] + Math.sin(k) * r, b.helpAt[1] + Math.cos(k * 1.3) * r, r, dt, BASE_STATS.waterRate * help);
      }
    }
    car.update(dt, this.time);
    while (car.events.length) {
      const e = car.events.shift();
      if (e.type === 'treasure' && e.o.id === 'coin') this.gain(e.o.value);
      else if (e.type === 'part') this.gain(2);
    }
    const prog = car.progress();
    b.lastProgress = prog;
    const due = Math.floor(prog * b.cur.coinSprites) - b.spritesPaid;
    if (due > 0) {
      b.spritesPaid += due;
      this.gain((due * b.cur.coinPool) / b.cur.coinSprites);
    }
    if (car.isComplete()) this.finishBackground(i);
  }

  // `rough`: v3, the owner gave up waiting on a stuck employee: one star, half the fare, no tip.
  finishBackground(i, rough = false) {
    const b = this.bays[i];
    const c = b.cur;
    const car = b.car;
    car.finishAll();
    car.update(0, this.time);
    c.after = car.snapshot(110, 190, rough ? 'wait' : 'happy');
    const pay = rough ? { stars: 1, tip: 0, comboBonus: 0, total: Math.round(c.price * 0.5), rushOk: false } : this.computePay(c, this.starsFor(b.washT, c.par), b.washT, false);
    this.res.tips += pay.tip;
    if (!rough) this.res.treasure += c.bonus;
    this.recordCar(c, car, pay.stars, b.washT);
    this.gain(pay.total);
    if (this.shopView) {
      // coins burst out of the lane itself
      const L = this.laneRects()[i];
      this.burstCoins(L.x + L.w / 2, L.y + L.h / 2, pay.total, Math.min(14, 4 + Math.floor(pay.total / 10)), { vz: 160 });
      this.game.floaters.add(rough ? `等不及了 · 只付一半 ¥${pay.total}` : `+¥${pay.total}`, L.x + L.w / 2, L.y + L.h / 2 - 10, { size: rough ? 17 : 24, color: rough ? '#FFFFFF' : '#FFD35C', vy: -50, life: 1.6 });
    } else {
      const [tx, ty] = this.ui.bayTabCenter(i);
      this.burstCoins(tx, ty + 30, pay.total, Math.min(14, 4 + Math.floor(pay.total / 10)), { vz: 120 });
      this.ui.toast(rough ? `工位${i + 1}：${c.name} 等不及了，只付一半 ¥${pay.total}` : `工位${i + 1}：${c.name} 的车洗好了 +¥${pay.total}`, rough ? '' : 'good', 2200);
    }
    sound.cash();
    car.dispose();
    this.bays[i] = emptyBay();
    this.updateBayTabs(true);
  }

  // ---------------------------------------------------------------- flow

  pick(id) {
    this.nextPick = Number(id);
    sound.click();
    this.ui.setQueue(this.queue, this.nextPick);
  }

  // Expected seconds for a decent player using base (un-upgraded) tools.
  estimatePar(car, c, s) {
    const cell = 16 * s * s;
    const eff = 0.42;
    const waterCap = BASE_STATS.waterRate * Math.PI * BASE_STATS.waterR ** 2 * 0.5 * eff;
    let par = 4 + ((car.mud.total + car.film.total * FILM_W) * cell) / waterCap;
    const n = car.counts;
    par += (n.sticker || 0) * 1.4 + (n.caked || 0) * 1.8 + (n.poop || 0) * 1.9 + (n.oil || 0) * 2.3 + (n.leaf || 0) * 0.25 + (n.ladybug || 0) * 1.1;
    const tools = new Set(['water']);
    if (n.sticker || n.caked) tools.add('scraper');
    if (n.poop || n.oil) tools.add('foam');
    if (car.dull) {
      tools.add('polisher');
      par += (car.dull.total * cell) / (BASE_STATS.polishRate * Math.PI * BASE_STATS.polishR ** 2 * 0.5 * eff);
    }
    par += (tools.size - 1) * 1.6;
    if (c.request?.id === 'vip') par *= 0.9;
    par *= store.s.stats.cars < 3 ? 1.6 : 0.72;
    return Math.max(8, Math.round(par));
  }

  starsFor(t, par) {
    return t <= par ? 3 : t <= par * 1.6 ? 2 : 1;
  }

  // Every coin earned today goes through here so the day goal stays in sync.
  gain(v) {
    if (v <= 0) return;
    addCoins(v);
    const before = this.earned;
    this.earned += v;
    this.goalT = 0;
    if (!this.timed) return;
    // Celebrate each crossed star. v7 holds the third one back until closing: with the old
    // ¥280 line it fired around the one-minute mark and told the player everything was done.
    const marks = this.plan.stars;
    const cap = this.plan.deferThirdStar ? 2 : 3;
    for (let i = 0; i < cap; i++) {
      if (before < marks[i] && this.earned >= marks[i]) {
        const txt = ['达标！', '★★ 两星！', '★★★ 三星！'][i];
        const sub = i === 1 && this.plan.deferThirdStar
          ? '★★★ 打烊时按总收入结算'
          : i < 2 ? `下一颗星：¥${marks[i + 1]}` : '今天的目标全部完成';
        this.ui.banner(txt, sub, 'gold');
        sound.milestone();
        this.game.flash(0.25);
      }
    }
  }

  update(dt) {
    if (!this.active || this.closing) return;
    this.time += dt;
    if (this.nozzleMode !== this.wasNozzle) {
      // the controls were switched in the settings: start clean with the new ones
      this.wasNozzle = this.nozzleMode;
      this.nozzle.cancel();
      this.nozzle.reset();
      this.pointer.down = false;
      this.sprayMul = 1;
      this.sprayRMul = 1;
      this.setTool('water');
    }
    // the nozzle only sprays while a car is being washed
    if (this.nozzleMode && this.state !== 'washing') this.pointer.down = false;
    if (this.shopMode !== this.wasShop) this.switchShopMode();
    // v3: the boss's car has gone (or the boss asked to leave): back to the whole shop
    if (this.shopMode && this.wantShop && !this.shopView && (this.state === 'washing' || this.state === 'idle')) this.enterShop();
    if (this.slideT > 0) this.slideT = Math.max(0, this.slideT - dt);
    if (!this.levelMode) {
      this.updateClock(dt);
      if (this.closing) return;
      this.updateArrivals(dt);
      this.updateQueue(dt);
    }
    if (this.rushT > 0) {
      this.rushT -= dt;
      if (this.rushT <= 0) {
        this.rushT = 0;
        sound.setRushMusic(false);
      }
      this.ui.setRush(this.rushT / this.rushDur, true, this.rushT);
    }
    this.updateSplats(dt);
    this.updateFlow(dt);
    if (this.run) this.run.update(dt);
    if (this.level) this.level.update(dt);
    this.stateT += dt;
    if (this.shopView) this.updateShop();
    else switch (this.state) {
      case 'idle': {
        // v3: the boss washes one car per visit; with nobody waiting the boss goes back to the shop
        if (this.shopMode && !this.queue.length) this.wantShop = true;
        else if (this.queue.length) this.callNext();
        else {
          const other = this.bayIndexWithCar();
          if (other >= 0) this.switchBay(other, true);
          else if (!this.levelMode && !this.timed && !this.pending.length && !this.ended && this.bays.every((b, i) => i === this.bi || b.state === 'idle')) this.endDay(true);
        }
        break;
      }
      case 'arriving': {
        const k = clamp(this.stateT / 1.05);
        const e = 1 - Math.pow(1 - k, 3);
        const startY = this.game.H + (this.car.m.L * this.carScale) / 2 + 30;
        this.carPos.y = lerp(startY, this.carHome.y, e);
        if (Math.random() < dt * 30) this.puff(this.carPos.x + this.rng.range(-20, 20), this.carPos.y + (this.car.m.L * this.carScale) / 2);
        if (k >= 1) {
          this.state = 'washing';
          this.stateT = 0;
          this.squash = 1;
          sound.honk();
          this.onCarReady();
        }
        break;
      }
      case 'washing':
        this.updateWash(dt);
        break;
      case 'shifting': {
        const k = clamp(this.stateT / 0.9);
        this.carPos.y = lerp(this.shiftFrom, this.carHome.y, k * k * (3 - 2 * k));
        this.car.update(dt, this.time);
        if (Math.random() < dt * 25) this.puff(this.carPos.x + this.rng.range(-30, 30), this.carPos.y + (this.car.m.L * this.carScale) / 2);
        if (k >= 1) {
          this.state = 'washing';
          this.stateT = 0;
          this.squash = 0.6;
        }
        break;
      }
      case 'finishing':
        this.car.update(dt, this.time);
        this.updateFinale(dt);
        break;
      case 'leaving': {
        const k = clamp(this.stateT / 0.85);
        this.carPos.y = lerp(this.carHome.y, -(this.car.m.L * this.carScale) / 2 - 60, easeInCubic(k));
        if (Math.random() < dt * 40) {
          this.game.particles.spawn({ kind: 'spark', x: this.carPos.x + this.rng.range(-40, 40), y: this.carPos.y + this.car.m.L * this.carScale * 0.45, size: this.rng.range(5, 9), color: rainbow(this.rng.int(0, 5)), life: 0.7, rot: this.rng.range(0, TAU) });
        }
        if (k >= 1) {
          // v5 used to cut straight to the result sheet, skipping the fourth feedback beat.
          // Play the same drive-off finale, then show the sheet; keep the clean car alive so the
          // scene behind the modal still renders.
          if (this.levelMode) {
            this.level?.showResult();
            break;
          }
          this.car.dispose();
          const eb = emptyBay();
          for (const kk of BAY_KEYS) this[kk] = eb[kk];
          this.ui.setCustomer(null);
          this.ui.setParts([]);
          this.ui.setProgress(0);
          this.ui.coach(null);
          this.updateBayTabs(true);
          // v3: one car per visit, then the boss is back at the whole shop
          if (this.shopMode) this.wantShop = true;
        }
        break;
      }
      default:
        break;
    }
    if (this.squash > 0) this.squash = Math.max(0, this.squash - dt * 3);
    // the bay you are looking at gets the next customer first; the others fill up afterwards
    // in the whole-shop view every bay is in the staff's hands, including the one the boss last visited
    for (let i = 0; i < this.bays.length; i++) if (i !== this.bi || this.shopView) this.updateBackgroundBay(i, dt);
    this.updateBayTabs();
    this.goalT = (this.goalT || 0) - dt;
    if (this.goalT <= 0) {
      this.goalT = 0.2;
      this.ui.setGoal(this.timed ? this.plan : null, this.earned);
    }
  }

  updateClock(dt) {
    if (!this.timed) return;
    this.timeLeft -= dt;
    const sec = Math.max(0, Math.ceil(this.timeLeft));
    if (sec !== this.lastTick) {
      this.lastTick = sec;
      this.ui.setTimer(true, this.timeLeft, this.day);
      if (sec === 15 && this.earned < this.plan.goal) this.ui.toast(this.run ? `离最高纪录还差 ¥${Math.ceil(this.plan.goal - this.earned)}，冲！` : `还差 ¥${Math.ceil(this.plan.goal - this.earned)} 达标，加油！`, 'warn', 2200);
      if (sec <= 10 && sec > 0) {
        sound.clockTick(sec <= 5);
        if (sec === 10) this.ui.toast('最后 10 秒！', 'warn', 1500);
      }
    }
    if (this.timeLeft <= 0) this.timeUp();
  }

  updateArrivals(dt) {
    if (this.run) {
      this.run.arrivals(dt);
      return;
    }
    if (this.timed) {
      const allIdle = this.state === 'idle' && this.queue.length === 0 && this.bays.every((b, i) => i === this.bi || b.state === 'idle');
      this.nextArrival -= dt;
      if ((this.nextArrival <= 0 || allIdle) && this.timeLeft > 12) {
        if (this.queue.length < TUNING.queueMax) this.addToQueue(this.makeCustomer(this.custN++));
        this.nextArrival = this.gap * this.rng.range(0.75, 1.25);
      }
      return;
    }
    for (let i = 0; i < this.pending.length; i++) {
      const c = this.pending[i];
      const free = this.state === 'idle' && this.queue.length === 0;
      if (c.arriveAt <= this.time || (free && i === 0)) {
        this.pending.splice(i, 1);
        i--;
        this.addToQueue(this.makeCustomer(c.k));
      }
    }
  }

  addToQueue(cust) {
    this.queue.push(cust);
    if (this.state !== 'idle') {
      sound.honk();
      this.ui.toast(`${cust.name} 来排队了${cust.request ? ` · ${cust.request.label}` : ''}`);
    }
    this.ui.setQueue(this.queue, this.nextPick);
  }

  updateQueue(dt) {
    let changed = false;
    const drain = this.run ? this.run.queueDrain() : 1;
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const c = this.queue[i];
      c.patience -= dt * drain;
      if (c.patience <= 0) {
        this.queue.splice(i, 1);
        this.lost++;
        this.combo = 0;
        this.ui.setCombo(0);
        store.s.stats.lost++;
        sound.grumble();
        this.ui.toast(`${c.name}：${this.rng.pick(LINES.angry)}`, 'warn', 2600);
        changed = true;
        if (this.run) this.run.onLost();
      }
    }
    this.queueUiT = (this.queueUiT || 0) - dt;
    if (changed || this.queueUiT <= 0) {
      this.queueUiT = 0.25;
      this.ui.setQueue(this.queue, this.nextPick);
      if (this.run) this.run.hud();
      else this.ui.setDay(this.day, this.served, this.timed ? 0 : this.total, this.lost);
      this.refreshProps();
    }
  }

  onCarReady() {
    if (this.level) return; // v5 announces its own level rule in LevelRun.onCarReady()
    const s = store.s;
    const c = this.cur;
    const counts = this.car.counts;
    if (this.run) this.run.onCarReady();
    if (s.stats.cars === 0 && !s.seen.tutorial) {
      this.coachKey = 'first';
      this.ui.coach(this.nozzleMode ? '<b>点一下车上的泥巴</b>，泡泡会自己冲过去；<b>拖动屏幕</b>可以转向' : '<b>按住车身来回拖动</b>，用水枪冲掉泥巴！', { pos: 'mid' });
      this.coachHand = true;
      return;
    }
    // v4 switches tools by itself, so the new-dirt lessons about tools do not apply
    if (this.run) return;
    for (const k of Object.keys(NEW_DIRT)) {
      const has = k === 'dull' ? !!this.car.dull : counts[k];
      if (has && !s.seen[`d_${k}`]) {
        const info = NEW_DIRT[k];
        const nozzleText = this.nozzleMode && NEW_DIRT_NOZZLE[k];
        this.coachKey = k;
        this.ui.coach(`<b>${info.title}</b><br/>${nozzleText || info.text}`, { pos: 'mid' });
        if (info.tool && !nozzleText) this.needTool = info.tool;
        sound.pop();
        break;
      }
    }
    if (c.request?.id === 'rush') this.ui.toast(`⏱ ${c.request.limit} 秒内洗完，小费翻倍！`, 'gold', 2600);
    if (c.request?.id === 'lost') this.ui.toast('🔍 失物藏在泥巴下面，冲干净就能找到', 'gold', 2600);
    if (c.golden) this.ui.toast('✦ 稀有金色涂装！车费 ×3', 'gold', 2400);
  }

  // ---------------------------------------------------------------- washing

  toCar(x, y) {
    const s = this.carScale;
    return [(x - this.carPos.x) / s, (y - this.carPos.y) / s];
  }

  toScreen(x, y) {
    const s = this.carScale;
    return [this.carPos.x + x * s, this.carPos.y + y * s];
  }

  updateWash(dt) {
    const c = this.cur;
    const car = this.car;
    this.washT += dt;
    const p = this.pointer;
    if (this.nozzleMode) {
      if (this.slideT <= 0) this.nozzle.update(dt);
      else p.down = false;
    }
    if (p.down && this.slideT <= 0) this.applyTool(dt);
    else {
      if (this.jet) this.jet.stop();
      sound.stopLoops();
    }
    car.update(dt, this.time);
    this.handleEvents();
    const prog = car.progress();
    if (prog > this.lastProgress + 0.004) {
      this.lastProgress = prog;
      this.idleT = 0;
    } else this.idleT += dt;
    this.payCleanCoins();
    this.uiT = (this.uiT || 0) - dt;
    if (this.uiT <= 0) {
      this.uiT = 0.1;
      this.ui.setProgress(car.isComplete() ? 1 : Math.min(0.99, prog));
      this.ui.setParts(car.parts.filter((pp) => pp.list.length).map((pp) => ({ name: pp.name, done: pp.done })));
      const stars = this.levelMode && this.level ? this.level.stars() : this.starsFor(this.washT, c.par);
      this.mood = stars === 3 ? 'idle' : stars === 2 ? 'wait' : 'angry';
      if (!this.levelMode) this.ui.setMood(c, 1 - this.washT / (c.par * 1.6), stars, this.mood);
      this.refreshTools();
      this.refreshProps();
    }
    if (this.coachKey === 'first' && prog > 0.12) {
      this.coachKey = null;
      this.coachHand = false;
      store.s.seen.tutorial = true;
      this.ui.coach('漂亮！每洗完一个部位都会<b>叮</b>一声，洗得越快金币越多 ✨', { pos: 'mid' });
      setTimeout(() => {
        if (!this.coachKey) this.ui.coach(null);
      }, 2800);
    }
    if (car.isComplete() && (!this.levelMode || (this.level && this.level.canFinish())) && (!this.run?.canFinish || this.run.canFinish())) this.finishCar();
    else if (this.segs && this.segIdx < this.segs.length - 1) {
      this.segCheckT -= dt;
      if (this.segCheckT <= 0) {
        this.segCheckT = 0.2;
        this.segLeft = this.segmentLeft(this.segs[this.segIdx]);
        if (this.segLeft < 0.05) this.advanceSegment();
      }
    }
    if (this.state === 'washing') this.updateTail(dt, prog);
  }

  // Safety net: the player keeps scrubbing an almost clean car but a sliver nobody can find is left.
  // After a few seconds of scrubbing we finish it for them instead of letting the day run out.
  updateTail(dt, prog) {
    if (this.levelMode) return; // v5 sweeps the last 10% at the end of each stroke
    const midSeg = this.segs && this.segIdx < this.segs.length - 1;
    const near = midSeg ? (this.segLeft ?? 1) < 0.1 : prog > 0.975;
    if (!near || !this.pointer.down) return;
    this.tailT += dt;
    if (this.tailT < 3.5) return;
    this.tailT = 0;
    if (midSeg) this.advanceSegment();
    else this.car.sweepUp();
  }

  // Coins pop out of the dirt as the car gets cleaner (a share of the price, paid as you go).
  payCleanCoins() {
    const c = this.cur;
    const due = Math.floor(this.car.progress() * c.coinSprites) - this.spritesPaid;
    if (due <= 0) return;
    this.spritesPaid += due;
    const per = c.coinPool / c.coinSprites;
    this.gain(due * per);
    const p = this.pointer;
    const [x, y] = p.down ? [p.x, p.y] : [this.carPos.x, this.carPos.y];
    for (let i = 0; i < Math.min(due, 12); i++) {
      this.game.burst.add(x + this.rng.range(-12, 12), y + this.rng.range(-12, 12), per * (due / Math.min(due, 12)), { vz: this.rng.range(150, 260), speed: this.rng.range(60, 170), size: 7, onArrive: (v) => this.game.coinArrive(v) });
    }
    if (this.run) this.run.onCoins(due * per, x, y);
  }

  burstCoins(x, y, value, n, opt = {}) {
    n = Math.max(1, n);
    for (let i = 0; i < n; i++) {
      this.game.burst.add(x + this.rng.range(-20, 20), y + this.rng.range(-20, 20), value / n, { vz: (opt.vz || 220) + this.rng.range(0, 160), speed: this.rng.range(50, opt.spread || 190), size: opt.size || 8, delay: (opt.stagger || 0) * i, onArrive: (v) => this.game.coinArrive(v) });
    }
  }

  // Share of the current section's grime that is still visible (1 while grime objects remain in it).
  segmentLeft(seg) {
    const car = this.car;
    const g = car.g;
    if (car.objects.some((o) => car.blocking(o) && o.y >= seg.y0 && o.y <= seg.y1)) return 1;
    const seen = (L, i) => (L.amt[i] > 0.06 && L.ratio(i) > 0.3 ? L.amt[i] : 0);
    let left = 0;
    let total = 0;
    for (const i of g.cells) {
      const y = g.oy + (Math.floor(i / g.cols) + 0.5) * g.cs;
      if (y < seg.y0 || y > seg.y1) continue;
      total += car.mud.amt0[i] + car.film.amt0[i] * FILM_W + (car.dull ? car.dull.amt0[i] : 0);
      left += seen(car.mud, i) + seen(car.film, i) * FILM_W + (car.dull ? seen(car.dull, i) : 0) + car.foam.amt[i] * 0.5;
    }
    return total < 1 ? 0 : left / total;
  }

  advanceSegment() {
    const car = this.car;
    const g = car.g;
    const seg = this.segs[this.segIdx];
    for (const i of g.cells) {
      const y = g.oy + (Math.floor(i / g.cols) + 0.5) * g.cs;
      if (y < seg.y0 || y > seg.y1 - 20) continue;
      car.mud.set(i, 0);
      car.film.set(i, 0);
      car.foam.set(i, 0);
      if (car.dull) car.dull.set(i, 0);
    }
    car.mud.markAll();
    car.film.markAll();
    car.foam.markAll();
    if (car.dull) car.dull.markAll();
    this.segIdx++;
    this.segLeft = 1;
    this.tailT = 0;
    this.shiftFrom = this.carPos.y;
    this.carHome = { x: this.carHome.x, y: this.segs[this.segIdx].cy };
    this.state = 'shifting';
    this.stateT = 0;
    this.pointerUp();
    sound.engine(true);
    sound.ding(6);
    const names = ['前半段', '中段', '后半段'];
    this.ui.toast(this.segs.length === 2 ? '前半段洗好啦！车子往前挪～' : `${names[Math.min(this.segIdx - 1, 1)]}洗好啦！继续～`, 'good');
  }

  visibleRange() {
    const rect = this.ui.bayRect();
    return [this.toCar(0, rect.top)[1], this.toCar(0, rect.bottom)[1]];
  }

  applyTool(dt) {
    const p = this.pointer;
    const car = this.car;
    const st = this.stats;
    const rush = this.rushT > 0;
    const s = this.carScale;
    const [x1, y1] = this.toCar(p.x, p.y);
    const [x0, y0] = this.toCar(p.px, p.py);
    const vx = (x1 - x0) / Math.max(dt, 1e-3);
    const vy = (y1 - y0) / Math.max(dt, 1e-3);
    const speed = Math.hypot(p.x - p.px, p.y - p.py) / Math.max(dt, 1e-3);
    const fx = this.game.particles;
    let work = 0;
    if (this.run) this.run.autoTool(p.x, p.y, dt);
    if (this.jet && this.tool !== 'water') this.jet.stop();
    switch (this.tool) {
      case 'water': {
        const r = (st.waterR * (rush ? TUNING.rushBoost.radius : 1) * this.sprayRMul) / s;
        const rate = st.waterRate * (rush ? TUNING.rushBoost.rate : 1) * this.sprayMul;
        const d = Math.hypot(x1 - x0, y1 - y0);
        const steps = Math.max(1, Math.min(48, Math.ceil(d / (r * 0.35))));
        let removed = 0;
        let rinsed = 0;
        let hint = null;
        let dirty = false;
        for (let k = 1; k <= steps; k++) {
          const t = k / steps;
          const res = car.water(lerp(x0, x1, t), lerp(y0, y1, t), r, dt / steps, rate, vx, vy);
          removed += res.removed;
          rinsed += res.rinsed;
          hint = res.hint || hint;
          if (res.hit) dirty = true;
        }
        // v4 boosts ride on the main spray: side jets, droplets, blasts
        if (this.run) this.run.onWater(x0, y0, x1, y1, r, rate, removed, dt);
        work = removed + rinsed * 0.25;
        if (removed > 0.05) dirty = true;
        this.sprayFx(p.x, p.y, r * s, removed, rinsed, rush, dt);
        if (this.jet) {
          this.jet.frame({
            x: p.x, y: p.y, r: r * s, removed, rinsed, rush,
            down: true, tool: 'water', dt,
            auto: this.nozzleMode && this.nozzle.mode === 'auto',
          });
        } else sound.loopLevel('water', 0.42, { dirty, rush });
        if (hint) this.hint(hint);
        break;
      }
      case 'foam': {
        const r = (st.foamR * (rush ? TUNING.rushBoost.radius : 1) * this.sprayRMul) / s;
        const rate = st.foamRate * (rush ? TUNING.rushBoost.rate : 1) * this.sprayMul;
        const d = Math.hypot(x1 - x0, y1 - y0);
        const steps = Math.max(1, Math.min(48, Math.ceil(d / (r * 0.4))));
        let added = 0;
        for (let k = 1; k <= steps; k++) {
          const t = k / steps;
          added += car.foamSpray(lerp(x0, x1, t), lerp(y0, y1, t), r, dt / steps, rate).added;
        }
        if (added > 0.2 && Math.random() < dt * 30) sound.bubbles();
        if (Math.random() < dt * 45) fx.spawn({ kind: 'bubble', x: p.x + this.rng.range(-r * s, r * s), y: p.y + this.rng.range(-r * s, r * s) * 0.6, vy: -this.rng.range(20, 60), vx: this.rng.range(-20, 20), size: this.rng.range(3, 9), life: this.rng.range(0.5, 1.1), drag: 1, rot: this.rng.range(0, TAU), vr: 6 });
        sound.loopLevel('foam', 0.3);
        work = added * 0.05;
        break;
      }
      case 'polisher': {
        // v5 previews the wide verb on every tool, so the actual band must match the preview.
        const r = (st.polishR * (this.levelMode ? this.sprayRMul : 1)) / s;
        const rate = st.polishRate * (rush ? TUNING.rushBoost.rate : 1) * this.sprayMul;
        const d = Math.hypot(x1 - x0, y1 - y0);
        const steps = Math.max(1, Math.min(48, Math.ceil(d / (r * 0.4))));
        let removed = 0;
        let blocked = 0;
        let none = false;
        for (let k = 1; k <= steps; k++) {
          const t = k / steps;
          // v5 relaxes both blockers: a one-stroke player cannot clear every last cell of mud
          // or a few stray foam bubbles before polishing, and doing so is not an interesting
          // decision. v1-v4 keep the original strict thresholds.
          const res = car.polish(lerp(x0, x1, t), lerp(y0, y1, t), r, dt / steps, rate, vx, vy,
            this.levelMode ? 0.75 : 0.35, this.levelMode ? 0.85 : 0.35);
          removed += res.removed;
          blocked += res.blocked;
          none = res.none;
        }
        work = removed * 0.6;
        if (removed > 0.02 && Math.random() < dt * 30) fx.spawn({ kind: 'spark', x: p.x + this.rng.range(-r * s, r * s), y: p.y + this.rng.range(-r * s, r * s), size: this.rng.range(4, 10), color: '#FFFFFF', life: 0.5, rot: this.rng.range(0, TAU) });
        if (blocked > 6 && removed < 0.01) {
          if (this.levelMode) {
            // A player following the old rule text polished a muddy car and got ZERO gain for
            // four strokes. Give an actionable, throttled hint instead of two overlapping ones.
            if (this.time - (this.polishHintAt || -9) > 2.5) {
              this.polishHintAt = this.time;
              this.ui.toast('先换水枪冲净泥和泡沫，再回来抛光', 'gold', 1900);
            }
          } else this.hint('polishMud');
        }
        if (none) this.hint('noWax');
        sound.loopLevel('polish', 0.32, { speed: clamp(speed / 900) });
        break;
      }
      case 'scraper': {
        const r = (st.scraperR * (this.levelMode ? this.sprayRMul : 1)) / s;
        const res = car.scrape(x0, y0, x1, y1, r, st.blade * (rush ? 1.6 : 1));
        if (res.peeled > 0) sound.scrape();
        if (res.chipped > 0) {
          sound.chip();
          if (Math.random() < 0.6) fx.spawn({ kind: 'chunk', x: p.x, y: p.y, vx: this.rng.range(-160, 160), vy: this.rng.range(-160, 160), size: this.rng.range(2.5, 4.5), color: '#6E4C2E', life: 0.5, drag: 4, rot: this.rng.range(0, TAU), vr: 10 });
        }
        if (res.hint) this.hint(res.hint);
        work = res.removed + res.peeled * 0.4 + res.chipped * 0.3;
        sound.stopLoops();
        break;
      }
      default:
        break;
    }
    this.addFlow(work);
    this.addRush(work * 0.00026 * (1 + this.flow.n / 60));
    p.px = p.x;
    p.py = p.y;
  }

  // "连洗": uninterrupted cleaning builds a counter with rising ticks and coin milestones.
  addFlow(work) {
    if (this.levelMode) return; // v5 rewards each stroke, not continuous scrub time
    const f = this.flow;
    // the streak rewards pointing the nozzle yourself; the autopilot washes but builds no 连洗
    if (this.nozzleMode && this.nozzle.mode === 'auto') return;
    if (work > 0.12) {
      f.t = 0.55;
      f.acc += work;
      // v7 uses the tuning table's denser, earlier streak milestones; other versions keep the old one.
      const flowT = this.run?.T.flow;
      const n = Math.floor(f.acc / (flowT?.divisor || 25));
      if (n > f.n) {
        f.n = n;
        f.pop = 0.16;
        f.best = Math.max(f.best, n);
        this.res.bestFlow = Math.max(this.res.bestFlow, n);
        if (n >= 3) sound.flowTick(n, !!this.jet);
        for (const [m, text, coins] of flowT?.milestones || FLOW_MILESTONES) {
          if (n === m) {
            const p = this.pointer;
            this.game.floaters.add(text, p.x, p.y - 96, { size: 24, color: '#FFD35C', vy: -50, life: 1.2 });
            this.gain(coins);
            this.burstCoins(p.x, p.y, coins, Math.min(12, coins * 2), { vz: 260 });
            sound.milestone();
            this.game.shake(3, 0.12);
          }
        }
      }
    }
  }

  updateFlow(dt) {
    if (this.levelMode) return;
    const f = this.flow;
    if (f.pop > 0) f.pop = Math.max(0, f.pop - dt);
    if (f.t > 0) {
      f.t -= dt;
      if (f.t <= 0) {
        f.n = 0;
        f.acc = 0;
      }
    }
  }

  sprayFx(x, y, r, removed, rinsed, rush, dt) {
    const fx = this.game.particles;
    const rng = this.rng;
    // v7's JetFx owns the water droplets and mist (graded by hit strength); keep only the mud here.
    const n = this.jet ? 0 : Math.min(7, 1 + Math.floor(dt * 180));
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, TAU);
      const sp = rng.range(110, 300);
      fx.spawn({ kind: 'drop', x: x + Math.cos(a) * r * 0.5, y: y + Math.sin(a) * r * 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, size: rng.range(1.6, 3.6), color: rush ? rainbow(rng.int(0, 5)) : rng.chance(0.5) ? '#BDEBFF' : '#E6F8FF', life: rng.range(0.2, 0.4), drag: 6 });
    }
    if (removed > 0.04) {
      // mud blasts outward, away from the nozzle (which sits down-right of the impact point)
      const m = Math.min(9, 2 + Math.floor(removed * 3));
      for (let i = 0; i < m; i++) {
        const a = Math.atan2(-56, -34) + rng.range(-1.6, 1.6);
        const sp = rng.range(140, 340);
        const big = removed > 1.2 && rng.chance(0.35);
        const life = rng.range(0.25, 0.5);
        const vx = Math.cos(a) * sp;
        const vy = Math.sin(a) * sp;
        fx.spawn({ kind: big ? 'chunk' : 'mud', x: x + Math.cos(a) * r * 0.5, y: y + Math.sin(a) * r * 0.5, vx, vy, size: big ? rng.range(3, 5.5) : rng.range(1.8, 3.8), color: rng.pick(['#6B4A2F', '#8B6440', '#7A5634']), life, drag: 4.5, rot: rng.range(0, TAU), vr: big ? 9 : 0 });
        if (rng.chance(0.5)) this.splats.push({ x: x + vx * 0.2, y: y + vy * 0.2, t: life * 0.8, r: rng.range(2, 5.5), c: rng.pick(['#6B4A2F', '#7A5634', '#5E412A']) });
      }
    }
    if (!this.jet && rinsed > 0.05 && Math.random() < 0.6) fx.spawn({ kind: 'bubble', x: x + rng.range(-r, r), y: y + rng.range(-r, r), vx: rng.range(-70, 70), vy: rng.range(-70, 70), size: rng.range(2, 5), life: 0.4, drag: 3, rot: 0, vr: 8 });
    if (!this.jet && Math.random() < dt * 20) fx.spawn({ kind: 'mist', x, y, size: r * 1.3, grow: 30, color: 'rgba(230,248,255,0.35)', life: 0.35, drag: 0 });
  }

  updateSplats(dt) {
    const ctx = this.floorCtx;
    if (!ctx) return;
    if (this.floorFade > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = `rgba(0,0,0,${Math.min(1, dt * 2.4)})`;
      ctx.fillRect(0, 0, this.floor.width, this.floor.height);
      ctx.restore();
      this.floorFade = Math.max(0, this.floorFade - dt * 1.2);
    }
    for (let i = this.splats.length - 1; i >= 0; i--) {
      const sp = this.splats[i];
      sp.t -= dt;
      if (sp.t > 0) continue;
      this.splats.splice(i, 1);
      ctx.fillStyle = sp.c;
      ctx.globalAlpha = 0.32;
      ctx.fill(smoothClosedPath(blobPoints(this.rng, sp.x, sp.y, sp.r, 7, 0.4)));
      ctx.globalAlpha = 1;
    }
    if (this.splats.length > 200) this.splats.splice(0, this.splats.length - 200);
  }

  addRush(v) {
    if (this.levelMode) return; // frozen V5_STATS: no rush boost, otherwise par is not reproducible
    if (this.rushT > 0) return;
    this.rush = Math.min(1, this.rush + v * this.stats.rushFill);
    if (this.rush >= 1) this.startRush();
    else {
      this.rushUiT = (this.rushUiT || 0) + 1;
      if (this.rushUiT % 4 === 0) this.ui.setRush(this.rush, false, 0);
    }
  }

  startRush(dur) {
    this.rush = 0;
    this.rushDur = dur || this.stats.rushTime;
    this.rushT = this.rushDur;
    this.res.rush++;
    store.s.stats.rush++;
    track('rush');
    sound.rushStart();
    sound.setRushMusic(true);
    this.ui.banner('超压！', '水柱变粗 · 冲洗加倍', 'rush');
    this.game.vibrate([10, 30, 10]);
    this.game.shake(4, 0.2);
    if (!store.s.seen.rush) {
      store.s.seen.rush = true;
      this.ui.toast('冲劲满了会自动进入超压，洗完部位的奖励也会翻倍', 'gold', 3200);
    }
  }

  hint(kind) {
    // the self-driving nozzle (v2) and a v4 run switch to the right tool by themselves
    if (this.nozzleMode && (kind === 'scraper' || (kind === 'foam' && toolUnlocked('foam')))) return;
    if (this.run && (kind === 'scraper' || kind === 'foam')) return;
    if (this.run?.contract && (kind === 'polishMud' || kind === 'noWax')) return;
    const now = this.time;
    if (this.hintT[kind] && now - this.hintT[kind] < 5) return;
    this.hintT[kind] = now;
    const msgs = {
      foam: toolUnlocked('foam') ? '太顽固了！先用【泡沫】盖住软化，再冲 🫧' : '这块太顽固了，等解锁泡沫枪就好办了',
      scraper: '小广告冲不掉，换【刮刀】撕下来',
      polishMud: '先把泥巴冲干净，再抛光',
      noWax: '这辆车不需要打蜡哦',
    };
    this.ui.toast(msgs[kind] || '', '', 2200);
    sound.nope();
    if (kind === 'foam' && toolUnlocked('foam')) this.ui.pulseTool('foam');
    if (kind === 'scraper') this.ui.pulseTool('scraper');
  }

  handleEvents() {
    const car = this.car;
    const fx = this.game.particles;
    const fl = this.game.floaters;
    const rng = this.rng;
    const s = this.carScale;
    while (car.events.length) {
      const e = car.events.shift();
      const [x, y] = this.toScreen(e.x, e.y);
      switch (e.type) {
        case 'part': {
          this.tailT = 0;
          const done = car.parts.filter((p) => p.done && p.list.length).length;
          sound.ding(done - 1);
          sound.glint();
          const coins = this.rushT > 0 ? 2 : 1;
          this.res.bits += coins;
          this.gain(coins);
          this.burstCoins(x, y, coins, 3 + coins, { vz: 240, spread: 150 });
          fl.add(`✓ ${e.name}`, x, y - 10, { size: 19, color: '#FFFFFF' });
          const b = e.bbox;
          for (let i = 0; i < 10; i++) {
            const [sx, sy] = this.toScreen(rng.range(b.x0, b.x1), rng.range(b.y0, b.y1));
            fx.spawn({ kind: 'shine', x: sx, y: sy, size: rng.range(6, 13), color: rng.chance(0.5) ? '#FFFFFF' : '#FFF3B5', life: rng.range(0.5, 0.9), rot: rng.range(0, 1) });
          }
          fx.spawn({ kind: 'ring', x, y, size: 26, grow: 160, color: '#FFFFFF', life: 0.45, drag: 0 });
          this.squash = Math.max(this.squash, 0.4);
          this.game.shake(2.5, 0.1);
          this.addRush(0.025);
          this.game.vibrate(8);
          if (this.coachKey === 'dull' && car.dull && car.dull.left < 1) this.clearCoach('dull');
          break;
        }
        case 'sticker': {
          sound.peel();
          const o = e.o;
          const dir = o.dir ? Math.atan2(o.dir[1], o.dir[0]) + o.rot : rng.range(0, TAU);
          fx.spawn({ kind: 'sticker', x, y, vx: -Math.cos(dir) * 260 + rng.range(-60, 60), vy: -Math.sin(dir) * 260 - 120, g: 500, size: s, life: 0.9, drag: 1.2, rot: o.rot, vr: rng.range(-9, 9), data: o });
          fl.add('撕拉~', x, y - 14, { size: 16, color: '#FFD35C' });
          this.gain(1);
          this.burstCoins(x, y, 1, 2);
          this.res.stickers++;
          store.s.stats.stickers++;
          track('stickers');
          this.addRush(0.03);
          this.game.vibrate(10);
          this.clearCoach('sticker');
          break;
        }
        case 'caked': {
          sound.crunch();
          for (let i = 0; i < 14; i++) {
            const a = rng.range(0, TAU);
            fx.spawn({ kind: 'chunk', x, y, vx: Math.cos(a) * rng.range(90, 280), vy: Math.sin(a) * rng.range(90, 280), size: rng.range(2.5, 6) * Math.max(0.8, s), color: rng.pick(['#6E4C2E', '#8C6A48', '#523822']), life: rng.range(0.4, 0.75), drag: 4, rot: rng.range(0, TAU), vr: rng.range(-12, 12) });
          }
          this.gain(1);
          this.burstCoins(x, y, 1, 2);
          this.game.shake(3, 0.1);
          this.addRush(0.03);
          this.game.vibrate(12);
          this.clearCoach('caked');
          break;
        }
        case 'poop':
        case 'oil': {
          sound.splat();
          for (let i = 0; i < 10; i++) {
            const a = rng.range(0, TAU);
            fx.spawn({ kind: 'drop', x, y, vx: Math.cos(a) * rng.range(60, 220), vy: Math.sin(a) * rng.range(60, 220), size: rng.range(2, 4.5), color: e.type === 'oil' ? rng.pick(['#4FC3C8', '#9B7BE8', '#3C342C']) : '#F1EFE6', life: 0.45, drag: 5 });
          }
          this.gain(1);
          this.burstCoins(x, y, 1, 2);
          if (e.type === 'poop') {
            this.res.poops++;
            store.s.stats.poops++;
            track('poops');
          }
          this.addRush(0.03);
          this.clearCoach(e.type);
          break;
        }
        case 'soften':
          sound.soften();
          fl.add('软化了！', x, y - 8, { size: 13, color: '#BDEBFF' });
          break;
        case 'leaf': {
          sound.whoosh();
          const o = e.o;
          fx.spawn({ kind: 'leaf', x, y, vx: (o.vx || 0) * s * 0.9, vy: (o.vy || 0) * s * 0.9, size: o.r * s, color: o.color, life: 0.8, drag: 2.5, rot: o.rot, vr: rng.range(-10, 10) });
          this.res.leaves++;
          store.s.stats.leaves++;
          track('leaves');
          break;
        }
        case 'bugfly':
          sound.buzz();
          if (this.coachKey === 'ladybug') this.clearCoach('ladybug');
          break;
        case 'bugland':
          if (!this.bugBackShown) {
            this.bugBackShown = true;
            this.ui.toast('瓢虫又飞回来了！追上它 🐞');
          }
          break;
        case 'ladybug':
          fx.spawn({ kind: 'heart', x, y, vy: -60, size: 8, color: '#FF7F66', life: 0.8, drag: 1 });
          break;
        case 'reveal':
          sound.treasure();
          fl.add('！', x, y - 18, { size: 26, color: '#FFD35C' });
          break;
        case 'treasure':
          this.onTreasure(e.o, x, y);
          break;
        default:
          break;
      }
    }
  }

  onTreasure(o, x, y) {
    const s = store.s;
    const c = this.cur;
    this.res.found.push(o.id);
    s.stats.treasures++;
    track('treasures');
    if (o.id === 'coin') {
      this.res.treasure += o.value;
      this.gain(o.value);
      this.burstCoins(x, y, o.value, Math.min(10, o.value + 2), { vz: 300 });
      this.game.floaters.add(`+¥${o.value}`, x, y - 16, { size: 20, color: '#FFD35C' });
      return;
    }
    const first = !s.album.items[o.id];
    s.album.items[o.id] = (s.album.items[o.id] || 0) + 1;
    if (o.tkind === 'lost') {
      const reward = TREASURES.find((t) => t.id === o.id)?.reward || 50;
      c.bonus += reward;
      this.ui.setLine(`啊！我的${o.name}！谢谢你！（小费 +¥${reward}）`);
      this.ui.setMood(c, 1, this.starsFor(this.washT, c.par), 'wow');
      this.ui.toast(`🔍 找到失物【${o.name}】！`, 'gold', 2600);
      sound.happy();
    } else {
      this.ui.toast(`${first ? 'NEW! ' : ''}收集到【${o.name}】${o.emoji}`, 'gold', 2600);
      this.game.floaters.add(o.emoji, x, y - 10, { size: 28, stroke: null });
    }
    this.game.vibrate([10, 20, 10]);
  }

  clearCoach(key) {
    if (this.coachKey !== key) return;
    store.s.seen[`d_${key}`] = true;
    this.coachKey = null;
    this.needTool = null;
    this.ui.coach(null);
  }

  refreshTools() {
    const car = this.car;
    const badges = {};
    let need = this.needTool || null;
    if (car && this.state === 'washing') {
      const r = car.remaining();
      const unsoft = car.objects.filter((o) => !o.dead && (o.kind === 'poop' || o.kind === 'oil') && !o.softened).length;
      badges.scraper = r.sticker + r.caked;
      badges.foam = unsoft;
      badges.polisher = car.dull && r.dull > 0.02 ? 1 : 0;
      if (this.nozzleMode) need = null;
      else if (!need) {
        const waterWork = r.mud > 0.035 || r.foam > 2 || car.objects.some((o) => !o.dead && (o.kind === 'poop' || o.kind === 'oil') && o.softened);
        const toolDone =
          (this.tool === 'water' && !waterWork) ||
          (this.tool === 'scraper' && !badges.scraper) ||
          (this.tool === 'foam' && !unsoft) ||
          (this.tool === 'polisher' && !badges.polisher);
        if (toolDone && this.idleT > 0.6) {
          if (waterWork) need = 'water';
          else if (badges.scraper) need = 'scraper';
          else if (unsoft && toolUnlocked('foam')) need = 'foam';
          else if (badges.polisher) need = 'polisher';
        }
      }
    }
    this.needNow = need;
    this.ui.setTools(this.tool, badges, need, this.levelMode && this.level ? this.level.toolSet() : null);
  }

  selectTool(id) {
    if (this.levelMode && this.level) {
      // Levels gate tools by zone, not by shop level (a fresh v5 save is Lv.1).
      if (!this.level.allowedTool(id)) {
        sound.nope();
        this.ui.toast('这一关还用不了这个工具');
        return;
      }
      if (this.tool !== id) sound.click();
      this.setTool(id);
      return;
    }
    if (!toolUnlocked(id)) {
      sound.nope();
      const t = { scraper: 2, foam: 3, polisher: 5 }[id];
      this.ui.toast(`店铺 Lv.${t} 解锁`);
      return;
    }
    if (this.tool !== id) sound.click();
    // a tool picked by hand wins over the nozzle's own choice for a few seconds
    if (this.nozzleMode) this.nozzle.manualT = 4;
    this.setTool(id);
  }

  setTool(id) {
    this.tool = id;
    if (this.needTool === id) this.needTool = null;
    if (this.jet && id !== 'water') this.jet.stop();
    sound.stopLoops();
    this.refreshTools();
  }

  // ---------------------------------------------------------------- props

  propAvailable() {
    return {
      time: this.timed && !this.closing && this.timeLeft > 0,
      bomb: this.state === 'washing' && !!this.car,
      rush: this.state === 'washing' && this.rushT <= 0,
      calm: this.queue.length > 0,
    };
  }

  refreshProps() {
    const p = store.s.props;
    const show = store.s.level >= 2 || Object.values(p).some((n) => n > 0);
    this.ui.setProps(show ? p : null, this.propAvailable());
  }

  // Applies a prop the player already owns (main.js handles buying one with an ad first).
  applyProp(id) {
    const ok = this.propAvailable()[id];
    if (!ok || !useProp(id)) return false;
    this.res.props++;
    sound.propUse();
    const fl = this.game.floaters;
    if (id === 'time') {
      this.timeLeft += 30;
      this.ui.setTimer(true, this.timeLeft, this.day);
      this.ui.banner('+30 秒', '营业时间延长', 'gold');
    } else if (id === 'bomb') {
      const [cx, cy] = [this.carPos.x, this.carPos.y];
      this.car.bomb(0.55);
      sound.bombBlast();
      this.game.flash(0.45);
      this.game.shake(7, 0.3);
      const w = this.car.m.W * this.carScale;
      const h = this.car.m.L * this.carScale;
      for (let i = 0; i < 70; i++) {
        const a = this.rng.range(0, TAU);
        const sp = this.rng.range(80, 420);
        this.game.particles.spawn({ kind: 'bubble', x: cx + this.rng.range(-w, w) * 0.4, y: cy + this.rng.range(-h, h) * 0.4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, size: this.rng.range(4, 14), life: this.rng.range(0.6, 1.2), drag: 2.2, rot: this.rng.range(0, TAU), vr: 5 });
      }
      this.game.particles.spawn({ kind: 'ring', x: cx, y: cy, size: 30, grow: 520, color: '#BDEBFF', life: 0.6, drag: 0 });
      this.ui.banner('泡泡炸弹！', '一大半的脏污消失了', 'rush');
    } else if (id === 'rush') {
      this.startRush(8);
    } else if (id === 'calm') {
      for (const c of this.queue) c.patience = c.patience0;
      this.ui.setQueue(this.queue, this.nextPick);
      fl.add('大家都不急了 ☕', this.game.W - 90, 220, { size: 16, color: '#FFFFFF' });
    }
    store.save();
    this.refreshProps();
    return true;
  }

  // ---------------------------------------------------------------- payout

  computePay(c, stars, washT, comboEligible) {
    const e = econ();
    const rushOk = c.request?.id === 'rush' && washT <= c.request.limit;
    const tipRate = [0, 0.05, 0.25, 0.5][stars];
    const tip = Math.round(c.price * tipRate * e.tipMul * (this.mods.tip || 1) * (rushOk ? 2 : 1) * (c.request?.id === 'vip' ? 1.5 : 1));
    let comboBonus = 0;
    if (comboEligible) {
      if (stars === 3) this.combo++;
      else this.combo = 0;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      store.s.stats.bestCombo = Math.max(store.s.stats.bestCombo, this.combo);
      track('combo', this.combo);
      comboBonus = this.combo >= 2 ? Math.round((c.price + tip) * 0.05 * Math.min(10, this.combo - 1)) : 0;
    }
    return { stars, tip, comboBonus, total: c.price + tip + comboBonus + c.bonus, rushOk };
  }

  recordCar(c, car, stars, washT) {
    const s = store.s;
    this.res.base += c.price;
    this.res.stars.push(stars);
    if (stars === 3) {
      this.res.perfect++;
      s.stats.perfect++;
      track('perfect');
    }
    if (car.dull) {
      this.res.waxed++;
      s.stats.waxed++;
      track('waxed');
    }
    this.served++;
    s.stats.cars++;
    track('cars');
    s.album.cars[c.type] = (s.album.cars[c.type] || 0) + 1;
    if (c.golden) s.album.golden[c.type] = true;
    const levels = addXP(Math.round(4 + stars * 2 + c.price / 12));
    this.levelUps.push(...levels);
    if (!this.best || c.dirtScore > this.best.dirtScore) this.best = { dirtScore: c.dirtScore, before: c.before, after: c.after, type: c.type, name: c.name, t: Math.round(washT), stars, golden: c.golden, species: c.species, color: c.color };
    return levels;
  }

  finishCar() {
    const c = this.cur;
    const car = this.car;
    this.state = 'finishing';
    this.stateT = 0;
    this.pointerUp();
    car.finishAll();
    car.update(0, this.time);
    c.after = car.snapshot(110, 190, 'happy');
    car.addWholeSweep(1.2);
    car.burstGlints(car.g.cells, 42);
    const stars = this.levelMode && this.level ? this.level.stars() : this.starsFor(this.washT, c.par);
    const pay = this.computePay(c, stars, this.washT, !this.levelMode);
    // Replaying pays only a fraction: stars, not coin grinding, are the reason to come back.
    if (this.levelMode && this.level?.isReplay) {
      pay.total = Math.round(pay.total * 0.3);
      pay.tip = 0;
      pay.comboBonus = 0;
    }
    // v3: customers tip 30% more when the boss washed their car personally
    const bossTip = this.shopMode ? Math.max(1, Math.round(pay.tip * 0.3)) : 0;
    pay.tip += bossTip;
    pay.total += bossTip;
    this.res.tips += pay.tip;
    this.res.combo += pay.comboBonus;
    this.res.treasure += c.bonus;
    const levels = this.recordCar(c, car, stars, this.washT);
    this.payout = { ...pay, levels, shown: 0 };
    this.mood = stars === 3 ? 'wow' : 'happy';
    this.ui.setMood(c, 1, stars, this.mood);
    this.ui.setLine(stars >= 2 ? this.rng.pick(LINES.done) : this.rng.pick(LINES.doneOk));
    this.ui.setProgress(1);
    this.ui.setParts(car.parts.filter((p) => p.list.length).map((p) => ({ name: p.name, done: true })));
    this.ui.setCombo(this.combo);
    if (this.run) this.run.hud();
    else if (this.levelMode && this.level) {
      this.level.onFinish(stars);
      this.ui.setDay(this.level.L.id, 0, 0, 0, '关');
    } else this.ui.setDay(this.day, this.served, this.timed ? 0 : this.total, this.lost);
    this.ui.coach(null);
    this.coachHand = false;
    sound.boom();
    sound.cash();
    sound.happy();
    this.ui.banner(this.run?.contract ? '这位街坊可以出发啦' : stars === 3 ? '完美！' : stars === 2 ? '干净！' : '洗好啦', pay.rushOk ? '⏱ 准时完成 · 小费翻倍' : pay.comboBonus ? `连击 ×${this.combo}` : bossTip ? `老板亲洗 小费 +¥${bossTip}` : '', stars === 3 ? 'gold' : '');
    this.game.vibrate([20, 40, 30]);
    this.game.flash(0.5);
    this.game.shake(7, 0.32);
    const fx = this.game.particles;
    const [cx, cy] = [this.carPos.x, this.carPos.y];
    const w = car.m.W * this.carScale;
    const h = car.m.L * this.carScale;
    for (let i = 0; i < 40; i++) {
      fx.spawn({ kind: 'confetti', x: cx + this.rng.range(-w, w) * 0.7, y: cy - h * 0.5 + this.rng.range(-40, 20), vx: this.rng.range(-90, 90), vy: this.rng.range(-280, -60), g: 420, size: this.rng.range(6, 10), color: rainbow(i), life: this.rng.range(1, 1.6), drag: 1.2, rot: this.rng.range(0, TAU), vr: this.rng.range(-8, 8) });
    }
    for (let i = 0; i < 18; i++) {
      fx.spawn({ kind: 'shine', x: cx + this.rng.range(-w, w) * 0.5, y: cy + this.rng.range(-h, h) * 0.5, size: this.rng.range(9, 16), color: '#FFFFFF', life: this.rng.range(0.6, 1.1), rot: this.rng.range(0, 1) });
    }
    fx.spawn({ kind: 'ring', x: cx, y: cy, size: Math.max(w, h) * 0.6, grow: 300, color: '#FFFFFF', life: 0.6, drag: 0 });
    fx.spawn({ kind: 'ring', x: cx, y: cy, size: Math.max(w, h) * 0.4, grow: 220, color: '#FFD35C', life: 0.7, drag: 0 });
    const [ax, ay] = this.ui.avatarCenter();
    for (let i = 0; i < 6; i++) fx.spawn({ kind: 'heart', x: ax + this.rng.range(-14, 14), y: ay, vx: this.rng.range(-40, 40), vy: -this.rng.range(60, 120), size: this.rng.range(6, 10), color: '#FF7F66', life: 1, drag: 1 });
    this.squash = 1.25;
    store.save();
  }

  updateFinale() {
    const P = this.payout;
    const t = this.stateT;
    if (playVersion() === 'v8') P.shown = P.stars;
    const [cx, cy] = [this.carPos.x, this.carPos.y];
    const h = this.car.m.L * this.carScale;
    while (P.shown < P.stars && t > 0.25 + P.shown * 0.22) {
      sound.star(P.shown);
      this.game.floaters.add('★', cx + (P.shown - (P.stars - 1) / 2) * 36, cy - h * 0.25, { size: 44, color: '#FFD35C', vy: -30, life: 1.2 });
      P.shown++;
    }
    if (!P.paid && t > 0.35) {
      P.paid = true;
      this.gain(P.total);
      // the jackpot: coins burst out all over the car, bounce, then pour into the wallet
      const n = clamp(Math.round(10 + P.total / 5), 12, 42);
      const w = this.car.m.W * this.carScale;
      for (let i = 0; i < n; i++) {
        this.game.burst.add(cx + this.rng.range(-w, w) * 0.45, cy + this.rng.range(-h, h) * 0.4, P.total / n, { vz: this.rng.range(260, 430), speed: this.rng.range(60, 230), size: 9, delay: i * 0.012, rest: 0.25 + this.rng.range(0, 0.35), onArrive: (v) => this.game.coinArrive(v) });
      }
      this.game.floaters.add(`+¥${P.total}`, cx, cy, { size: 42, color: '#FFD35C', vy: -70, life: 1.5 });
      if (P.tip > 0) this.game.floaters.add(`小费 +¥${P.tip}`, cx, cy + 40, { size: 17, color: '#FFFFFF', vy: -45, life: 1.3 });
      this.game.refreshLevel();
      if (P.levels.length) this.announceLevel(P.levels[P.levels.length - 1]);
    }
    if (t > 1.9) {
      this.state = 'leaving';
      this.stateT = 0;
      sound.engine(false);
      // v4: the next pick of three, while the car drives off
      if (this.run) this.run.afterCar(this.cur);
    }
  }

  announceLevel(level) {
    if (playVersion() === 'v8') return;
    const u = LEVEL_UNLOCKS[level] || {};
    const names = [
      ...(u.tools || []).map((t) => TOOLS.find((x) => x.id === t).name),
      ...(u.cars || []).map((c) => CARS[c].name),
      ...(u.dirt || []).map((d) => DIRT_INFO[d].name),
    ];
    sound.levelUp();
    this.ui.banner(`店铺 Lv.${level}！`, names.length ? `解锁 ${names.slice(0, 3).join(' · ')}` : '车费 +4%', 'gold');
    for (const t of u.tools || []) {
      setTimeout(() => this.ui.pulseTool(t), 900);
      this.ui.toast(`新工具【${TOOLS.find((x) => x.id === t).name}】已放进工具栏`, 'good', 2600);
    }
    this.refreshTools();
  }

  // ---------------------------------------------------------------- end of day

  timeUp() {
    this.timeLeft = 0;
    this.ui.setTimer(true, 0, this.day);
    if (this.run) {
      this.run.end(true);
      return;
    }
    if (this.earned >= this.plan.goal) {
      this.endDay(true);
      return;
    }
    this.closing = true;
    this.pointerUp();
    sound.timeUp();
    this.game.onTimeUp({ goal: this.plan.goal, earned: Math.floor(this.earned), missing: Math.ceil(this.plan.goal - this.earned), adUsed: this.extendUsed > 0, timeProps: store.s.props.time || 0 });
  }

  // Back from the near-miss dialog with more time (ad or prop).
  extend(sec, viaAd) {
    this.timeLeft = sec;
    this.lastTick = -1;
    this.closing = false;
    if (viaAd) this.extendUsed++;
    this.ui.banner(`+${sec} 秒`, '继续营业！', 'gold');
    sound.propUse();
  }

  dayStars() {
    if (!this.timed) return this.served ? 3 : 0;
    return this.plan.stars.filter((v) => this.earned >= v).length;
  }

  endDay(passed) {
    this.ended = true;
    this.active = false;
    this.closing = false;
    sound.stopLoops();
    sound.setRushMusic(false);
    this.game.burst.flush();
    const s = store.s;
    const r = this.res;
    let abandoned = 0;
    this.saveBay();
    for (const b of this.bays) {
      if (b.car) {
        abandoned++;
        b.car.dispose();
      }
    }
    this.bays = this.bays.map(() => emptyBay());
    this.loadBay(0);
    const highlights = [];
    if (r.bestFlow >= 20) highlights.push(`最长连洗 ×${r.bestFlow}`);
    if (r.stickers) highlights.push(`撕掉 ${r.stickers} 张小广告`);
    if (r.poops) highlights.push(`清理 ${r.poops} 坨鸟屎`);
    if (r.leaves >= 5) highlights.push(`清走 ${r.leaves} 片落叶`);
    if (r.rush) highlights.push(`超压 ${r.rush} 次`);
    if (r.waxed) highlights.push(`打蜡 ${r.waxed} 辆`);
    for (const id of new Set(r.found)) if (id !== 'coin') highlights.push(`找到 ${TREASURES.find((t) => t.id === id)?.emoji || ''}${TREASURES.find((t) => t.id === id)?.name || id}`);
    const stars = passed ? Math.max(1, this.dayStars()) : 0;
    const dayXP = passed ? 15 + 15 * stars + (this.challenge ? 40 : 0) : 10;
    this.levelUps.push(...addXP(dayXP));
    const summary = {
      day: this.day,
      passed,
      timed: this.timed,
      goal: this.plan.goal,
      goals: this.plan.stars,
      earned: Math.floor(this.earned),
      challenge: this.challenge,
      served: this.served,
      lost: this.lost,
      abandoned,
      perfect: r.perfect,
      bestCombo: this.bestCombo,
      base: r.base,
      tips: r.tips,
      combo: r.combo,
      treasure: r.treasure,
      bits: r.bits,
      total: Math.floor(this.earned),
      dayStars: stars,
      title: !passed ? '差一点点！' : stars === 3 ? '三星营业日！' : this.lost === 0 ? '辛苦啦，一个都没跑！' : '今天也辛苦啦',
      highlights,
      levelUps: this.levelUps,
      dayXP,
      best: this.best,
    };
    if (passed) {
      s.dayStars[this.day] = Math.max(s.dayStars[this.day] || 0, stars);
      s.day++;
      s.stats.days++;
      s.lastFail = null;
    } else {
      s.lastFail = { day: this.day, missing: Math.ceil(this.plan.goal - this.earned) };
    }
    store.save();
    this.game.onDayEnd(summary);
  }

  quit() {
    this.active = false;
    this.ended = true;
    this.closing = false;
    sound.stopLoops();
    sound.setRushMusic(false);
    this.saveBay();
    for (const b of this.bays) if (b.car) b.car.dispose();
    this.bays = this.bays.map(() => emptyBay());
    this.loadBay(0);
    this.ui.coach(null);
    store.save();
  }

  // ---------------------------------------------------------------- input

  // With the nozzle, the finger only points it (see nozzle.js) and the nozzle moves the pointer.

  pointerDown(x, y, id) {
    if (this.levelMode && this.level) {
      this.level.pointerDown(x, y, id);
      return;
    }
    if (this.shopMode && this.shopView) {
      this.shopTap(x, y);
      return;
    }
    if (this.nozzleMode) {
      this.nozzle.down(x, y, id);
      return;
    }
    const p = this.pointer;
    p.down = true;
    p.id = id;
    p.x = p.px = x;
    p.y = p.py = y;
  }

  pointerMove(x, y, id) {
    if (this.levelMode && this.level) {
      this.level.pointerMove(x, y, id);
      return;
    }
    if (this.shopMode && this.shopView) return;
    if (this.nozzleMode) {
      this.nozzle.move(x, y, id);
      return;
    }
    const p = this.pointer;
    if (p.down && id !== undefined && id !== p.id) return;
    p.x = x;
    p.y = y;
    p.hover = true;
  }

  /** A finger lifted (with its id), or the game letting go of the screen itself (without one). */
  pointerUp(id) {
    if (this.levelMode && this.level) {
      this.level.pointerUp(id);
      return;
    }
    if (this.nozzleMode) {
      if (id !== undefined) {
        this.nozzle.up(id);
        return;
      }
      this.nozzle.cancel();
    } else if (id !== undefined && id !== this.pointer.id) return;
    this.pointer.down = false;
    if (this.jet) this.jet.stop();
    sound.stopLoops();
  }

  // ---------------------------------------------------------------- render

  render(ctx) {
    const { W, H } = this.game;
    if (this.shopMode && this.shopView) {
      this.renderShop(ctx);
      return;
    }
    if (this.bg) ctx.drawImage(this.bg, 0, 0, W, H);
    if (this.floor) ctx.drawImage(this.floor, 0, 0, W, H);
    const car = this.car;
    if (car) {
      const s = this.carScale;
      const pos = this.carPos;
      const sq = this.squash;
      const bounce = Math.sin(sq * Math.PI * 3) * sq * 0.035;
      const slide = this.slideT > 0 ? this.slideDir * W * 0.55 * Math.pow(this.slideT / 0.26, 2) : 0;
      ctx.save();
      ctx.translate(pos.x + slide, pos.y);
      if (this.state === 'arriving' || this.state === 'leaving') ctx.rotate(Math.sin(this.time * 18) * 0.004);
      ctx.scale(s * (1 + bounce), s * (1 - bounce));
      const sh = car.shadow;
      ctx.globalAlpha = 0.9;
      ctx.drawImage(sh.canvas, -car.m.cw / 2 - sh.pad + 5 / s, -car.m.ch / 2 - sh.pad + 9 / s, car.m.cw + sh.pad * 2, car.m.ch + sh.pad * 2);
      ctx.globalAlpha = 1;
      car.render(ctx, this.time, this.state === 'finishing' || this.state === 'leaving' ? 'happy' : this.mood);
      if (this.state === 'washing' && this.lastProgress > 0.88) {
        this.spotT = (this.spotT || 0) - 1 / 60;
        if (this.spotT <= 0 || !this.spots) {
          this.spotT = 0.4;
          this.spots = car.remainingSpots(...this.visibleRange(), 3);
        }
        const k = (Math.sin(this.time * 7) + 1) / 2;
        ctx.setLineDash([6 / s, 5 / s]);
        ctx.lineWidth = 2.5 / s;
        ctx.strokeStyle = `rgba(255,255,255,${0.55 + k * 0.45})`;
        for (const [sx, sy] of this.spots) {
          ctx.beginPath();
          ctx.arc(sx, sy, (18 + k * 6) / s, 0, TAU);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      } else this.spots = null;
      if (this.state === 'washing' && this.idleT > 4.5 && !this.pointer.down && this.lastProgress <= 0.88) {
        const spot = car.dirtiestSpot(...this.visibleRange());
        if (spot) {
          const k = (Math.sin(this.time * 6) + 1) / 2;
          ctx.lineWidth = 3 / s;
          ctx.strokeStyle = `rgba(255,127,102,${0.5 + k * 0.5})`;
          ctx.beginPath();
          ctx.arc(spot[0], spot[1], (16 + k * 8) / s, 0, TAU);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    if (this.run) this.run.draw(ctx);
    if (this.level) this.level.draw(ctx);
    if (this.state === 'washing' && this.slideT <= 0) {
      if (this.nozzleMode) this.drawNozzle(ctx);
      else this.drawTool(ctx);
    }
    if (!this.levelMode) this.drawFlow(ctx);
    if (this.nozzleMode) this.drawStick(ctx);
    if (this.coachHand && this.car) {
      if (this.nozzleMode) this.drawTapHand(ctx);
      else this.drawHand(ctx);
    }
  }

  // The self-driving nozzle: ripples where the player tapped, a ring on the spot it is heading for, the
  // spray, and the 泡泡 mascot riding just behind the spray, looking where it goes.
  drawNozzle(ctx) {
    const n = this.nozzle;
    if (!n.placed) return;
    const st = this.stats;
    const t = this.time;
    const rush = this.rushT > 0;
    ctx.save();
    for (const tp of n.taps) {
      const k = tp.t / 0.45;
      ctx.strokeStyle = `rgba(255,255,255,${0.9 * (1 - k)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, 8 + k * 26, 0, TAU);
      ctx.stroke();
    }
    const tgt = n.targetOnScreen();
    if (tgt) {
      const k = (Math.sin(t * 8) + 1) / 2;
      ctx.beginPath();
      ctx.arc(tgt[0], tgt[1], 11 + k * 4, 0, TAU);
      ctx.strokeStyle = '#23374D';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = '#FFD35C';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.restore();

    const { x, y, heading: h } = n;
    const tool = this.tool;
    const spray = tool === 'water' || tool === 'foam';
    const r = spray ? (tool === 'water' ? st.waterR : st.foamR) * (rush ? TUNING.rushBoost.radius : 1) * this.sprayRMul : 24;
    const R = 16;
    const back = r + R - 4;
    const mx = x - Math.cos(h) * back;
    const my = y - Math.sin(h) * back;
    if (!spray) this.drawTool(ctx);
    ctx.save();
    if (spray) {
      const water = tool === 'water';
      ctx.fillStyle = water ? 'rgba(200,238,255,0.22)' : 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      // the jet from the mascot's nozzle to the spray, and the splash crown around it
      const nx = mx + Math.cos(h) * (R + 8);
      const ny = my + Math.sin(h) * (R + 8);
      const px = -Math.sin(h);
      const py = Math.cos(h);
      const g = ctx.createLinearGradient(nx, ny, x, y);
      g.addColorStop(0, water ? 'rgba(200,238,255,0.95)' : 'rgba(255,255,255,0.95)');
      g.addColorStop(1, water ? 'rgba(150,215,245,0.35)' : 'rgba(255,255,255,0.55)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(nx + px * 3, ny + py * 3);
      ctx.lineTo(x + px * r * 0.62, y + py * r * 0.62);
      ctx.lineTo(x - px * r * 0.62, y - py * r * 0.62);
      ctx.lineTo(nx - px * 3, ny - py * 3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 12; i++) {
        const aa = (i / 12) * TAU + t * 3;
        const r1 = r * (1.05 + Math.random() * 0.35);
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(aa) * r * 0.82, y + Math.sin(aa) * r * 0.82);
        ctx.lineTo(x + Math.cos(aa) * r1, y + Math.sin(aa) * r1);
        ctx.stroke();
      }
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, r * (0.9 + Math.sin(t * 40) * 0.04), 0, TAU);
      ctx.stroke();
    }
    // a 连洗 streak makes the mascot glow, in the same colours as the counter
    const f = this.flow.n;
    const glow = f >= 100 ? rainbow(Math.floor(t * 12)) : f >= 50 ? '#FF7F66' : f >= 20 ? '#FFD35C' : null;
    if (glow) {
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(mx, my, R + 6 + Math.sin(t * 10) * 1.5, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(h);
    ctx.fillStyle = tool === 'foam' ? '#F49AC0' : '#9AA7B4';
    ctx.strokeStyle = '#23374D';
    ctx.lineWidth = 2.5;
    roundRect(ctx, R - 5, -4.5, 14, 9, 3);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = 'rgba(25,35,50,0.28)';
    ctx.beginPath();
    ctx.ellipse(mx + 3, my + 6, R * 0.95, R * 0.75, 0, 0, TAU);
    ctx.fill();
    const body = ctx.createRadialGradient(mx - 5, my - 6, 2, mx, my, R);
    body.addColorStop(0, '#FFFFFF');
    body.addColorStop(0.45, '#BFE6FA');
    body.addColorStop(1, '#5DB6E6');
    ctx.fillStyle = body;
    ctx.strokeStyle = '#23374D';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(mx, my, R, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.ellipse(mx - 6, my - 7, 4, 2.6, -0.6, 0, TAU);
    ctx.fill();
    const ex = Math.cos(h) * 3.5;
    const ey = Math.sin(h) * 3.5;
    const sx = -Math.sin(h) * 5;
    const sy = Math.cos(h) * 5;
    ctx.fillStyle = '#23374D';
    for (const k of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(mx + ex + sx * k, my + ey + sy * k, 2.2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // The floating joystick while the player steers: a base where the finger landed and the knob under it.
  drawStick(ctx) {
    const s = this.nozzle.stick();
    if (!s) return;
    ctx.save();
    ctx.lineWidth = 2.5;
    ctx.fillStyle = 'rgba(35,55,77,0.1)';
    ctx.strokeStyle = 'rgba(35,55,77,0.35)';
    ctx.beginPath();
    ctx.arc(s.x, s.y, STICK_R, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.strokeStyle = 'rgba(35,55,77,0.6)';
    ctx.beginPath();
    ctx.arc(s.kx, s.ky, 20, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // ---------------------------------------------------------------- v3: whole-shop view

  // Every bay as a lane with its car parked sideways, the employee at work on it, the customer, what the
  // bay is asking for, and the staff on the bench below.
  renderShop(ctx) {
    const { W, H } = this.game;
    if (this.bg) ctx.drawImage(this.bg, 0, 0, W, H);
    this.staffHits = [];
    this.laneRects().forEach((L, i) => this.drawLane(ctx, L, i));
    this.drawBench(ctx);
  }

  drawLane(ctx, L, i) {
    const b = this.bays[i];
    const w = this.workers[i];
    const t = this.time;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.strokeStyle = this.selStaff ? '#E3A008' : 'rgba(35,55,77,0.35)';
    ctx.lineWidth = this.selStaff ? 3 : 2;
    roundRect(ctx, L.x, L.y, L.w, L.h, 18);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#23374D';
    ctx.font = '900 13px ui-rounded,"PingFang SC",sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(`工位 ${i + 1}`, L.x + 12, L.y + 16);
    // who works here and what they can do, so pairing staff with dirt is readable at a glance
    ctx.fillStyle = 'rgba(35,55,77,0.6)';
    ctx.font = '800 11px ui-rounded,"PingFang SC",sans-serif';
    ctx.fillText(w ? `${w.def.name} · ${w.def.skill}` : '没有员工', L.x + 64, L.y + 16);
    ctx.restore();

    const car = b.state === 'washing' ? b.car : null;
    if (!car) {
      ctx.save();
      ctx.fillStyle = 'rgba(35,55,77,0.35)';
      ctx.font = '800 15px ui-rounded,"PingFang SC",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('空闲 · 等客人', L.x + L.w / 2 + 20, L.y + L.h / 2);
      ctx.restore();
      // an idle employee waits at the side of the lane, still tappable to move elsewhere
      if (w) this.drawStaff(ctx, w.def, L.x + 44, L.y + L.h / 2, 'idle', i);
    } else {
      // the car, parked sideways with its front to the left
      const m = car.m;
      const k = Math.min((L.w - 120) / m.ch, (L.h - 34) / m.cw);
      const cx = L.x + 70 + (L.w - 82) / 2;
      const cy = L.y + L.h / 2 + 4;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-Math.PI / 2);
      ctx.scale(k, k);
      car.render(ctx, t, w?.need ? 'wait' : 'idle');
      ctx.restore();
      // progress along the bottom of the lane
      const prog = car.progress();
      ctx.save();
      ctx.fillStyle = 'rgba(35,55,77,0.12)';
      roundRect(ctx, L.x + 12, L.y + L.h - 11, L.w - 24, 6, 3);
      ctx.fill();
      ctx.fillStyle = '#6ED3A3';
      roundRect(ctx, L.x + 12, L.y + L.h - 11, Math.max(6, (L.w - 24) * prog), 6, 3);
      ctx.fill();
      ctx.restore();
      // the customer waiting at the left
      const c = b.cur;
      ctx.save();
      ctx.translate(L.x + 10, L.y + L.h / 2 - 28);
      drawAvatar(ctx, c.species, c.color, w?.need ? 'wait' : 'idle', 48);
      ctx.restore();
      ctx.save();
      ctx.fillStyle = '#23374D';
      ctx.font = '800 11px ui-rounded,"PingFang SC",sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(c.name.split('·')[1] || c.name, L.x + 34, L.y + L.h / 2 + 30);
      ctx.restore();
      // the employee at work, with the reach of the spray around them
      if (w && w.car === car) {
        const ax = cx + w.y * k;
        const ay = cy - w.x * k;
        const r = (toolStats().waterR / b.carScale) * k;
        ctx.save();
        ctx.fillStyle = w.need ? 'rgba(255,127,102,0.18)' : 'rgba(200,238,255,0.5)';
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ax, ay, Math.max(8, r), 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        this.drawStaff(ctx, w.def, ax, ay - 14, w.need ? 'wait' : 'idle', i);
      }
    }
    // what the bay is asking for, bouncing a little at the top right
    const prompt = this.bayPrompt(i);
    if (prompt) {
      const [text, kind] = prompt;
      const bob = Math.sin(t * 6 + i) * 2.5;
      ctx.save();
      ctx.font = '900 13px ui-rounded,"PingFang SC",sans-serif';
      const tw = ctx.measureText(text).width + 22;
      const px = L.x + L.w - tw - 10;
      const py = L.y + 6 + bob;
      ctx.fillStyle = kind === 'stuck' ? '#FF7F66' : kind === 'boss' ? '#FFD35C' : '#DCE3EA';
      ctx.strokeStyle = '#23374D';
      ctx.lineWidth = 2.5;
      roundRect(ctx, px, py, tw, 24, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = kind === 'stuck' ? '#FFFFFF' : '#23374D';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, px + 11, py + 12.5);
      ctx.restore();
    }
  }

  /** An employee's head; remembered for taps. The selected one gets a ring. */
  drawStaff(ctx, def, x, y, expr, lane) {
    const S = 36;
    if (this.selStaff === def.id) {
      const k = (Math.sin(this.time * 8) + 1) / 2;
      ctx.save();
      ctx.strokeStyle = '#E3A008';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y + 2, S * 0.5 + 3 + k * 2, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(x - S / 2, y - S * 0.56);
    drawAvatar(ctx, def.species, def.color, expr, S);
    ctx.restore();
    this.staffHits.push({ id: def.id, lane, x, y, r: S * 0.45 });
  }

  // Staff without a bay rest under the lanes; tap one, then a bay, to put them to work.
  drawBench(ctx) {
    const bench = this.bench();
    if (!bench.length) return;
    const { W, H } = this.game;
    const y = H - 44;
    ctx.save();
    ctx.fillStyle = '#23374D';
    ctx.font = '900 12px ui-rounded,"PingFang SC",sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('休息中', 16, y);
    ctx.restore();
    bench.forEach((def, k) => {
      const x = 80 + k * 70;
      if (x > W - 30) return;
      this.drawStaff(ctx, def, x, y - 6, 'idle', -1);
      ctx.save();
      ctx.fillStyle = '#23374D';
      ctx.font = '800 10px ui-rounded,"PingFang SC",sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(def.name, x, y + 22);
      ctx.restore();
    });
  }

  // Tutorial hand for the nozzle: it taps the dirtiest spot again and again.
  drawTapHand(ctx) {
    const spot = this.car.dirtiestSpot(...this.visibleRange());
    if (!spot) return;
    const [x, y] = this.toScreen(spot[0], spot[1]);
    const k = (this.time * 1.2) % 1;
    const press = k < 0.25 ? k / 0.25 : k < 0.45 ? 1 - (k - 0.25) / 0.2 : 0;
    ctx.save();
    if (k > 0.25 && k < 0.8) {
      const q = (k - 0.25) / 0.55;
      ctx.strokeStyle = `rgba(255,255,255,${0.9 * (1 - q)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, 8 + q * 26, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.92;
    ctx.translate(x, y + 4 + (1 - press) * 12);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#23374D';
    ctx.lineWidth = 2.5;
    roundRect(ctx, -6, -4, 12, 30, 6);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(4, 26, 15, 13, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawFlow(ctx) {
    const f = this.flow;
    if (!f || f.n < 3 || !this.pointer.down) return;
    const p = this.pointer;
    const pop = 1 + (f.pop / 0.16) * 0.35;
    const col = f.n >= 100 ? rainbow(Math.floor(this.time * 12)) : f.n >= 50 ? '#FF7F66' : f.n >= 20 ? '#FFD35C' : '#FFFFFF';
    ctx.save();
    ctx.translate(p.x - 46, p.y - 66);
    ctx.scale(pop, pop);
    ctx.font = '900 19px ui-rounded,"SF Pro Rounded","PingFang SC",sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#23374D';
    const text = `连洗 ×${f.n}`;
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = col;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  drawTool(ctx) {
    const p = this.pointer;
    if (!p.down && !p.hover) return;
    const st = this.stats;
    const rush = this.rushT > 0;
    const x = p.x;
    const y = p.y;
    const t = this.time;
    ctx.save();
    if (!p.down) {
      const r = this.tool === 'water' ? st.waterR : this.tool === 'foam' ? st.foamR : this.tool === 'polisher' ? st.polishR : st.scraperR;
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(35,55,77,0.4)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (this.tool === 'water' || this.tool === 'foam') {
      const water = this.tool === 'water';
      // sprayRMul is 1 except when v4 boosts widen the spray
      const r = (water ? st.waterR : st.foamR) * (rush ? TUNING.rushBoost.radius : 1) * this.sprayRMul;
      const nx = x + 34;
      const ny = y + 56;
      const a = Math.atan2(y - ny, x - nx);
      const px = Math.cos(a + Math.PI / 2);
      const py = Math.sin(a + Math.PI / 2);
      if (water && this.jet) {
        // v7: muzzle -> layered column -> graded impact -> splash crown, one timed beat.
        this.jet.draw(ctx, { x, y, r, nx, ny, px, py, t, rush });
      } else {
      // outer jet
      const g = ctx.createLinearGradient(nx, ny, x, y);
      g.addColorStop(0, water ? 'rgba(200,238,255,0.95)' : 'rgba(255,255,255,0.95)');
      g.addColorStop(1, water ? 'rgba(150,215,245,0.35)' : 'rgba(255,255,255,0.55)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(nx + px * 4, ny + py * 4);
      ctx.lineTo(x + px * r * 0.62, y + py * r * 0.62);
      ctx.lineTo(x - px * r * 0.62, y - py * r * 0.62);
      ctx.lineTo(nx - px * 4, ny - py * 4);
      ctx.closePath();
      ctx.fill();
      // racing streaks inside the jet: the "high pressure" read
      ctx.lineCap = 'round';
      for (let i = -1; i <= 1; i++) {
        ctx.strokeStyle = rush ? rainbow(i + Math.floor(t * 20)) : 'rgba(255,255,255,0.95)';
        ctx.lineWidth = i ? 1.6 : 2.6;
        ctx.setLineDash([10, 14]);
        ctx.lineDashOffset = -t * 900 - i * 7;
        ctx.beginPath();
        ctx.moveTo(nx + px * i * 1.5, ny + py * i * 1.5);
        ctx.lineTo(x + px * i * r * 0.3, y + py * i * r * 0.3);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      // splash crown around the impact
      ctx.strokeStyle = water ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 12; i++) {
        const aa = (i / 12) * TAU + t * 3;
        const r0 = r * 0.82;
        const r1 = r * (1.05 + Math.random() * 0.35);
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(aa) * r0, y + Math.sin(aa) * r0);
        ctx.lineTo(x + Math.cos(aa) * r1, y + Math.sin(aa) * r1);
        ctx.stroke();
      }
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, r * (0.9 + Math.sin(t * 40) * 0.04), 0, TAU);
      ctx.stroke();
      } // end of the classic (v1-v6) jet; v7 uses JetFx.draw above
      // lance and handle
      ctx.strokeStyle = '#23374D';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(nx, ny);
      ctx.lineTo(nx + 30, ny + 52);
      ctx.stroke();
      ctx.strokeStyle = water ? '#9AA7B4' : '#F49AC0';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.fillStyle = water ? '#FFD35C' : '#F49AC0';
      ctx.strokeStyle = '#23374D';
      ctx.lineWidth = 2.5;
      roundRect(ctx, nx + 22, ny + 40, 22, 30, 8);
      ctx.fill();
      ctx.stroke();
    } else if (this.tool === 'scraper') {
      const a = Math.atan2(p.y - (this.lastScrapeY ?? p.y), p.x - (this.lastScrapeX ?? p.x));
      this.lastScrapeX = p.x;
      this.lastScrapeY = p.y;
      ctx.translate(x, y);
      ctx.rotate(Number.isFinite(a) && (p.x !== p.px || p.y !== p.py) ? a + Math.PI / 2 : 0.3);
      ctx.fillStyle = '#DCE3EA';
      ctx.strokeStyle = '#23374D';
      ctx.lineWidth = 2.5;
      roundRect(ctx, -24, -6, 48, 12, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFD35C';
      roundRect(ctx, -8, 6, 16, 30, 6);
      ctx.fill();
      ctx.stroke();
    } else if (this.tool === 'polisher') {
      const r = st.polishR;
      ctx.translate(x, y);
      ctx.strokeStyle = '#23374D';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(r * 0.6, r * 0.6);
      ctx.lineTo(r * 1.6, r * 1.9);
      ctx.stroke();
      ctx.strokeStyle = '#A894EE';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fillStyle = '#FFE9A6';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#23374D';
      ctx.stroke();
      ctx.rotate(t * 25);
      ctx.strokeStyle = 'rgba(35,55,77,0.35)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.moveTo(r * 0.2, 0);
        ctx.lineTo(r * 0.85, 0);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawHand(ctx) {
    const car = this.car;
    const s = this.carScale;
    const w = car.m.W * s * 0.32;
    const h = car.m.L * s * 0.3;
    const t = (this.time * 0.9) % 2;
    const k = t < 1 ? t : 2 - t;
    const x = this.carPos.x - w + k * w * 2;
    const y = this.carPos.y - h * 0.6 + Math.sin(k * Math.PI * 3) * h * 0.25 + k * h * 0.8;
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i <= 12; i++) {
      const kk = Math.max(0, k - i * 0.025);
      const xx = this.carPos.x - w + kk * w * 2;
      const yy = this.carPos.y - h * 0.6 + Math.sin(kk * Math.PI * 3) * h * 0.25 + kk * h * 0.8;
      if (i === 0) ctx.moveTo(xx, yy);
      else ctx.lineTo(xx, yy);
    }
    ctx.stroke();
    ctx.translate(x, y);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#23374D';
    ctx.lineWidth = 2.5;
    roundRect(ctx, -6, -4, 12, 30, 6);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(4, 26, 15, 13, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  puff(x, y) {
    this.game.particles.spawn({ kind: 'puff', x, y, vx: this.rng.range(-20, 20), vy: this.rng.range(20, 60), size: this.rng.range(6, 12), grow: 18, color: '#C9D1DA', life: 0.7, drag: 1.5 });
  }

  // Debug helper: clean the car instantly.
  debugFinish() {
    if (this.state === 'washing' && this.car) this.car.finishAll();
  }
}

function mergeMods(a = {}, b = {}) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b || {})) {
    if (k === 'time' || k === 'customers' || k === 'vip') out[k] = (out[k] || 0) + v;
    else out[k] = (out[k] || 1) * v;
  }
  return out;
}
