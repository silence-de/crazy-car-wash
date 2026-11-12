// Procedural art primitives for the v6 scene, kept separate on purpose: the later prototype
// versions can reuse drawBackdrop / drawCar / drawPanel by passing their own geometry instead
// of rewriting a car renderer each time. Pure canvas drawing only — no DOM at module load,
// no game state, no timers. Everything is drawn in a fixed 390x844 virtual space.
export const ART = {
  ink: '#23374D', inkSoft: 'rgba(35,55,77,0.55)', inkFaint: 'rgba(35,55,77,0.18)',
  cream: '#FFF4DD', paper: '#FFFDF7', lemon: '#FFD35C', lemonDeep: '#F5B82E',
  mint: '#6ED3A3', sky: '#67C2EE', coral: '#FF7F66',
  water: '#2E86C1', waterLight: '#8FD0F4', waterDeep: '#185FA5',
  washed: '#2FA37A', danger: '#E24B4A', warn: '#E8A33D',
  mud: '#B9834A', mudDark: '#7A5128', dam: '#6B4A2F', damDark: '#3E2A19',
  oil: '#4A3A68', oilEdge: '#2B2042', foam: '#F4FBFF', gold: '#F2C14E',
};

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) =>
    Math.max(0, Math.min(255, Math.round(v + (amt > 0 ? (255 - v) * amt : v * amt)))));
  return '#' + ch.map((v) => v.toString(16).padStart(2, '0')).join('');
}

function rr(ctx, x, y, w, h, r) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}
function circ(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.closePath(); }
// Deterministic per-cell jitter: the dirt pattern must not flicker between frames.
function hash(a, b = 0) {
  const v = Math.sin((a + 1) * 127.1 + (b + 1) * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

function strokeInk(ctx, w = 3) {
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.lineWidth = w; ctx.strokeStyle = ART.ink; ctx.stroke();
}

export function drawBackdrop(ctx, g, t = 0) {
  const bg = ctx.createLinearGradient(0, 0, 0, 844);
  bg.addColorStop(0, '#DCEFF2');
  bg.addColorStop(0.46, '#EAF6F3');
  bg.addColorStop(1, '#F6E7C8');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 390, 844);

  // Same polka-dot paper as the app shell, so this does not look like a foreign screen.
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  for (let y = 12; y < 590; y += 36) {
    for (let x = 12; x < 390; x += 36) { circ(ctx, x, y, 1.6); ctx.fill(); }
  }

  // Tiled wash-bay floor with a soft perspective vanishing toward the back wall.
  ctx.fillStyle = '#CDE2E6'; ctx.fillRect(0, 588, 390, 256);
  const floor = ctx.createLinearGradient(0, 588, 0, 844);
  floor.addColorStop(0, 'rgba(35,55,77,0.10)');
  floor.addColorStop(1, 'rgba(35,55,77,0)');
  ctx.fillStyle = floor; ctx.fillRect(0, 588, 390, 256);
  ctx.strokeStyle = 'rgba(35,55,77,0.13)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(0, 588); ctx.lineTo(390, 588); ctx.stroke();
  for (let k = -3; k <= 9; k++) {
    ctx.beginPath(); ctx.moveTo(k * 52, 588); ctx.lineTo(k * 70 - 90, 844); ctx.stroke();
  }
  for (const y of [632, 690, 764]) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(390, y); ctx.stroke();
  }
  // Puddle + contact shadow under the car.
  ctx.fillStyle = 'rgba(35,55,77,0.13)';
  ctx.beginPath(); ctx.ellipse(195, 574, 176, 22, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(143,208,244,0.22)';
  ctx.beginPath(); ctx.ellipse(195, 590, 150, 11, 0, 0, Math.PI * 2); ctx.fill();
  for (let k = 0; k < 3; k++) {
    const ph = (t * 0.6 + k / 3) % 1;
    ctx.strokeStyle = `rgba(255,255,255,${0.28 * (1 - ph)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(195, 590, 26 + ph * 120, 4 + ph * 8, 0, 0, Math.PI * 2); ctx.stroke();
  }
}

function bodyPath(ctx) {
  ctx.beginPath();
  ctx.moveTo(16, 544);
  ctx.lineTo(16, 306);
  ctx.quadraticCurveTo(16, 256, 54, 246);
  ctx.quadraticCurveTo(122, 230, 170, 232);
  ctx.lineTo(230, 232);
  ctx.quadraticCurveTo(288, 230, 348, 248);
  ctx.quadraticCurveTo(378, 258, 378, 306);
  ctx.lineTo(378, 544);
  ctx.quadraticCurveTo(378, 556, 364, 556);
  ctx.lineTo(30, 556);
  ctx.quadraticCurveTo(16, 556, 16, 544);
  ctx.closePath();
}

function glassPath(ctx) {
  ctx.beginPath();
  ctx.moveTo(94, 238);
  ctx.quadraticCurveTo(110, 194, 150, 190);
  ctx.lineTo(246, 190);
  ctx.quadraticCurveTo(286, 194, 302, 238);
  ctx.closePath();
}

function drawWheel(ctx, cx, cy) {
  ctx.fillStyle = 'rgba(35,55,77,0.16)';
  circ(ctx, cx, cy + 2, 36); ctx.fill();
  const tyre = ctx.createRadialGradient(cx - 8, cy - 10, 4, cx, cy, 32);
  tyre.addColorStop(0, '#4E5C69'); tyre.addColorStop(0.7, '#333E4B'); tyre.addColorStop(1, '#1F2833');
  ctx.fillStyle = tyre; circ(ctx, cx, cy, 31); ctx.fill();
  strokeInk(ctx, 3);
  ctx.save();
  circ(ctx, cx, cy, 27); ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 3;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 22, cy + Math.sin(a) * 22);
    ctx.lineTo(cx + Math.cos(a + 0.16) * 31, cy + Math.sin(a + 0.16) * 31);
    ctx.stroke();
  }
  ctx.restore();
  const hub = ctx.createLinearGradient(cx - 18, cy - 18, cx + 18, cy + 18);
  hub.addColorStop(0, '#F4FAFC'); hub.addColorStop(0.5, '#B9CBD6'); hub.addColorStop(1, '#7C93A2');
  ctx.fillStyle = hub; circ(ctx, cx, cy, 17); ctx.fill(); strokeInk(ctx, 2.4);
  ctx.strokeStyle = '#6E8797'; ctx.lineWidth = 3.4;
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.3;
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * 13, cy + Math.sin(a) * 13); ctx.stroke();
  }
  ctx.fillStyle = '#E8F2F6'; circ(ctx, cx, cy, 5.5); ctx.fill(); strokeInk(ctx, 2);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath(); ctx.ellipse(cx - 8, cy - 12, 8, 4, -0.6, 0, Math.PI * 2); ctx.fill();
}

export function drawCar(ctx, g, t = 0) {
  // Body: horizontal paint gradient + vertical shading, the same two-layer trick carArt.js uses.
  bodyPath(ctx);
  const paint = ctx.createLinearGradient(16, 0, 378, 0);
  paint.addColorStop(0, '#D9E9EE');
  paint.addColorStop(0.16, '#F6FBFB');
  paint.addColorStop(0.42, '#FFFFFF');
  paint.addColorStop(0.72, '#EAF3F5');
  paint.addColorStop(1, '#B9CFD9');
  ctx.fillStyle = paint; ctx.fill();
  ctx.save();
  bodyPath(ctx); ctx.clip();
  const vert = ctx.createLinearGradient(0, 232, 0, 556);
  vert.addColorStop(0, 'rgba(255,255,255,0.22)');
  vert.addColorStop(0.5, 'rgba(255,255,255,0)');
  vert.addColorStop(1, 'rgba(35,55,77,0.16)');
  ctx.fillStyle = vert; ctx.fillRect(0, 232, 390, 330);
  const spec = ctx.createRadialGradient(120, 300, 0, 120, 300, 150);
  spec.addColorStop(0, 'rgba(255,255,255,0.38)');
  spec.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = spec; ctx.fillRect(0, 232, 390, 330);
  // Door seams and handle remain visible in the margins around the grid.
  ctx.strokeStyle = 'rgba(35,55,77,0.20)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(195, 274); ctx.lineTo(195, 520); ctx.stroke();
  rr(ctx, 168, 372, 20, 7, 3); ctx.fillStyle = 'rgba(35,55,77,0.18)'; ctx.fill();
  rr(ctx, 208, 372, 20, 7, 3); ctx.fill();
  ctx.restore();
  strokeInk(ctx, 3.4);

  // Cabin glass with streaked highlights, then a B pillar.
  glassPath(ctx);
  const glass = ctx.createLinearGradient(0, 188, 0, 240);
  glass.addColorStop(0, '#7FA6C6'); glass.addColorStop(0.45, '#3F6287'); glass.addColorStop(1, '#274158');
  ctx.fillStyle = glass; ctx.fill();
  ctx.save();
  glassPath(ctx); ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.20)';
  for (let k = -2; k < 5; k++) {
    ctx.beginPath();
    ctx.moveTo(96 + k * 44, 240); ctx.lineTo(128 + k * 44, 186);
    ctx.lineTo(142 + k * 44, 186); ctx.lineTo(110 + k * 44, 240);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  rr(ctx, 112, 198, 168, 7, 3); ctx.fill();
  ctx.restore();
  strokeInk(ctx, 3);
  ctx.fillStyle = '#E9F4F8';
  rr(ctx, 191, 190, 8, 50, 3); ctx.fill(); strokeInk(ctx, 2);

  // Lamps, bumper and mirrors give the silhouette a car reading at a glance.
  for (const [x, flip] of [[24, -1], [366, 1]]) {
    ctx.save(); ctx.translate(x, 330); ctx.scale(flip, 1);
    const lamp = ctx.createLinearGradient(0, -12, 0, 12);
    lamp.addColorStop(0, '#FFF6C9'); lamp.addColorStop(1, '#F2C14E');
    ctx.fillStyle = lamp;
    ctx.beginPath(); ctx.ellipse(0, 0, 9, 13, 0, 0, Math.PI * 2); ctx.fill();
    strokeInk(ctx, 2.2);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath(); ctx.ellipse(-2, -5, 3.5, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#8FA8B7';
  rr(ctx, 12, 496, 366, 20, 8); ctx.fill(); strokeInk(ctx, 2.6);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  rr(ctx, 20, 499, 350, 4, 2); ctx.fill();

  for (const x of [104, 286]) drawWheel(ctx, x, 556);

  // The nozzle sits directly above the source cell, so "where water comes from" needs no text.
  const nx = g.GX + 3 * g.STEP + g.CELL / 2;
  ctx.fillStyle = '#8FA8B7';
  rr(ctx, nx - 15, 232, 30, 16, 5); ctx.fill(); strokeInk(ctx, 2.4);
  ctx.fillStyle = '#B9CBD6';
  rr(ctx, nx - 6, 246, 12, 12, 3); ctx.fill(); strokeInk(ctx, 2);
  ctx.fillStyle = ART.waterLight;
  const pulse = 2.2 + Math.sin(t * 4) * 1.1;
  circ(ctx, nx, 258 + 4 + Math.sin(t * 4) * 2, pulse); ctx.fill();
}

function panelGrad(ctx, x, y, s, h) {
  // Clean panels are translucent on purpose: the car's paint gradient and specular highlight
  // show through, so "clean" reads as glossy bodywork rather than a flat spreadsheet.
  const g = ctx.createLinearGradient(x, y, x + s, y + s);
  const bright = Math.max(0, Math.min(1, (h + 5) / 11));
  const top = 226 + Math.round(bright * 20);
  g.addColorStop(0, `rgba(${top + 18},${top + 26},${top + 28},0.32)`);
  g.addColorStop(1, `rgba(${top - 20},${top - 4},${top + 2},0.44)`);
  return g;
}

function drawDirt(ctx, cx, cy, ch, i) {
  if (ch === 'm') {
    ctx.fillStyle = 'rgba(90,56,26,0.36)';
    for (let k = 0; k < 7; k++) {
      const a = hash(i, k) * Math.PI * 2, d = 4 + hash(i, k + 20) * 13;
      circ(ctx, cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.7, 2 + hash(i, k + 40) * 3.6); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,236,198,0.35)';
    circ(ctx, cx - 8, cy - 9, 3); ctx.fill();
    circ(ctx, cx + 10, cy + 6, 2); ctx.fill();
  } else if (ch === 'c') {
    ctx.strokeStyle = 'rgba(255,236,198,0.42)'; ctx.lineWidth = 1.8;
    for (let k = 0; k < 4; k++) {
      const x = cx - 13 + k * 8 + hash(i, k) * 3;
      ctx.beginPath(); ctx.moveTo(x, cy + 14); ctx.lineTo(x + 5, cy - 2);
      ctx.lineTo(x - 2, cy - 13); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    rr(ctx, cx - 15, cy + 10, 30, 5, 2); ctx.fill();
  } else if (ch === 'o') {
    const oil = ctx.createRadialGradient(cx - 4, cy - 5, 1, cx, cy, 18);
    oil.addColorStop(0, '#8A6FB6'); oil.addColorStop(0.55, '#4A3A68'); oil.addColorStop(1, '#2B2042');
    ctx.fillStyle = oil; circ(ctx, cx, cy, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(140,230,220,0.42)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy + 1, 10, 0.25, Math.PI - 0.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,170,220,0.35)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(cx, cy + 1, 13, Math.PI + 0.3, Math.PI * 2 - 0.3); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(cx - 6, cy - 8, 4, 2, -0.6, 0, Math.PI * 2); ctx.fill();
  } else if (ch === 'i') {
    ctx.strokeStyle = '#B07A17'; ctx.lineWidth = 5;
    circ(ctx, cx, cy + 2, 9); ctx.stroke();
    ctx.strokeStyle = ART.gold; ctx.lineWidth = 4;
    circ(ctx, cx, cy + 2, 9); ctx.stroke();
    ctx.fillStyle = '#7FE0F5';
    ctx.beginPath(); ctx.moveTo(cx - 4, cy - 10); ctx.lineTo(cx + 4, cy - 10);
    ctx.lineTo(cx, cy - 15); ctx.closePath(); ctx.fill();
    strokeInk(ctx, 1.4);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    circ(ctx, cx - 3, cy - 11, 1.5); ctx.fill();
  } else if (ch === 'g') {
    ctx.strokeStyle = 'rgba(35,55,77,0.35)'; ctx.lineWidth = 2;
    for (let k = -16; k <= 16; k += 8) {
      ctx.beginPath(); ctx.moveTo(cx + k - 7, cy + 14); ctx.lineTo(cx + k + 7, cy - 14); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    circ(ctx, cx, cy, 8); ctx.fill();
    ctx.strokeStyle = ART.danger; ctx.lineWidth = 2.4;
    circ(ctx, cx, cy, 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - 5, cy - 5); ctx.lineTo(cx + 5, cy + 5); ctx.stroke();
  }
}

export function drawPanel(ctx, g, i, ch, o) {
  const { x, y, s, h } = o;
  const cx = x + s / 2, cy = y + s / 2;
  // Base paint, then a soft top highlight so the grid reads as glossy body panels, not a table.
  ctx.fillStyle = panelGrad(ctx, x, y, s, h);
  rr(ctx, x + 1.5, y + 1.5, s - 3, s - 3, 8); ctx.fill();
  ctx.strokeStyle = 'rgba(35,55,77,0.16)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  rr(ctx, x + 5, y + 4, s - 10, 7, 3); ctx.fill();

  if (ch === 'm' || ch === 'c' || ch === 'o') {
    const base = ch === 'm' ? ART.mud : ch === 'c' ? ART.dam : ART.oil;
    const edge = ch === 'm' ? ART.mudDark : ch === 'c' ? ART.damDark : ART.oilEdge;
    const dg = ctx.createLinearGradient(x, y, x + s, y + s);
    dg.addColorStop(0, shade(base, 0.2)); dg.addColorStop(0.6, base); dg.addColorStop(1, shade(base, -0.15));
    ctx.fillStyle = dg;
    rr(ctx, x + 2, y + 2, s - 4, s - 4, 7); ctx.fill();
    ctx.strokeStyle = edge; ctx.lineWidth = 1.6; ctx.stroke();
  } else if (ch === 'g') {
    ctx.fillStyle = 'rgba(103,194,238,0.20)';
    rr(ctx, x + 2, y + 2, s - 4, s - 4, 7); ctx.fill();
  }
  if (o.justClean) {
    const clean = ctx.createLinearGradient(x, y, x + s, y + s);
    clean.addColorStop(0, '#FFFFFF'); clean.addColorStop(1, '#DDF5EE');
    ctx.fillStyle = clean;
    rr(ctx, x + 2, y + 2, s - 4, s - 4, 7); ctx.fill();
    ctx.strokeStyle = '#8FD3BF'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x + 9, y + s - 10); ctx.lineTo(x + s - 10, y + 9); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    circ(ctx, x + s - 11, y + 11, 2.4); ctx.fill();
  }
  drawDirt(ctx, cx, cy, ch, i);

  // Source nozzle is drawn on the panel itself as a small shower head.
  if (i === o.sourceIndex) {
    ctx.fillStyle = ART.waterDeep;
    rr(ctx, cx - 10, cy - 13, 20, 8, 3); ctx.fill(); strokeInk(ctx, 1.8);
    ctx.fillStyle = ART.waterLight;
    for (let k = -1; k <= 1; k++) {
      circ(ctx, cx + k * 6, cy - 1, 2.2); ctx.fill();
    }
    const d = (o.t * 22) % 14;
    ctx.fillStyle = 'rgba(143,208,244,0.75)';
    circ(ctx, cx, cy + 5 + d, 2.4 - d * 0.09); ctx.fill();
  }

  if (o.inWater) {
    ctx.fillStyle = 'rgba(103,194,238,0.18)';
    rr(ctx, x + 2, y + 2, s - 4, s - 4, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(46,134,193,0.45)'; ctx.lineWidth = 1.4; ctx.stroke();
  }
  if (o.inSlot) {
    ctx.strokeStyle = ART.waterDeep; ctx.lineWidth = 2.4;
    rr(ctx, x + 2.5, y + 2.5, s - 5, s - 5, 8); ctx.stroke();
  }
  if (o.placement) {
    if (o.placement.type === 'guide') {
      const pg = ctx.createLinearGradient(x, y, x + s, y + s);
      pg.addColorStop(0, '#FFFFFF'); pg.addColorStop(1, '#BFE3F7');
      ctx.fillStyle = pg;
      rr(ctx, x + 4, y + 4, s - 8, s - 8, 7); ctx.fill(); strokeInk(ctx, 2.2);
      ctx.strokeStyle = ART.waterDeep; ctx.lineWidth = 2; ctx.stroke();
      drawArrow(ctx, cx, cy, o.placement.dir, 10, ART.waterDeep);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      rr(ctx, x + 4, y + 4, s - 8, s - 8, 7); ctx.fill(); strokeInk(ctx, 2);
      for (const [dx, dy, rad] of [[-8, 5, 5], [2, -5, 6.5], [9, 8, 4]]) {
        ctx.fillStyle = 'rgba(143,208,244,0.55)';
        circ(ctx, cx + dx, cy + dy, rad); ctx.fill();
        ctx.strokeStyle = ART.water; ctx.lineWidth = 1.6; circ(ctx, cx + dx, cy + dy, rad); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        circ(ctx, cx + dx - rad * 0.3, cy + dy - rad * 0.3, 1.6); ctx.fill();
      }
    }
  }
  // Corner markers for the preview: green = gets washed, red = something bad happens.
  if (o.washedMark) {
    ctx.fillStyle = ART.washed; circ(ctx, x + 9, y + 9, 5.5); ctx.fill();
    strokeInk(ctx, 1.4);
    ctx.strokeStyle = '#FFF'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(x + 6.5, y + 9); ctx.lineTo(x + 8.5, y + 11); ctx.lineTo(x + 11.5, y + 7); ctx.stroke();
  }
  if (o.badMark) {
    ctx.fillStyle = ART.danger; circ(ctx, x + s - 9, y + 9, 5.5); ctx.fill();
    strokeInk(ctx, 1.4);
    ctx.fillStyle = '#FFF'; ctx.fillRect(x + s - 10, y + 6, 2, 5);
    circ(ctx, x + s - 9, y + 12.5, 1.1); ctx.fill();
  }
  if (o.hover) {
    ctx.strokeStyle = ART.ink; ctx.lineWidth = 2;
    rr(ctx, x - 1, y - 1, s + 2, s + 2, 10); ctx.stroke();
  }
}

function drawArrow(ctx, cx, cy, dir, size, color) {
  const d = { D: [0, 1], L: [-1, 0], R: [1, 0], U: [0, -1] }[dir] || [0, 1];
  const px = -d[1], py = d[0];
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(cx - d[0] * size, cy - d[1] * size);
  ctx.lineTo(cx + d[0] * size * 0.6, cy + d[1] * size * 0.6); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + d[0] * size * 1.2, cy + d[1] * size * 1.2);
  ctx.lineTo(cx + d[0] * size * 0.15 + px * size * 0.65, cy + d[1] * size * 0.15 + py * size * 0.65);
  ctx.lineTo(cx + d[0] * size * 0.15 - px * size * 0.65, cy + d[1] * size * 0.15 - py * size * 0.65);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

export function drawTrunk(ctx, g, path, t = 0) {
  if (path.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(24,95,165,0.20)'; ctx.lineWidth = 15;
  ctx.beginPath();
  path.forEach((i, k) => {
    const c = i % g.COLS, r = (i / g.COLS) | 0;
    const x = g.GX + c * g.STEP + g.CELL / 2, y = g.GY + r * g.STEP + g.CELL / 2;
    if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.strokeStyle = ART.waterDeep; ctx.lineWidth = 5;
  ctx.setLineDash([9, 8]); ctx.lineDashOffset = -(t * 34) % 17;
  ctx.stroke();
  ctx.restore();
}

export function drawSplash(ctx, cx, cy, t) {
  const ph = (t / 0.22) % 1;
  ctx.save();
  ctx.strokeStyle = `rgba(46,134,193,${0.7 * (1 - ph)})`; ctx.lineWidth = 3;
  circ(ctx, cx, cy, 6 + ph * 22); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (let k = 0; k < 5; k++) {
    const a = k * 1.9 + t * 7;
    const d = 9 + ph * 18;
    circ(ctx, cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2.5 * (1 - ph) + 0.6); ctx.fill();
  }
  ctx.restore();
}

export function drawFocus(ctx, x, y, s, t) {
  const p = 0.5 + 0.5 * Math.sin(t * 4.5);
  ctx.save();
  ctx.strokeStyle = `rgba(245,184,46,${0.55 + p * 0.45})`;
  ctx.lineWidth = 3.5 + p * 1.5;
  rr(ctx, x - 5 - p * 3, y - 5 - p * 3, s + 10 + p * 6, s + 10 + p * 6, 12); ctx.stroke();
  const cy = y - 20 - p * 5;
  ctx.fillStyle = ART.lemonDeep;
  ctx.beginPath();
  ctx.moveTo(x + s / 2, cy + 12);
  ctx.lineTo(x + s / 2 - 8, cy);
  ctx.lineTo(x + s / 2 + 8, cy);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}
