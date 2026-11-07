// Dirt layers, discrete grime objects and every cleaning rule for one car on the wash bay.
import { clamp, makeNoise, fbm, makeCanvas, smoothClosedPath, blobPoints, rgba, mixHex, TAU, Rng, easeOutBack, roundRectPath } from './util.js';
import { inPath, withRaster, INK } from './carArt.js';
import { TREASURES, TUNING } from './config.js';

export const CS = 4; // logical cell size in car units
const EPS = 0.025;
const EDGE = 0.13; // softness of the noise threshold

// Shared threshold noise: dirt breaks up into organic flecks instead of fading uniformly.
const NW = 352;
const NH = 840;
let NOISE = null;
export function warmNoise() {
  if (NOISE) return NOISE;
  const a = makeNoise(9127);
  const b = makeNoise(4441);
  NOISE = new Float32Array(NW * NH);
  for (let y = 0; y < NH; y++) {
    for (let x = 0; x < NW; x++) {
      const v = 0.68 * fbm(a, x / 17, y / 17, 3) + 0.32 * b(x / 3.1, y / 3.1);
      NOISE[y * NW + x] = clamp((v - 0.24) / 0.52);
    }
  }
  return NOISE;
}

const MUDS = ['#6B4A2F', '#7A5634', '#8B6440', '#5E412A', '#94704A'];
const PAPERS = ['#FFFDF4', '#FFF3B5', '#FFE0E8', '#E2F3FF', '#E9FFE6'];
const ADS = ['开锁', '办证', '通下水道', '高价回收', '搬家', '租房', '刻章', '家电维修', '收旧车', '清洗油烟机'];
const ADS_SUB = ['138****6688', '全城最低价', '24小时上门', '诚信经营', '一个电话就到'];
const LEAVES = ['#E8A33D', '#D96B3B', '#F2C94C', '#8BBF5A', '#C4553A', '#E07B39'];
const WEIGHT = { sticker: 110, poop: 120, oil: 170, caked: 120, leaf: 10, ladybug: 45 };
const FILM_RATE = 2.6; // the grime film washes off this much faster than mud blobs
export const FILM_W = 1 / FILM_RATE; // film work counted in mud-equivalent units
// residue the eye can pick up: enough of the cell left for the noise mask to show solid specks
const visibleAmt = (layer, i) => (layer.amt[i] > 0.06 && layer.ratio(i) > 0.3 ? layer.amt[i] : 0);

// ---------------------------------------------------------------- masked layer

class Layer {
  constructor(car, art, kind) {
    const g = car.g;
    this.g = g;
    this.kind = kind;
    const n = g.cols * g.rows;
    this.amt = new Float32Array(n);
    this.amt0 = new Float32Array(n);
    this.art = art;
    this.res = car.res;
    this.out = makeCanvas(art.width, art.height);
    this.octx = this.out.getContext('2d');
    this.mw = Math.min(NW, Math.ceil(car.m.cw));
    this.mh = Math.min(NH, Math.ceil(car.m.ch));
    this.mask = makeCanvas(this.mw, this.mh);
    this.mctx = this.mask.getContext('2d');
    this.mdata = this.mctx.createImageData(this.mw, this.mh);
    this.flip = { foam: 1, dull: 2, film: 3 }[kind] || 0;
    this.partLeft = new Float32Array(car.parts.length);
    this.partTotal = new Float32Array(car.parts.length);
    this.left = 0;
    this.total = 0;
    this.dirty = null;
  }

  init(amt0, startFull) {
    this.amt0.set(amt0);
    this.partLeft.fill(0);
    this.partTotal.fill(0);
    this.left = 0;
    this.total = 0;
    for (let i = 0; i < amt0.length; i++) {
      const a = amt0[i] > EPS ? amt0[i] : 0;
      this.amt0[i] = a;
      this.amt[i] = startFull ? a : 0;
      const p = this.g.part[i];
      if (p >= 0) this.partTotal[p] += a;
      this.total += a;
      if (startFull) {
        if (p >= 0) this.partLeft[p] += a;
        this.left += a;
      }
    }
    this.markAll();
    this.updateMask();
  }

  ratio(i) {
    const a0 = this.amt0[i];
    return a0 > EPS ? this.amt[i] / a0 : 0;
  }

  set(i, na) {
    const d = na - this.amt[i];
    if (d === 0) return 0;
    this.amt[i] = na;
    const p = this.g.part[i];
    if (p >= 0) this.partLeft[p] += d;
    this.left += d;
    return d;
  }

  mark(c0, r0, c1, r1) {
    const d = this.dirty;
    if (!d) this.dirty = [c0, r0, c1, r1];
    else {
      if (c0 < d[0]) d[0] = c0;
      if (r0 < d[1]) d[1] = r0;
      if (c1 > d[2]) d[2] = c1;
      if (r1 > d[3]) d[3] = r1;
    }
  }

  markAll() {
    this.dirty = [0, 0, this.g.cols - 1, this.g.rows - 1];
  }

  // Radial brush over cells. fn(i, falloff) returns the new amount (or undefined to skip).
  brush(x, y, r, fn) {
    const g = this.g;
    const gx = (x - g.ox) / g.cs - 0.5;
    const gy = (y - g.oy) / g.cs - 0.5;
    const rc = r / g.cs;
    const c0 = Math.max(0, Math.floor(gx - rc));
    const c1 = Math.min(g.cols - 1, Math.ceil(gx + rc));
    const r0 = Math.max(0, Math.floor(gy - rc));
    const r1 = Math.min(g.rows - 1, Math.ceil(gy + rc));
    if (c0 > c1 || r0 > r1) return 0;
    const inv = 1 / (rc * rc);
    let total = 0;
    for (let rr = r0; rr <= r1; rr++) {
      for (let cc = c0; cc <= c1; cc++) {
        const dx = cc - gx;
        const dy = rr - gy;
        const d2 = (dx * dx + dy * dy) * inv;
        if (d2 >= 1) continue;
        const i = rr * g.cols + cc;
        if (!g.inCar[i]) continue;
        const f = 1 - d2;
        const na = fn(i, f * Math.sqrt(f));
        if (na === undefined) continue;
        total += this.set(i, na);
      }
    }
    if (total !== 0) this.mark(c0, r0, c1, r1);
    return total;
  }

  updateMask() {
    if (!this.dirty) return;
    const [c0, r0, c1, r1] = this.dirty;
    this.dirty = null;
    const g = this.g;
    const cs = g.cs;
    const px0 = Math.max(0, Math.floor((c0 - 1) * cs));
    const px1 = Math.min(this.mw, Math.ceil((c1 + 2) * cs));
    const py0 = Math.max(0, Math.floor((r0 - 1) * cs));
    const py1 = Math.min(this.mh, Math.ceil((r1 + 2) * cs));
    if (px1 <= px0 || py1 <= py0) return;
    const data = this.mdata.data;
    const cols = g.cols;
    const rows = g.rows;
    const amt = this.amt;
    const amt0 = this.amt0;
    const ratio = (i) => (amt0[i] > EPS ? amt[i] / amt0[i] : 0);
    const W = EDGE;
    const flip = this.flip;
    for (let py = py0; py < py1; py++) {
      const v = (py + 0.5) / cs - 0.5;
      const rr = Math.floor(v);
      const fy = v - rr;
      const ra = Math.min(rows - 1, Math.max(0, rr)) * cols;
      const rb = Math.min(rows - 1, Math.max(0, rr + 1)) * cols;
      const ny = flip & 2 ? NH - 1 - py : py;
      for (let px = px0; px < px1; px++) {
        const u = (px + 0.5) / cs - 0.5;
        const cc = Math.floor(u);
        const fx = u - cc;
        const ca = Math.min(cols - 1, Math.max(0, cc));
        const cb = Math.min(cols - 1, Math.max(0, cc + 1));
        const a = ratio(ra + ca);
        const b = ratio(ra + cb);
        const c = ratio(rb + ca);
        const d = ratio(rb + cb);
        const r = a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
        const n = NOISE[ny * NW + (flip & 1 ? NW - 1 - px : px)];
        const xv = r * (1 + 2 * W) - W;
        let alpha;
        if (xv <= n - W) alpha = 0;
        else if (xv >= n + W) alpha = 255;
        else {
          const t = (xv - n + W) / (2 * W);
          alpha = t * t * (3 - 2 * t) * 255;
        }
        data[(py * this.mw + px) * 4 + 3] = alpha;
      }
    }
    this.mctx.putImageData(this.mdata, 0, 0, px0, py0, px1 - px0, py1 - py0);
    const R = this.res;
    const o = this.octx;
    o.save();
    o.beginPath();
    o.rect(px0 * R, py0 * R, (px1 - px0) * R, (py1 - py0) * R);
    o.clip();
    o.clearRect(px0 * R, py0 * R, (px1 - px0) * R, (py1 - py0) * R);
    o.globalCompositeOperation = 'source-over';
    o.drawImage(this.art, 0, 0);
    o.globalCompositeOperation = 'destination-in';
    o.drawImage(this.mask, 0, 0, this.mw, this.mh, 0, 0, this.mw * R, this.mh * R);
    o.restore();
  }
}

// ---------------------------------------------------------------- art generation

function blob(ctx, rng, x, y, r, color, alpha) {
  const p = smoothClosedPath(blobPoints(rng, x, y, r, 9, 0.36));
  ctx.fillStyle = rgba(color, alpha);
  ctx.fill(p);
  if (r > 9) {
    const q = smoothClosedPath(blobPoints(rng, x - r * 0.18, y - r * 0.2, r * 0.52, 7, 0.3));
    ctx.fillStyle = rgba(mixHex(color, '#C9A57A', 0.45), alpha * 0.5);
    ctx.fill(q);
  }
}

function paintMud(ctx, m, rng, level) {
  ctx.save();
  ctx.clip(m.silhouette);
  const W = m.W;
  const L = m.L;
  const centers = [];
  const films = Math.round(5 + 6 * level);
  for (let i = 0; i < films; i++) {
    const x = rng.range(-W * 0.62, W * 0.62);
    const y = rng.range(-L * 0.56, L * 0.56);
    const r = rng.range(36, 100);
    const a = rng.range(0.14, 0.3) * Math.min(1.25, level);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba('#9A7C5E', a));
    g.addColorStop(0.65, rgba('#9A7C5E', a * 0.65));
    g.addColorStop(1, rgba('#9A7C5E', 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.lineWidth = 26;
  ctx.strokeStyle = rgba('#7A5634', 0.3 * Math.min(1.3, level));
  ctx.stroke(m.silhouette);
  for (const w of m.wheelRects) {
    const cx = w.x + w.w / 2;
    const cy = w.y + w.h / 2;
    const side = cx === 0 ? 0 : Math.sign(cx);
    ctx.fillStyle = rgba('#5E412A', 0.72);
    ctx.fill(roundRectPath(w.x, w.y, w.w, w.h, 8));
    const n = Math.round((6 + 5 * level) * (w.big ? 1.8 : 1));
    for (let k = 0; k < n; k++) {
      const bx = cx - side * rng.range(-4, 48) + (side === 0 ? rng.range(-30, 30) : 0);
      const by = cy + rng.range(-w.h * 0.5, w.h * 1.5);
      const r = rng.range(7, 21) * (w.big ? 1.35 : 1);
      blob(ctx, rng, bx, by, r, rng.pick(MUDS), rng.range(0.82, 0.96));
      centers.push([bx, by, r]);
    }
    for (let k = 0; k < 4; k++) {
      ctx.fillStyle = rgba(rng.pick(MUDS), 0.5);
      ctx.beginPath();
      ctx.ellipse(cx - side * rng.range(8, 42), cy + rng.range(36, 96), rng.range(3, 6), rng.range(12, 34), 0, 0, TAU);
      ctx.fill();
    }
  }
  const extra = Math.round(4 + 8 * level);
  for (let k = 0; k < extra; k++) {
    const x = rng.range(-W * 0.45, W * 0.45);
    const y = rng.range(-L * 0.46, L * 0.46);
    const r = rng.range(6, 17);
    blob(ctx, rng, x, y, r, rng.pick(MUDS), rng.range(0.78, 0.95));
    centers.push([x, y, r]);
  }
  const specks = Math.round(220 + 260 * level);
  for (let k = 0; k < specks; k++) {
    let x;
    let y;
    if (centers.length && rng.chance(0.75)) {
      const c = rng.pick(centers);
      const a = rng.range(0, TAU);
      const d = c[2] * (0.8 + Math.pow(rng.next(), 2) * 2.6);
      x = c[0] + Math.cos(a) * d;
      y = c[1] + Math.sin(a) * d;
    } else {
      x = rng.range(-W * 0.6, W * 0.6);
      y = rng.range(-L * 0.55, L * 0.55);
    }
    ctx.fillStyle = rgba(rng.pick(MUDS), rng.range(0.55, 0.95));
    ctx.beginPath();
    ctx.arc(x, y, rng.range(0.8, 3.4), 0, TAU);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-atop';
  for (let k = 0; k < 1600; k++) {
    ctx.fillStyle = rng.chance(0.5) ? 'rgba(40,26,14,0.22)' : 'rgba(214,184,140,0.22)';
    const s = rng.range(1, 2.6);
    ctx.fillRect(rng.range(-m.cw / 2, m.cw / 2), rng.range(-m.ch / 2, m.ch / 2), s, s);
  }
  ctx.restore();
  if (m.noDirt) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fill(m.noDirt);
    ctx.restore();
  }
}

// A full-coverage road-grime coat: the car starts properly filthy, so every stroke reveals
// bright paint (the strongest dirty-vs-clean contrast). It washes off fast, unlike mud blobs.
function paintFilm(ctx, m, rng, level) {
  ctx.save();
  ctx.clip(m.silhouette);
  ctx.fillStyle = rgba('#6B5A47', clamp(0.66 + 0.12 * level, 0.62, 0.84));
  ctx.fill(m.silhouette);
  for (let i = 0; i < 16; i++) {
    const x = rng.range(-m.W * 0.6, m.W * 0.6);
    const y = rng.range(-m.L * 0.55, m.L * 0.55);
    const r = rng.range(40, 120);
    const dark = rng.chance(0.55);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, dark ? 'rgba(62,48,34,0.32)' : 'rgba(150,132,108,0.26)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 30; i++) {
    ctx.fillStyle = rng.chance(0.6) ? 'rgba(58,44,30,0.18)' : 'rgba(170,150,120,0.14)';
    ctx.beginPath();
    ctx.ellipse(rng.range(-m.W / 2, m.W / 2), rng.range(-m.L / 2, m.L / 2), rng.range(2, 5), rng.range(18, 70), rng.range(-0.15, 0.15), 0, TAU);
    ctx.fill();
  }
  ctx.lineWidth = 18;
  ctx.strokeStyle = 'rgba(50,38,26,0.3)';
  ctx.stroke(m.silhouette);
  ctx.globalCompositeOperation = 'source-atop';
  for (let k = 0; k < 1800; k++) {
    ctx.fillStyle = rng.chance(0.5) ? 'rgba(35,24,14,0.2)' : 'rgba(205,185,150,0.16)';
    const sz = rng.range(1, 2.4);
    ctx.fillRect(rng.range(-m.cw / 2, m.cw / 2), rng.range(-m.ch / 2, m.ch / 2), sz, sz);
  }
  if (m.glass) {
    ctx.save();
    ctx.clip(m.glass);
    ctx.fillStyle = 'rgba(176,166,146,0.38)';
    ctx.fillRect(-m.cw, -m.ch, m.cw * 2, m.ch * 2);
    ctx.restore();
  }
  ctx.restore();
  if (m.noDirt) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fill(m.noDirt);
    ctx.restore();
  }
}

function paintFoam(ctx, m, rng) {
  ctx.save();
  ctx.clip(m.silhouette);
  ctx.fillStyle = 'rgba(247,252,255,0.93)';
  ctx.fill(m.silhouette);
  const n = Math.round((m.cw * m.ch) / 52);
  for (let i = 0; i < n; i++) {
    const x = rng.range(-m.cw / 2, m.cw / 2);
    const y = rng.range(-m.ch / 2, m.ch / 2);
    const r = rng.range(2.2, 7.8);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = rng.chance(0.55) ? '#FFFFFF' : '#EEF7FC';
    ctx.fill();
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = 'rgba(140,184,206,0.55)';
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.3, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  if (m.noDirt) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fill(m.noDirt);
    ctx.restore();
  }
}

// Oxidised paint comes in blotches (not a full coat) so waxing stays a short, shiny finish.
function paintDull(ctx, m, rng) {
  ctx.save();
  ctx.clip(m.silhouette);
  const base = mixHex(m.colors.paint, '#A8A294', 0.62);
  const n = Math.round(5 + (m.W * m.L) / 14000);
  for (let i = 0; i < n; i++) {
    const x = rng.range(-m.W * 0.45, m.W * 0.45);
    const y = rng.range(-m.L * 0.46, m.L * 0.46);
    const r = rng.range(34, 70);
    ctx.fillStyle = rgba(base, 0.9);
    ctx.fill(smoothClosedPath(blobPoints(rng, x, y, r, 11, 0.32)));
  }
  ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 1100; i++) {
    ctx.fillStyle = rng.chance(0.5) ? 'rgba(255,255,255,0.16)' : 'rgba(40,40,40,0.12)';
    ctx.fillRect(rng.range(-m.cw / 2, m.cw / 2), rng.range(-m.ch / 2, m.ch / 2), 2, 2);
  }
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  for (let i = 0; i < 46; i++) {
    const r = rng.range(8, 42);
    const a = rng.range(0, TAU);
    ctx.beginPath();
    ctx.arc(rng.range(-m.W / 2, m.W / 2), rng.range(-m.L / 2, m.L / 2), r, a, a + rng.range(0.8, 2.6));
    ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fill(m.noWax);
  if (m.noDirt) ctx.fill(m.noDirt);
  ctx.restore();
}

function cellAlpha(art, g, res) {
  const w = art.width;
  const h = art.height;
  const data = art.getContext('2d').getImageData(0, 0, w, h).data;
  const n = g.cols * g.rows;
  const sum = new Float32Array(n);
  const cnt = new Float32Array(n);
  const k = 1 / (g.cs * res);
  for (let y = 0; y < h; y += 2) {
    const r = Math.min(g.rows - 1, (y * k) | 0);
    for (let x = 0; x < w; x += 2) {
      const c = Math.min(g.cols - 1, (x * k) | 0);
      const i = r * g.cols + c;
      sum[i] += data[(y * w + x) * 4 + 3];
      cnt[i]++;
    }
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = g.inCar[i] && cnt[i] ? sum[i] / cnt[i] / 255 : 0;
  return out;
}

// ---------------------------------------------------------------- object drawing

function clipPoly(poly, nx, ny, k) {
  // keep points with dot(p, n) >= k (single-plane Sutherland–Hodgman)
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = a[0] * nx + a[1] * ny - k;
    const db = b[0] * nx + b[1] * ny - k;
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

function polyPath(ctx, pts) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.closePath();
}

function drawStickerFace(ctx, o) {
  const { w, h } = o;
  ctx.fillStyle = o.color;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.fillStyle = o.ink;
  ctx.font = `900 ${Math.min(h * 0.42, (w * 0.86) / Math.max(2, o.text.length))}px "PingFang SC","Microsoft YaHei",sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(o.text, 0, -h * 0.12);
  ctx.font = `600 ${h * 0.17}px "PingFang SC","Microsoft YaHei",sans-serif`;
  ctx.fillStyle = 'rgba(40,50,64,0.7)';
  ctx.fillText(o.sub, 0, h * 0.26);
}

function drawSticker(ctx, o) {
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.rotate(o.rot);
  const { w, h } = o;
  const rect = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  if (!o.dir || o.peel <= 0) {
    ctx.fillStyle = 'rgba(30,40,55,0.18)';
    ctx.fillRect(-w / 2 + 1.5, -h / 2 + 2, w, h);
    drawStickerFace(ctx, o);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(35,55,77,0.35)';
    ctx.strokeRect(-w / 2, -h / 2, w, h);
  } else {
    const [dx, dy] = o.dir;
    const k = o.corner[0] * dx + o.corner[1] * dy + o.peel * o.D;
    const stuck = clipPoly(rect, dx, dy, k);
    if (stuck.length > 2) {
      ctx.save();
      polyPath(ctx, stuck);
      ctx.clip();
      drawStickerFace(ctx, o);
      ctx.restore();
      polyPath(ctx, stuck);
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(35,55,77,0.35)';
      ctx.stroke();
    }
    const flap = clipPoly(rect, -dx, -dy, -k).map(([x, y]) => {
      const s = 2 * (k - (x * dx + y * dy));
      return [x + s * dx, y + s * dy];
    });
    if (flap.length > 2) {
      ctx.save();
      ctx.translate(2, 3);
      polyPath(ctx, flap);
      ctx.fillStyle = 'rgba(30,40,55,0.22)';
      ctx.fill();
      ctx.restore();
      polyPath(ctx, flap);
      const g = ctx.createLinearGradient(o.corner[0], o.corner[1], o.corner[0] + dx * o.D, o.corner[1] + dy * o.D);
      g.addColorStop(0, '#F4F1EA');
      g.addColorStop(1, '#D9D4C8');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(35,55,77,0.45)';
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawPoop(ctx, o) {
  const s = 0.62 + 0.38 * o.hp;
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.scale(s, s);
  ctx.globalAlpha = 0.25 + 0.75 * Math.min(1, o.hp * 1.3);
  for (const d of o.drops) {
    ctx.fillStyle = '#EDEBE0';
    ctx.beginPath();
    ctx.arc(d[0], d[1], d[2], 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#F6F4EC';
  ctx.fill(o.path);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(110,110,90,0.55)';
  ctx.stroke(o.path);
  ctx.fillStyle = '#CFC9B4';
  ctx.fill(o.inner);
  ctx.fillStyle = '#7E7663';
  ctx.beginPath();
  ctx.arc(o.r * 0.1, o.r * 0.05, o.r * 0.22, 0, TAU);
  ctx.fill();
  if (o.softened) {
    ctx.fillStyle = 'rgba(160,215,240,0.35)';
    ctx.fill(o.path);
  }
  ctx.restore();
}

function drawOil(ctx, o, t) {
  ctx.save();
  ctx.translate(o.x, o.y);
  const s = 0.7 + 0.3 * o.hp;
  ctx.scale(s, s);
  ctx.globalAlpha = 0.2 + 0.8 * Math.min(1, o.hp * 1.2);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, o.r);
  g.addColorStop(0, '#231F1B');
  g.addColorStop(0.7, '#3C342C');
  g.addColorStop(1, 'rgba(60,52,44,0)');
  ctx.fillStyle = g;
  ctx.fill(o.path);
  ctx.lineWidth = 3;
  const hues = ['rgba(155,123,232,0.45)', 'rgba(79,195,200,0.45)', 'rgba(232,194,90,0.45)'];
  for (let i = 0; i < 3; i++) {
    ctx.strokeStyle = hues[i];
    ctx.beginPath();
    const a = t * 0.6 + i * 2.1;
    ctx.arc(0, 0, o.r * (0.35 + i * 0.16), a, a + 1.6);
    ctx.stroke();
  }
  if (o.softened) {
    ctx.fillStyle = 'rgba(200,230,245,0.25)';
    ctx.fill(o.path);
  }
  ctx.restore();
}

function drawCaked(ctx, o) {
  ctx.save();
  ctx.translate(o.x + (o.hitT ? (Math.random() - 0.5) * 2 : 0), o.y);
  const s = 0.75 + 0.25 * o.hp;
  ctx.scale(s, s);
  ctx.fillStyle = 'rgba(30,20,10,0.25)';
  ctx.translate(1.5, 2.5);
  ctx.fill(o.path);
  ctx.translate(-1.5, -2.5);
  const g = ctx.createLinearGradient(-o.r, -o.r, o.r, o.r);
  g.addColorStop(0, o.softened ? '#9C7A58' : '#8C6A48');
  g.addColorStop(1, o.softened ? '#6A4D33' : '#523822');
  ctx.fillStyle = g;
  ctx.fill(o.path);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#3E2A18';
  ctx.stroke(o.path);
  ctx.strokeStyle = 'rgba(40,25,12,0.75)';
  ctx.lineWidth = 1.4;
  const shown = o.hp < 0.33 ? 3 : o.hp < 0.7 ? 2 : 0;
  for (let i = 0; i < shown; i++) {
    const c = o.cracks[i];
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(c[0], c[1]);
    ctx.lineTo(c[2], c[3]);
    ctx.stroke();
  }
  if (o.softened) {
    ctx.fillStyle = 'rgba(190,225,245,0.25)';
    ctx.fill(o.path);
  }
  ctx.restore();
}

export function drawLeafShape(ctx, size, color) {
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(size * 0.75, -size * 0.2, 0, size);
  ctx.quadraticCurveTo(-size * 0.75, -size * 0.2, 0, -size);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(35,55,77,0.55)';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.85);
  ctx.lineTo(0, size * 1.25);
  ctx.strokeStyle = 'rgba(80,45,20,0.5)';
  ctx.stroke();
}

function drawLeaf(ctx, o) {
  ctx.save();
  ctx.translate(o.x + 1.5, o.y + 2);
  ctx.rotate(o.rot);
  ctx.globalAlpha = 0.2;
  drawLeafShape(ctx, o.r, '#1E2A38');
  ctx.restore();
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.rotate(o.rot);
  drawLeafShape(ctx, o.r, o.color);
  ctx.restore();
}

export function drawLadybug(ctx, x, y, rot, r, wing = 0, walk = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.1;
  for (const s of [-1, 1]) {
    for (let k = -1; k <= 1; k++) {
      const wob = Math.sin(walk * 18 + k * 2) * 1.2;
      ctx.beginPath();
      ctx.moveTo(s * r * 0.5, k * r * 0.4);
      ctx.lineTo(s * r * 1.15, k * r * 0.55 + wob);
      ctx.stroke();
    }
  }
  if (wing > 0) {
    ctx.fillStyle = 'rgba(220,240,255,0.55)';
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.rotate(s * (0.5 + wing * 0.6));
      ctx.beginPath();
      ctx.ellipse(s * r * 0.9, r * 0.2, r * 0.55, r * 1.25, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.beginPath();
  ctx.arc(0, -r * 0.85, r * 0.48, 0, TAU);
  ctx.fillStyle = '#2B2F38';
  ctx.fill();
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.rotate(s * wing * 0.5);
    ctx.beginPath();
    ctx.ellipse(s * r * 0.02, 0, r * 0.98, r * 1.08, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2, s > 0 ? Math.PI / 2 : Math.PI * 1.5);
    ctx.fillStyle = '#E5484D';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = '#2B2F38';
    ctx.beginPath();
    ctx.arc(s * r * 0.45, -r * 0.3, r * 0.2, 0, TAU);
    ctx.arc(s * r * 0.5, r * 0.4, r * 0.17, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.beginPath();
  ctx.arc(-r * 0.4, -r * 0.45, r * 0.16, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export function drawCoin(ctx, x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.arc(0, r * 0.12, r, 0, TAU);
  ctx.fillStyle = '#C98A0B';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  const g = ctx.createLinearGradient(-r, -r, r, r);
  g.addColorStop(0, '#FFF0A0');
  g.addColorStop(0.5, '#FFC93C');
  g.addColorStop(1, '#E3A008');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = Math.max(1, r * 0.14);
  ctx.strokeStyle = '#B07A06';
  ctx.stroke();
  ctx.fillStyle = '#B07A06';
  ctx.font = `900 ${r * 1.15}px "PingFang SC",sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('¥', 0, r * 0.06);
  ctx.restore();
}

function drawTreasure(ctx, o, t) {
  const pop = o.revealed ? easeOutBack(clamp(o.revealT / 0.32)) : 1;
  const lift = o.revealed ? Math.min(1, o.revealT / 0.3) * 8 : 0;
  ctx.save();
  ctx.translate(o.x, o.y - lift);
  const s = o.revealed ? 1 + 0.35 * pop : 1;
  ctx.scale(s, s);
  if (o.revealed) {
    ctx.save();
    ctx.rotate(t * 2);
    ctx.fillStyle = 'rgba(255,230,120,0.45)';
    for (let i = 0; i < 6; i++) {
      ctx.rotate(TAU / 6);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-4, o.r * 2.4);
      ctx.lineTo(4, o.r * 2.4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  if (o.id === 'coin') {
    drawCoin(ctx, 0, 0, o.r);
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, o.r * 1.15, 0, TAU);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = o.kind === 'lost' ? '#FF7F66' : '#7DDAF2';
    ctx.stroke();
    ctx.font = `${o.r * 1.35}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(o.emoji, 0, o.r * 0.08);
  }
  ctx.restore();
}

// Liang–Barsky: length of segment AB inside an axis-aligned box centred at the origin.
function insideLen(ax, ay, bx, by, hw, hh) {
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

function toLocal(o, x, y) {
  const c = Math.cos(-o.rot);
  const s = Math.sin(-o.rot);
  const dx = x - o.x;
  const dy = y - o.y;
  return [dx * c - dy * s, dx * s + dy * c];
}

// ---------------------------------------------------------------- the car being washed

export class WashCar {
  constructor(model, plan, seed, res) {
    this.m = model;
    this.plan = plan;
    this.res = res;
    this.rng = new Rng(seed);
    this.events = [];
    this.objects = [];
    this.beads = [];
    this.glints = [];
    this.sweeps = [];
    this.t = 0;
    this.checkT = 0;
    this.blockedT = 0;
    warmNoise();
    const m = model;
    const cols = Math.ceil(m.cw / CS);
    const rows = Math.ceil(m.ch / CS);
    const g = (this.g = {
      cols,
      rows,
      cs: CS,
      ox: -m.cw / 2,
      oy: -m.ch / 2,
      inCar: new Uint8Array(cols * rows),
      part: new Int8Array(cols * rows).fill(-1),
      cells: [],
    });
    this.parts = m.parts.map((p) => ({ id: p.id, name: p.name, done: false, list: [], c0: 1e9, r0: 1e9, c1: -1, r1: -1 }));
    withRaster(g, () => {
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = g.ox + (c + 0.5) * CS;
          const y = g.oy + (r + 0.5) * CS;
          if (!inPath(m.silhouette, x, y)) continue;
          if (m.noDirt && inPath(m.noDirt, x, y)) continue;
          const i = r * cols + c;
          g.inCar[i] = 1;
          g.cells.push(i);
          for (let p = 0; p < m.parts.length; p++) {
            if (m.parts[p].test(x, y)) {
              g.part[i] = p;
              const P = this.parts[p];
              P.list.push(i);
              if (c < P.c0) P.c0 = c;
              if (r < P.r0) P.r0 = r;
              if (c > P.c1) P.c1 = c;
              if (r > P.r1) P.r1 = r;
              break;
            }
          }
        }
      }
    });

    const W = Math.ceil(m.cw * res);
    const H = Math.ceil(m.ch * res);
    const setup = (cv) => {
      const ctx = cv.getContext('2d');
      ctx.setTransform(res, 0, 0, res, (m.cw / 2) * res, (m.ch / 2) * res);
      return ctx;
    };
    this.base = makeCanvas(W, H);
    m.drawBase(setup(this.base));
    this.shadow = makeShadow(m);

    const mudArt = makeCanvas(W, H);
    paintMud(setup(mudArt), m, this.rng, plan.mud);
    this.mud = new Layer(this, mudArt, 'mud');
    this.mud.init(cellAlpha(mudArt, g, res), true);

    const filmArt = makeCanvas(W, H);
    paintFilm(setup(filmArt), m, this.rng, plan.mud);
    this.film = new Layer(this, filmArt, 'film');
    this.film.init(cellAlpha(filmArt, g, res), true);

    const foamArt = makeCanvas(W, H);
    paintFoam(setup(foamArt), m, this.rng);
    this.foam = new Layer(this, foamArt, 'foam');
    const ones = new Float32Array(cols * rows);
    for (const i of g.cells) ones[i] = 1;
    this.foam.init(ones, false);

    this.dull = null;
    if (plan.dull) {
      const dullArt = makeCanvas(W, H);
      paintDull(setup(dullArt), m, this.rng);
      this.dull = new Layer(this, dullArt, 'dull');
      this.dull.init(cellAlpha(dullArt, g, res), true);
    }

    this.spawnObjects(plan);
    this.work0 = this.mud.total + this.film.total * FILM_W + (this.dull ? this.dull.total * 0.45 : 0) + this.objects.reduce((s, o) => s + (WEIGHT[o.kind] || 0), 0);
    this.counts = {};
    for (const o of this.objects) this.counts[o.kind] = (this.counts[o.kind] || 0) + 1;
    this.checkParts(true);
  }

  cellAt(x, y) {
    const g = this.g;
    const c = Math.floor((x - g.ox) / g.cs);
    const r = Math.floor((y - g.oy) / g.cs);
    if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) return -1;
    return r * g.cols + c;
  }

  cellXY(i) {
    const g = this.g;
    return [g.ox + ((i % g.cols) + 0.5) * g.cs, g.oy + (Math.floor(i / g.cols) + 0.5) * g.cs];
  }

  partName(i) {
    return i >= 0 && this.g.part[i] >= 0 ? this.m.parts[this.g.part[i]].id : null;
  }

  spot(filter, minDist = 0) {
    const g = this.g;
    for (let tries = 0; tries < 80; tries++) {
      const i = g.cells[(this.rng.next() * g.cells.length) | 0];
      if (filter && !filter(i, this.partName(i))) continue;
      const [x, y] = this.cellXY(i);
      if (minDist && this.objects.some((o) => Math.hypot(o.x - x, o.y - y) < minDist + (o.r || 0))) continue;
      return [x, y];
    }
    return null;
  }

  spawnObjects(plan) {
    const rng = this.rng;
    const notWheel = (i, p) => p !== 'wheels' && p !== 'glass';
    for (let k = 0; k < (plan.caked || 0); k++) {
      const wheels = this.m.wheelRects;
      let pos = null;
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
      pos = pos || this.spot(notWheel, 24);
      if (!pos) continue;
      const r = rng.range(12, 19);
      const cracks = [0, 1, 2].map((j) => {
        const a = (j / 3) * TAU + rng.range(-0.4, 0.4);
        return [Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, Math.cos(a + 0.3) * r * 0.9, Math.sin(a + 0.3) * r * 0.9];
      });
      this.objects.push({ kind: 'caked', x: pos[0], y: pos[1], r, path: smoothClosedPath(blobPoints(rng, 0, 0, r, 8, 0.4)), cracks, hp: 1, softened: false, hitT: 0 });
    }
    for (let k = 0; k < (plan.oil || 0); k++) {
      const pos = this.spot((i, p) => notWheel(i, p) && this.mud.ratio(i) < 2, 30);
      if (!pos) continue;
      const r = rng.range(17, 25);
      this.objects.push({ kind: 'oil', x: pos[0], y: pos[1], r, path: smoothClosedPath(blobPoints(rng, 0, 0, r, 10, 0.3)), hp: 1, softened: false });
    }
    for (let k = 0; k < (plan.stickers || 0); k++) {
      const pos = this.spot(notWheel, 30);
      if (!pos) continue;
      const w = rng.range(40, 54);
      const h = w * rng.range(0.6, 0.74);
      this.objects.push({
        kind: 'sticker', x: pos[0], y: pos[1], w, h, r: Math.hypot(w, h) / 2, rot: rng.range(-0.55, 0.55),
        color: rng.pick(PAPERS), ink: rng.pick(['#E5484D', '#2F6FB0', '#2C3240', '#D9480F']), text: rng.pick(ADS), sub: rng.pick(ADS_SUB),
        peel: 0, dir: null, corner: null, D: 1,
      });
    }
    for (let k = 0; k < (plan.poop || 0); k++) {
      const pos = this.spot(notWheel, 20);
      if (!pos) continue;
      const r = rng.range(10, 15);
      const drops = [];
      const a = rng.range(0, TAU);
      for (let j = 0; j < 4; j++) drops.push([Math.cos(a + rng.range(-0.6, 0.6)) * r * rng.range(1.1, 1.8), Math.sin(a + rng.range(-0.6, 0.6)) * r * rng.range(1.1, 1.8), rng.range(1.5, 3.5)]);
      this.objects.push({
        kind: 'poop', x: pos[0], y: pos[1], r, drops, hp: 1, softened: false,
        path: smoothClosedPath(blobPoints(rng, 0, 0, r, 10, 0.32)),
        inner: smoothClosedPath(blobPoints(rng, r * 0.08, r * 0.05, r * 0.55, 8, 0.3)),
      });
    }
    for (let k = 0; k < (plan.leaves || 0); k++) {
      const pos = this.spot(null, 6);
      if (!pos) continue;
      this.objects.push({ kind: 'leaf', x: pos[0], y: pos[1], r: rng.range(9, 13), rot: rng.range(0, TAU), color: rng.pick(LEAVES) });
    }
    for (let k = 0; k < (plan.ladybugs || 0); k++) {
      const pos = this.spot(notWheel, 20);
      if (!pos) continue;
      this.objects.push({ kind: 'ladybug', x: pos[0], y: pos[1], r: 8, rot: rng.range(0, TAU), state: 'sit', t: rng.range(0, 2), walkT: 0, heading: rng.range(0, TAU), relanded: false, wing: 0, z: 0 });
    }
    for (const tr of plan.treasures || []) {
      const def = TREASURES.find((d) => d.id === tr.id) || { id: 'coin', kind: 'coin', emoji: '' };
      const pos = this.spot((i, p) => p !== 'glass' && this.mud.amt0[i] > 0.55, 16) || this.spot((i, p) => this.mud.amt0[i] > 0.3, 10);
      if (!pos) continue;
      this.objects.push({ kind: 'treasure', id: def.id, tkind: def.kind || 'coin', emoji: def.emoji, name: def.name, value: tr.value || 0, x: pos[0], y: pos[1], r: def.id === 'coin' ? 9 : 11, revealed: false, revealT: 0 });
    }
  }

  emit(ev) {
    this.events.push(ev);
  }

  kill(o, how) {
    o.dead = true;
    this.emit({ type: o.kind, x: o.x, y: o.y, how, o });
  }

  flick(o, x, y, vx = 0, vy = 0) {
    const dx = o.x - x;
    const dy = o.y - y;
    const d = Math.hypot(dx, dy) || 1;
    o.vx = (dx / d) * 260 + vx * 0.6;
    o.vy = (dy / d) * 260 + vy * 0.6;
    this.kill(o, 'flick');
  }

  scare(o, x, y) {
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
      const p = this.spot((i, part) => part !== 'wheels' && Math.hypot(this.cellXY(i)[0] - x, this.cellXY(i)[1] - y) > 90, 0);
      if (p) {
        o.land = p;
        o.from = [o.x, o.y];
        o.relanded = true;
      }
    }
    this.emit({ type: 'bugfly', x: o.x, y: o.y });
  }

  // Interactions shared by every tool: leaves get flicked away, ladybugs take off.
  touchCritters(x, y, r, vx, vy, flickLeaves = true) {
    for (const o of this.objects) {
      if (o.dead) continue;
      if (o.kind === 'leaf' && flickLeaves) {
        if (Math.hypot(o.x - x, o.y - y) < r + o.r * 0.8) this.flick(o, x, y, vx, vy);
      } else if (o.kind === 'ladybug' && o.state !== 'fly') {
        if (Math.hypot(o.x - x, o.y - y) < r + 34) this.scare(o, x, y);
      }
    }
  }

  water(x, y, r, dt, power, vx = 0, vy = 0) {
    const rate = power * dt;
    const foam = this.foam;
    const mud = this.mud;
    const removed = -mud.brush(x, y, r, (i, f) => {
      const a = mud.amt[i];
      if (a <= 0) return undefined;
      const boost = foam.amt[i] > 0.3 ? 2 : 1;
      const na = a - rate * f * boost;
      return na < 0.015 ? 0 : na;
    });
    const film = this.film;
    const filmed = -film.brush(x, y, r, (i, f) => {
      const a = film.amt[i];
      if (a <= 0) return undefined;
      const na = a - rate * f * FILM_RATE * (foam.amt[i] > 0.3 ? 2 : 1);
      return na < 0.02 ? 0 : na;
    });
    const rinsed = -foam.brush(x, y, r * 1.1, (i, f) => {
      const a = foam.amt[i];
      if (a <= 0) return undefined;
      const na = a - rate * f * 3.4;
      return na < 0.02 ? 0 : na;
    });
    if (removed + filmed > 0.25 && this.rng.chance(Math.min(0.6, (removed + filmed) * 0.05))) this.addGlint(x + this.rng.range(-r, r) * 0.7, y + this.rng.range(-r, r) * 0.7);
    let hint = null;
    let hit = 0;
    for (const o of this.objects) {
      if (o.dead) continue;
      const d = Math.hypot(o.x - x, o.y - y);
      if (o.kind === 'poop' || o.kind === 'oil' || o.kind === 'caked') {
        if (d > r * 0.85 + o.r) continue;
        const f = clamp(1.25 - d / (r * 0.85 + o.r));
        let k;
        if (o.kind === 'caked') k = o.softened ? 0.8 : 0.4;
        else k = o.softened ? (o.kind === 'oil' ? 0.75 : 1.05) : 0.07;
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
    if (removed + filmed + rinsed < 0.02 && this.rng.chance(dt * 30)) this.addBead(x, y, r);
    return { removed: removed + filmed * FILM_W, rinsed, hint, hit };
  }

  foamSpray(x, y, r, dt, power) {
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

  /**
   * `muddyLimit` is v5-only: a continuous-scrub player can afford to clear every single cell
   * before polishing, but a one-stroke player cannot. v5 passes 0.75 so "mostly rinsed" counts;
   * v1-v4 keep the original 0.35 (default arg), so this does not change their behaviour.
   */
  polish(x, y, r, dt, power, vx = 0, vy = 0, muddyLimit = 0.35, foamLimit = 0.35) {
    this.touchCritters(x, y, r, vx, vy);
    if (!this.dull) return { removed: 0, blocked: 0, none: true };
    const rate = power * dt;
    let blocked = 0;
    const dull = this.dull;
    const removed = -dull.brush(x, y, r, (i, f) => {
      const a = dull.amt[i];
      if (a <= 0) return undefined;
      if (this.mud.ratio(i) > muddyLimit || this.film.ratio(i) > muddyLimit || this.foam.amt[i] > foamLimit) {
        blocked++;
        return undefined;
      }
      const na = a - rate * f;
      return na < 0.02 ? 0 : na;
    });
    if (removed > 0.1 && this.rng.chance(Math.min(0.5, removed * 0.1))) this.addGlint(x + this.rng.range(-r, r) * 0.6, y + this.rng.range(-r, r) * 0.6, true);
    return { removed, blocked };
  }

  scrape(x0, y0, x1, y1, r, power) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    let peeled = 0;
    let chipped = 0;
    let hint = null;
    for (const o of this.objects) {
      if (o.dead) continue;
      if (o.kind === 'sticker') {
        const [ax, ay] = toLocal(o, x0, y0);
        const [bx, by] = toLocal(o, x1, y1);
        const inside = insideLen(ax, ay, bx, by, o.w / 2 + r * 0.5, o.h / 2 + r * 0.5);
        if (inside > 0) {
          if (!o.dir) {
            const corners = [[-o.w / 2, -o.h / 2], [o.w / 2, -o.h / 2], [o.w / 2, o.h / 2], [-o.w / 2, o.h / 2]];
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
        const d = distToSeg(o.x, o.y, x0, y0, x1, y1);
        if (d < o.r + r * 0.6) {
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
    const removed = -mud.brush(x1, y1, r * 0.9, (i, f) => {
      const a = mud.amt[i];
      if (a <= 0) return undefined;
      const na = a - (len / 70) * f * power * 0.5;
      return na < 0.015 ? 0 : na;
    });
    const film = this.film;
    const filmed = -film.brush(x1, y1, r * 0.9, (i, f) => {
      const a = film.amt[i];
      if (a <= 0) return undefined;
      const na = a - (len / 70) * f * power;
      return na < 0.02 ? 0 : na;
    });
    return { peeled, chipped, removed: removed + filmed * FILM_W, hint };
  }

  addGlint(x, y, gold = false) {
    const i = this.cellAt(x, y);
    if (i < 0 || !this.g.inCar[i]) return;
    if (this.mud.amt[i] + this.film.amt[i] > 0.08) return;
    if (this.glints.length > 36) this.glints.shift();
    this.glints.push({ x, y, t: 0, life: this.rng.range(0.45, 0.8), s: this.rng.range(3.5, 7.5), rot: this.rng.range(0, 1), gold });
  }

  // Sprinkle glints over finished paint (part completion and the finale).
  burstGlints(list, n) {
    for (let k = 0; k < n && list.length; k++) {
      const [x, y] = this.cellXY(list[(this.rng.next() * list.length) | 0]);
      this.glints.push({ x, y, t: -this.rng.range(0, 0.35), life: this.rng.range(0.5, 0.9), s: this.rng.range(4, 9), rot: this.rng.range(0, 1), gold: this.rng.chance(0.3) });
    }
    if (this.glints.length > 60) this.glints.splice(0, this.glints.length - 60);
  }

  // Bubble bomb prop: strips a big share of every dirt layer at once.
  bomb(power = 0.5) {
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
    this.burstGlints(this.g.cells, 24);
    return removed;
  }

  addBead(x, y, r) {
    if (this.beads.length > 90) this.beads.shift();
    const a = this.rng.range(0, TAU);
    const d = this.rng.range(0, r);
    const bx = x + Math.cos(a) * d;
    const by = y + Math.sin(a) * d;
    const i = this.cellAt(bx, by);
    if (i < 0 || !this.g.inCar[i]) return;
    this.beads.push({ x: bx, y: by, r: this.rng.range(1.6, 3.6), life: this.rng.range(1.6, 3) });
  }

  updateBug(o, dt) {
    o.t += dt;
    if (o.state === 'fly') {
      o.wing = 1;
      if (o.land) {
        const k = clamp(o.t / 1.1);
        const e = k * k * (3 - 2 * k);
        o.x = o.from[0] + (o.land[0] - o.from[0]) * e + Math.sin(k * Math.PI) * o.vx * 0.25;
        o.y = o.from[1] + (o.land[1] - o.from[1]) * e + Math.sin(k * Math.PI) * o.vy * 0.25;
        o.z = Math.sin(k * Math.PI) * 30;
        o.rot = Math.atan2(o.land[1] - o.from[1], o.land[0] - o.from[0]) + Math.PI / 2;
        if (k >= 1) {
          o.state = 'sit';
          o.land = null;
          o.z = 0;
          o.wing = 0;
          o.t = 0;
          this.emit({ type: 'bugland', x: o.x, y: o.y });
        }
      } else {
        o.x += o.vx * dt;
        o.y += o.vy * dt;
        o.vx *= 1.02;
        o.vy *= 1.02;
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

  update(dt, t) {
    this.t = t;
    for (const o of this.objects) {
      if (o.dead) continue;
      if ((o.kind === 'poop' || o.kind === 'oil' || o.kind === 'caked') && !o.softened) {
        const i = this.cellAt(o.x, o.y);
        if (i >= 0 && this.foam.amt[i] > 0.45) {
          o.softened = true;
          this.emit({ type: 'soften', x: o.x, y: o.y });
        }
      }
      if (o.kind === 'treasure') {
        if (!o.revealed) {
          let r = 0;
          let n = 0;
          for (const [dx, dy] of [[0, 0], [-6, 0], [6, 0], [0, -6], [0, 6]]) {
            const i = this.cellAt(o.x + dx, o.y + dy);
            if (i >= 0) {
              r += Math.max(this.mud.ratio(i), this.film.ratio(i) * 0.8);
              n++;
            }
          }
          if (!n || r / n < 0.32) {
            o.revealed = true;
            o.revealT = 0;
            this.emit({ type: 'reveal', x: o.x, y: o.y, o });
          }
        } else {
          o.revealT += dt;
          if (o.revealT > 0.6) this.kill(o, 'found');
        }
      }
      if (o.kind === 'ladybug') this.updateBug(o, dt);
      if (o.hitT) o.hitT = Math.max(0, o.hitT - dt);
    }
    for (let i = this.beads.length - 1; i >= 0; i--) {
      this.beads[i].life -= dt;
      if (this.beads[i].life <= 0) this.beads.splice(i, 1);
    }
    for (let i = this.glints.length - 1; i >= 0; i--) {
      this.glints[i].t += dt;
      if (this.glints[i].t > this.glints[i].life) this.glints.splice(i, 1);
    }
    for (let i = this.sweeps.length - 1; i >= 0; i--) {
      this.sweeps[i].t += dt;
      if (this.sweeps[i].t > this.sweeps[i].dur) this.sweeps.splice(i, 1);
    }
    this.checkT -= dt;
    if (this.checkT <= 0) {
      this.checkT = 0.08;
      this.checkParts(false);
    }
    this.mud.updateMask();
    this.film.updateMask();
    this.foam.updateMask();
    if (this.dull) this.dull.updateMask();
  }

  blocking(o) {
    if (o.dead || o.kind === 'treasure') return false;
    if (o.kind === 'ladybug' && o.state === 'fly' && !o.land) return false;
    return true;
  }

  objectsByPart() {
    const counts = new Int16Array(this.parts.length);
    for (const o of this.objects) {
      if (!this.blocking(o)) continue;
      const pos = o.land || [o.x, o.y];
      const i = this.cellAt(pos[0], pos[1]);
      const p = i >= 0 ? this.g.part[i] : -1;
      if (p >= 0) counts[p]++;
      else if (this.parts.length) counts[this.parts.length - 1]++;
    }
    return counts;
  }

  // A layer is clean on a part when almost nothing is left, or when what is left is too thin to see.
  layerClean(layer, P, p, frac, floor) {
    if (layer.partLeft[p] <= Math.max(floor, layer.partTotal[p] * frac)) return true;
    if (layer.partLeft[p] > layer.partTotal[p] * 0.22) return false;
    const allow = Math.max(1, P.list.length * 0.015);
    let seen = 0;
    for (const i of P.list) if (visibleAmt(layer, i) > 0 && ++seen > allow) return false;
    return true;
  }

  checkParts(initial) {
    const objs = this.objectsByPart();
    const keep = TUNING.partDone;
    for (let p = 0; p < this.parts.length; p++) {
      const P = this.parts[p];
      if (P.done) continue;
      const mudOk = this.layerClean(this.mud, P, p, 1 - keep, 0.7) && this.layerClean(this.film, P, p, 1 - keep, 0.9);
      const dullOk = !this.dull || this.layerClean(this.dull, P, p, 0.045, 0.7);
      const foamOk = this.foam.partLeft[p] <= Math.max(0.7, P.list.length * 0.025);
      if (mudOk && dullOk && foamOk && objs[p] === 0) this.completePart(p, initial || this.mud.partTotal[p] + this.film.partTotal[p] * FILM_W + (this.dull ? this.dull.partTotal[p] : 0) < 3);
    }
  }

  completePart(p, silent) {
    const P = this.parts[p];
    P.done = true;
    for (const i of P.list) {
      this.mud.set(i, 0);
      this.film.set(i, 0);
      this.foam.set(i, 0);
      if (this.dull) this.dull.set(i, 0);
    }
    if (P.c1 >= 0) {
      this.mud.mark(P.c0, P.r0, P.c1, P.r1);
      this.film.mark(P.c0, P.r0, P.c1, P.r1);
      this.foam.mark(P.c0, P.r0, P.c1, P.r1);
      if (this.dull) this.dull.mark(P.c0, P.r0, P.c1, P.r1);
    }
    if (silent || !P.list.length) return;
    this.sweeps.push({ ...this.bbox(P), t: 0, dur: 0.75 });
    this.burstGlints(P.list, 10);
    const [x, y] = this.cellXY(P.list[(P.list.length / 2) | 0]);
    this.emit({ type: 'part', p, name: P.name, x, y, bbox: this.bbox(P) });
  }

  bbox(P) {
    const g = this.g;
    return { x0: g.ox + P.c0 * g.cs, y0: g.oy + P.r0 * g.cs, x1: g.ox + (P.c1 + 1) * g.cs, y1: g.oy + (P.r1 + 1) * g.cs };
  }

  remaining() {
    const live = (k) => this.objects.filter((o) => o.kind === k && this.blocking(o)).length;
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

  progress() {
    let objLeft = 0;
    for (const o of this.objects) {
      if (!this.blocking(o)) continue;
      const w = WEIGHT[o.kind] || 0;
      if (o.kind === 'sticker') objLeft += w * (1 - o.peel * 0.8);
      else if (o.hp !== undefined) objLeft += w * (0.25 + 0.75 * clamp(o.hp));
      else objLeft += w;
    }
    const left = this.mud.left + this.film.left * FILM_W + (this.dull ? this.dull.left * 0.45 : 0) + objLeft + this.foam.left * 0.12;
    return clamp(1 - left / Math.max(1, this.work0));
  }

  isComplete() {
    if (this.parts.some((p) => !p.done)) return false;
    if (this.foam.left > 2) return false;
    return !this.objects.some((o) => this.blocking(o));
  }

  // Finish every part that has no grime objects left (the player has clearly done the work). Returns how many.
  sweepUp() {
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

  // Wipe everything (used by the finale and debug tools).
  finishAll() {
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
    if (this.dull) this.dull.markAll();
    for (const o of this.objects) if (!o.dead) o.dead = true;
  }

  // Hints for the coach: the dirtiest unfinished spot.
  dirtiestSpot(yMin = -1e9, yMax = 1e9) {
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

  // Up to `max` spots that still need work (dirtiest cell of each unfinished part, plus grime objects).
  remainingSpots(yMin, yMax, max = 3) {
    const out = [];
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

  // Small portrait of the car (used for the before/after share card).
  snapshot(w, h, mood = 'idle') {
    const c = makeCanvas(w * 2, h * 2);
    const ctx = c.getContext('2d');
    const s = Math.min((w * 2) / this.m.cw, (h * 2) / this.m.ch) * 0.98;
    ctx.translate(w, h);
    ctx.scale(s, s);
    const sweeps = this.sweeps;
    this.sweeps = [];
    this.render(ctx, 0, mood);
    this.sweeps = sweeps;
    return c;
  }

  render(ctx, t, mood) {
    const m = this.m;
    const x0 = -m.cw / 2;
    const y0 = -m.ch / 2;
    ctx.drawImage(this.base, x0, y0, m.cw, m.ch);
    if (this.dull) ctx.drawImage(this.dull.out, x0, y0, m.cw, m.ch);
    for (const o of this.objects) if (o.kind === 'treasure' && !o.dead && !o.revealed) drawTreasure(ctx, o, t);
    ctx.drawImage(this.film.out, x0, y0, m.cw, m.ch);
    for (const o of this.objects) if (o.kind === 'oil' && !o.dead) drawOil(ctx, o, t);
    ctx.drawImage(this.mud.out, x0, y0, m.cw, m.ch);
    for (const o of this.objects) {
      if (o.dead) continue;
      if (o.kind === 'caked') drawCaked(ctx, o);
      else if (o.kind === 'sticker') drawSticker(ctx, o);
      else if (o.kind === 'poop') drawPoop(ctx, o);
    }
    ctx.drawImage(this.foam.out, x0, y0, m.cw, m.ch);
    if (m.drawOverlay) m.drawOverlay(ctx, t, mood);
    for (const o of this.objects) if (o.kind === 'leaf' && !o.dead) drawLeaf(ctx, o);
    for (const b of this.beads) {
      const a = Math.min(1, b.life / 0.6);
      ctx.fillStyle = `rgba(255,255,255,${0.7 * a})`;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, b.r, b.r * 0.85, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = `rgba(35,70,100,${0.18 * a})`;
      ctx.beginPath();
      ctx.ellipse(b.x + b.r * 0.2, b.y + b.r * 0.35, b.r * 0.8, b.r * 0.45, 0, 0, TAU);
      ctx.fill();
    }
    for (const o of this.objects) {
      if (o.kind !== 'ladybug' || o.dead) continue;
      if (o.z > 1) {
        ctx.fillStyle = 'rgba(25,35,50,0.2)';
        ctx.beginPath();
        ctx.ellipse(o.x + o.z * 0.3, o.y + o.z * 0.5, 7, 6, 0, 0, TAU);
        ctx.fill();
      }
      const s = 1 + o.z / 60;
      ctx.save();
      ctx.translate(o.x, o.y);
      ctx.scale(s, s);
      drawLadybug(ctx, 0, 0, o.rot, o.r, o.wing ? 0.6 + Math.sin(t * 60) * 0.4 : 0, o.walkT > 0 ? t : 0);
      ctx.restore();
    }
    for (const gl of this.glints) {
      if (gl.t < 0) continue;
      const k = gl.t / gl.life;
      const sc = Math.sin(k * Math.PI);
      drawGlint(ctx, gl.x, gl.y, gl.s * (0.4 + sc), gl.rot + k * 1.5, sc, gl.gold);
    }
    for (const o of this.objects) if (o.kind === 'treasure' && !o.dead && o.revealed) drawTreasure(ctx, o, t);
    for (const s of this.sweeps) this.drawSweep(ctx, s);
  }

  drawSweep(ctx, s) {
    const m = this.m;
    const k = s.t / s.dur;
    ctx.save();
    ctx.clip(m.silhouette);
    ctx.beginPath();
    ctx.rect(s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0);
    ctx.clip();
    const cx = (s.x0 + s.x1) / 2;
    const cy = (s.y0 + s.y1) / 2;
    const span = Math.hypot(s.x1 - s.x0, s.y1 - s.y0);
    ctx.translate(cx, cy);
    ctx.rotate(-0.7);
    const pos = -span * 0.7 + k * span * 1.4;
    const bw = Math.max(26, span * 0.16);
    const g = ctx.createLinearGradient(pos - bw, 0, pos + bw, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, `rgba(255,255,255,${0.75 * (1 - k * 0.4)})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(pos - bw, -span, bw * 2, span * 2);
    ctx.restore();
  }

  addWholeSweep(dur = 1.1) {
    const m = this.m;
    this.sweeps.push({ x0: -m.cw / 2, y0: -m.ch / 2, x1: m.cw / 2, y1: m.ch / 2, t: 0, dur });
  }

  dispose() {
    for (const c of [this.base, this.mud?.art, this.mud?.out, this.film?.art, this.film?.out, this.foam?.art, this.foam?.out, this.dull?.art, this.dull?.out, this.shadow?.canvas]) {
      if (c) {
        c.width = 1;
        c.height = 1;
      }
    }
  }
}

function drawGlint(ctx, x, y, s, rot, a, gold) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = Math.max(0, Math.min(1, a));
  ctx.fillStyle = gold ? '#FFE9A0' : '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.quadraticCurveTo(s * 0.12, -s * 0.12, s, 0);
  ctx.quadraticCurveTo(s * 0.12, s * 0.12, 0, s);
  ctx.quadraticCurveTo(-s * 0.12, s * 0.12, -s, 0);
  ctx.quadraticCurveTo(-s * 0.12, -s * 0.12, 0, -s);
  ctx.fill();
  ctx.globalAlpha *= 0.5;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.35, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const L = dx * dx + dy * dy;
  let t = L > 0 ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
  t = clamp(t);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

function makeShadow(m) {
  const s = 0.5;
  const pad = 40;
  const c = makeCanvas((m.cw + pad * 2) * s, (m.ch + pad * 2) * s);
  const ctx = c.getContext('2d');
  ctx.setTransform(s, 0, 0, s, (m.cw / 2 + pad) * s, (m.ch / 2 + pad) * s);
  ctx.shadowColor = 'rgba(25,35,50,0.45)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = 'rgba(25,35,50,0.32)';
  ctx.fill(m.silhouette);
  return { canvas: c, pad };
}
