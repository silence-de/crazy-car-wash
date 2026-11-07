// v5: one stroke = one decision. Level-based play built on top of the v1 wash pipeline.
//
// IMPORTANT: this module is imported by wash.js, which packages/core/test/day-parity.test.ts
// imports under Node with a DOM stand-in. Nothing at module scope may touch document / window /
// localStorage / location. All browser APIs are used inside functions only, guarded by try/catch.
//
// Spec: docs/game-design-v0.7-v5-web-demo.md

import { CARS, SPECIES, LINES, PAINTS } from './config.js';
import { store } from './save.js';
import { sound } from './audio.js';
import { clamp, TAU } from './util.js';
import {
  LEVELS, levelById, zoneOf, levelSeed, ZONES, V5_STATS, V5_TUNING, V5_VERBS,
  totalStars, isUnlocked, unlockedVerbs,
} from './v5-levels.js';

// ---------------------------------------------------------------- progress (independent key)

const clampInt = (v, lo, hi) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : lo;
};

/**
 * A hand-edited / stale / partially written localStorage value must never be able to crash boot.
 * levelSelectHTML() renders stars with '★'.repeat(stars), so a negative, huge or non-numeric
 * value used to throw RangeError and leave a white screen with no way back into the game.
 */
function sanitize(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const key of Object.keys(raw)) {
    const id = Number(key);
    if (!Number.isInteger(id) || id < 1 || id > LEVELS.length) continue;
    const rec = raw[key];
    if (!rec || typeof rec !== 'object') continue;
    out[id] = {
      stars: clampInt(rec.stars, 0, 3),
      bestStrokes: clampInt(rec.bestStrokes, 0, 999),
      plays: clampInt(rec.plays, 0, 1e6),
    };
  }
  return out;
}

export function progress() {
  try {
    const raw = localStorage.getItem(V5_TUNING.progressKey);
    return sanitize(raw ? JSON.parse(raw) : {});
  } catch {
    return {};
  }
}

function saveProgress(p) {
  try {
    localStorage.setItem(V5_TUNING.progressKey, JSON.stringify(p));
  } catch {
    /* private mode / quota: the level is still playable, just not remembered */
  }
}

export function starsForStrokes(used, par) {
  if (used <= par + V5_TUNING.starPar) return 3;
  if (used <= par + V5_TUNING.star2) return 2;
  return 1;
}

/** Progress summary for the level-select sheet. */
export function progressSummary() {
  const p = progress();
  const stars = totalStars(p);
  let upgrades = {};
  try { upgrades = store.s.upgrades || {}; } catch { /* Node parity host has no save */ }
  const owned = new Set(unlockedVerbs(p, upgrades));
  // The level sheet has to answer "how do I get stronger?". Only star-gated verbs belong here:
  // zone verbs arrive automatically, and shop verbs are surfaced by the result sheet's levelUps hint.
  const next = V5_VERBS.filter((v) => v.unlock?.stars && !owned.has(v.id))
    .sort((a, b) => a.unlock.stars - b.unlock.stars)[0] || null;
  return {
    stars,
    nextUnlock: next
      ? { name: next.name, desc: next.desc, need: next.unlock.stars, left: Math.max(0, next.unlock.stars - stars) }
      : null,
    levels: LEVELS.map((L) => ({
      ...L,
      unlocked: isUnlocked(L.id, p),
      stars: p[L.id]?.stars || 0,
      best: p[L.id]?.bestStrokes || 0,
      plays: p[L.id]?.plays || 0,
    })),
    zones: ZONES.map((z) => ({ ...z, open: totalStars(p) >= z.need })),
  };
}

// ---------------------------------------------------------------- car snapshots (undo / replay)

const LAYER_KEYS = ['mud', 'film', 'foam', 'dull'];

function capture(car) {
  const layers = LAYER_KEYS.map((key) => {
    const l = car[key];
    if (!l) return null;
    return { key, amt: l.amt.slice(), partLeft: l.partLeft.slice(), left: l.left };
  });
  return {
    layers,
    parts: car.parts.map((p) => !!p.done),
    objects: car.objects.map((o) => ({ dead: !!o.dead, softened: !!o.softened, hp: o.hp, revealed: !!o.revealed })),
  };
}

function restore(car, snap) {
  for (const s of snap.layers) {
    if (!s) continue;
    const l = car[s.key];
    if (!l) continue;
    l.amt.set(s.amt);
    l.partLeft.set(s.partLeft);
    l.left = s.left;
    l.markAll();
    l.updateMask();
  }
  car.parts.forEach((p, i) => { p.done = snap.parts[i]; });
  car.objects.forEach((o, i) => {
    const s = snap.objects[i];
    if (!s) return;
    o.dead = s.dead;
    o.softened = s.softened;
    o.hp = s.hp;
    o.revealed = s.revealed;
  });
  car.events.length = 0;
  if (car.sweeps) car.sweeps.length = 0;
}

// ---------------------------------------------------------------- level customer

function makeCustomer(L) {
  const sp = SPECIES[L.species] || SPECIES.cat;
  const car = CARS[L.type] || CARS.mini;
  return {
    id: L.id,
    type: L.type,
    species: L.species,
    name: `${sp.name}·${sp.names[0]}`,
    color: sp.colors[0],
    paint: PAINTS[L.paint] || PAINTS.coral,
    golden: false,
    plan: { ...L.plan, treasures: [...(L.plan.treasures || [])] },
    price: Math.round(car.price),
    patience0: 999,
    patience: 999,
    // Deliberately no `id`: wash.js:711 / computePay:1770 special-case rush/lost/vip/wax by id.
    request: { label: L.rule },
    lost: null,
    line: LINES.arrive[L.id % LINES.arrive.length],
    seed: levelSeed(L.id),
    bonus: 0,
  };
}

// ---------------------------------------------------------------- stroke controller

/** Resample a polyline into roughly equal steps, capped at maxLen CSS px. */
function resample(points, step, maxLen) {
  const out = [points[0]];
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d < 1e-3) continue;
    const take = Math.min(d, Math.max(0, maxLen - len));
    if (take <= 0) break;
    const n = Math.max(1, Math.ceil(take / step));
    for (let k = 1; k <= n; k++) {
      const t = (take / d) * (k / n);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    len += take;
  }
  if (out.length < 2) out.push([points[0][0], points[0][1] + 1]);
  return out;
}

export class StrokeController {
  constructor(run) {
    this.run = run;
    this.reset();
  }

  reset() {
    this.state = 'IDLE';       // IDLE | DRAWING | PLAYING | SETTLE
    this.pts = [];
    this.playPts = [];
    this.lastIdx = 0;
    this.t = 0;
    this.duration = 0.8;
    this.used = 0;
    this.snapshots = [];
    this.fingerId = null;
    this.startAt = 0;
    this.fold = false;
    this.wide = false;
    this.verbs = ['straight'];
    this.lastNopeAt = -9;
  }

  get budget() {
    const L = this.run.L;
    return this.run.par + (L && L.id <= V5_TUNING.earlyLevels ? V5_TUNING.budgetEarly : V5_TUNING.budgetExtra);
  }

  begin(x, y, id, now) {
    if (this.run.finished) return;
    if (this.state !== 'IDLE') {
      // Six fast taps used to register as ONE stroke with zero feedback. The stroke is still
      // ignored (one decision at a time), but the player is told why instead of guessing.
      const t = this.run.sc.time || 0;
      if (t - this.lastNopeAt > 0.8) {
        this.lastNopeAt = t;
        sound.nope();
        this.run.sc.game.floaters.add('等水流完', x, y - 24, { size: 13, color: '#FFFFFF', vy: -24, life: 0.7 });
      }
      return;
    }
    const sc = this.run.sc;
    if (!sc.car || sc.state !== 'washing') return;
    this.state = 'DRAWING';
    this.fingerId = id ?? null;
    this.pts = [[x, y]];
    this.startAt = now;
    // Verbs are resolved once per stroke: the drawn preview and the played path must be identical.
    this.verbs = this.run.verbs();
    this.fold = this.verbs.includes('fold');
    this.wide = this.verbs.includes('wide');
  }

  /**
   * The path the water will ACTUALLY take. Called both by draw() (before lifting the finger) and
   * commit() (after), so the coverage preview never lies: without the fold verb a freehand squiggle
   * is still a straight line from the first point to the last.
   */
  previewPath(now = 0) {
    const points = this.pts;
    if (!points.length) return [];
    const first = points[0];
    const last = points[points.length - 1];
    const moved = Math.hypot(last[0] - first[0], last[1] - first[1]);
    const dur = Math.max(0, now - this.startAt);
    const isTap = points.length <= 2 && moved < V5_TUNING.tapSlop && dur * 1000 <= V5_TUNING.tapMs;
    if (isTap) return [[first[0], first[1] + 70], [first[0], first[1]]];
    if (this.fold) return points;
    return [first, last];
  }

  move(x, y, id) {
    if (this.state !== 'DRAWING') return;
    if (id !== undefined && id !== null && this.fingerId !== null && id !== this.fingerId) return;
    const last = this.pts[this.pts.length - 1];
    if (Math.hypot(x - last[0], y - last[1]) >= 4) this.pts.push([x, y]);
  }

  /** Lifting the finger is the decision point: the stroke count goes up here. */
  commit(id, now = 0) {
    if (this.state !== 'DRAWING') return;
    if (id !== undefined && id !== null && this.fingerId !== null && id !== this.fingerId) return;
    const sc = this.run.sc;
    if (!sc.car || sc.state !== 'washing') {
      this.state = 'IDLE';
      return;
    }
    const path = this.previewPath(now);
    const first = path[0];
    const wide = this.wide;
    this.playPts = resample(path, V5_TUNING.samplePx, V5_TUNING.maxPathPx * (wide ? V5_TUNING.widePathMul : 1));
    const length = this.playPts.reduce((n, p, i) => (i ? n + Math.hypot(p[0] - this.playPts[i - 1][0], p[1] - this.playPts[i - 1][1]) : 0), 0);
    this.duration = clamp(length / 320, V5_TUNING.strokeMinSec, V5_TUNING.strokeMaxSec);
    // Shop verbs (see V5_VERBS) change what ONE stroke can do; they never change V5_STATS, so
    // every level stays reproducible and a later upgrade only makes old levels cheaper.
    const foamWide = this.verbs.includes('slowfoam') && sc.tool === 'foam';
    sc.sprayRMul = (wide ? V5_TUNING.wideMul : 1) * (foamWide ? V5_TUNING.foamWideMul : 1);
    if (this.verbs.includes('warm') && sc.car) {
      for (const o of sc.car.objects) if (!o.dead && o.kind === 'caked') o.softened = true;
    }

    this.snapshots.push(capture(sc.car));
    this.used += 1;
    this.t = 0;
    this.lastIdx = 0;
    this.state = 'PLAYING';

    sound.click();
    sc.game.floaters.add(`第 ${this.used} 笔 / 标准杆 ${this.run.par}`, first[0], first[1] - 30, { size: 17, color: '#FFD35C', vy: -40, life: 1 });
    sc.game.shake(2, 0.08);
    sc.game.vibrate(8);
    this.run.hud();
  }

  /** Called from LevelRun.update, BEFORE wash.updateWash()/applyTool() runs this frame. */
  update(dt) {
    const sc = this.run.sc;
    const p = sc.pointer;
    if (this.state === 'PLAYING') {
      // Long cars shift to the next segment mid-stroke. Hold the replay instead of dropping it:
      // updateWash()/applyTool() does not run while shifting, so advancing here would burn a
      // stroke for nothing. It resumes when the scene returns to 'washing'.
      if (sc.state !== 'washing') return;
      const pts = this.playPts;
      this.t = Math.min(1, this.t + dt / Math.max(0.1, this.duration));
      const idx = Math.min(pts.length - 1, Math.floor(this.t * (pts.length - 1)));
      const prev = pts[this.lastIdx];
      const cur = pts[idx];
      // applyTool() interpolates between px/py and x/y, so skipping samples never leaves gaps.
      p.px = prev[0];
      p.py = prev[1];
      p.x = cur[0];
      p.y = cur[1];
      p.down = true;
      this.lastIdx = idx;
      if (this.t >= 1) {
        // Leave p.down true for THIS frame so applyTool() washes the final segment;
        // settle() moves us to IDLE, and the next update() releases the pointer.
        this.state = 'SETTLE';
        this.settle();
      }
    } else if (this.state !== 'DRAWING') {
      p.down = false;
    }
  }

  /**
   * pointerUp() with no id arrives from backgrounding, pause and long-car segment shifts.
   * Only a not-yet-committed drawing may be cancelled: a PLAYING stroke has already spent a
   * stroke count and pushed an undo snapshot, so dropping it would charge the player for nothing.
   * A committed stroke keeps playing (paused by the modal) and resumes on the next frame.
   */
  cancel() {
    if (this.state !== 'DRAWING') return;
    p_reset(this.run.sc);
    this.state = 'IDLE';
    this.pts = [];
  }

  settle() {
    const sc = this.run.sc;
    const car = sc.car;
    if (!car) {
      this.state = 'IDLE';
      return;
    }
    // 'dryer' (60 cumulative stars) sweeps the tail earlier: one fewer stroke on old levels.
    const sweepAt = this.run.verbs().includes('dryer') ? V5_TUNING.sweepAtDryer : V5_TUNING.sweepAt;
    // sweepUp() marks EVERY part with no grime objects as done. On a segmented car that would
    // make isComplete() true while the second half is still filthy, so the player used to
    // "finish" a bus/limo in 2 strokes without ever seeing the rear half. Only sweep the tail
    // once the last segment is on screen.
    const lastSegment = !sc.segs || sc.segIdx >= sc.segs.length - 1;
    if (!lastSegment && visibleRinsed(sc)) sc.advanceSegment();
    else if (lastSegment && car.progress() >= sweepAt) car.sweepUp();
    if (this.used >= this.budget && !car.isComplete()) {
      // Clean-is-clear always wins: never let a player hunt the last speck forever.
      car.sweepUp();
      car.finishAll();
    }
    sound.pop();
    this.state = 'IDLE';
    this.run.hud();
  }

  undo() {
    if (this.state !== 'IDLE' || !this.snapshots.length || this.run.finished) {
      sound.nope();
      return;
    }
    const sc = this.run.sc;
    restore(sc.car, this.snapshots.pop());
    this.used = Math.max(0, this.used - 1);
    p_reset(sc);
    sound.pop();
    sc.ui.toast('撤销一笔 · 不算笔数', '', 1400);
    this.run.hud();
  }

  /** Pre-commit feedback: show the real path AND the band of dirt it will cover. */
  draw(ctx) {
    if (this.state !== 'DRAWING' || this.pts.length < 1) return;
    // Draw the SAME resampled, length-capped polyline commit() will play. Drawing the raw
    // freehand path used to promise coverage past maxPathPx that the stroke never delivered.
    const path = resample(
      this.previewPath(this.run.sc.time || 0),
      V5_TUNING.samplePx,
      V5_TUNING.maxPathPx * (this.wide ? V5_TUNING.widePathMul : 1),
    );
    if (path.length < 2) return;
    const sc = this.run.sc;
    const st = sc.stats || {};
    const base = sc.tool === 'water' ? st.waterR : sc.tool === 'foam' ? st.foamR : sc.tool === 'polisher' ? st.polishR : st.scraperR;
    // Must match commit()'s sprayRMul exactly, or the preview lies about the covered band.
    const foamWide = this.verbs.includes('slowfoam') && sc.tool === 'foam';
    const r = (base || 28) * (this.wide ? V5_TUNING.wideMul : 1) * (foamWide ? V5_TUNING.foamWideMul : 1);
    const trace = () => {
      ctx.beginPath();
      ctx.moveTo(path[0][0], path[0][1]);
      for (let i = 1; i < path.length; i++) ctx.lineTo(path[i][0], path[i][1]);
    };
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    trace();
    ctx.strokeStyle = 'rgba(125,218,242,0.20)';
    ctx.lineWidth = r * 2;
    ctx.stroke();
    trace();
    ctx.strokeStyle = 'rgba(125,218,242,0.9)';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#23374D';
    ctx.lineWidth = 2;
    for (const p of [path[0], path[path.length - 1]]) {
      ctx.beginPath();
      ctx.arc(p[0], p[1], 6, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
    // 'prewash' (nozzle Lv.2) marks the dirtiest reachable spot before the player commits.
    if (this.verbs.includes('prewash') && sc.car) {
      const vis = typeof sc.visibleRange === 'function' ? sc.visibleRange() : [-1e9, 1e9];
      const spot = sc.car.dirtiestSpot(vis[0], vis[1]);
      if (spot) {
        const [sx, sy] = sc.toScreen(spot[0], spot[1]);
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = 'rgba(255,211,92,0.95)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sx, sy, 22, 0, TAU);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

function p_reset(sc) {
  const p = sc.pointer;
  p.down = false;
  p.px = p.x;
  p.py = p.y;
}

/**
 * Is the VISIBLE segment rinsed? wash.js:segmentLeft() also counts the whole-car `dull` layer,
 * so on a dull bus it never drops below 0.05 and the car never rolls forward to segment 2 --
 * the player keeps drawing strokes over an already clean front half until the budget runs out.
 * v5 only needs to know whether mud / film / foam are gone on screen; dull is a separate tool.
 */
function visibleRinsed(sc) {
  const car = sc.car, g = car?.g;
  if (!g || !sc.segs) return false;
  const seg = sc.segs[sc.segIdx];
  let total = 0;
  let left = 0;
  for (const i of g.cells) {
    const y = g.oy + (Math.floor(i / g.cols) + 0.5) * g.cs;
    if (y < seg.y0 || y > seg.y1) continue;
    total += car.mud.amt0[i] + car.film.amt0[i] * 0.385; // FILM_W = 1 / 2.6 (dirt.js)
    left += car.mud.amt[i] + car.film.amt[i] * 0.385 + car.foam.amt[i] * 0.5;
  }
  return total > 0 && left / total < 0.06 && (!car.foam || car.foam.left < 40);
}

// ---------------------------------------------------------------- level run

export class LevelRun {
  constructor(scene) {
    this.sc = scene;
    this.L = null;
    this.par = 0;
    this.strokes = new StrokeController(this);
    this.finished = false;
    this.resultShown = false;
  }

  /** Overwrite the business-day state that wash.startDay() just created. */
  setup(L) {
    const sc = this.sc;
    this.L = L;
    this.par = L.par;
    this.finished = false;
    this.resultShown = false;
    // NOTE: this must NOT be called `replay` -- LevelRun has a replay() method, and the old
    // instance property shadowed it, so the "重洗" button threw "replay is not a function".
    this.isReplay = !!progress()[L.id]?.plays;
    this.strokes = new StrokeController(this);

    sc.timed = false;
    sc.tutorial = false;
    sc.pending = [];
    sc.queue = [];
    sc.total = 1;
    sc.challenge = null;
    sc.mods = {};
    sc.plan = { timed: false, time: 0, goal: 0, stars: [0, 0, 0], challenge: null };
    sc.timeLeft = 0;
    sc.active = true;
    sc.ended = false;
    sc.closing = false;
    sc.stats = { ...V5_STATS };       // frozen cleaning power: upgrades must not change par
    sc.sprayMul = 1;
    sc.sprayRMul = 1;
    sc.rushT = 0;
    sc.flow = { n: 0, acc: 0, t: 0, pop: 0, best: 0 };
    sc.shopView = false;
    sc.slideT = 0;
    sc.coachKey = null;
    sc.coachHand = false;
    sc.needTool = null;
    sc.tool = 'water';

    if (sc.car) sc.car.dispose();
    sc.bays = [sc.bays[0]];
    sc.bi = 0;
    sc.loadBay(0);

    const c = makeCustomer(L);
    c.par = L.par;                    // wash.js:706 hook also forces this
    const bay = sc.prepareCar(c);
    sc.bays[0] = bay;
    sc.loadBay(0);
    sc.state = 'washing';
    sc.stateT = 0;
    sc.washT = 0;
    sc.carPos = { x: bay.carHome.x, y: bay.carHome.y };
    sc.showBay();

    // One stroke replays in 0.6-1.2 s regardless of car size, but work0 ranges 1384..9601
    // across the 30 levels. With a single fixed radius/rate the first stroke cleaned ~45% of a
    // mini and ~3% of a firetruck, so `par` tracked dirt mass rather than the teaching curve.
    // Scale the band and the cleaning rate from THIS LEVEL's dirt load (never from shop
    // upgrades), so replaying a level is still deterministic and par stays meaningful.
    const w0 = Math.max(1, sc.car?.work0 || V5_TUNING.refWork);
    const kR = clamp(Math.sqrt(w0 / V5_TUNING.refWork), 1, V5_TUNING.maxBandScale);
    const kP = clamp(w0 / V5_TUNING.refWork, 1, V5_TUNING.maxPowerScale);
    for (const k of ['waterR', 'foamR', 'polishR']) sc.stats[k] = Math.round(sc.stats[k] * kR);
    sc.stats.scraperR = Math.round(sc.stats.scraperR * Math.min(kR, 1.25));
    for (const k of ['waterRate', 'foamRate', 'polishRate']) sc.stats[k] = +(sc.stats[k] * kP).toFixed(2);
    this.bandScale = +kR.toFixed(3);
    this.powerScale = +kP.toFixed(3);

    sc.ui.setTimer(false, 0, 1);
    sc.ui.setGoal(null, 0);
    sc.ui.setDay(L.id, 0, 0, 0, '关');
    sc.ui.setQueue([]);
    sc.ui.setCombo(0);
    sc.ui.setRush(0, false, 0);
    sc.ui.setV5Mode?.(true);
    this.onCarReady();
    this.hud();
  }

  verbs() {
    try {
      return unlockedVerbs(progress(), store.s.upgrades || {});
    } catch {
      return ['straight'];
    }
  }

  /** Tools allowed in this level, independent of shop level (levels are not gated by Lv.). */
  toolSet() {
    // wash.startDay() calls refreshTools() before setup(L) has run, so L can legitimately be null.
    if (!this.L) return new Set(['water']);
    const z = zoneOf(this.L.id).id;
    const set = new Set(['water']);
    if ('BCDE'.includes(z)) set.add('scraper');
    if ('CDE'.includes(z)) set.add('foam');
    if ('DE'.includes(z)) set.add('polisher');
    if (this.L.plan.dull) set.add('polisher');
    return set;
  }

  allowedTool(id) {
    return this.toolSet().has(id);
  }

  onCarReady() {
    const sc = this.sc;
    const L = this.L;
    sc.ui.banner(`第 ${L.id} 关 · ${zoneOf(L.id).name}`, L.rule, '');
    sc.ui.coach(`<b>${L.rule}</b><br/>标准杆 ${L.par} 笔 · 画一笔松手，水会自己走完`, { pos: 'mid' });
    try {
      setTimeout(() => sc.ui.coach(null), 3200);
    } catch {
      /* no timers in a non-browser host */
    }
    sound.pop();
  }

  hud() {
    const best = progress()[this.L.id]?.bestStrokes || 0;
    // Foam deliberately adds a layer, so the progress bar does not move (and can even dip).
    // Without this note the foam stroke looks like a wasted stroke.
    const car = this.sc.car;
    const sc = this.sc;
    // On segmented cars (bus / firetruck / limo) the whole-car mud total includes the segment
    // that is not on screen yet, so it never reaches zero. Judge "rinsed" on the VISIBLE band.
    const rinsed = visibleRinsed(sc)
      || (!!car && (car.mud.left + car.film.left) < car.work0 * 0.1);
    let note = '';
    if (car?.foam.left > 2) note = '泡沫已铺 · 下一笔冲水';
    else if (car?.dull && car.dull.left > 1 && sc.tool !== 'polisher' && rinsed) {
      // Without this the progress bar stalls at ~58-79% and the player keeps rinsing a clean
      // car, never learning that the remaining weight is the oxidized paint layer.
      note = '泥已冲净 · 换抛光笔';
    }
    this.sc.ui.setStrokeHUD?.(this.strokes.used, this.par, best, this.strokes.budget, note);
  }

  update(dt) {
    this.strokes.update(dt);
  }

  pointerDown(x, y, id) {
    this.strokes.begin(x, y, id, this.sc.time || 0);
  }

  pointerMove(x, y, id) {
    this.strokes.move(x, y, id);
  }

  pointerUp(id) {
    if (id === undefined) {
      this.strokes.cancel();
      return;
    }
    this.strokes.commit(id, this.sc.time || 0);
  }

  stars() {
    return starsForStrokes(this.strokes.used, this.par);
  }

  /** Gate for wash.js:1164 -- never cut to the finale while a stroke is still playing. */
  canFinish() {
    return this.strokes.state === 'IDLE' && !this.finished;
  }

  onFinish(stars) {
    if (this.finished) return;
    this.finished = true;
    const id = this.L.id;
    const p = progress();
    const prev = p[id] || { stars: 0, bestStrokes: 9999, plays: 0 };
    p[id] = {
      stars: Math.max(prev.stars || 0, stars),
      bestStrokes: Math.min(prev.bestStrokes || 9999, this.strokes.used),
      plays: (prev.plays || 0) + 1,
    };
    saveProgress(p);
  }

  /** Called once when the wash scene enters 'leaving'. */
  showResult() {
    if (this.resultShown) return;
    this.resultShown = true;
    this.sc.active = false;
    const p = progress();
    const rec = p[this.L.id] || {};
    const result = {
      id: this.L.id,
      zone: zoneOf(this.L.id).id,
      stars: this.stars(),
      used: this.strokes.used,
      par: this.par,
      best: rec.bestStrokes || this.strokes.used,
      totalStars: totalStars(p),
      nextUnlocked: isUnlocked(this.L.id + 1, p),
      rule: this.L.rule,
      // v5 has no business-day summary sheet, so level-ups used to be silent. Surface them here.
      levelUps: (this.sc.levelUps || []).slice(),
    };
    this.sc.game.onLevelEnd?.(result);
  }

  /** Replay this exact car (same seed) from scratch, at no cost. */
  replay() {
    if (this.sc.car) this.sc.car.dispose();
    this.setup(this.L);
    this.sc.game.particles.clear?.();
  }

  undo() {
    this.strokes.undo();
  }

  draw(ctx) {
    this.strokes.draw(ctx);
  }
}

/** Entry point used by main.js after wash.startDay() has reset the scene. */
export function startLevel(scene, id) {
  const L = levelById(id);
  if (!scene.level) scene.level = new LevelRun(scene);
  scene.level.setup(L);
  return scene.level;
}

export function levelInfo(id) {
  return levelById(id);
}

export const allLevels = LEVELS;
export const allVerbs = V5_VERBS;
