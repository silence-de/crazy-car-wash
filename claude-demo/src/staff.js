// v3 staff: animal employees who wash the car in their bay on their own (docs/game-design-v0.4-shop-boss.md).
// Each knows a few tools; dirt they cannot handle is left for the boss or a colleague, and the bay
// asks for help. They wash like the v2 nozzle's autopilot, in car units, without touching the screen.
import { store, toolStats, toolUnlocked } from './save.js';

export const STAFF = [
  { id: 'duck', species: 'duck', color: '#FFD95A', name: '鸭鸭', unlock: 1, tools: ['water'], skill: '冲水' },
  { id: 'dog', species: 'dog', color: '#E3A35F', name: '狗狗', unlock: 1, tools: ['water'], skill: '冲水' },
  { id: 'cat', species: 'cat', color: '#F4A259', name: '猫猫', unlock: 2, tools: ['water', 'scraper'], skill: '冲水 · 撕广告 · 刮泥块' },
  { id: 'rabbit', species: 'rabbit', color: '#F7F2EC', name: '兔兔', unlock: 3, tools: ['water', 'foam'], skill: '冲水 · 泡沫软化' },
  { id: 'bear', species: 'bear', color: '#A9744F', name: '熊熊', unlock: 5, tools: ['water', 'polisher'], skill: '冲水 · 抛光' },
];

export const staffUnlocked = () => STAFF.filter((s) => s.unlock <= store.s.level);

/** What each tool is called when a bay asks for it. */
export const NEED_TEXT = { scraper: '要刮刀', foam: '要泡沫', polisher: '要抛光' };

/** Share of the boss's base tool power an employee works at; staff training adds to it. */
export const staffPower = () => 0.45 * (1 + 0.1 * (store.s.upgrades.apprentice || 0));

/** The tool a grime object needs, or null when water is enough. */
function toolFor(o) {
  if (o.kind === 'sticker' || o.kind === 'caked') return 'scraper';
  if ((o.kind === 'poop' || o.kind === 'oil') && !o.softened) return 'foam';
  return null;
}

export class Worker {
  constructor(def) {
    this.def = def;
    this.car = null;
    this.x = 0;
    this.y = 0;
    this.px = 0;
    this.py = 0;
    this.heading = -Math.PI / 2;
    this.goal = null;
    this.pickT = 0;
    this.tool = 'water';
    /** The tool this bay is waiting for, when only dirt this employee cannot handle is left. */
    this.need = null;
    /** Share of the boss's tool power, when it is not the staff's (the v4 robots set their own). */
    this.power = null;
  }

  can(tool) {
    return tool === 'water' || (this.def.tools.includes(tool) && toolUnlocked(tool));
  }

  /** One frame of washing the car in `bay` (car units throughout). */
  update(bay, dt, time) {
    const car = bay.car;
    const s = bay.carScale;
    if (this.car !== car) {
      // a new car: start at its back
      this.car = car;
      const e = extent(car);
      this.x = this.px = (e.x0 + e.x1) / 2;
      this.y = this.py = e.y1;
      this.goal = null;
      this.need = null;
    }
    this.pickT -= dt;
    if (this.pickT <= 0) {
      this.pickT = 0.25;
      this.goal = this.pickSpot(car, s);
      this.need = this.goal ? null : this.neededTool(car);
    }
    if (!this.goal) return;
    // scrub around the spot, moving at about 130 screen pixels a second
    const tx = this.goal[0] + (Math.cos(time * 8.7 + this.def.unlock) * 12) / s;
    const ty = this.goal[1] + (Math.sin(time * 10.9 + this.def.unlock) * 10) / s;
    const dx = tx - this.x;
    const dy = ty - this.y;
    const d = Math.hypot(dx, dy);
    const step = Math.min(d, (130 / s) * dt);
    if (d > 1e-3) {
      this.px = this.x;
      this.py = this.y;
      this.x += (dx / d) * step;
      this.y += (dy / d) * step;
      if (step > 0.5 / s) this.heading = Math.atan2(dy, dx);
    }
    this.wash(car, s, dt);
  }

  // Staff share the shop's tools (so tool upgrades help them too) at a fraction of the boss's power.
  wash(car, s, dt) {
    const st = toolStats();
    const k = this.power ?? staffPower();
    const r = st.waterR / s;
    this.tool = this.toolHere(car, r);
    switch (this.tool) {
      case 'scraper':
        car.scrape(this.px, this.py, this.x, this.y, st.scraperR / s, st.blade * k * 1.6);
        break;
      case 'foam':
        car.foamSpray(this.x, this.y, st.foamR / s, dt, st.foamRate * k);
        break;
      case 'polisher':
        car.polish(this.x, this.y, st.polishR / s, dt, st.polishRate * k);
        break;
      default:
        car.water(this.x, this.y, r, dt, st.waterRate * k);
    }
  }

  toolHere(car, r) {
    for (const o of car.objects) {
      if (o.dead || Math.hypot(o.x - this.x, o.y - this.y) > r + o.r) continue;
      const t = toolFor(o);
      if (t && this.can(t)) return t;
    }
    if (car.dull && this.can('polisher')) {
      const a = around(car, this.x, this.y, r);
      if (a.dull > 0.4 && a.dirt < a.dull * 0.25) return 'polisher';
    }
    return 'water';
  }

  /** The next spot worth scrubbing that this employee can deal with: the most dirt for the least travel. */
  pickSpot(car, s) {
    const g = car.g;
    let best = null;
    let bv = 0;
    for (const o of car.objects) {
      if (!car.blocking(o) || o.kind === 'ladybug') continue;
      const t = toolFor(o);
      if (t && !this.can(t)) continue;
      const v = 3 / (1 + (Math.hypot(o.x - this.x, o.y - this.y) * s) / 150);
      if (v > bv) {
        bv = v;
        best = [o.x, o.y];
      }
    }
    const dull = car.dull && this.can('polisher') ? car.dull : null;
    for (let k = 0; k < g.cells.length; k += 2) {
      const i = g.cells[k];
      const amt = car.mud.amt[i] + car.film.amt[i] * 0.6 + car.foam.amt[i] * 0.4 + (dull ? dull.amt[i] * 0.5 : 0);
      if (amt < 0.06) continue;
      const cx = g.ox + ((i % g.cols) + 0.5) * g.cs;
      const cy = g.oy + (Math.floor(i / g.cols) + 0.5) * g.cs;
      const v = amt / (1 + (Math.hypot(cx - this.x, cy - this.y) * s) / 150);
      if (v > bv) {
        bv = v;
        best = [cx, cy];
      }
    }
    return best;
  }

  /** With nothing left this employee can do: the tool the rest of the car needs. */
  neededTool(car) {
    for (const o of car.objects) {
      if (!car.blocking(o) || o.kind === 'ladybug') continue;
      const t = toolFor(o);
      if (t && !this.can(t)) return t;
    }
    if (car.dull && car.dull.left > 1 && !this.can('polisher')) return 'polisher';
    return null;
  }
}

/** The centres of the car's outermost cells, car units. */
function extent(car) {
  const g = car.g;
  const e = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (const i of g.cells) {
    const x = g.ox + ((i % g.cols) + 0.5) * g.cs;
    const y = g.oy + (Math.floor(i / g.cols) + 0.5) * g.cs;
    e.x0 = Math.min(e.x0, x);
    e.x1 = Math.max(e.x1, x);
    e.y0 = Math.min(e.y0, y);
    e.y1 = Math.max(e.y1, y);
  }
  return e;
}

/** Dirt and dull paint in the cells within r of (x, y), car units. */
function around(car, x, y, r) {
  const g = car.g;
  const c0 = Math.max(0, Math.floor((x - r - g.ox) / g.cs));
  const c1 = Math.min(g.cols - 1, Math.floor((x + r - g.ox) / g.cs));
  const r0 = Math.max(0, Math.floor((y - r - g.oy) / g.cs));
  const r1 = Math.min(g.rows - 1, Math.floor((y + r - g.oy) / g.cs));
  let dirt = 0;
  let dull = 0;
  for (let rr = r0; rr <= r1; rr++) {
    for (let cc = c0; cc <= c1; cc++) {
      const i = rr * g.cols + cc;
      if (!g.inCar[i]) continue;
      dirt += car.mud.amt[i] + car.film.amt[i] + car.foam.amt[i];
      dull += car.dull.amt[i];
    }
  }
  return { dirt, dull };
}
