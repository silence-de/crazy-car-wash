// v7's water-jet feedback. Only the tuned v4-based version constructs this object; every other
// version keeps drawing the original jet in wash.js. Nothing here changes cleaning power -- this is
// purely the read of "fire -> travel -> impact -> splash", with the sound attached to each beat.
import { sound } from './audio.js';
import { clamp, TAU } from './util.js';

/** Intensity bands: a light rinse, a real hit on mud, and a heavy break-up. */
const band = (v) => (v < 0.34 ? 0 : v < 0.72 ? 1 : 2);

export class JetFx {
  constructor(scene) {
    this.sc = scene;
    this.reset();
  }

  reset() {
    this.active = false;
    this.age = 0;
    this.hit = 0;
    this.impact = 0;
    this.impactR = 0;
    this.splashT = 0;
    this.lastBand = -1;
    this.muzzle = 0;
    this.rings = [];
  }

  /** One frame of spraying. `removed`/`rinsed` are what the water actually did to the car. */
  frame(o) {
    if (!o.down || o.tool !== 'water') {
      if (this.active) this.stop();
      return;
    }
    const dt = o.dt;
    if (!this.active) {
      this.active = true;
      this.age = 0;
      this.muzzle = 1;
      this.hit = 0;
      this.impact = 0;
      this.rings.length = 0;
      this.splashT = 0.06; // the first splash trails the muzzle flash instead of stacking on it
      // quiet valve + pressure push: the sound of *starting*, not of hitting anything
      sound.jetStart({ rush: !!o.rush, auto: !!o.auto });
    }
    this.age += dt;
    this.muzzle = Math.max(0, this.muzzle - dt * 7);

    // Normalised so a normal pass sits in the light/mid band and the first bite into thick mud
    // reaches the heavy band -- the whole point of grading the visual and audio feedback.
    const raw = clamp((o.removed + o.rinsed * 0.25) / 1.3, 0, 1);
    this.hit += (raw - this.hit) * (1 - Math.exp(-dt * 11));
    this.impact = Math.max(0, this.impact - dt * 2.6);
    const b = band(raw);
    if (raw > 0.1 && (b > this.lastBand || this.impact < 0.2)) {
      this.impact = Math.max(this.impact, 0.35 + raw * 0.65);
      this.impactR = 0;
      this.rings.push({ t: 0, weight: raw });
      if (this.rings.length > 4) this.rings.shift();
    }
    this.lastBand = raw > 0.1 ? b : -1;
    for (const r of this.rings) r.t += dt;
    this.rings = this.rings.filter((r) => r.t < 0.42);

    // Continuous hiss tracks contact strength instead of flipping between two fixed presets.
    sound.loopLevel('water', 0.26 + 0.16 * this.hit + (o.rush ? 0.07 : 0), {
      dirty: raw > 0.08,
      rush: !!o.rush,
      intensity: this.hit,
      contact: raw > 0.4,
      soft: true,
    });
    // A short, graded "water lands on dirt" tick, gated inside audio.js so it never machine-guns.
    if (raw > 0.05) sound.jetHit(raw);

    // Splash is its own beat, slightly after the impact. Light/medium/heavy spawn different amounts.
    this.splashT -= dt;
    if (this.splashT <= 0 && raw > 0.03) {
      this.splashT = 0.052 + (1 - raw) * 0.05;
      this.spawnSplash(o.x, o.y, o.r, raw, !!o.rush);
      sound.splash(raw, !!o.rush);
    }
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.hit = 0;
    this.impact = 0;
    this.muzzle = 0;
    this.rings.length = 0;
    sound.jetStop();
  }

  /** The three-tier water splash. Uses only the existing particle kinds. */
  spawnSplash(x, y, r, weight, rush) {
    const fx = this.sc.game.particles;
    const rng = this.sc.rng;
    const b = band(weight);
    const n = [4, 9, 16][b];
    const tint = rush ? ['#FFD35C', '#BDEBFF', '#F7A8C4'] : ['#E6F8FF', '#BDEBFF', '#9ED8F5'];
    for (let i = 0; i < n; i++) {
      const a = rng.range(-Math.PI * 0.95, -Math.PI * 0.05) + rng.range(-0.45, 0.45);
      const sp = rng.range(90, 190) * (0.7 + weight * 0.8);
      fx.spawn({
        kind: 'drop',
        x: x + rng.range(-r * 0.5, r * 0.5),
        y: y + rng.range(-r * 0.4, r * 0.4),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - rng.range(20, 80),
        g: 520,
        size: rng.range(1.6, b === 2 ? 4.2 : 3),
        color: rng.pick(tint),
        life: rng.range(0.2, 0.42),
        drag: 4.5,
      });
    }
    // Fine mist sits behind the droplets so the splash has depth instead of being one flat ring.
    if (b >= 1) fx.spawn({ kind: 'mist', x, y, size: r * (0.9 + weight * 0.5), grow: 26 + weight * 26, color: 'rgba(230,248,255,0.30)', life: 0.3, drag: 0 });
    if (b >= 1) fx.spawn({ kind: 'ring', x, y, size: r * 0.45, grow: r * (1.4 + weight), color: '#FFFFFF', life: 0.26, drag: 0 });
    if (b === 2) {
      fx.spawn({ kind: 'ring', x, y, size: r * 0.25, grow: r * 2.5, color: '#BDEBFF', life: 0.34, drag: 0 });
      for (let i = 0; i < 4; i++) {
        fx.spawn({ kind: 'shine', x: x + rng.range(-r, r), y: y + rng.range(-r, r), size: rng.range(3, 6), color: '#FFFFFF', life: 0.32 });
      }
    }
  }

  /**
   * Replaces the single flat jet + crown in drawTool with four readable layers.
   * o: { x, y, r, nx, ny, px, py, t, rush } -- nx/ny is the lance muzzle, px/py its perpendicular.
   */
  draw(ctx, o) {
    const { x, y, r, nx, ny, px, py, t, rush } = o;
    const hit = this.hit;
    const startK = clamp(this.age / 0.09); // the column grows out of the muzzle over 90ms
    const ex = nx + (x - nx) * startK;
    const ey = ny + (y - ny) * startK;
    const wob = Math.sin(t * 34) * 0.035;

    ctx.save();
    ctx.lineCap = 'round';

    // 1. soft atomised cone around the whole jet
    const halo = ctx.createLinearGradient(nx, ny, x, y);
    halo.addColorStop(0, 'rgba(190,231,255,0.34)');
    halo.addColorStop(1, 'rgba(150,215,245,0.10)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.moveTo(nx + px * 5, ny + py * 5);
    ctx.lineTo(ex + px * r * (0.95 + wob), ey + py * r * (0.95 + wob));
    ctx.lineTo(ex - px * r * (0.95 + wob), ey - py * r * (0.95 + wob));
    ctx.lineTo(nx - px * 5, ny - py * 5);
    ctx.closePath();
    ctx.fill();

    // 2. the body of the column
    const body = ctx.createLinearGradient(nx, ny, x, y);
    body.addColorStop(0, 'rgba(232,249,255,0.98)');
    body.addColorStop(0.55, rush ? 'rgba(255,222,150,0.78)' : 'rgba(174,224,248,0.74)');
    body.addColorStop(1, 'rgba(120,199,236,0.34)');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(nx + px * 3.5, ny + py * 3.5);
    ctx.lineTo(ex + px * r * 0.6, ey + py * r * 0.6);
    ctx.lineTo(ex - px * r * 0.6, ey - py * r * 0.6);
    ctx.lineTo(nx - px * 3.5, ny - py * 3.5);
    ctx.closePath();
    ctx.fill();

    // 3. bright inner core + travelling streaks
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = Math.max(2, r * 0.13);
    ctx.setLineDash([9, 13]);
    ctx.lineDashOffset = -t * 980;
    ctx.beginPath();
    ctx.moveTo(nx, ny);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = -1; i <= 1; i += 2) {
      ctx.strokeStyle = rush ? 'rgba(255,214,120,0.75)' : 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(nx + px * i * r * 0.12, ny + py * i * r * 0.12);
      ctx.lineTo(ex + px * i * r * 0.34, ey + py * i * r * 0.34);
      ctx.stroke();
    }

    // 4. muzzle flash: a short cone + pressure puff, only while the trigger goes down
    if (this.muzzle > 0) {
      ctx.globalAlpha = this.muzzle;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.moveTo(nx + px * 6, ny + py * 6);
      ctx.lineTo(nx + (x - nx) * 0.13 + px * 2, ny + (y - ny) * 0.13 + py * 2);
      ctx.lineTo(nx + (x - nx) * 0.13 - px * 2, ny + (y - ny) * 0.13 - py * 2);
      ctx.lineTo(nx - px * 6, ny - py * 6);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // 5. impact: wet halo, bright core, then expanding rings that carry the hit strength
    const glow = ctx.createRadialGradient(x, y, 1, x, y, r * 1.15);
    glow.addColorStop(0, `rgba(255,255,255,${0.32 + hit * 0.36})`);
    glow.addColorStop(0.55, `rgba(180,231,255,${0.16 + hit * 0.18})`);
    glow.addColorStop(1, 'rgba(150,215,245,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.15, 0, TAU);
    ctx.fill();

    ctx.fillStyle = `rgba(255,255,255,${0.45 + hit * 0.4})`;
    ctx.beginPath();
    ctx.arc(x, y, r * (0.24 + hit * 0.2), 0, TAU);
    ctx.fill();

    ctx.strokeStyle = `rgba(255,255,255,${0.55 + hit * 0.4})`;
    ctx.lineWidth = 2 + hit * 1.6;
    ctx.beginPath();
    ctx.arc(x, y, r * (0.88 + Math.sin(t * 40) * 0.04), 0, TAU);
    ctx.stroke();
    for (const ring of this.rings) {
      const k = ring.t / 0.42;
      ctx.globalAlpha = (1 - k) * (0.35 + ring.weight * 0.5);
      ctx.strokeStyle = rush ? '#FFD35C' : '#DFF4FF';
      ctx.lineWidth = 2.4 * (1 - k) + 0.6;
      ctx.beginPath();
      ctx.arc(x, y, r * (0.5 + k * (1.5 + ring.weight)), 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 6. splash crown: more, longer spokes when the water is really cutting into mud
    const spokes = 10 + Math.round(hit * 12);
    ctx.strokeStyle = `rgba(255,255,255,${0.7 + hit * 0.28})`;
    ctx.lineWidth = 1.8 + hit;
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * TAU + t * 2.4;
      const r0 = r * 0.84;
      const r1 = r * (1.04 + hit * 0.34 + Math.sin(t * 26 + i * 2.1) * 0.07);
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
      ctx.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.restore();
  }
}
