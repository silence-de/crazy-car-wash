// The shop front on the home screen. It visibly grows as upgrades and levels are bought.
import { store, upg } from './save.js';
import { roundRect, TAU } from './util.js';

const INK = '#23374D';

function cloud(ctx, x, y, s) {
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(x, y, 18 * s, 0, TAU);
  ctx.arc(x + 20 * s, y - 10 * s, 22 * s, 0, TAU);
  ctx.arc(x + 44 * s, y, 17 * s, 0, TAU);
  ctx.rect(x, y, 44 * s, 17 * s);
  ctx.fill();
}

function bubble(ctx, x, y, r, a) {
  ctx.globalAlpha = a;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(103,194,238,0.9)';
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.25, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function strokeFill(ctx, fill, lw = 3) {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lw;
  ctx.strokeStyle = INK;
  ctx.stroke();
}

function duck(ctx, x, y, t, s) {
  const bob = Math.sin(t * 4) * 2;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(s, s);
  // hose
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(14, -14);
  ctx.quadraticCurveTo(40, -30, 34, -52);
  ctx.stroke();
  ctx.strokeStyle = '#FF7F66';
  ctx.lineWidth = 4;
  ctx.stroke();
  // spray
  ctx.fillStyle = 'rgba(160,225,250,0.7)';
  ctx.beginPath();
  ctx.moveTo(34, -52);
  ctx.lineTo(18 + Math.sin(t * 10) * 3, -86);
  ctx.lineTo(48 + Math.sin(t * 10) * 3, -82);
  ctx.closePath();
  ctx.fill();
  // body
  ctx.beginPath();
  ctx.ellipse(0, 0, 22, 17, 0, 0, TAU);
  strokeFill(ctx, '#FFD95A');
  ctx.beginPath();
  ctx.ellipse(6, -24, 14, 13, 0, 0, TAU);
  strokeFill(ctx, '#FFD95A');
  ctx.beginPath();
  ctx.moveTo(18, -24);
  ctx.lineTo(30, -21);
  ctx.lineTo(18, -16);
  ctx.closePath();
  strokeFill(ctx, '#FFA94D', 2);
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(10, -27, 2.2, 0, TAU);
  ctx.fill();
  // cap
  ctx.beginPath();
  ctx.moveTo(-8, -33);
  ctx.quadraticCurveTo(6, -46, 20, -33);
  ctx.closePath();
  strokeFill(ctx, '#67C2EE', 2.5);
  ctx.beginPath();
  ctx.ellipse(-12, 2, 9, 6, 0.4, 0, TAU);
  strokeFill(ctx, '#F5C842', 2);
  ctx.restore();
}

export function drawHome(ctx, game) {
  const { W, H, t } = game;
  const s = store.s;
  const lvl = s.level;
  const base = game.homeBase || H - 300; // ground line sits just above the bottom panel
  const k = Math.max(0.55, Math.min(W / 345, (base - 160) / 285));
  const cx = W / 2;

  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, base);
  sky.addColorStop(0, '#8FD3F4');
  sky.addColorStop(0.55, '#CFEFFA');
  sky.addColorStop(1, '#FFF4DD');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // sun
  const sx = W * 0.82;
  const sy = base - 330 * k;
  const glow = ctx.createRadialGradient(sx, sy, 10, sx, sy, 90 * k);
  glow.addColorStop(0, 'rgba(255,240,170,0.9)');
  glow.addColorStop(1, 'rgba(255,240,170,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sx - 100 * k, sy - 100 * k, 200 * k, 200 * k);
  ctx.beginPath();
  ctx.arc(sx, sy, 30 * k, 0, TAU);
  ctx.fillStyle = '#FFE58A';
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    const x = ((t * (8 + i * 4) + i * 160) % (W + 160)) - 100;
    cloud(ctx, x, base - (300 - i * 60) * k, k * (0.9 + i * 0.15));
  }
  // skyline
  const sk = ['#BFD9E8', '#D3E4EF', '#E3D8F0', '#C8E6DA'];
  let x0 = -10;
  let i = 0;
  while (x0 < W) {
    const bw = (40 + ((i * 37) % 30)) * k;
    const bh = (50 + ((i * 53) % 70)) * k;
    ctx.fillStyle = sk[i % sk.length];
    ctx.fillRect(x0, base - 150 * k - bh, bw, bh + 150 * k);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let wy = base - 150 * k - bh + 8 * k; wy < base - 160 * k; wy += 14 * k) for (let wx = x0 + 6 * k; wx < x0 + bw - 8 * k; wx += 12 * k) ctx.fillRect(wx, wy, 5 * k, 7 * k);
    x0 += bw + 4 * k;
    i++;
  }
  // trees behind the shop
  for (const [tx, r] of [[cx - 175 * k, 26], [cx + 178 * k, 30], [cx - 150 * k, 20]]) {
    ctx.beginPath();
    ctx.arc(tx, base - 120 * k, r * k, 0, TAU);
    strokeFill(ctx, '#86D9AE', 2.5);
  }
  // ground: sidewalk + road
  ctx.fillStyle = '#F3E7CF';
  ctx.fillRect(0, base, W, 36 * k);
  ctx.strokeStyle = 'rgba(35,55,77,0.12)';
  ctx.lineWidth = 2;
  for (let x = 0; x < W; x += 28 * k) {
    ctx.beginPath();
    ctx.moveTo(x, base);
    ctx.lineTo(x, base + 36 * k);
    ctx.stroke();
  }
  ctx.fillStyle = '#9AA9B6';
  ctx.fillRect(0, base + 36 * k, W, H);
  ctx.fillStyle = '#FFFFFF';
  for (let x = ((t * 0) % 60) - 20; x < W; x += 60) ctx.fillRect(x, base + 78 * k, 30, 5);
  ctx.fillStyle = INK;
  ctx.fillRect(0, base, W, 3);

  // ---- building
  const bw = 300 * k;
  const bh = 200 * k;
  const bx = cx - bw / 2;
  const by = base - bh;
  roundRect(ctx, bx, by, bw, bh + 2, 10 * k);
  strokeFill(ctx, '#FFF7E8');
  ctx.save();
  roundRect(ctx, bx, by, bw, bh, 10 * k);
  ctx.clip();
  ctx.fillStyle = '#FFE3D6';
  ctx.fillRect(bx, by + bh - 34 * k, bw, 34 * k);
  ctx.restore();
  roundRect(ctx, bx - 8 * k, by - 14 * k, bw + 16 * k, 22 * k, 8 * k);
  strokeFill(ctx, '#FF9F86');

  // string lights (Lv 3+)
  if (lvl >= 3) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let j = 0; j <= 10; j++) {
      const lx = bx + (bw * j) / 10;
      const ly = by + 14 * k + Math.sin((j / 10) * Math.PI * 5) * 4 * k;
      if (j === 0) ctx.moveTo(lx, ly);
      else ctx.lineTo(lx, ly);
    }
    ctx.stroke();
    const cols = ['#FF7F66', '#FFD35C', '#6ED3A3', '#67C2EE', '#A894EE'];
    for (let j = 0; j <= 20; j++) {
      const lx = bx + (bw * j) / 20;
      const ly = by + 16 * k + Math.sin((j / 20) * Math.PI * 5) * 4 * k;
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 3 + j);
      ctx.beginPath();
      ctx.arc(lx, ly, 3.4 * k, 0, TAU);
      ctx.fillStyle = cols[j % cols.length];
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // wash bay arch
  const ax = cx - 10 * k;
  const aw = 150 * k;
  const ah = 140 * k;
  const ay = base - ah;
  ctx.beginPath();
  ctx.moveTo(ax, base);
  ctx.lineTo(ax, ay + 40 * k);
  ctx.quadraticCurveTo(ax, ay, ax + 40 * k, ay);
  ctx.lineTo(ax + aw - 40 * k, ay);
  ctx.quadraticCurveTo(ax + aw, ay, ax + aw, ay + 40 * k);
  ctx.lineTo(ax + aw, base);
  ctx.closePath();
  const inside = ctx.createLinearGradient(0, ay, 0, base);
  inside.addColorStop(0, '#2E4560');
  inside.addColorStop(1, '#4C6F8F');
  strokeFill(ctx, inside);
  ctx.save();
  ctx.clip();
  // rotating brush rollers
  for (const rx of [ax + 24 * k, ax + aw - 44 * k]) {
    roundRect(ctx, rx, ay + 20 * k, 20 * k, ah - 24 * k, 9 * k);
    ctx.fillStyle = '#67C2EE';
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3 * k;
    const off = (t * 60 * k) % (12 * k);
    for (let yy = ay + 10 * k + off; yy < base; yy += 12 * k) {
      ctx.beginPath();
      ctx.moveTo(rx, yy);
      ctx.lineTo(rx + 20 * k, yy - 6 * k);
      ctx.stroke();
    }
    ctx.restore();
    ctx.lineWidth = 2;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  // drips
  ctx.strokeStyle = 'rgba(190,235,255,0.8)';
  ctx.lineWidth = 2;
  for (let j = 0; j < 8; j++) {
    const dx = ax + 50 * k + ((j * 13 * k) % (aw - 100 * k));
    const dy = ay + ((t * 120 + j * 40) % ah);
    ctx.beginPath();
    ctx.moveTo(dx, dy);
    ctx.lineTo(dx, dy + 8 * k);
    ctx.stroke();
  }
  ctx.restore();
  // awning
  const awY = ay - 18 * k;
  ctx.save();
  ctx.beginPath();
  ctx.rect(ax - 12 * k, awY, aw + 24 * k, 22 * k);
  ctx.clip();
  for (let j = 0; j < 10; j++) {
    ctx.fillStyle = j % 2 ? '#FFFFFF' : '#FF7F66';
    ctx.fillRect(ax - 12 * k + j * ((aw + 24 * k) / 10), awY, (aw + 24 * k) / 10 + 1, 22 * k);
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(ax - 12 * k, awY, aw + 24 * k, 22 * k);
  ctx.beginPath();
  for (let j = 0; j < 10; j++) {
    const sx0 = ax - 12 * k + j * ((aw + 24 * k) / 10);
    const sw = (aw + 24 * k) / 10;
    ctx.moveTo(sx0, awY + 22 * k);
    ctx.quadraticCurveTo(sx0 + sw / 2, awY + 32 * k, sx0 + sw, awY + 22 * k);
  }
  ctx.fillStyle = '#FF7F66';
  ctx.fill();
  ctx.stroke();

  // office door + window
  const dx = bx + 22 * k;
  roundRect(ctx, dx, base - 96 * k, 46 * k, 96 * k, 6 * k);
  strokeFill(ctx, '#6ED3A3');
  ctx.beginPath();
  ctx.arc(dx + 23 * k, base - 70 * k, 11 * k, 0, TAU);
  strokeFill(ctx, '#BDE7F7', 2);
  ctx.beginPath();
  ctx.arc(dx + 38 * k, base - 46 * k, 3 * k, 0, TAU);
  ctx.fillStyle = INK;
  ctx.fill();
  roundRect(ctx, dx + 4 * k, base - 118 * k, 38 * k, 14 * k, 4 * k);
  strokeFill(ctx, '#FFFFFF', 2);
  ctx.fillStyle = '#2F9E6F';
  ctx.font = `900 ${9 * k}px ui-rounded,sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('OPEN', dx + 23 * k, base - 110.5 * k);
  roundRect(ctx, dx + 56 * k, base - 120 * k, 52 * k, 44 * k, 6 * k);
  strokeFill(ctx, '#BDE7F7', 2.5);
  ctx.strokeStyle = 'rgba(35,55,77,0.3)';
  ctx.lineWidth = 2;
  for (let j = 1; j < 4; j++) {
    ctx.beginPath();
    ctx.moveTo(dx + 56 * k, base - 120 * k + j * 11 * k);
    ctx.lineTo(dx + 108 * k, base - 120 * k + j * 11 * k);
    ctx.stroke();
  }

  // main sign
  const sw = 214 * k;
  const sh = 58 * k;
  const sgx = cx - sw / 2;
  const sgy = by - 74 * k;
  ctx.fillStyle = INK;
  ctx.fillRect(cx - 60 * k, sgy + sh, 6 * k, 64 * k);
  ctx.fillRect(cx + 54 * k, sgy + sh, 6 * k, 64 * k);
  if (upg('neon')) {
    ctx.save();
    const fl = 0.75 + 0.25 * Math.sin(t * 7) * Math.sin(t * 3.3);
    ctx.shadowColor = `rgba(255,120,180,${0.9 * fl})`;
    ctx.shadowBlur = 22 * k;
    roundRect(ctx, sgx - 6 * k, sgy - 6 * k, sw + 12 * k, sh + 12 * k, 18 * k);
    ctx.strokeStyle = `rgba(255,143,177,${fl})`;
    ctx.lineWidth = 5 * k;
    ctx.stroke();
    ctx.restore();
  }
  roundRect(ctx, sgx, sgy, sw, sh, 14 * k);
  strokeFill(ctx, '#FFD35C', 3);
  ctx.fillStyle = INK;
  ctx.font = `900 ${25 * k}px "PingFang SC","Microsoft YaHei",sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('泡泡湾洗车铺', cx, sgy + sh / 2 + 1);
  if (lvl >= 9) {
    ctx.save();
    ctx.translate(cx + sw / 2 - 4 * k, sgy + 4 * k);
    ctx.rotate(t);
    ctx.fillStyle = '#FFE58A';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let j = 0; j < 10; j++) {
      const a = (j / 10) * TAU;
      const r = (j % 2 ? 6 : 14) * k;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // level flags (Lv 6+)
  if (lvl >= 6) {
    for (const fx of [bx + 10 * k, bx + bw - 10 * k]) {
      ctx.fillStyle = INK;
      ctx.fillRect(fx - 1.5, by - 70 * k, 3, 60 * k);
      ctx.beginPath();
      ctx.moveTo(fx, by - 70 * k);
      ctx.lineTo(fx + (fx < cx ? -1 : 1) * (26 * k + Math.sin(t * 5) * 3 * k), by - 62 * k);
      ctx.lineTo(fx, by - 54 * k);
      ctx.closePath();
      strokeFill(ctx, fx < cx ? '#67C2EE' : '#FF7F66', 2);
    }
  }

  // ---- upgrades in front of the shop
  if (lvl >= 2) {
    for (const px of [dx - 10 * k, dx + 112 * k]) {
      roundRect(ctx, px - 9 * k, base - 20 * k, 18 * k, 20 * k, 4 * k);
      strokeFill(ctx, '#E9B26A', 2);
      ctx.beginPath();
      ctx.arc(px, base - 30 * k, 13 * k, 0, TAU);
      strokeFill(ctx, '#6ED3A3', 2);
    }
  }
  if (upg('sofa')) {
    const fx = bx - 14 * k;
    const fy = base + 2 * k;
    roundRect(ctx, fx, fy - 30 * k, 62 * k, 22 * k, 8 * k);
    strokeFill(ctx, '#FF7F66', 2.5);
    roundRect(ctx, fx - 4 * k, fy - 16 * k, 70 * k, 18 * k, 7 * k);
    strokeFill(ctx, '#FF9F86', 2.5);
    ctx.fillStyle = INK;
    ctx.fillRect(fx + 4 * k, fy + 2 * k, 4 * k, 6 * k);
    ctx.fillRect(fx + 54 * k, fy + 2 * k, 4 * k, 6 * k);
  }
  if (upg('coffee')) {
    const fx = bx + bw - 34 * k;
    const fy = base + 6 * k;
    roundRect(ctx, fx, fy - 44 * k, 54 * k, 40 * k, 6 * k);
    strokeFill(ctx, '#FFFFFF', 2.5);
    ctx.save();
    roundRect(ctx, fx, fy - 44 * k, 54 * k, 40 * k, 6 * k);
    ctx.clip();
    ctx.fillStyle = '#A8733E';
    ctx.fillRect(fx, fy - 20 * k, 54 * k, 6 * k);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(fx + 10 * k, fy - 2 * k, 6 * k, 0, TAU);
    ctx.arc(fx + 44 * k, fy - 2 * k, 6 * k, 0, TAU);
    strokeFill(ctx, '#3B404C', 2);
    roundRect(ctx, fx + 16 * k, fy - 66 * k, 22 * k, 18 * k, 4 * k);
    strokeFill(ctx, '#FFF', 2);
    ctx.fillStyle = '#A8733E';
    ctx.fillRect(fx + 19 * k, fy - 60 * k, 16 * k, 4 * k);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    for (let j = 0; j < 2; j++) {
      const off = ((t * 18 + j * 10) % 20) * k;
      ctx.beginPath();
      ctx.moveTo(fx + (22 + j * 8) * k, fy - 70 * k - off);
      ctx.quadraticCurveTo(fx + (26 + j * 8) * k, fy - 74 * k - off, fx + (22 + j * 8) * k, fy - 78 * k - off);
      ctx.stroke();
    }
  }
  if (upg('apprentice')) duck(ctx, ax + aw * 0.5, base - 14 * k, t, k);

  // bubbles drifting out of the bay
  for (let j = 0; j < 12; j++) {
    const life = (t * 0.25 + j / 12) % 1;
    const bxp = ax + aw * (0.2 + ((j * 0.37) % 0.6)) + Math.sin(t * 2 + j) * 10 * k;
    const byp = base - 40 * k - life * 300 * k;
    bubble(ctx, bxp, byp, (5 + (j % 4) * 3) * k, (1 - life) * 0.9);
  }
}
