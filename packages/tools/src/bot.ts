// The balance bot from the v0.3 calibration (it played the web prototype through a headless browser),
// ported to play @ccw/core's BusinessDay directly. It moves one finger at a limited speed, picks the
// right tool for each kind of grime and scrubs the dirtiest spot near the finger. Skill 1 is a quick,
// precise player; lower skill moves slower, aims worse, sometimes scrubs a random spot, and hesitates
// when switching tools. 0.55 was the "human-like" player.
import { toolUnlocked, type BusinessDay, type DirtObject, type Point, type Rng, type ToolId } from '@ccw/core';

export interface BotOptions {
  skill: number;
  /** At closing time short of the goal: spend time cards, then one ad extension. */
  useProps: boolean;
  useAds: boolean;
  /** The bot's own randomness (aim noise, random spots). */
  rng: Rng;
}

interface Plan {
  tool: ToolId;
  obj?: DirtObject;
  pos?: Point;
  /** Wiggle around the target, in screen pixels. */
  amp: number;
  noise?: Point;
}

/** Screen pixels per second the finger moves at skill 1. */
const FINGER_SPEED = 820;

export class Bot {
  readonly ptr = { x: 200, y: 400, down: false };
  /** Cars (or long-vehicle sections) where the bot found nothing to do for 5 s although they were not done. */
  readonly stalls: string[] = [];
  private plan: Plan | null = null;
  private planT = 0;
  private clock = 0;
  private toolWait = 0;
  private bayT = 0;
  private idleT = 0;

  constructor(readonly opts: BotOptions) {}

  private release(day: BusinessDay): void {
    if (!this.ptr.down) return;
    day.pointerUp();
    this.ptr.down = false;
  }

  /** One frame of input; call before day.update(dt). `dt` is game time. */
  step(day: BusinessDay, dt: number): void {
    this.clock += dt;
    // the game lets go of the finger itself at closing time, between sections and when a car is done
    if (this.ptr.down && !day.pointer.down) this.ptr.down = false;
    const b = day.bay;
    const car = b.car;
    if (day.ended || day.closing || b.state !== 'washing' || !car || !b.layout) {
      this.release(day);
      this.plan = null;
      this.idleT = 0;
      return;
    }
    const skill = this.opts.skill;
    // look after another bay once its car is clearly further along
    this.bayT -= dt;
    if (this.bayT <= 0 && day.bays.length > 1) {
      this.bayT = 1.5;
      let best = -1;
      let bp = car.progress() + 0.3;
      day.bays.forEach((o, i) => {
        if (i !== day.active && o.state === 'washing' && o.car && o.car.progress() > bp) {
          bp = o.car.progress();
          best = i;
        }
      });
      if (best >= 0) {
        this.release(day);
        day.switchBay(best);
        this.plan = null;
        return;
      }
    }
    this.planT -= dt;
    if (!this.plan || this.planT <= 0 || this.plan.obj?.dead) {
      const rnd = (): number => this.opts.rng.next();
      this.plan = this.choose(day);
      this.planT = 0.3 / skill;
      if (this.plan && skill < 1) {
        this.plan.noise = [(rnd() - 0.5) * (1 - skill) * 160, (rnd() - 0.5) * (1 - skill) * 160];
        if (this.plan.pos && rnd() < (1 - skill) * 0.6) {
          const s = b.layout.s;
          this.plan.pos = [b.carPos.x + (rnd() - 0.5) * car.g.W * s, b.carPos.y + (rnd() - 0.5) * car.g.L * s * 0.8];
        }
      }
      if (this.plan && day.tool !== this.plan.tool) {
        this.release(day);
        day.selectTool(this.plan.tool);
        this.planT = 0.35 / skill;
        this.toolWait = (1 - skill) * 1.2;
        return;
      }
    }
    if (!this.plan) {
      this.idleT += dt;
      const key = `${day.day}:${b.cur?.id}:${b.segIdx}`;
      if (this.idleT > 5 && this.stalls[this.stalls.length - 1] !== key) this.stalls.push(key);
      return;
    }
    this.idleT = 0;
    if (this.toolWait > 0) {
      this.toolWait -= dt;
      return;
    }
    let [gx, gy] = this.plan.obj ? day.toScreen(b, this.plan.obj.x, this.plan.obj.y) : this.plan.pos!;
    if (this.plan.noise) {
      gx += this.plan.noise[0];
      gy += this.plan.noise[1];
    }
    gx += Math.sin(this.clock * 13) * this.plan.amp;
    gy += Math.cos(this.clock * 9.5) * this.plan.amp * 0.7;
    const maxStep = FINGER_SPEED * skill * dt;
    const dx = gx - this.ptr.x;
    const dy = gy - this.ptr.y;
    const d = Math.hypot(dx, dy);
    if (d > maxStep) {
      this.ptr.x += (dx / d) * maxStep;
      this.ptr.y += (dy / d) * maxStep;
    } else {
      this.ptr.x = gx;
      this.ptr.y = gy;
    }
    if (!this.ptr.down) {
      day.pointerDown(this.ptr.x, this.ptr.y);
      this.ptr.down = true;
    } else day.pointerMove(this.ptr.x, this.ptr.y);
  }

  private choose(day: BusinessDay): Plan | null {
    const b = day.bay;
    const car = b.car!;
    const s = day.save;
    const [vy0, vy1] = day.visibleRange(b);
    const objs = car.objects.filter((o) => !o.dead && o.kind !== 'treasure' && o.y > vy0 && o.y < vy1);
    const near = (list: DirtObject[]): DirtObject => {
      let best = list[0];
      let bd = 1e9;
      for (const o of list) {
        const [sx, sy] = day.toScreen(b, o.x, o.y);
        const d = Math.hypot(sx - this.ptr.x, sy - this.ptr.y);
        if (d < bd) {
          bd = d;
          best = o;
        }
      }
      return best;
    };
    const foam = toolUnlocked(s, 'foam');
    const unsoft = objs.filter((o) => (o.kind === 'poop' || o.kind === 'oil') && !o.softened);
    if (unsoft.length && foam) return { tool: 'foam', obj: near(unsoft), amp: 14 };
    const scrape = objs.filter((o) => o.kind === 'sticker' || o.kind === 'caked');
    if (scrape.length && toolUnlocked(s, 'scraper')) return { tool: 'scraper', obj: near(scrape), amp: 34 };
    const soft = objs.filter((o) => (o.kind === 'poop' || o.kind === 'oil') && (o.softened || !foam));
    if (soft.length) return { tool: 'water', obj: near(soft), amp: 10 };
    const spot = this.dirtiest(day, false);
    if (spot) return { tool: 'water', pos: spot, amp: 30 };
    const bugs = objs.filter((o) => o.kind === 'ladybug' && o.state !== 'fly');
    if (bugs.length) return { tool: 'water', obj: near(bugs), amp: 6 };
    const leaves = objs.filter((o) => o.kind === 'leaf');
    if (leaves.length) return { tool: 'water', obj: near(leaves), amp: 4 };
    if (car.dull && car.dull.left > 0.3) {
      const p = this.dirtiest(day, true);
      if (p) return { tool: 'polisher', pos: p, amp: 30 };
    }
    return null;
  }

  /** The spot worth scrubbing most, weighing dirt against how far the finger has to travel. */
  private dirtiest(day: BusinessDay, dull: boolean): Point | null {
    const b = day.bay;
    const car = b.car!;
    const g = car.g;
    const [y0, y1] = day.visibleRange(b);
    let best = -1;
    let bs = 0;
    for (let k = 0; k < g.cells.length; k += dull ? 1 : 3) {
      const i = g.cells[k];
      const [cx, cy] = car.cellXY(i);
      if (cy < y0 || cy > y1) continue;
      const v = dull
        ? car.mud.ratio(i) <= 0.35 && car.film.ratio(i) <= 0.35 && car.foam.amt[i] <= 0.35
          ? car.dull!.amt[i]
          : 0
        : car.mud.amt[i] + car.film.amt[i] * 0.7 + car.foam.amt[i] * 0.8;
      if (v < (dull ? 0.02 : 0.03)) continue;
      const [sx, sy] = day.toScreen(b, cx, cy);
      const score = v / (1 + Math.hypot(sx - this.ptr.x, sy - this.ptr.y) / 120);
      if (score > bs) {
        bs = score;
        best = i;
      }
    }
    if (best < 0) return null;
    const [cx, cy] = car.cellXY(best);
    return day.toScreen(b, cx, cy);
  }
}
