// Screen-space juice: pooled particles, floating text and coins that fly to the wallet.
import { clamp, easeOutBack, easeInOutCubic, TAU } from './util.js';
import { drawLeafShape, drawCoin } from './dirt.js';
import { star } from './avatar.js';

const RAINBOW = ['#FF7F66', '#FFD35C', '#6ED3A3', '#67C2EE', '#A894EE', '#F49AC0'];

export class Particles {
  constructor(max = 900) {
    this.pool = Array.from({ length: max }, () => ({ alive: false }));
    this.cursor = 0;
  }

  spawn(o) {
    const pool = this.pool;
    let p = null;
    for (let k = 0; k < pool.length; k++) {
      const i = (this.cursor + k) % pool.length;
      if (!pool[i].alive) {
        p = pool[i];
        this.cursor = (i + 1) % pool.length;
        break;
      }
    }
    if (!p) {
      p = pool[this.cursor];
      this.cursor = (this.cursor + 1) % pool.length;
    }
    p.alive = true;
    p.x = o.x;
    p.y = o.y;
    p.vx = o.vx || 0;
    p.vy = o.vy || 0;
    p.life = p.max = o.life || 0.6;
    p.size = o.size || 4;
    p.color = o.color || '#fff';
    p.kind = o.kind || 'drop';
    p.rot = o.rot || 0;
    p.vr = o.vr || 0;
    p.g = o.g || 0;
    p.drag = o.drag === undefined ? 2 : o.drag;
    p.grow = o.grow || 0;
    p.data = o.data || null;
    p.alpha = o.alpha === undefined ? 1 : o.alpha;
    return p;
  }

  burst(n, base, fn) {
    for (let i = 0; i < n; i++) this.spawn(fn ? { ...base, ...fn(i) } : base);
  }

  update(dt) {
    for (const p of this.pool) {
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        continue;
      }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vy = p.vy * k + p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.size += p.grow * dt;
    }
  }

  render(ctx) {
    for (const p of this.pool) {
      if (!p.alive) continue;
      const t = p.life / p.max;
      ctx.save();
      ctx.globalAlpha = p.alpha * (p.kind === 'spark' || p.kind === 'shine' ? Math.sin(t * Math.PI) : Math.min(1, t * 2.2));
      switch (p.kind) {
        case 'drop': {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.5 + t * 0.5), 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.8)';
          ctx.beginPath();
          ctx.arc(p.x - p.size * 0.25, p.y - p.size * 0.25, p.size * 0.28, 0, TAU);
          ctx.fill();
          break;
        }
        case 'mud': {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, p.size, p.size * 0.8, p.rot, 0, TAU);
          ctx.fill();
          break;
        }
        case 'chunk': {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          const s = p.size;
          ctx.moveTo(-s, -s * 0.6);
          ctx.lineTo(s * 0.7, -s);
          ctx.lineTo(s, s * 0.5);
          ctx.lineTo(-s * 0.4, s);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(40,25,12,0.6)';
          ctx.lineWidth = 1;
          ctx.stroke();
          break;
        }
        case 'bubble': {
          const r = p.size;
          ctx.beginPath();
          ctx.arc(p.x + Math.sin(p.rot) * 3, p.y, r, 0, TAU);
          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          ctx.fill();
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = 'rgba(140,190,215,0.9)';
          ctx.stroke();
          ctx.fillStyle = 'rgba(255,255,255,0.95)';
          ctx.beginPath();
          ctx.arc(p.x + Math.sin(p.rot) * 3 - r * 0.35, p.y - r * 0.35, r * 0.25, 0, TAU);
          ctx.fill();
          break;
        }
        case 'spark':
        case 'shine': {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          star(ctx, 0, 0, p.size * (0.6 + Math.sin(t * Math.PI) * 0.6), p.color);
          break;
        }
        case 'confetti': {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(Math.cos(p.rot * 3), 1);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6);
          break;
        }
        case 'leaf': {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(1 + (1 - t) * 0.3, 1 + (1 - t) * 0.3);
          drawLeafShape(ctx, p.size, p.color);
          break;
        }
        case 'sticker': {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          const s = p.size * (0.6 + 0.4 * t);
          ctx.scale(s, s);
          const o = p.data;
          ctx.fillStyle = 'rgba(30,40,55,0.2)';
          ctx.fillRect(-o.w / 2 + 3, -o.h / 2 + 5, o.w, o.h);
          ctx.fillStyle = o.color;
          ctx.fillRect(-o.w / 2, -o.h / 2, o.w, o.h);
          ctx.fillStyle = o.ink;
          ctx.font = `900 ${Math.min(o.h * 0.42, (o.w * 0.86) / Math.max(2, o.text.length))}px "PingFang SC",sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(o.text, 0, -o.h * 0.12);
          break;
        }
        case 'mist': {
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
          g.addColorStop(0, p.color);
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.fill();
          break;
        }
        case 'ring': {
          ctx.globalAlpha = p.alpha * t;
          ctx.lineWidth = Math.max(1, 4 * t);
          ctx.strokeStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.stroke();
          break;
        }
        case 'puff': {
          ctx.fillStyle = p.color;
          ctx.globalAlpha = p.alpha * t * 0.6;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.fill();
          break;
        }
        case 'heart': {
          ctx.translate(p.x, p.y);
          const s = p.size;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.moveTo(0, s * 0.35);
          ctx.bezierCurveTo(-s, -s * 0.2, -s * 0.5, -s, 0, -s * 0.45);
          ctx.bezierCurveTo(s * 0.5, -s, s, -s * 0.2, 0, s * 0.35);
          ctx.fill();
          break;
        }
        default:
          break;
      }
      ctx.restore();
    }
  }

  clear() {
    for (const p of this.pool) p.alive = false;
  }
}

export const rainbow = (i) => RAINBOW[((i % RAINBOW.length) + RAINBOW.length) % RAINBOW.length];

export class Floaters {
  constructor() {
    this.list = [];
  }
  add(text, x, y, opt = {}) {
    this.list.push({ text, x, y, vy: opt.vy ?? -46, life: opt.life || 1.1, max: opt.life || 1.1, color: opt.color || '#FFFFFF', size: opt.size || 20, stroke: opt.stroke ?? '#23374D' });
    if (this.list.length > 24) this.list.shift();
  }
  update(dt) {
    for (const f of this.list) {
      f.life -= dt;
      f.y += f.vy * dt;
      f.vy *= Math.exp(-2.2 * dt);
    }
    this.list = this.list.filter((f) => f.life > 0);
  }
  render(ctx) {
    for (const f of this.list) {
      const age = f.max - f.life;
      const s = age < 0.18 ? easeOutBack(age / 0.18) : 1;
      ctx.save();
      ctx.globalAlpha = clamp(f.life / 0.35);
      ctx.translate(f.x, f.y);
      ctx.scale(s, s);
      ctx.font = `900 ${f.size}px ui-rounded,"SF Pro Rounded","PingFang SC","Microsoft YaHei",sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      if (f.stroke) {
        ctx.lineWidth = Math.max(3, f.size * 0.22);
        ctx.strokeStyle = f.stroke;
        ctx.strokeText(f.text, 0, 0);
      }
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
  }
  clear() {
    this.list = [];
  }
}

// Coins that arc from the world to the wallet counter and pay out on arrival.
export class CoinFlyers {
  constructor() {
    this.list = [];
  }
  add(x, y, tx, ty, value, onArrive, delay = 0) {
    const mx = (x + tx) / 2 + (Math.random() - 0.5) * 120;
    const my = Math.min(y, ty) - 40 - Math.random() * 80;
    this.list.push({ x0: x, y0: y, cx: mx, cy: my, tx, ty, t: -delay, dur: 0.55 + Math.random() * 0.25, value, onArrive });
  }
  update(dt) {
    for (const c of this.list) {
      c.t += dt;
      if (c.t >= c.dur && !c.done) {
        c.done = true;
        c.onArrive?.(c.value);
      }
    }
    this.list = this.list.filter((c) => !c.done);
  }
  render(ctx) {
    for (const c of this.list) {
      if (c.t < 0) continue;
      const k = easeInOutCubic(clamp(c.t / c.dur));
      const x = (1 - k) * (1 - k) * c.x0 + 2 * (1 - k) * k * c.cx + k * k * c.tx;
      const y = (1 - k) * (1 - k) * c.y0 + 2 * (1 - k) * k * c.cy + k * k * c.ty;
      drawCoin(ctx, x, y, 9 - k * 2);
    }
  }
  get busy() {
    return this.list.length > 0;
  }
  flush() {
    for (const c of this.list) if (!c.done) c.onArrive?.(c.value);
    this.list = [];
  }
}

// Coins that pop out of the car with a pseudo-3D bounce, rest a beat, then stream into the wallet.
export class CoinBurst {
  constructor() {
    this.list = [];
  }

  add(x, y, value, opt = {}) {
    const a = opt.angle ?? Math.random() * TAU;
    const sp = opt.speed ?? 50 + Math.random() * 150;
    this.list.push({
      x,
      y,
      z: opt.z ?? 0,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp * 0.7,
      vz: opt.vz ?? 170 + Math.random() * 170,
      value,
      t: -(opt.delay || 0),
      rest: opt.rest ?? 0.18 + Math.random() * 0.3,
      state: 'pop',
      bounces: 0,
      spin: Math.random() * TAU,
      size: opt.size || 8,
      onArrive: opt.onArrive,
    });
  }

  update(dt, target) {
    for (const c of this.list) {
      c.t += dt;
      if (c.t < 0) continue;
      c.spin += dt * (c.state === 'fly' ? 20 : 11);
      if (c.state === 'pop') {
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.vz -= 980 * dt;
        c.z += c.vz * dt;
        if (c.z <= 0 && c.vz < 0) {
          c.z = 0;
          c.bounces++;
          c.vz = -c.vz * 0.42;
          c.vx *= 0.5;
          c.vy *= 0.5;
          if (c.bounces >= 2 || c.vz < 50) {
            c.state = 'rest';
            c.t = 0;
          }
        }
      } else if (c.state === 'rest') {
        if (c.t >= c.rest) {
          const [tx, ty] = target();
          Object.assign(c, { state: 'fly', t: 0, x0: c.x, y0: c.y - c.z, tx, ty, dur: 0.34 + Math.random() * 0.2 });
          c.cx = (c.x0 + tx) / 2 + (Math.random() - 0.5) * 80;
          c.cy = Math.min(c.y0, ty) - 40 - Math.random() * 60;
        }
      } else if (c.t >= c.dur) {
        c.done = true;
        c.onArrive?.(c.value);
      }
    }
    if (this.list.some((c) => c.done)) this.list = this.list.filter((c) => !c.done);
  }

  render(ctx) {
    for (const c of this.list) {
      if (c.t < 0) continue;
      let x = c.x;
      let y = c.y - c.z;
      let r = c.size;
      if (c.state === 'fly') {
        const k = clamp(c.t / c.dur);
        const e = k * k;
        x = (1 - e) * (1 - e) * c.x0 + 2 * (1 - e) * e * c.cx + e * e * c.tx;
        y = (1 - e) * (1 - e) * c.y0 + 2 * (1 - e) * e * c.cy + e * e * c.ty;
        r = c.size * (1 - k * 0.3);
      } else {
        ctx.fillStyle = `rgba(25,35,50,${0.22 * (1 - Math.min(1, c.z / 120))})`;
        ctx.beginPath();
        ctx.ellipse(c.x, c.y + r * 0.4, r * 0.9, r * 0.35, 0, 0, TAU);
        ctx.fill();
      }
      const flip = Math.max(0.22, Math.abs(Math.cos(c.spin)));
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(flip, 1);
      drawCoin(ctx, 0, 0, r);
      ctx.restore();
    }
  }

  get busy() {
    return this.list.length > 0;
  }

  flush() {
    for (const c of this.list) c.onArrive?.(c.value);
    this.list = [];
  }
}
