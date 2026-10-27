// The self-driving nozzle ("泡泡") behind the tap-and-steer controls. It moves over the car on its own
// and the player only points it: tap the car to send it somewhere, or drag anywhere on the screen to
// steer it like a floating joystick. Let go and it keeps its heading for a moment, then heads for the
// nearest dirt by itself at a slower pace, so looking away from the phone for a few seconds costs little.
//
// The nozzle drives the scene's pointer: the wash code sprays wherever the nozzle is, so everything that
// follows the finger in the old controls (coins, the 连洗 counter, splashes) follows the nozzle instead.
// Positions are screen pixels; spots on the car are kept in car units so they stay put when it moves.
import { toolUnlocked } from './save.js';
import { clamp } from './util.js';

/** A press shorter than this (ms) that barely moved is a tap. */
const TAP_MS = 320;
const TAP_SLOP = 14;
/** Joystick radius in pixels: dragging this far from where the finger landed is full speed. */
export const STICK_R = 56;
/** Seconds the nozzle keeps the player's heading after a steer before the autopilot takes over. */
const CRUISE_T = 0.9;
/** Longest it scrubs around a tapped spot before moving on. */
const WORK_T = 2.6;
/** The autopilot sprays at this share of the player's rate: pointing it yourself is faster. */
export const AUTO_RATE = 0.5;

export class Nozzle {
  constructor(scene) {
    this.scene = scene;
    this.finger = null;
    this.car = null;
    this.reset();
  }

  /** Forgets the current car: the next frame puts the nozzle at the back of whatever car is in the bay. */
  reset() {
    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.heading = -Math.PI / 2;
    this.mode = 'auto';
    this.modeT = 0;
    this.target = null;
    this.work = null;
    this.goal = null;
    this.pickT = 0;
    this.placed = false;
    this.wantTool = null;
    this.wantT = 0;
    this.manualT = 0;
    this.taps = [];
  }

  setMode(mode) {
    this.mode = mode;
    this.modeT = 0;
    this.goal = null;
    this.pickT = 0;
  }

  // ---------------------------------------------------------------- input

  down(x, y, id) {
    if (this.finger) return;
    this.finger = { id, x, y, ax: x, ay: y, t0: performance.now(), moved: false };
  }

  move(x, y, id) {
    const f = this.finger;
    if (!f || id !== f.id) return;
    f.x = x;
    f.y = y;
    const dx = x - f.ax;
    const dy = y - f.ay;
    const d = Math.hypot(dx, dy);
    if (!f.moved && d > TAP_SLOP) {
      f.moved = true;
      this.setMode('steer');
    }
    // the joystick's base follows a finger that runs past its edge
    if (d > STICK_R) {
      f.ax = x - (dx / d) * STICK_R;
      f.ay = y - (dy / d) * STICK_R;
    }
  }

  up(id) {
    const f = this.finger;
    if (!f || id !== f.id) return;
    this.finger = null;
    if (f.moved) this.setMode('cruise');
    else if (performance.now() - f.t0 < TAP_MS) this.tap(f.x, f.y);
  }

  /** The game let go of the screen (pause, end of a car): drop the finger without counting a tap. */
  cancel() {
    this.finger = null;
    if (this.mode === 'steer') this.setMode('cruise');
  }

  tap(x, y) {
    const sc = this.scene;
    if (!sc.car || sc.state !== 'washing') return;
    const b = this.bounds();
    const tx = clamp(x, b.l, b.r);
    const ty = clamp(y, b.t, b.b);
    this.target = sc.toCar(tx, ty);
    this.work = null;
    this.setMode('seek');
    this.taps.push({ x: tx, y: ty, t: 0 });
  }

  /** Joystick base and knob while the player steers, for drawing. */
  stick() {
    const f = this.finger;
    if (!f || !f.moved) return null;
    const dx = f.x - f.ax;
    const dy = f.y - f.ay;
    const d = Math.hypot(dx, dy);
    const k = d > STICK_R ? STICK_R / d : 1;
    return { x: f.ax, y: f.ay, kx: f.ax + dx * k, ky: f.ay + dy * k };
  }

  /** Where the player sent it, in screen pixels, while it is still on the way or scrubbing there. */
  targetOnScreen() {
    if (!this.target || (this.mode !== 'seek' && this.mode !== 'work')) return null;
    return this.scene.toScreen(...this.target);
  }

  // ---------------------------------------------------------------- per frame

  /** Where the car can get dirty (the centres of its outermost cells), in car units. */
  extent() {
    const car = this.scene.car;
    if (this.extentOf === car) return this.ext;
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
    this.extentOf = car;
    this.ext = e;
    return e;
  }

  /** The dirtiable area on screen, clipped to the bay for long vehicles. */
  bounds() {
    const sc = this.scene;
    const e = this.extent();
    const [l, t] = sc.toScreen(e.x0, e.y0);
    const [r, b] = sc.toScreen(e.x1, e.y1);
    const bay = sc.ui.bayRect();
    const bt = Math.max(t, bay.top + 8);
    const bb = Math.min(b, bay.bottom - 8);
    return bt < bb ? { l, r, t: bt, b: bb } : { l, r, t, b };
  }

  /** Moves the nozzle for one frame of washing and points the scene's pointer at it. */
  update(dt) {
    const sc = this.scene;
    const b = this.bounds();
    if (this.car !== sc.car || !this.placed) {
      // a new car: start at its back, heading for the front
      this.reset();
      this.car = sc.car;
      this.placed = true;
      this.x = (b.l + b.r) / 2;
      this.y = b.b - (b.b - b.t) * 0.12;
      const p = sc.pointer;
      p.x = p.px = this.x;
      p.y = p.py = this.y;
    }
    // a finger that was already steering when the car changed keeps steering
    if (this.finger?.moved && this.mode !== 'steer') this.setMode('steer');
    this.modeT += dt;
    for (const t of this.taps) t.t += dt;
    this.taps = this.taps.filter((t) => t.t < 0.45);

    let want = null;
    let speed = 0;
    let agility = 8;
    switch (this.mode) {
      case 'steer': {
        const f = this.finger;
        if (!f) {
          this.setMode('cruise');
          break;
        }
        const dx = f.x - f.ax;
        const dy = f.y - f.ay;
        const d = Math.hypot(dx, dy);
        if (d > 6) want = Math.atan2(dy, dx);
        speed = 150 + 190 * clamp(d / STICK_R);
        agility = 12;
        break;
      }
      case 'cruise':
        if (this.modeT > CRUISE_T) this.setMode('auto');
        break;
      case 'seek': {
        const [tx, ty] = sc.toScreen(...this.target);
        const d = Math.hypot(tx - this.x, ty - this.y);
        if (d < 10) {
          this.work = { x: this.target[0], y: this.target[1] };
          this.setMode('work');
          break;
        }
        want = Math.atan2(ty - this.y, tx - this.x);
        speed = Math.min(330, 90 + d * 6);
        agility = 9;
        break;
      }
      default: {
        // work (scrub around the tapped spot) and auto (find dirt anywhere) both chase a spot that is
        // picked again a few times a second, wobbling around it so the spray scrubs instead of parking
        this.pickT -= dt;
        if (this.pickT <= 0) {
          this.pickT = 0.2;
          this.goal = this.pickSpot();
        }
        if (this.mode === 'work' && (!this.goal || this.modeT > WORK_T)) {
          this.setMode('auto');
          this.target = null;
          break;
        }
        if (!this.goal) {
          speed = 70;
          agility = 2;
          break;
        }
        const working = this.mode === 'work';
        const [gx, gy] = sc.toScreen(...this.goal);
        const wob = working ? 14 : 10;
        const tx = gx + Math.cos(sc.time * 9.3) * wob;
        const ty = gy + Math.sin(sc.time * 11.7) * wob * 0.8;
        const d = Math.hypot(tx - this.x, ty - this.y);
        want = Math.atan2(ty - this.y, tx - this.x);
        speed = working ? Math.min(230, 70 + d * 5) : Math.min(140, 50 + d * 4);
        agility = working ? 10 : 5;
      }
    }

    // velocity eases toward the wanted one; cruising keeps its velocity at a fixed speed
    if (this.mode === 'cruise') {
      const v = Math.hypot(this.vx, this.vy) || 1;
      this.vx = (this.vx / v) * 260;
      this.vy = (this.vy / v) * 260;
    } else {
      const dvx = want === null ? 0 : Math.cos(want) * speed;
      const dvy = want === null ? 0 : Math.sin(want) * speed;
      const k = 1 - Math.exp(-dt * agility);
      this.vx += (dvx - this.vx) * k;
      this.vy += (dvy - this.vy) * k;
    }
    let nx = this.x + this.vx * dt;
    let ny = this.y + this.vy * dt;
    // stay on the car: cruising bounces off the edge, everything else slides along it
    const bounce = this.mode === 'cruise';
    if (nx < b.l || nx > b.r) {
      nx = clamp(nx, b.l, b.r);
      this.vx = bounce ? -this.vx : 0;
    }
    if (ny < b.t || ny > b.b) {
      ny = clamp(ny, b.t, b.b);
      this.vy = bounce ? -this.vy : 0;
    }
    this.x = nx;
    this.y = ny;
    if (Math.hypot(this.vx, this.vy) > 20) this.heading = Math.atan2(this.vy, this.vx);

    const p = sc.pointer;
    p.down = true;
    p.x = this.x;
    p.y = this.y;
    sc.sprayMul = this.mode === 'auto' ? AUTO_RATE : 1;
    // a longer 连洗 streak widens the spray, like the snake growing
    sc.sprayRMul = 1 + Math.min(0.35, sc.flow.n / 140);
    this.autoTool(dt);
  }

  /**
   * The next spot to scrub, in car units: the most dirt for the least travel. While working a tapped
   * spot only the area around it counts; grime objects (stickers, droppings) weigh more than plain dirt.
   */
  pickSpot() {
    const sc = this.scene;
    const car = sc.car;
    const g = car.g;
    const s = sc.carScale;
    const [vy0, vy1] = sc.visibleRange();
    const [nx, ny] = sc.toCar(this.x, this.y);
    const w = this.mode === 'work' ? this.work : null;
    const R = w ? (sc.stats.waterR * 2.4) / s : Infinity;
    const near = w ? 400 : 150;
    let best = null;
    let bv = 0;
    for (const o of car.objects) {
      if (!car.blocking(o) || o.kind === 'ladybug' || o.y < vy0 || o.y > vy1) continue;
      if (w && Math.hypot(o.x - w.x, o.y - w.y) > R + o.r) continue;
      const v = 3 / (1 + (Math.hypot(o.x - nx, o.y - ny) * s) / near);
      if (v > bv) {
        bv = v;
        best = [o.x, o.y];
      }
    }
    const dull = car.dull && toolUnlocked('polisher') ? car.dull : null;
    for (let k = 0; k < g.cells.length; k += 2) {
      const i = g.cells[k];
      const cx = g.ox + ((i % g.cols) + 0.5) * g.cs;
      const cy = g.oy + (Math.floor(i / g.cols) + 0.5) * g.cs;
      if (cy < vy0 || cy > vy1) continue;
      if (w && Math.hypot(cx - w.x, cy - w.y) > R) continue;
      const amt = car.mud.amt[i] + car.film.amt[i] * 0.6 + car.foam.amt[i] * 0.4 + (dull ? dull.amt[i] * 0.5 : 0);
      if (amt < 0.06) continue;
      const v = amt / (1 + (Math.hypot(cx - nx, cy - ny) * s) / near);
      if (v > bv) {
        bv = v;
        best = [cx, cy];
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- tools

  /** Switches to the tool for whatever is under the nozzle, unless the player picked one a moment ago. */
  autoTool(dt) {
    const sc = this.scene;
    if (this.manualT > 0) {
      this.manualT -= dt;
      return;
    }
    const want = this.toolHere();
    if (want === sc.tool) {
      this.wantTool = null;
      return;
    }
    if (want !== this.wantTool) {
      this.wantTool = want;
      this.wantT = 0;
    }
    this.wantT += dt;
    if (this.wantT >= 0.12) sc.setTool(want);
  }

  toolHere() {
    const sc = this.scene;
    const car = sc.car;
    const s = sc.carScale;
    const [x, y] = sc.toCar(this.x, this.y);
    const r = sc.stats.waterR / s;
    for (const o of car.objects) {
      if (o.dead || Math.hypot(o.x - x, o.y - y) > r + o.r) continue;
      if ((o.kind === 'sticker' || o.kind === 'caked') && toolUnlocked('scraper')) return 'scraper';
      if ((o.kind === 'poop' || o.kind === 'oil') && !o.softened && toolUnlocked('foam')) return 'foam';
    }
    if (car.dull && toolUnlocked('polisher')) {
      // polish where the paint is already rinsed but still dull
      const a = this.around(x, y, r);
      if (a.dull > 0.4 && a.dirt < a.dull * 0.25) return 'polisher';
    }
    return 'water';
  }

  /** Dirt and dull paint in the cells within r of (x, y), car units. */
  around(x, y, r) {
    const car = this.scene.car;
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
}
