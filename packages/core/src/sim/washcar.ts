// One car on the wash bay: dirt layers, grime objects and every cleaning rule, ported from the
// prototype's WashCar without any drawing. Coordinates are car units with the origin at the car's
// centre and the front towards -y. Visual extras (glints, water beads, sweeps) belong to the renderer.
import { TREASURES, TUNING } from '../content';
import { clamp, TAU } from '../util/math';
import { Rng } from '../util/rng';
import type { CarGeometry } from './geometry';
import { Layer, visibleAmt } from './layer';
import {
  LEAF_COLORS,
  OBJECT_WEIGHT,
  STICKER_ADS,
  STICKER_ADS_SUB,
  STICKER_INKS,
  STICKER_PAPERS,
  type BBox,
  type DirtObject,
  type DirtPlan,
  type LadybugObject,
  type ObjectKind,
  type RemovedHow,
  type SimEvent,
  type StickerObject,
} from './objects';
import { paintDull, paintFilm, paintMud, skipFoam } from './paint';
import { blobPoints, type Point } from './shapes';

/** The grime film washes off this much faster than mud blobs… */
export const FILM_RATE = 2.6;
/** …so it counts this much per unit toward the work left. */
export const FILM_W = 1 / FILM_RATE;

export interface PartState {
  id: string;
  name: string;
  done: boolean;
  /** Cells of this part. */
  list: number[];
  c0: number;
  r0: number;
  c1: number;
  r1: number;
}

export interface WaterResult {
  /** Mud-equivalent dirt removed (film counts FILM_W per unit). */
  removed: number;
  rinsed: number;
  /** A tool that would work better on what was hit. */
  hint: 'foam' | 'scraper' | null;
  hit: number;
}

export interface ScrapeResult {
  peeled: number;
  chipped: number;
  removed: number;
  hint: 'foam' | null;
}

export interface Remaining {
  mud: number;
  foam: number;
  dull: number;
  sticker: number;
  caked: number;
  poop: number;
  oil: number;
  leaf: number;
  ladybug: number;
}

/** Length of segment AB inside the axis-aligned box ±hw × ±hh (Liang–Barsky). */
function insideLen(ax: number, ay: number, bx: number, by: number, hw: number, hh: number): number {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  const p = [-dx, dx, -dy, dy];
  const q = [ax + hw, hw - ax, ay + hh, hh - ay];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return 0;
    } else {
      const r = q[i] / p[i];
      if (p[i] < 0) {
        if (r > t1) return 0;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return 0;
        if (r < t1) t1 = r;
      }
    }
  }
  return (t1 - t0) * Math.hypot(dx, dy);
}

function toLocal(o: StickerObject, x: number, y: number): Point {
  const c = Math.cos(-o.rot);
  const s = Math.sin(-o.rot);
  const dx = x - o.x;
  const dy = y - o.y;
  return [dx * c - dy * s, dx * s + dy * c];
}

function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const L = dx * dx + dy * dy;
  const t = L > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / L) : 0;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

export class WashCar {
  readonly g: CarGeometry;
  readonly plan: DirtPlan;
  readonly rng: Rng;
  readonly parts: PartState[];
  readonly mud: Layer;
  readonly film: Layer;
  readonly foam: Layer;
  readonly dull: Layer | null;
  readonly objects: DirtObject[] = [];
  /** Things that happened since the last takeEvents(). */
  readonly events: SimEvent[] = [];
  readonly counts: Partial<Record<ObjectKind, number>> = {};
  /** All the work on the car at the start, in mud-equivalent units. */
  readonly work0: number;
  /** Starting opacity of each layer per 1-unit sample (sw × sh, 0–255), for drawing the dirt. */
  readonly art: { mud: Uint8Array; film: Uint8Array; dull: Uint8Array | null };
  private checkT = 0;

  constructor(geometry: CarGeometry, plan: DirtPlan, seed: number) {
    const g = (this.g = geometry);
    this.plan = plan;
    this.rng = new Rng(seed);
    this.parts = g.parts.map((p) => ({ id: p.id, name: p.name, done: false, list: [], c0: 1e9, r0: 1e9, c1: -1, r1: -1 }));
    for (const i of g.cells) {
      const p = g.part[i];
      if (p < 0) continue;
      const P = this.parts[p];
      const c = i % g.cols;
      const r = Math.floor(i / g.cols);
      P.list.push(i);
      if (c < P.c0) P.c0 = c;
      if (r < P.r0) P.r0 = r;
      if (c > P.c1) P.c1 = c;
      if (r > P.r1) P.r1 = r;
    }
    // Same order of random draws as the prototype: mud, film, foam texture, wax, then objects.
    const mud = paintMud(g, this.rng, plan.mud);
    this.mud = new Layer(g, 'mud');
    this.mud.init(mud.cells, true);
    const film = paintFilm(g, this.rng, plan.mud);
    this.film = new Layer(g, 'film');
    this.film.init(film.cells, true);
    skipFoam(g, this.rng);
    this.foam = new Layer(g, 'foam');
    const ones = new Float32Array(g.cols * g.rows);
    for (const i of g.cells) ones[i] = 1;
    this.foam.init(ones, false);
    this.dull = null;
    let dull: Uint8Array | null = null;
    if (plan.dull) {
      const painted = paintDull(g, this.rng);
      this.dull = new Layer(g, 'dull');
      this.dull.init(painted.cells, true);
      dull = painted.samples;
    }
    this.art = { mud: mud.samples, film: film.samples, dull };
    this.spawnObjects(plan);
    let objWork = 0;
    for (const o of this.objects) {
      objWork += o.kind === 'treasure' ? 0 : OBJECT_WEIGHT[o.kind];
      this.counts[o.kind] = (this.counts[o.kind] ?? 0) + 1;
    }
    this.work0 = this.mud.total + this.film.total * FILM_W + (this.dull ? this.dull.total * 0.45 : 0) + objWork;
    this.checkParts(true);
  }

  // ---------------------------------------------------------------- grid

  cellAt(x: number, y: number): number {
    const g = this.g;
    const c = Math.floor((x - g.ox) / g.cs);
    const r = Math.floor((y - g.oy) / g.cs);
    if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) return -1;
    return r * g.cols + c;
  }

  cellXY(i: number): Point {
    const g = this.g;
    return [g.ox + ((i % g.cols) + 0.5) * g.cs, g.oy + (Math.floor(i / g.cols) + 0.5) * g.cs];
  }

  partName(i: number): string | null {
    return i >= 0 && this.g.part[i] >= 0 ? this.g.parts[this.g.part[i]].id : null;
  }

  /** A random cell centre passing `filter`, at least `minDist` (+ object radius) from existing objects. */
  spot(filter: ((i: number, part: string | null) => boolean) | null, minDist = 0): Point | null {
    const cells = this.g.cells;
    for (let tries = 0; tries < 80; tries++) {
      const i = cells[(this.rng.next() * cells.length) | 0];
      if (filter && !filter(i, this.partName(i))) continue;
      const [x, y] = this.cellXY(i);
      if (minDist && this.objects.some((o) => Math.hypot(o.x - x, o.y - y) < minDist + (o.r || 0))) continue;
      return [x, y];
    }
    return null;
  }

  private spawnObjects(plan: DirtPlan): void {
    const rng = this.rng;
    const notWheel = (_i: number, p: string | null): boolean => p !== 'wheels' && p !== 'glass';
    for (let k = 0; k < (plan.caked || 0); k++) {
      const wheels = this.g.wheels;
      let pos: Point | null = null;
      if (wheels.length && rng.chance(0.75)) {
        const w = rng.pick(wheels);
        const cx = w.x + w.w / 2;
        for (let t = 0; t < 30 && !pos; t++) {
          const x = cx - Math.sign(cx || 1) * rng.range(18, 50);
          const y = w.y + w.h / 2 + rng.range(-w.h * 0.6, w.h * 0.9);
          const i = this.cellAt(x, y);
          if (i >= 0 && this.g.inCar[i] && this.partName(i) !== 'wheels' && !this.objects.some((o) => Math.hypot(o.x - x, o.y - y) < 26)) pos = [x, y];
        }
      }
      pos = pos ?? this.spot(notWheel, 24);
      if (!pos) continue;
      const r = rng.range(12, 19);
      const cracks = [0, 1, 2].map((j): [number, number, number, number] => {
        const a = (j / 3) * TAU + rng.range(-0.4, 0.4);
        return [Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, Math.cos(a + 0.3) * r * 0.9, Math.sin(a + 0.3) * r * 0.9];
      });
      this.objects.push({ kind: 'caked', x: pos[0], y: pos[1], r, outline: blobPoints(rng, 0, 0, r, 8, 0.4), cracks, hp: 1, softened: false, hitT: 0 });
    }
    for (let k = 0; k < (plan.oil || 0); k++) {
      const pos = this.spot((i, p) => notWheel(i, p) && this.mud.ratio(i) < 2, 30);
      if (!pos) continue;
      const r = rng.range(17, 25);
      this.objects.push({ kind: 'oil', x: pos[0], y: pos[1], r, outline: blobPoints(rng, 0, 0, r, 10, 0.3), hp: 1, softened: false, hitT: 0 });
    }
    for (let k = 0; k < (plan.stickers || 0); k++) {
      const pos = this.spot(notWheel, 30);
      if (!pos) continue;
      const w = rng.range(40, 54);
      const h = w * rng.range(0.6, 0.74);
      const rot = rng.range(-0.55, 0.55);
      const color = rng.pick(STICKER_PAPERS);
      const ink = rng.pick(STICKER_INKS);
      const text = rng.pick(STICKER_ADS);
      const sub = rng.pick(STICKER_ADS_SUB);
      this.objects.push({ kind: 'sticker', x: pos[0], y: pos[1], w, h, r: Math.hypot(w, h) / 2, rot, color, ink, text, sub, peel: 0, dir: null, corner: null, D: 1 });
    }
    for (let k = 0; k < (plan.poop || 0); k++) {
      const pos = this.spot(notWheel, 20);
      if (!pos) continue;
      const r = rng.range(10, 15);
      const drops: [number, number, number][] = [];
      const a = rng.range(0, TAU);
      for (let j = 0; j < 4; j++) {
        const dx = Math.cos(a + rng.range(-0.6, 0.6)) * r * rng.range(1.1, 1.8);
        const dy = Math.sin(a + rng.range(-0.6, 0.6)) * r * rng.range(1.1, 1.8);
        drops.push([dx, dy, rng.range(1.5, 3.5)]);
      }
      const outline = blobPoints(rng, 0, 0, r, 10, 0.32);
      const inner = blobPoints(rng, r * 0.08, r * 0.05, r * 0.55, 8, 0.3);
      this.objects.push({ kind: 'poop', x: pos[0], y: pos[1], r, drops, outline, inner, hp: 1, softened: false, hitT: 0 });
    }
    for (let k = 0; k < (plan.leaves || 0); k++) {
      const pos = this.spot(null, 6);
      if (!pos) continue;
      const r = rng.range(9, 13);
      const rot = rng.range(0, TAU);
      this.objects.push({ kind: 'leaf', x: pos[0], y: pos[1], r, rot, color: rng.pick(LEAF_COLORS) });
    }
    for (let k = 0; k < (plan.ladybugs || 0); k++) {
      const pos = this.spot(notWheel, 20);
      if (!pos) continue;
      const rot = rng.range(0, TAU);
      const t = rng.range(0, 2);
      const heading = rng.range(0, TAU);
      this.objects.push({ kind: 'ladybug', x: pos[0], y: pos[1], r: 8, rot, state: 'sit', t, walkT: 0, heading, relanded: false, wing: 0, z: 0, land: null });
    }
    for (const tr of plan.treasures || []) {
      const def = TREASURES.find((d) => d.id === tr.id);
      const pos = this.spot((i, p) => p !== 'glass' && this.mud.amt0[i] > 0.55, 16) ?? this.spot((i) => this.mud.amt0[i] > 0.3, 10);
      if (!pos) continue;
      this.objects.push({
        kind: 'treasure',
        id: def ? def.id : 'coin',
        tkind: def ? def.kind : 'coin',
        emoji: def ? def.emoji : '',
        name: def?.name,
        value: tr.value ?? 0,
        x: pos[0],
        y: pos[1],
        r: def ? 11 : 9,
        revealed: false,
        revealT: 0,
      });
    }
  }

  // ---------------------------------------------------------------- events and critters

  /** Hands over the events since the last call. */
  takeEvents(): SimEvent[] {
    return this.events.splice(0, this.events.length);
  }

  private kill(o: DirtObject, how: RemovedHow): void {
    o.dead = true;
    this.events.push({ type: 'removed', kind: o.kind, x: o.x, y: o.y, how, o });
  }

  private flick(o: DirtObject & { vx?: number; vy?: number }, x: number, y: number, vx = 0, vy = 0): void {
    const dx = o.x - x;
    const dy = o.y - y;
    const d = Math.hypot(dx, dy) || 1;
    o.vx = (dx / d) * 260 + vx * 0.6;
    o.vy = (dy / d) * 260 + vy * 0.6;
    this.kill(o, 'flick');
  }

  private scare(o: LadybugObject, x: number, y: number): void {
    if (o.state === 'fly') return;
    const dx = o.x - x;
    const dy = o.y - y;
    const d = Math.hypot(dx, dy) || 1;
    o.state = 'fly';
    o.t = 0;
    o.vx = (dx / d) * 190 + this.rng.range(-40, 40);
    o.vy = (dy / d) * 190 + this.rng.range(-40, 40);
    o.land = null;
    if (!o.relanded && this.rng.chance(0.4)) {
      const p = this.spot((i, part) => {
        const [cx, cy] = this.cellXY(i);
        return part !== 'wheels' && Math.hypot(cx - x, cy - y) > 90;
      }, 0);
      if (p) {
        o.land = p;
        o.from = [o.x, o.y];
        o.relanded = true;
      }
    }
    this.events.push({ type: 'bugfly', x: o.x, y: o.y });
  }

  /**
   * Sends away for good every ladybug sitting, or about to land, where `unreachable` says the player
   * cannot get at it (the part of a long vehicle that has already rolled out of the bay).
   */
  shoo(unreachable: (x: number, y: number) => boolean): number {
    let n = 0;
    for (const o of this.objects) {
      if (o.dead || o.kind !== 'ladybug' || (o.state === 'fly' && !o.land)) continue;
      const [x, y] = o.land ?? [o.x, o.y];
      if (!unreachable(x, y)) continue;
      this.kill(o, 'away');
      n++;
    }
    return n;
  }

  /** Shared by every tool: leaves get flicked away, ladybugs take off. */
  touchCritters(x: number, y: number, r: number, vx: number, vy: number, flickLeaves = true): void {
    for (const o of this.objects) {
      if (o.dead) continue;
      if (o.kind === 'leaf' && flickLeaves) {
        if (Math.hypot(o.x - x, o.y - y) < r + o.r * 0.8) this.flick(o, x, y, vx, vy);
      } else if (o.kind === 'ladybug' && o.state !== 'fly') {
        if (Math.hypot(o.x - x, o.y - y) < r + 34) this.scare(o, x, y);
      }
    }
  }

  // ---------------------------------------------------------------- tools

  water(x: number, y: number, r: number, dt: number, power: number, vx = 0, vy = 0): WaterResult {
    const rate = power * dt;
    const { mud, film, foam } = this;
    const removed = 0 - mud.brush(x, y, r, (i, f) => {
      const a = mud.amt[i];
      if (a <= 0) return undefined;
      const na = a - rate * f * (foam.amt[i] > 0.3 ? 2 : 1);
      return na < 0.015 ? 0 : na;
    });
    const filmed = 0 - film.brush(x, y, r, (i, f) => {
      const a = film.amt[i];
      if (a <= 0) return undefined;
      const na = a - rate * f * FILM_RATE * (foam.amt[i] > 0.3 ? 2 : 1);
      return na < 0.02 ? 0 : na;
    });
    const rinsed = 0 - foam.brush(x, y, r * 1.1, (i, f) => {
      const a = foam.amt[i];
      if (a <= 0) return undefined;
      const na = a - rate * f * 3.4;
      return na < 0.02 ? 0 : na;
    });
    let hint: WaterResult['hint'] = null;
    let hit = 0;
    for (const o of this.objects) {
      if (o.dead) continue;
      const d = Math.hypot(o.x - x, o.y - y);
      if (o.kind === 'poop' || o.kind === 'oil' || o.kind === 'caked') {
        if (d > r * 0.85 + o.r) continue;
        const f = clamp(1.25 - d / (r * 0.85 + o.r));
        const k = o.kind === 'caked' ? (o.softened ? 0.8 : 0.4) : o.softened ? (o.kind === 'oil' ? 0.75 : 1.05) : 0.07;
        if (!o.softened && o.kind !== 'caked') hint = 'foam';
        o.hp -= rate * f * k;
        o.hitT = 0.1;
        hit += 1;
        if (o.hp <= 0) this.kill(o, 'water');
      } else if (o.kind === 'sticker' && d < r + o.r * 0.6) {
        hint = 'scraper';
      }
    }
    this.touchCritters(x, y, r, vx, vy);
    return { removed: removed + filmed * FILM_W, rinsed, hint, hit };
  }

  foamSpray(x: number, y: number, r: number, dt: number, power: number): { added: number } {
    const rate = power * dt;
    const foam = this.foam;
    const added = foam.brush(x, y, r, (i, f) => {
      const a = foam.amt[i];
      if (a >= 1) return undefined;
      return Math.min(1, a + rate * f);
    });
    this.touchCritters(x, y, r * 0.6, 0, 0, false);
    return { added };
  }

  /** Buffs oxidised paint. Blocked where mud, grime or foam still covers it. */
  polish(x: number, y: number, r: number, dt: number, power: number, vx = 0, vy = 0): { removed: number; blocked: number; none?: boolean } {
    this.touchCritters(x, y, r, vx, vy);
    const dull = this.dull;
    if (!dull) return { removed: 0, blocked: 0, none: true };
    const rate = power * dt;
    let blocked = 0;
    const removed = 0 - dull.brush(x, y, r, (i, f) => {
      const a = dull.amt[i];
      if (a <= 0) return undefined;
      if (this.mud.ratio(i) > 0.35 || this.film.ratio(i) > 0.35 || this.foam.amt[i] > 0.35) {
        blocked++;
        return undefined;
      }
      const na = a - rate * f;
      return na < 0.02 ? 0 : na;
    });
    return { removed, blocked };
  }

  /** One scraper stroke from (x0, y0) to (x1, y1). */
  scrape(x0: number, y0: number, x1: number, y1: number, r: number, power: number): ScrapeResult {
    const len = Math.hypot(x1 - x0, y1 - y0);
    let peeled = 0;
    let chipped = 0;
    let hint: ScrapeResult['hint'] = null;
    for (const o of this.objects) {
      if (o.dead) continue;
      if (o.kind === 'sticker') {
        const [ax, ay] = toLocal(o, x0, y0);
        const [bx, by] = toLocal(o, x1, y1);
        const inside = insideLen(ax, ay, bx, by, o.w / 2 + r * 0.5, o.h / 2 + r * 0.5);
        if (inside > 0) {
          if (!o.dir) {
            // Peel from the corner nearest to where the stroke came in.
            const corners: Point[] = [
              [-o.w / 2, -o.h / 2],
              [o.w / 2, -o.h / 2],
              [o.w / 2, o.h / 2],
              [-o.w / 2, o.h / 2],
            ];
            let best = corners[0];
            let bd = 1e9;
            for (const c of corners) {
              const d = Math.hypot(c[0] - ax, c[1] - ay);
              if (d < bd) {
                bd = d;
                best = c;
              }
            }
            const L = Math.hypot(best[0], best[1]);
            o.corner = best;
            o.dir = [-best[0] / L, -best[1] / L];
            o.D = 2 * L;
          }
          o.peel = Math.min(1, o.peel + (inside / (o.D * 1.1)) * power);
          peeled += inside;
          if (o.peel >= 1) this.kill(o, 'scrape');
        }
      } else if (o.kind === 'caked' || (o.kind === 'poop' && o.softened)) {
        const along = Math.max(len, 1);
        if (distToSeg(o.x, o.y, x0, y0, x1, y1) < o.r + r * 0.6) {
          o.hp -= (along / (o.kind === 'caked' ? 52 : 40)) * power * (o.softened ? 1.5 : 1);
          o.hitT = 0.1;
          chipped += along;
          if (o.hp <= 0) this.kill(o, 'scrape');
        }
      } else if (o.kind === 'poop' || o.kind === 'oil') {
        if (distToSeg(o.x, o.y, x0, y0, x1, y1) < o.r + r * 0.5) hint = 'foam';
      }
    }
    this.touchCritters(x1, y1, r, (x1 - x0) * 30, (y1 - y0) * 30);
    const mud = this.mud;
    const removed = 0 - mud.brush(x1, y1, r * 0.9, (i, f) => {
      const a = mud.amt[i];
      if (a <= 0) return undefined;
      const na = a - (len / 70) * f * power * 0.5;
      return na < 0.015 ? 0 : na;
    });
    const film = this.film;
    const filmed = 0 - film.brush(x1, y1, r * 0.9, (i, f) => {
      const a = film.amt[i];
      if (a <= 0) return undefined;
      const na = a - (len / 70) * f * power;
      return na < 0.02 ? 0 : na;
    });
    return { peeled, chipped, removed: removed + filmed * FILM_W, hint };
  }

  /** The bubble bomb prop: strips a big share of every layer and loosens every object. */
  bomb(power = 0.5): number {
    let removed = 0;
    for (const i of this.g.cells) {
      const a = this.mud.amt[i];
      if (a > 0) {
        const na = a * (1 - power) < 0.02 ? 0 : a * (1 - power);
        removed += a - na;
        this.mud.set(i, na);
      }
      const b = this.film.amt[i];
      if (b > 0) {
        const nb = b * (1 - power * 1.6) < 0.03 ? 0 : b * (1 - power * 1.6);
        removed += (b - nb) * FILM_W;
        this.film.set(i, nb);
      }
      if (this.foam.amt[i] > 0) this.foam.set(i, 0);
    }
    for (const o of this.objects) {
      if (o.dead) continue;
      if (o.kind === 'poop' || o.kind === 'oil') {
        o.softened = true;
        o.hp -= 0.5;
        if (o.hp <= 0) this.kill(o, 'bomb');
      } else if (o.kind === 'caked') {
        o.hp -= 0.6;
        if (o.hp <= 0) this.kill(o, 'bomb');
      } else if (o.kind === 'sticker') {
        if (!o.dir) {
          o.corner = [-o.w / 2, -o.h / 2];
          const L = Math.hypot(o.w / 2, o.h / 2);
          o.dir = [o.w / 2 / L, o.h / 2 / L];
          o.D = 2 * L;
        }
        o.peel = Math.min(1, o.peel + 0.55);
        if (o.peel >= 1) this.kill(o, 'bomb');
      } else if (o.kind === 'leaf') this.flick(o, 0, 0);
      else if (o.kind === 'ladybug') this.scare(o, 0, 0);
    }
    this.mud.markAll();
    this.film.markAll();
    this.foam.markAll();
    return removed;
  }

  // ---------------------------------------------------------------- time

  private updateBug(o: LadybugObject, dt: number): void {
    o.t += dt;
    if (o.state === 'fly') {
      o.wing = 1;
      if (o.land && o.from) {
        const k = clamp(o.t / 1.1);
        const e = k * k * (3 - 2 * k);
        o.x = o.from[0] + (o.land[0] - o.from[0]) * e + Math.sin(k * Math.PI) * (o.vx ?? 0) * 0.25;
        o.y = o.from[1] + (o.land[1] - o.from[1]) * e + Math.sin(k * Math.PI) * (o.vy ?? 0) * 0.25;
        o.z = Math.sin(k * Math.PI) * 30;
        o.rot = Math.atan2(o.land[1] - o.from[1], o.land[0] - o.from[0]) + Math.PI / 2;
        if (k >= 1) {
          o.state = 'sit';
          o.land = null;
          o.z = 0;
          o.wing = 0;
          o.t = 0;
          this.events.push({ type: 'bugland', x: o.x, y: o.y });
        }
      } else {
        o.x += (o.vx ?? 0) * dt;
        o.y += (o.vy ?? 0) * dt;
        o.vx = (o.vx ?? 0) * 1.02;
        o.vy = (o.vy ?? 0) * 1.02;
        o.z = Math.min(60, o.t * 70);
        o.rot = Math.atan2(o.vy, o.vx) + Math.PI / 2;
        if (o.t > 2.2) this.kill(o, 'away');
      }
      return;
    }
    o.wing = 0;
    // amble around the bodywork
    o.walkT -= dt;
    if (o.walkT <= -1.2) {
      o.walkT = this.rng.range(0.8, 1.8);
      o.heading = this.rng.range(0, TAU);
    }
    if (o.walkT > 0) {
      const nx = o.x + Math.cos(o.heading) * 16 * dt;
      const ny = o.y + Math.sin(o.heading) * 16 * dt;
      const i = this.cellAt(nx, ny);
      if (i >= 0 && this.g.inCar[i] && this.partName(i) !== 'wheels') {
        o.x = nx;
        o.y = ny;
      } else o.heading += Math.PI * 0.8;
      o.rot = o.heading + Math.PI / 2;
    }
  }

  update(dt: number): void {
    for (const o of this.objects) {
      if (o.dead) continue;
      if ((o.kind === 'poop' || o.kind === 'oil' || o.kind === 'caked') && !o.softened) {
        const i = this.cellAt(o.x, o.y);
        if (i >= 0 && this.foam.amt[i] > 0.45) {
          o.softened = true;
          this.events.push({ type: 'soften', x: o.x, y: o.y });
        }
      }
      if (o.kind === 'treasure') {
        if (!o.revealed) {
          let r = 0;
          let n = 0;
          for (const [dx, dy] of [
            [0, 0],
            [-6, 0],
            [6, 0],
            [0, -6],
            [0, 6],
          ]) {
            const i = this.cellAt(o.x + dx, o.y + dy);
            if (i >= 0) {
              r += Math.max(this.mud.ratio(i), this.film.ratio(i) * 0.8);
              n++;
            }
          }
          if (!n || r / n < 0.32) {
            o.revealed = true;
            o.revealT = 0;
            this.events.push({ type: 'reveal', x: o.x, y: o.y, o });
          }
        } else {
          o.revealT += dt;
          if (o.revealT > 0.6) this.kill(o, 'found');
        }
      }
      if (o.kind === 'ladybug') this.updateBug(o, dt);
      if ((o.kind === 'poop' || o.kind === 'oil' || o.kind === 'caked') && o.hitT) o.hitT = Math.max(0, o.hitT - dt);
    }
    this.checkT -= dt;
    if (this.checkT <= 0) {
      this.checkT = 0.08;
      this.checkParts(false);
    }
  }

  // ---------------------------------------------------------------- completion

  /** Whether an object still stands in the way of finishing the car. */
  blocking(o: DirtObject): boolean {
    if (o.dead || o.kind === 'treasure') return false;
    if (o.kind === 'ladybug' && o.state === 'fly' && !o.land) return false;
    return true;
  }

  /** Blocking objects per part (objects off every part count against the last one). */
  objectsByPart(): Int16Array {
    const counts = new Int16Array(this.parts.length);
    for (const o of this.objects) {
      if (!this.blocking(o)) continue;
      const pos = o.kind === 'ladybug' && o.land ? o.land : [o.x, o.y];
      const i = this.cellAt(pos[0], pos[1]);
      const p = i >= 0 ? this.g.part[i] : -1;
      if (p >= 0) counts[p]++;
      else if (this.parts.length) counts[this.parts.length - 1]++;
    }
    return counts;
  }

  /** A layer is clean on a part when almost nothing is left, or when what is left is too thin to see. */
  private layerClean(layer: Layer, P: PartState, p: number, frac: number, floor: number): boolean {
    if (layer.partLeft[p] <= Math.max(floor, layer.partTotal[p] * frac)) return true;
    if (layer.partLeft[p] > layer.partTotal[p] * 0.22) return false;
    const allow = Math.max(1, P.list.length * 0.015);
    let seen = 0;
    for (const i of P.list) if (visibleAmt(layer, i) > 0 && ++seen > allow) return false;
    return true;
  }

  checkParts(initial: boolean): void {
    const objs = this.objectsByPart();
    const keep = TUNING.partDone;
    for (let p = 0; p < this.parts.length; p++) {
      const P = this.parts[p];
      if (P.done) continue;
      const mudOk = this.layerClean(this.mud, P, p, 1 - keep, 0.7) && this.layerClean(this.film, P, p, 1 - keep, 0.9);
      const dullOk = !this.dull || this.layerClean(this.dull, P, p, 0.045, 0.7);
      const foamOk = this.foam.partLeft[p] <= Math.max(0.7, P.list.length * 0.025);
      if (mudOk && dullOk && foamOk && objs[p] === 0) {
        const tiny = this.mud.partTotal[p] + this.film.partTotal[p] * FILM_W + (this.dull ? this.dull.partTotal[p] : 0) < 3;
        this.completePart(p, initial || tiny);
      }
    }
  }

  private completePart(p: number, silent: boolean): void {
    const P = this.parts[p];
    P.done = true;
    for (const i of P.list) {
      this.mud.set(i, 0);
      this.film.set(i, 0);
      this.foam.set(i, 0);
      if (this.dull) this.dull.set(i, 0);
    }
    for (const layer of [this.mud, this.film, this.foam, this.dull]) layer?.resyncCleanPart(p);
    if (P.c1 >= 0) {
      this.mud.mark(P.c0, P.r0, P.c1, P.r1);
      this.film.mark(P.c0, P.r0, P.c1, P.r1);
      this.foam.mark(P.c0, P.r0, P.c1, P.r1);
      if (this.dull) this.dull.mark(P.c0, P.r0, P.c1, P.r1);
    }
    if (silent || !P.list.length) return;
    const [x, y] = this.cellXY(P.list[(P.list.length / 2) | 0]);
    this.events.push({ type: 'part', p, name: P.name, x, y, bbox: this.bbox(P) });
  }

  bbox(P: PartState): BBox {
    const g = this.g;
    return { x0: g.ox + P.c0 * g.cs, y0: g.oy + P.r0 * g.cs, x1: g.ox + (P.c1 + 1) * g.cs, y1: g.oy + (P.r1 + 1) * g.cs };
  }

  remaining(): Remaining {
    const live = (k: ObjectKind): number => this.objects.filter((o) => o.kind === k && this.blocking(o)).length;
    return {
      mud: this.mud.total + this.film.total > 0 ? (this.mud.left + this.film.left * FILM_W) / (this.mud.total + this.film.total * FILM_W) : 0,
      foam: this.foam.left,
      dull: this.dull ? this.dull.left / Math.max(1, this.dull.total) : 0,
      sticker: live('sticker'),
      caked: live('caked'),
      poop: live('poop'),
      oil: live('oil'),
      leaf: live('leaf'),
      ladybug: live('ladybug'),
    };
  }

  /** 0 at the start, 1 when everything is gone. */
  progress(): number {
    let objLeft = 0;
    for (const o of this.objects) {
      if (!this.blocking(o) || o.kind === 'treasure') continue;
      const w = OBJECT_WEIGHT[o.kind];
      if (o.kind === 'sticker') objLeft += w * (1 - o.peel * 0.8);
      else if (o.kind === 'caked' || o.kind === 'oil' || o.kind === 'poop') objLeft += w * (0.25 + 0.75 * clamp(o.hp));
      else objLeft += w;
    }
    const left = this.mud.left + this.film.left * FILM_W + (this.dull ? this.dull.left * 0.45 : 0) + objLeft + this.foam.left * 0.12;
    return clamp(1 - left / Math.max(1, this.work0));
  }

  isComplete(): boolean {
    if (this.parts.some((p) => !p.done)) return false;
    if (this.foam.left > 2) return false;
    return !this.objects.some((o) => this.blocking(o));
  }

  /** Finishes every part that has no grime objects left (the player has clearly done the work). Returns how many. */
  sweepUp(): number {
    const objs = this.objectsByPart();
    let n = 0;
    for (let p = 0; p < this.parts.length; p++) {
      if (this.parts[p].done || objs[p]) continue;
      this.completePart(p, false);
      n++;
    }
    if (this.parts.every((P) => P.done) && this.foam.left > 0) {
      for (const i of this.g.cells) this.foam.set(i, 0);
      this.foam.markAll();
    }
    return n;
  }

  /** Wipes everything (the finale and debug tools). */
  finishAll(): void {
    for (let p = 0; p < this.parts.length; p++) if (!this.parts[p].done) this.completePart(p, true);
    for (const i of this.g.cells) {
      this.mud.set(i, 0);
      this.film.set(i, 0);
      this.foam.set(i, 0);
      if (this.dull) this.dull.set(i, 0);
    }
    this.mud.markAll();
    this.film.markAll();
    this.foam.markAll();
    this.dull?.markAll();
    for (const o of this.objects) if (!o.dead) o.dead = true;
  }

  // ---------------------------------------------------------------- hints

  /** The dirtiest unfinished spot between yMin and yMax, for the coach. Grime objects come first. */
  dirtiestSpot(yMin = -1e9, yMax = 1e9): Point | null {
    let best = -1;
    let bv = 0;
    const g = this.g;
    for (let k = 0; k < g.cells.length; k += 3) {
      const i = g.cells[k];
      const cy = g.oy + (Math.floor(i / g.cols) + 0.5) * g.cs;
      if (cy < yMin || cy > yMax) continue;
      const v = this.mud.amt[i] + this.film.amt[i] * 0.6 + this.foam.amt[i] * 0.5 + (this.dull ? this.dull.amt[i] * 0.6 : 0);
      if (v > bv) {
        bv = v;
        best = i;
      }
    }
    for (const o of this.objects) if (this.blocking(o) && o.kind !== 'ladybug' && o.y > yMin && o.y < yMax) return [o.x, o.y];
    return best >= 0 && bv > 0.05 ? this.cellXY(best) : null;
  }

  /** Up to `max` spots that still need work: grime objects, then the most visible residue of each unfinished part. */
  remainingSpots(yMin: number, yMax: number, max = 3): Point[] {
    const out: Point[] = [];
    for (const o of this.objects) {
      if (out.length >= max) break;
      if (this.blocking(o) && o.kind !== 'ladybug' && o.y > yMin && o.y < yMax) out.push([o.x, o.y]);
    }
    for (const P of this.parts) {
      if (out.length >= max) break;
      if (P.done || !P.list.length) continue;
      let best = -1;
      let bv = 0.02;
      for (const i of P.list) {
        const v = visibleAmt(this.mud, i) + visibleAmt(this.film, i) * 0.6 + this.foam.amt[i] * 0.6 + (this.dull ? visibleAmt(this.dull, i) * 1.5 : 0);
        if (v > bv) {
          bv = v;
          best = i;
        }
      }
      if (best >= 0) {
        const [x, y] = this.cellXY(best);
        if (y > yMin && y < yMax) out.push([x, y]);
      }
    }
    return out;
  }
}
