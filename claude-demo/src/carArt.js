// Procedural top-down vehicles. Car units (CU) with the origin at the car centre; the front points to -y.
import { profilePath, smoothClosedPath, roundRectPath, roundRect, shade, rgba, mixHex } from './util.js';
import { PAINTS } from './config.js';
import { drawHeadTop } from './avatar.js';

export const INK = '#23374D';
const TIRE = '#2A2F38';
const CHROME = '#DCE3EA';
const HEAD = '#FFF6CF';
const TAIL = '#FF5E62';
const FONT = '"PingFang SC","HarmonyOS Sans SC","Microsoft YaHei",sans-serif';

const probe = document.createElement('canvas').getContext('2d');

// While a raster grid is active, path tests read a cell-resolution bitmap instead of
// calling isPointInPath thousands of times (used when assigning cells to car parts).
let RG = null;
export function withRaster(grid, fn) {
  RG = { ...grid, cache: new Map() };
  try {
    return fn();
  } finally {
    RG = null;
  }
}
function rasterize(path) {
  const c = document.createElement('canvas');
  c.width = RG.cols;
  c.height = RG.rows;
  const ctx = c.getContext('2d');
  ctx.setTransform(1 / RG.cs, 0, 0, 1 / RG.cs, -RG.ox / RG.cs, -RG.oy / RG.cs);
  ctx.fillStyle = '#000';
  ctx.fill(path);
  const d = ctx.getImageData(0, 0, RG.cols, RG.rows).data;
  const out = new Uint8Array(RG.cols * RG.rows);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] > 127 ? 1 : 0;
  return out;
}
export const inPath = (path, x, y) => {
  if (RG) {
    let r = RG.cache.get(path);
    if (!r) {
      r = rasterize(path);
      RG.cache.set(path, r);
    }
    const c = Math.floor((x - RG.ox) / RG.cs);
    const row = Math.floor((y - RG.oy) / RG.cs);
    if (c < 0 || row < 0 || c >= RG.cols || row >= RG.rows) return false;
    return r[row * RG.cols + c] === 1;
  }
  return probe.isPointInPath(path, x, y);
};
const inRect = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

function wheelRects(list) {
  const out = [];
  for (const w of list) {
    const xs = w.x === 0 ? [0] : [w.x, -w.x];
    for (const x of xs) out.push({ x: x - w.w / 2, y: w.y - w.h / 2, w: w.w, h: w.h, big: !!w.big });
  }
  return out;
}

const mirrorShape = (pts) => [pts, pts.map(([x, y]) => [-x, y]).reverse()];
const yRange = (pts) => [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))];

// ---------------------------------------------------------------- drawing helpers

function sf(ctx, path, fill, lw = 3, stroke = INK) {
  ctx.fillStyle = fill;
  ctx.fill(path);
  if (lw > 0) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = stroke;
    ctx.stroke(path);
  }
}

function bodyGradient(ctx, m, half = m.W / 2) {
  const g = ctx.createLinearGradient(-half, 0, half, 0);
  const b = m.colors.paint;
  if (m.golden) {
    g.addColorStop(0, '#B97D06');
    g.addColorStop(0.2, '#F4C430');
    g.addColorStop(0.38, '#FFF1A8');
    g.addColorStop(0.6, '#FFCF3F');
    g.addColorStop(1, '#A86F04');
    return g;
  }
  g.addColorStop(0, shade(b, -0.2));
  g.addColorStop(0.14, shade(b, 0.02));
  g.addColorStop(0.36, shade(b, 0.14));
  g.addColorStop(0.68, b);
  g.addColorStop(1, shade(b, -0.24));
  return g;
}

function glassGradient(ctx, y0, y1) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, '#5E80A3');
  g.addColorStop(0.5, '#3A5674');
  g.addColorStop(1, '#2B425C');
  return g;
}

function drawTire(ctx, r) {
  ctx.save();
  const p = roundRectPath(r.x, r.y, r.w, r.h, Math.min(r.w, r.h) * 0.42);
  ctx.fillStyle = TIRE;
  ctx.fill(p);
  ctx.clip(p);
  ctx.strokeStyle = '#3D4450';
  ctx.lineWidth = r.big ? 5 : 3;
  const step = r.big ? 14 : 8;
  for (let y = r.y + 4; y < r.y + r.h; y += step) {
    ctx.beginPath();
    ctx.moveTo(r.x, y);
    ctx.lineTo(r.x + r.w, y + (r.big ? 6 : 0));
    ctx.stroke();
  }
  ctx.restore();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = INK;
  ctx.stroke(p);
}

function lamp(ctx, x, y, rx, ry, color, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-rx * 0.3, -ry * 0.25, rx * 0.35, ry * 0.32, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fill();
  ctx.restore();
}

function mirrors(ctx, m, y, out = 16, color) {
  const half = m.W / 2;
  for (const s of [1, -1]) {
    const x = s * (half - 4);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, 1);
    const p = new Path2D();
    p.moveTo(0, -4);
    p.lineTo(out - 4, -8);
    p.quadraticCurveTo(out + 3, -7, out + 2, 1);
    p.lineTo(out - 2, 7);
    p.lineTo(0, 6);
    p.closePath();
    sf(ctx, p, color || shade(m.colors.paint, -0.08), 2.2);
    ctx.restore();
  }
}

function specular(ctx, m, clip, x, y, rx, ry, alpha = 0.32) {
  ctx.save();
  ctx.clip(clip);
  const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry));
  g.addColorStop(0, `rgba(255,255,255,${alpha})`);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function glassStreaks(ctx, clip, y0, y1, half) {
  ctx.save();
  ctx.clip(clip);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  const span = y1 - y0;
  for (const [a, w] of [[0.12, 0.14], [0.42, 0.06], [0.62, 0.1]]) {
    ctx.beginPath();
    const yy = y0 + span * a;
    ctx.moveTo(-half, yy + span * 0.05);
    ctx.lineTo(half, yy - span * 0.15);
    ctx.lineTo(half, yy - span * 0.15 + span * w);
    ctx.lineTo(-half, yy + span * 0.05 + span * w);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function text(ctx, str, x, y, size, color, weight = 800, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, 0, 0);
  ctx.restore();
}

function bumper(ctx, m, y0, y1, color = shade(m.colors.paint, -0.3)) {
  ctx.save();
  ctx.clip(m.body);
  ctx.fillStyle = color;
  ctx.fillRect(-m.W, y0, m.W * 2, y1 - y0);
  ctx.restore();
}

// Tinted silhouette of the driver seen through the windscreen.
function driverThroughGlass(ctx, m, x, y, r) {
  ctx.save();
  ctx.clip(m.glass);
  ctx.globalAlpha = 0.55;
  drawHeadTop(ctx, m.species, mixHex(m.speciesColor, '#3A5674', 0.45), x, y, r, 'idle', 0, true);
  ctx.restore();
}

// ---------------------------------------------------------------- specs

const SPECS = {
  mini: {
    W: 192, L: 322,
    body: [[0, -161], [46, -158], [74, -148], [90, -127], [96, -100], [93, -62], [90, -20], [90, 40], [93, 70], [96, 100], [90, 128], [74, 147], [50, 157], [0, 161]],
    wheels: [{ x: 91, y: -97, w: 24, h: 52 }, { x: 91, y: 99, w: 24, h: 52 }],
    glass: [[0, -76], [48, -72], [68, -58], [76, -32], [76, 30], [70, 62], [50, 82], [0, 88]],
    roof: [[0, -44], [44, -42], [58, -32], [62, -8], [62, 24], [56, 46], [42, 56], [0, 60]],
    driver: [-30, -52, 22],
    detail(ctx, m) {
      bumper(ctx, m, 150, 170, shade(m.colors.paint, -0.18));
      ctx.strokeStyle = rgba(INK, 0.35);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -150);
      ctx.lineTo(0, -88);
      ctx.stroke();
    },
    lights(ctx) {
      for (const s of [1, -1]) {
        lamp(ctx, s * 64, -128, 14, 14, HEAD);
        lamp(ctx, s * 64, 140, 12, 6, TAIL, s * 0.2);
      }
      roundRect(ctx, -54, -166, 108, 8, 4);
      ctx.fillStyle = CHROME;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = INK;
      ctx.stroke();
    },
    mirrorsY: -60,
  },

  sedan: {
    W: 200, L: 420,
    body: [[0, -210], [54, -207], [82, -197], [96, -175], [100, -135], [99, -60], [98, 40], [100, 130], [97, 178], [86, 200], [56, 208], [0, 210]],
    wheels: [{ x: 95, y: -128, w: 24, h: 58 }, { x: 95, y: 132, w: 24, h: 58 }],
    glass: [[0, -80], [60, -74], [82, -54], [88, -16], [88, 58], [82, 98], [60, 114], [0, 118]],
    roof: [[0, -36], [64, -33], [74, -20], [75, 44], [69, 66], [0, 70]],
    driver: [-34, -48, 22],
    detail(ctx, m) {
      bumper(ctx, m, -212, -200);
      bumper(ctx, m, 198, 212);
      ctx.strokeStyle = rgba(INK, 0.3);
      ctx.lineWidth = 2;
      for (const s of [1, -1]) {
        ctx.beginPath();
        ctx.moveTo(s * 26, -192);
        ctx.quadraticCurveTo(s * 40, -140, s * 36, -92);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(-70, 150);
      ctx.quadraticCurveTo(0, 158, 70, 150);
      ctx.stroke();
    },
    lights(ctx) {
      for (const s of [1, -1]) {
        lamp(ctx, s * 66, -194, 22, 9, HEAD, s * 0.18);
        lamp(ctx, s * 68, 199, 20, 7, TAIL, -s * 0.12);
      }
    },
    mirrorsY: -66,
  },

  taxi: {
    base: 'sedan',
    top(ctx, m) {
      // checker band on both flanks
      ctx.save();
      ctx.clip(m.body);
      for (const s of [1, -1]) {
        for (let i = 0; i < 26; i++) {
          for (let j = 0; j < 2; j++) {
            ctx.fillStyle = (i + j) % 2 ? '#2C3240' : '#FFFFFF';
            ctx.fillRect(s > 0 ? 86 + j * 6 : -98 + j * 6, -60 + i * 6, 6, 6);
          }
        }
      }
      ctx.restore();
      const p = roundRectPath(-32, 4, 64, 26, 7);
      sf(ctx, p, '#FFFFFF', 2.4);
      text(ctx, 'TAXI', 0, 17.5, 15, '#2C3240', 900);
    },
  },

  pickup: {
    W: 210, L: 470,
    body: [[0, -235], [58, -232], [88, -221], [102, -197], [105, -155], [105, 216], [103, 230], [92, 235], [0, 236]],
    wheels: [{ x: 100, y: -150, w: 26, h: 62 }, { x: 100, y: 152, w: 26, h: 62 }],
    glass: [[0, -102], [64, -96], [86, -76], [90, -38], [89, 6], [84, 18], [0, 20]],
    roof: [[0, -64], [70, -60], [78, -46], [78, -6], [72, 4], [0, 6]],
    driver: [-36, -76, 22],
    bed: true,
    detail(ctx, m) {
      bumper(ctx, m, -238, -224);
      const bed = roundRectPath(-88, 38, 176, 186, 12);
      sf(ctx, bed, '#4D5563', 2.6);
      ctx.save();
      ctx.clip(bed);
      ctx.strokeStyle = '#5F6878';
      ctx.lineWidth = 5;
      for (let x = -72; x <= 72; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 40);
        ctx.lineTo(x, 224);
        ctx.stroke();
      }
      ctx.restore();
      // hay bale + crate
      const hay = roundRectPath(-74, 70, 82, 62, 8);
      sf(ctx, hay, '#F2CB62', 2.4);
      ctx.save();
      ctx.clip(hay);
      ctx.strokeStyle = 'rgba(176,129,40,0.6)';
      ctx.lineWidth = 2;
      for (let y = 78; y < 132; y += 7) {
        ctx.beginPath();
        ctx.moveTo(-74, y);
        ctx.lineTo(8, y + 3);
        ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = '#B9862F';
      ctx.fillRect(-56, 70, 6, 62);
      ctx.fillRect(-12, 70, 6, 62);
      const crate = roundRectPath(18, 150, 56, 56, 6);
      sf(ctx, crate, '#D9A066', 2.4);
      ctx.strokeStyle = '#A8733E';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(22, 154);
      ctx.lineTo(70, 202);
      ctx.moveTo(70, 154);
      ctx.lineTo(22, 202);
      ctx.stroke();
    },
    lights(ctx) {
      for (const s of [1, -1]) {
        lamp(ctx, s * 72, -222, 20, 9, HEAD, s * 0.1);
        lamp(ctx, s * 97, 222, 6, 12, TAIL);
      }
    },
    mirrorsY: -92,
    parts(m) {
      return [
        wheelPart(m),
        glassPart(m),
        { id: 'roof', name: '车顶', test: (x, y) => inPath(m.roof, x, y) },
        { id: 'hood', name: '引擎盖', test: (x, y) => y < -102 },
        { id: 'bed', name: '货斗', test: (x, y) => y > 32 && Math.abs(x) < 92 },
        { id: 'sides', name: '车身', test: () => true },
      ];
    },
  },

  scooter: {
    W: 124, L: 316,
    body: [[0, -150], [17, -148], [27, -138], [31, -118], [29, -96], [24, -70], [22, -36], [30, -14], [36, 14], [36, 50], [30, 62], [0, 64]],
    extra: [roundRectPathPts(-50, 50, 100, 100, 12)],
    wheels: [{ x: 0, y: -154, w: 18, h: 44 }, { x: 0, y: 160, w: 18, h: 42 }],
    open: true,
    driver: [0, -6, 21],
    rider: true,
    detail(ctx, m) {
      // floorboard + seat
      const seat = roundRectPath(-21, -26, 42, 84, 15);
      sf(ctx, seat, '#2F3440', 2.4);
      // delivery box lid
      ctx.save();
      ctx.clip(m.extraPaths[0]);
      ctx.fillStyle = shade(m.colors.paint, -0.12);
      ctx.fillRect(-60, 128, 120, 30);
      ctx.restore();
      text(ctx, '外卖', 0, 92, 26, '#FFFFFF', 900);
      text(ctx, '准时达', 0, 116, 13, rgba('#FFFFFF', 0.9), 700);
      // handlebar
      ctx.lineCap = 'round';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(-58, -100);
      ctx.lineTo(58, -100);
      ctx.stroke();
      ctx.strokeStyle = '#4A5160';
      ctx.lineWidth = 5;
      ctx.stroke();
      for (const s of [1, -1]) {
        const g = roundRectPath(s * 56 - 9, -106, 18, 12, 5);
        sf(ctx, g, '#2F3440', 2);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(s * 36, -102);
        ctx.lineTo(s * 44, -122);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(s * 46, -126, 7, 0, Math.PI * 2);
        ctx.fillStyle = CHROME;
        ctx.fill();
        ctx.stroke();
      }
    },
    lights(ctx) {
      lamp(ctx, 0, -144, 11, 6, HEAD);
      lamp(ctx, 0, 150, 12, 5, TAIL);
    },
    parts(m) {
      return [
        wheelPart(m, '轮子'),
        { id: 'box', name: '外卖箱', test: (x, y) => inPath(m.extraPaths[0], x, y) },
        { id: 'front', name: '车头', test: (x, y) => y < -40 },
        { id: 'seat', name: '坐垫', test: () => true },
      ];
    },
  },

  suv: {
    W: 216, L: 440,
    body: [[0, -220], [62, -218], [94, -211], [106, -192], [108, -150], [108, 176], [107, 206], [96, 217], [60, 220], [0, 221]],
    wheels: [{ x: 103, y: -140, w: 28, h: 66 }, { x: 103, y: 142, w: 28, h: 66 }],
    glass: [[0, -90], [70, -85], [92, -68], [95, -28], [95, 150], [90, 168], [0, 170]],
    roof: [[0, -56], [78, -54], [85, -42], [85, 138], [79, 150], [0, 152]],
    driver: [-38, -64, 23],
    sil: [roundRectPathPts(-36, 214, 72, 22, 10)],
    under(ctx) {
      const p = roundRectPath(-36, 212, 72, 24, 10);
      sf(ctx, p, TIRE, 2.6);
      ctx.fillStyle = '#4A505C';
      ctx.fillRect(-14, 214, 28, 20);
    },
    detail(ctx, m) {
      bumper(ctx, m, -223, -208, '#4A505C');
      bumper(ctx, m, 206, 224, '#4A505C');
      ctx.fillStyle = rgba(INK, 0.45);
      for (let i = -3; i <= 3; i++) roundRect(ctx, i * 12 - 3, -214, 6, 10, 2), ctx.fill();
    },
    lights(ctx) {
      for (const s of [1, -1]) {
        lamp(ctx, s * 80, -204, 12, 12, HEAD);
        lamp(ctx, s * 92, 208, 8, 10, TAIL);
      }
    },
    top(ctx) {
      ctx.lineCap = 'round';
      for (const x of [-62, 62]) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(x, -46);
        ctx.lineTo(x, 142);
        ctx.stroke();
        ctx.strokeStyle = '#B7C0CA';
        ctx.lineWidth = 6;
        ctx.stroke();
      }
      for (const y of [-22, 48, 118]) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(-62, y);
        ctx.lineTo(62, y);
        ctx.stroke();
        ctx.strokeStyle = '#9EA8B4';
        ctx.lineWidth = 4;
        ctx.stroke();
      }
    },
    mirrorsY: -80,
  },

  van: {
    W: 212, L: 480,
    body: [[0, -240], [62, -238], [94, -229], [104, -208], [106, -170], [106, 214], [103, 233], [78, 240], [0, 241]],
    wheels: [{ x: 100, y: -165, w: 26, h: 62 }, { x: 100, y: 168, w: 26, h: 62 }],
    glass: [[0, -214], [72, -210], [94, -194], [97, -162], [97, 208], [92, 226], [0, 229]],
    roof: [[0, -162], [82, -160], [89, -148], [89, 206], [83, 216], [0, 218]],
    driver: [-40, -170, 22],
    detail(ctx, m) {
      bumper(ctx, m, -243, -232);
      bumper(ctx, m, 230, 243);
    },
    lights(ctx) {
      for (const s of [1, -1]) {
        lamp(ctx, s * 80, -230, 16, 7, HEAD, s * 0.1);
        lamp(ctx, s * 94, 232, 8, 7, TAIL);
      }
    },
    top(ctx) {
      for (const y0 of [-90, 70]) {
        const p = roundRectPath(-40, y0, 80, 52, 10);
        sf(ctx, p, '#7FA3C2', 2.4);
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.fillRect(-34, y0 + 6, 20, 40);
      }
    },
    mirrorsY: -200,
    parts(m) {
      return [
        wheelPart(m),
        glassPart(m),
        { id: 'roofF', name: '前车顶', test: (x, y) => inPath(m.roof, x, y) && y < 20 },
        { id: 'roofB', name: '后车顶', test: (x, y) => inPath(m.roof, x, y) },
        { id: 'hood', name: '车头', test: (x, y) => y < -200 },
        { id: 'sides', name: '车身', test: () => true },
      ];
    },
  },

  icecream: {
    base: 'van',
    under(ctx) {
      // striped awning folded out on the right flank
      const p = roundRectPath(98, -70, 34, 190, 6);
      ctx.save();
      ctx.fillStyle = '#FFFFFF';
      ctx.fill(p);
      ctx.clip(p);
      ctx.fillStyle = '#FF8FB1';
      for (let y = -70; y < 130; y += 32) ctx.fillRect(98, y, 40, 16);
      ctx.restore();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = INK;
      ctx.stroke(p);
    },
    top(ctx, m) {
      const banner = roundRectPath(-60, -150, 120, 30, 10);
      sf(ctx, banner, '#FFFFFF', 2.4);
      text(ctx, '冰淇淋', 0, -134, 19, '#E5577E', 900);
      // waffle cone
      const cone = new Path2D();
      cone.moveTo(-44, 26);
      cone.lineTo(44, 26);
      cone.lineTo(0, 168);
      cone.closePath();
      sf(ctx, cone, '#E9B26A', 2.8);
      ctx.save();
      ctx.clip(cone);
      ctx.strokeStyle = 'rgba(167,104,40,0.55)';
      ctx.lineWidth = 2.4;
      for (let i = -6; i < 8; i++) {
        ctx.beginPath();
        ctx.moveTo(-60 + i * 18, 20);
        ctx.lineTo(i * 18 + 40, 170);
        ctx.moveTo(60 - i * 18, 20);
        ctx.lineTo(-i * 18 - 40, 170);
        ctx.stroke();
      }
      ctx.restore();
      const scoops = [['#FFB3C9', 0, 10, 42], ['#9FE3C5', -2, -36, 38], ['#FFF0D2', 2, -76, 32]];
      for (const [c, x, y, r] of scoops) {
        const scoop = new Path2D();
        scoop.arc(x, y, r, 0, Math.PI * 2);
        sf(ctx, scoop, c, 2.8);
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.ellipse(x - r * 0.35, y - r * 0.35, r * 0.3, r * 0.2, -0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      const cherry = new Path2D();
      cherry.arc(4, -110, 11, 0, Math.PI * 2);
      sf(ctx, cherry, '#E5484D', 2.4);
      for (const [x, y, c] of [[-14, 0, '#FF7F66'], [18, -10, '#6EC6F0'], [-20, -40, '#FFD35C'], [16, -50, '#B9A7F0'], [-6, -80, '#FF7F66']]) {
        ctx.fillStyle = c;
        roundRect(ctx, x - 5, y - 2, 10, 4, 2);
        ctx.fill();
      }
      void m;
    },
  },

  convertible: {
    W: 212, L: 440,
    body: [[0, -220], [48, -217], [82, -206], [100, -180], [106, -130], [103, -70], [100, 0], [103, 80], [106, 140], [101, 182], [86, 206], [52, 217], [0, 220]],
    wheels: [{ x: 100, y: -134, w: 26, h: 60 }, { x: 100, y: 142, w: 26, h: 60 }],
    cockpit: [[0, -56], [70, -50], [84, -36], [86, 0], [86, 96], [78, 112], [0, 116]],
    open: true,
    driver: [-40, -2, 22],
    detail(ctx, m) {
      bumper(ctx, m, -223, -212);
      bumper(ctx, m, 210, 223);
      ctx.save();
      ctx.clip(m.body);
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      for (const s of [1, -1]) {
        ctx.fillRect(s > 0 ? 7 : -19, -222, 12, 160);
        ctx.fillRect(s > 0 ? 7 : -19, 114, 12, 110);
      }
      ctx.restore();
      sf(ctx, m.cockpit, '#E9D8BF', 2.6);
      ctx.save();
      ctx.clip(m.cockpit);
      ctx.fillStyle = '#D6BE9C';
      ctx.fillRect(-90, -60, 180, 22);
      ctx.restore();
      for (const sx of [-40, 40]) {
        const seat = roundRectPath(sx - 25, -26, 50, 62, 14);
        sf(ctx, seat, '#B9643F', 2.4);
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(sx - 17, -18, 8, 46);
      }
      const bench = roundRectPath(-72, 64, 144, 38, 14);
      sf(ctx, bench, '#B9643F', 2.4);
      ctx.beginPath();
      ctx.arc(-40, -38, 15, 0, Math.PI * 2);
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#2F3440';
      ctx.stroke();
      // windscreen
      const ws = new Path2D();
      ws.moveTo(-88, -60);
      ws.quadraticCurveTo(0, -96, 88, -60);
      ws.lineTo(86, -46);
      ws.quadraticCurveTo(0, -78, -86, -46);
      ws.closePath();
      sf(ctx, ws, '#7EA3C4', 2.4);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.moveTo(-60, -66);
      ctx.quadraticCurveTo(-20, -80, 10, -82);
      ctx.lineTo(10, -76);
      ctx.quadraticCurveTo(-20, -74, -58, -60);
      ctx.fill();
    },
    lights(ctx) {
      for (const s of [1, -1]) {
        lamp(ctx, s * 70, -200, 20, 7, HEAD, s * 0.35);
        lamp(ctx, s * 72, 204, 20, 6, TAIL, -s * 0.25);
      }
    },
    mirrorsY: -64,
    parts(m) {
      return [
        wheelPart(m),
        { id: 'cockpit', name: '座舱', test: (x, y) => inPath(m.cockpit, x, y) },
        { id: 'hood', name: '引擎盖', test: (x, y) => y < -50 },
        { id: 'trunk', name: '后备箱', test: (x, y) => y > 112 },
        { id: 'sides', name: '车身', test: () => true },
      ];
    },
  },

  bus: {
    W: 232, L: 722,
    body: [[0, -360], [70, -358], [104, -350], [114, -332], [116, -300], [116, 338], [113, 354], [94, 360], [0, 361]],
    wheels: [{ x: 110, y: -262, w: 30, h: 70 }, { x: 110, y: 236, w: 30, h: 70 }],
    glass: [[0, -314], [92, -311], [109, -300], [110, -272], [110, 344], [103, 352], [0, 354]],
    roof: [[0, -278], [96, -276], [104, -266], [104, 336], [98, 344], [0, 346]],
    driver: [-48, -292, 24],
    detail(ctx, m) {
      bumper(ctx, m, -363, -350, '#3A3F4B');
      bumper(ctx, m, 350, 364, '#3A3F4B');
      ctx.fillStyle = rgba(INK, 0.4);
      for (let i = -4; i <= 4; i++) {
        ctx.fillRect(i * 14 - 2, -346, 4, 26);
      }
    },
    lights(ctx) {
      for (const s of [1, -1]) {
        lamp(ctx, s * 86, -350, 13, 7, HEAD);
        lamp(ctx, s * 100, 352, 9, 6, TAIL);
      }
    },
    top(ctx) {
      ctx.save();
      ctx.fillStyle = '#2E3440';
      for (const s of [1, -1]) ctx.fillRect(s > 0 ? 94 : -104, -266, 10, 600);
      ctx.restore();
      for (const y0 of [-170, 150]) {
        const p = roundRectPath(-30, y0, 60, 60, 8);
        sf(ctx, p, '#F2B228', 2.6);
        ctx.strokeStyle = rgba(INK, 0.4);
        ctx.lineWidth = 2;
        ctx.strokeRect(-20, y0 + 10, 40, 40);
      }
      for (const [x, y] of [[-84, -264], [84, -264], [-84, 330], [84, 330]]) lamp(ctx, x, y, 8, 8, '#FF9F45');
      text(ctx, '校车', 0, -10, 64, rgba(INK, 0.85), 900);
      text(ctx, 'SCHOOL BUS', 0, 44, 17, rgba(INK, 0.6), 800);
    },
    mirrorsY: -330,
    mirrorOut: 24,
    parts(m) {
      return [
        wheelPart(m),
        glassPart(m),
        { id: 'roofF', name: '前车顶', test: (x, y) => inPath(m.roof, x, y) && y < -90 },
        { id: 'roofM', name: '中车顶', test: (x, y) => inPath(m.roof, x, y) && y < 130 },
        { id: 'roofB', name: '后车顶', test: (x, y) => inPath(m.roof, x, y) },
        { id: 'hood', name: '车头', test: (x, y) => y < 0 },
        { id: 'rear', name: '车尾', test: () => true },
      ];
    },
  },

  vintage: {
    W: 214, L: 470,
    body: [[0, -235], [34, -233], [52, -226], [58, -208], [60, -150], [66, -100], [78, -70], [82, -40], [82, 110], [80, 170], [72, 210], [54, 228], [28, 233], [0, 234]],
    extraMirror: [
      [[64, -206], [94, -196], [108, -166], [108, -122], [96, -98], [70, -94], [62, -150]],
      [[78, 112], [100, 122], [110, 150], [110, 192], [100, 214], [76, 218], [72, 160]],
    ],
    wheels: [],
    glass: [[0, -66], [62, -62], [76, -48], [78, -12], [78, 96], [70, 114], [0, 118]],
    roof: [[0, -36], [64, -34], [70, -24], [70, 88], [64, 98], [0, 100]],
    roofColor: '#F5ECDC',
    driver: [-32, -48, 21],
    sil: [circlePts(0, 246, 27)],
    under(ctx) {
      const p = new Path2D();
      p.arc(0, 246, 27, 0, Math.PI * 2);
      sf(ctx, p, TIRE, 2.6);
      ctx.beginPath();
      ctx.arc(0, 246, 13, 0, Math.PI * 2);
      ctx.fillStyle = CHROME;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = INK;
      ctx.stroke();
      for (const s of [1, -1]) {
        const rb = roundRectPath(s > 0 ? 80 : -98, -98, 18, 214, 6);
        sf(ctx, rb, '#4A505C', 2.4);
      }
    },
    detail(ctx) {
      ctx.strokeStyle = rgba(INK, 0.35);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -224);
      ctx.lineTo(0, -76);
      ctx.stroke();
      const grille = roundRectPath(-22, -240, 44, 12, 4);
      sf(ctx, grille, CHROME, 2.2);
      ctx.strokeStyle = rgba(INK, 0.5);
      ctx.lineWidth = 1.5;
      for (let x = -16; x <= 16; x += 6) {
        ctx.beginPath();
        ctx.moveTo(x, -239);
        ctx.lineTo(x, -229);
        ctx.stroke();
      }
    },
    lights(ctx) {
      for (const s of [1, -1]) {
        ctx.beginPath();
        ctx.arc(s * 86, -194, 15, 0, Math.PI * 2);
        ctx.fillStyle = CHROME;
        ctx.fill();
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = INK;
        ctx.stroke();
        lamp(ctx, s * 86, -194, 10, 10, HEAD);
        lamp(ctx, s * 92, 206, 7, 7, TAIL);
      }
      const orn = new Path2D();
      orn.moveTo(0, -238);
      orn.lineTo(5, -226);
      orn.lineTo(0, -222);
      orn.lineTo(-5, -226);
      orn.closePath();
      sf(ctx, orn, CHROME, 1.6);
    },
    mirrorsY: -50,
    parts(m) {
      return [
        { id: 'fenders', name: '翼子板', test: (x, y) => m.extraPaths.some((p) => inPath(p, x, y)) && !inPath(m.body, x, y) },
        glassPart(m),
        { id: 'roof', name: '车顶', test: (x, y) => inPath(m.roof, x, y) },
        { id: 'hood', name: '长引擎盖', test: (x, y) => y < -66 },
        { id: 'trunk', name: '车尾', test: (x, y) => y > 118 },
        { id: 'sides', name: '车身', test: () => true },
      ];
    },
  },

  firetruck: {
    W: 232, L: 702,
    body: [[0, -350], [72, -348], [105, -340], [114, -322], [116, -290], [116, 330], [113, 344], [96, 350], [0, 351]],
    wheels: [{ x: 110, y: -250, w: 30, h: 70 }, { x: 110, y: 190, w: 30, h: 64 }, { x: 110, y: 266, w: 30, h: 64 }],
    glass: [[0, -314], [92, -310], [108, -298], [110, -266], [110, -208], [102, -198], [0, -196]],
    roof: [[0, -278], [96, -276], [103, -266], [103, -216], [96, -208], [0, -206]],
    driver: [-46, -292, 24],
    detail(ctx, m) {
      bumper(ctx, m, -354, -340, CHROME);
      ctx.save();
      ctx.clip(m.body);
      ctx.strokeStyle = rgba(INK, 0.35);
      ctx.lineWidth = 2.2;
      for (const s of [1, -1]) {
        for (let y = -170; y < 330; y += 84) {
          ctx.strokeRect(s > 0 ? 82 : -112, y, 30, 74);
          ctx.fillStyle = rgba('#FFFFFF', 0.5);
          ctx.fillRect(s > 0 ? 92 : -102, y + 30, 10, 14);
        }
      }
      ctx.fillStyle = shade(m.colors.paint, -0.14);
      ctx.fillRect(-74, -186, 148, 530);
      ctx.restore();
    },
    lights(ctx) {
      for (const s of [1, -1]) {
        lamp(ctx, s * 86, -340, 14, 7, HEAD);
        lamp(ctx, s * 102, 342, 8, 6, TAIL);
      }
    },
    top(ctx) {
      const bar = roundRectPath(-64, -272, 128, 18, 8);
      sf(ctx, bar, '#FFFFFF', 2.4);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 ? '#FFFFFF' : '#FF4D5A';
        roundRect(ctx, -60 + i * 20.5, -269, 18, 12, 4);
        ctx.fill();
      }
      ctx.lineCap = 'round';
      for (const x of [-46, 46]) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 12;
        ctx.beginPath();
        ctx.moveTo(x, -192);
        ctx.lineTo(x, 334);
        ctx.stroke();
        ctx.strokeStyle = '#E3E8EE';
        ctx.lineWidth = 8;
        ctx.stroke();
      }
      for (let y = -180; y <= 326; y += 30) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(-46, y);
        ctx.lineTo(46, y);
        ctx.stroke();
        ctx.strokeStyle = '#C9D1DA';
        ctx.lineWidth = 3.5;
        ctx.stroke();
      }
      const reel = new Path2D();
      reel.arc(84, 302, 22, 0, Math.PI * 2);
      sf(ctx, reel, '#F5F2EA', 2.4);
      ctx.strokeStyle = '#C9B48E';
      ctx.lineWidth = 3;
      for (const r of [6, 11, 16]) {
        ctx.beginPath();
        ctx.arc(84, 302, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    },
    mirrorsY: -318,
    mirrorOut: 22,
    parts(m) {
      return [
        wheelPart(m),
        glassPart(m),
        { id: 'cab', name: '驾驶室', test: (x, y) => inPath(m.roof, x, y) },
        { id: 'hood', name: '车头', test: (x, y) => y < -300 },
        { id: 'ladder', name: '云梯', test: (x, y) => Math.abs(x) < 64 && y > -196 },
        { id: 'boxes', name: '储物舱', test: () => true },
      ];
    },
  },

  limo: {
    W: 212, L: 640,
    body: [[0, -320], [56, -317], [86, -307], [101, -286], [105, -242], [104, -100], [104, 200], [105, 250], [101, 292], [88, 310], [58, 318], [0, 320]],
    wheels: [{ x: 100, y: -215, w: 26, h: 60 }, { x: 100, y: 228, w: 26, h: 60 }],
    glass: [[0, -188], [68, -181], [89, -162], [93, -124], [93, 198], [87, 230], [64, 244], [0, 248]],
    roof: [[0, -152], [74, -148], [82, -135], [83, 186], [77, 210], [0, 214]],
    driver: [-36, -160, 22],
    detail(ctx, m) {
      bumper(ctx, m, -323, -310, CHROME);
      bumper(ctx, m, 308, 323, CHROME);
      ctx.save();
      ctx.clip(m.body);
      ctx.strokeStyle = rgba('#FFFFFF', 0.45);
      ctx.lineWidth = 2;
      for (const s of [1, -1]) {
        ctx.beginPath();
        ctx.moveTo(s * 100, -240);
        ctx.lineTo(s * 100, 250);
        ctx.stroke();
      }
      ctx.restore();
    },
    lights(ctx) {
      for (const s of [1, -1]) {
        lamp(ctx, s * 66, -302, 22, 8, HEAD, s * 0.18);
        lamp(ctx, s * 70, 306, 20, 6, TAIL, -s * 0.12);
      }
    },
    top(ctx, m) {
      ctx.save();
      ctx.clip(m.glass);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      for (const y of [-70, 30, 120]) {
        for (const s of [1, -1]) {
          ctx.beginPath();
          ctx.moveTo(s * 80, y);
          ctx.lineTo(s * 100, y);
          ctx.stroke();
        }
      }
      ctx.restore();
      const sun = roundRectPath(-38, -60, 76, 92, 14);
      sf(ctx, sun, '#6E8FB0', 2.4);
      glassStreaks(ctx, sun, -60, 32, 40);
    },
    mirrorsY: -170,
    parts(m) {
      return [
        wheelPart(m),
        glassPart(m),
        { id: 'roofF', name: '前车顶', test: (x, y) => inPath(m.roof, x, y) && y < 20 },
        { id: 'roofB', name: '后车顶', test: (x, y) => inPath(m.roof, x, y) },
        { id: 'hood', name: '引擎盖', test: (x, y) => y < -188 },
        { id: 'trunk', name: '后备箱', test: (x, y) => y > 248 },
        { id: 'sides', name: '车身', test: () => true },
      ];
    },
  },

  tractor: {
    W: 244, L: 430,
    body: [[0, -215], [30, -213], [43, -203], [47, -180], [48, -70], [52, -48], [68, -40], [74, -24], [74, 170], [68, 186], [0, 190]],
    extraMirror: [[[76, 40], [102, 38], [116, 54], [118, 140], [104, 154], [76, 150]]],
    wheels: [{ x: 66, y: -150, w: 24, h: 54 }, { x: 103, y: 96, w: 46, h: 136, big: true }],
    open: true,
    driver: [0, 104, 22],
    detail(ctx, m) {
      ctx.fillStyle = rgba(INK, 0.4);
      for (let y = -200; y < -80; y += 12) ctx.fillRect(-30, y, 60, 4);
      const ex = new Path2D();
      ex.arc(24, -128, 8, 0, Math.PI * 2);
      sf(ctx, ex, '#3A3F4B', 2.2);
      ctx.beginPath();
      ctx.arc(24, -128, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#111';
      ctx.fill();
      const deck = roundRectPath(-60, -10, 120, 180, 14);
      sf(ctx, deck, '#4D5563', 2.4);
      ctx.save();
      ctx.clip(deck);
      ctx.fillStyle = '#5F6878';
      for (let x = -56; x < 60; x += 16) ctx.fillRect(x, -10, 6, 180);
      ctx.restore();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#2F3440';
      ctx.beginPath();
      ctx.moveTo(0, 60);
      ctx.lineTo(0, 30);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 42, 18, 0, Math.PI * 2);
      ctx.stroke();
      const seat = roundRectPath(-28, 92, 56, 46, 14);
      sf(ctx, seat, '#2F3440', 2.4);
      const back = roundRectPath(-30, 132, 60, 14, 6);
      sf(ctx, back, '#2F3440', 2.2);
    },
    lights(ctx) {
      for (const s of [1, -1]) lamp(ctx, s * 26, -206, 9, 6, HEAD);
      for (const s of [1, -1]) lamp(ctx, s * 64, 184, 7, 5, TAIL);
    },
    parts(m) {
      return [
        wheelPart(m, '大轮胎'),
        { id: 'fenders', name: '挡泥板', test: (x, y) => m.extraPaths.some((p) => inPath(p, x, y)) },
        { id: 'hood', name: '引擎盖', test: (x, y) => y < -44 },
        { id: 'deck', name: '驾驶台', test: () => true },
      ];
    },
  },
};

function roundRectPathPts(x, y, w, h, r) {
  return { rect: [x, y, w, h, r] };
}
function circlePts(x, y, r) {
  return { circle: [x, y, r] };
}
function shapeToPath(s) {
  if (s.rect) return roundRectPath(...s.rect);
  if (s.circle) {
    const p = new Path2D();
    p.arc(s.circle[0], s.circle[1], s.circle[2], 0, Math.PI * 2);
    return p;
  }
  return smoothClosedPath(s);
}

function wheelPart(m, name = '轮胎') {
  return {
    id: 'wheels',
    name,
    test: (x, y) => m.wheelRects.some((r) => inRect(r, x, y)) && !inPath(m.body, x, y) && !m.extraPaths.some((p) => inPath(p, x, y)),
  };
}
function glassPart(m) {
  return { id: 'glass', name: '车窗', test: (x, y) => inPath(m.glass, x, y) && !inPath(m.roof, x, y) };
}
function standardParts(m) {
  const [g0, g1] = m.glassRange;
  return [
    wheelPart(m),
    glassPart(m),
    { id: 'roof', name: '车顶', test: (x, y) => inPath(m.roof, x, y) },
    { id: 'hood', name: '引擎盖', test: (x, y) => y < g0 },
    { id: 'trunk', name: '后备箱', test: (x, y) => y > g1 },
    { id: 'sides', name: '车身', test: () => true },
  ];
}

// ---------------------------------------------------------------- builder

export const CAR_SIZES = Object.fromEntries(Object.keys(SPECS).map((k) => {
  const s = SPECS[k].base ? { ...SPECS[SPECS[k].base], ...SPECS[k] } : SPECS[k];
  return [k, { W: s.W, L: s.L }];
}));

export function buildCar(id, { paint = '#FF7F66', golden = false, species = 'cat', speciesColor = '#F4A259' } = {}) {
  const raw = SPECS[id];
  const spec = raw.base ? { ...SPECS[raw.base], ...raw, parts: raw.parts || SPECS[raw.base].parts } : raw;
  const m = {
    id,
    spec,
    W: spec.W,
    L: spec.L,
    golden,
    species,
    speciesColor,
    colors: { paint: golden ? '#FFD54A' : paint },
  };
  m.pad = 46;
  m.cw = m.W + m.pad * 2;
  m.ch = m.L + m.pad * 2;
  m.body = profilePath(spec.body);
  const extras = [];
  for (const pts of spec.extraMirror || []) for (const half of mirrorShape(pts)) extras.push(half);
  m.extraPaths = [...extras.map((p) => smoothClosedPath(p)), ...(spec.extra || []).map(shapeToPath)];
  m.wheelRects = wheelRects(spec.wheels || []);
  // Vertical extent of everything that can get dirty: spare wheels, ladders and bumpers stick out past the body.
  const ys = spec.body.map((p) => p[1]);
  for (const pts of spec.extraMirror || []) for (const p of pts) ys.push(p[1]);
  for (const s of [...(spec.extra || []), ...(spec.sil || [])]) {
    if (s.rect) ys.push(s.rect[1], s.rect[1] + s.rect[3]);
    else if (s.circle) ys.push(s.circle[1] - s.circle[2], s.circle[1] + s.circle[2]);
    else for (const p of s) ys.push(p[1]);
  }
  for (const r of m.wheelRects) ys.push(r.y, r.y + r.h);
  m.y0 = Math.min(...ys);
  m.y1 = Math.max(...ys);
  m.glass = spec.glass ? profilePath(spec.glass) : null;
  m.roof = spec.roof ? profilePath(spec.roof) : null;
  m.cockpit = spec.cockpit ? profilePath(spec.cockpit) : null;
  m.glassRange = spec.glass ? yRange(spec.glass) : [-m.L / 2, m.L / 2];

  // Silhouette (everything that can get dirty) and the areas that never take wax.
  m.silhouette = new Path2D();
  m.silhouette.addPath(m.body);
  for (const p of m.extraPaths) m.silhouette.addPath(p);
  for (const r of m.wheelRects) m.silhouette.addPath(roundRectPath(r.x, r.y, r.w, r.h, Math.min(r.w, r.h) * 0.42));
  for (const s of spec.sil || []) m.silhouette.addPath(shapeToPath(s));

  m.noWax = new Path2D();
  if (m.glass) m.noWax.addPath(m.glass);
  if (m.cockpit) m.noWax.addPath(m.cockpit);
  if (spec.bed) m.noWax.addPath(roundRectPath(-88, 38, 176, 186, 12));
  for (const r of m.wheelRects) m.noWax.addPath(roundRectPath(r.x, r.y, r.w, r.h, 8));

  // The driver of an open vehicle is drawn above the dirt and stays clean.
  m.noDirt = null;
  if (spec.open && spec.driver) {
    const [dx, dy, dr] = spec.driver;
    m.noDirt = new Path2D();
    m.noDirt.arc(dx, dy, dr * 1.25, 0, Math.PI * 2);
    if (spec.rider) m.noDirt.addPath(roundRectPath(-34, -30, 68, 70, 24));
  }

  m.parts = spec.parts ? spec.parts(m) : standardParts(m);
  m.drawBase = (ctx) => drawBase(ctx, m);
  m.drawOverlay = spec.open ? (ctx, t, mood) => drawDriverOpen(ctx, m, t, mood) : null;
  return m;
}

function drawBase(ctx, m) {
  const s = m.spec;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  s.under?.(ctx, m);
  for (const r of m.wheelRects) drawTire(ctx, r);
  for (const p of m.extraPaths) {
    ctx.fillStyle = bodyGradient(ctx, m, m.W / 2 + 10);
    ctx.fill(p);
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke(p);
  }
  ctx.fillStyle = bodyGradient(ctx, m);
  ctx.fill(m.body);
  ctx.save();
  ctx.clip(m.body);
  const vg = ctx.createLinearGradient(0, -m.L / 2, 0, m.L / 2);
  vg.addColorStop(0, 'rgba(255,255,255,0.10)');
  vg.addColorStop(0.5, 'rgba(255,255,255,0)');
  vg.addColorStop(1, 'rgba(20,30,45,0.10)');
  ctx.fillStyle = vg;
  ctx.fillRect(-m.W, -m.L, m.W * 2, m.L * 2);
  ctx.restore();
  s.detail?.(ctx, m);
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = INK;
  ctx.stroke(m.body);

  if (m.glass) {
    const [g0, g1] = m.glassRange;
    ctx.fillStyle = glassGradient(ctx, g0, g1);
    ctx.fill(m.glass);
    if (s.driver && !s.open) driverThroughGlass(ctx, m, ...s.driver);
    glassStreaks(ctx, m.glass, g0, g1, m.W / 2);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = INK;
    ctx.stroke(m.glass);
  }
  if (m.roof) {
    const rc = s.roofColor || (m.golden ? '#FFE07A' : shade(m.colors.paint, 0.08));
    const g = ctx.createLinearGradient(-m.W / 2, 0, m.W / 2, 0);
    g.addColorStop(0, shade(rc, -0.12));
    g.addColorStop(0.35, shade(rc, 0.12));
    g.addColorStop(1, shade(rc, -0.16));
    ctx.fillStyle = g;
    ctx.fill(m.roof);
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = INK;
    ctx.stroke(m.roof);
  }
  s.lights?.(ctx, m);
  if (s.mirrorsY !== undefined) mirrors(ctx, m, s.mirrorsY, s.mirrorOut || 16);
  s.top?.(ctx, m);

  // glossy highlights
  const half = m.W / 2;
  const [g0, g1] = m.glass ? m.glassRange : [-m.L * 0.14, m.L * 0.24];
  specular(ctx, m, m.body, -half * 0.42, (-m.L / 2 + g0) / 2, half * 0.16, Math.max(24, (g0 + m.L / 2) * 0.32), 0.34);
  if (m.roof) specular(ctx, m, m.roof, -half * 0.36, (g0 + g1) / 2, half * 0.14, (g1 - g0) * 0.28, 0.3);
  if (g1 < m.L / 2 - 40) specular(ctx, m, m.body, -half * 0.4, (g1 + m.L / 2) / 2, half * 0.12, (m.L / 2 - g1) * 0.28, 0.24);
}

function drawDriverOpen(ctx, m, t, mood) {
  const [x, y, r] = m.spec.driver;
  if (m.spec.rider) {
    // delivery rider: jacket, arms on the bars
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(-22, 6);
    ctx.lineTo(-48, -96);
    ctx.moveTo(22, 6);
    ctx.lineTo(48, -96);
    ctx.stroke();
    ctx.strokeStyle = '#FFD35C';
    ctx.lineWidth = 8;
    ctx.stroke();
    const jacket = roundRectPath(-30, -8, 60, 46, 20);
    sf(ctx, jacket, '#FFD35C', 2.6);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(-4, -6, 8, 42);
    drawHeadTop(ctx, m.species, m.speciesColor, x, y - 8, r, mood, t, false, '#FFD35C');
    return;
  }
  drawHeadTop(ctx, m.species, m.speciesColor, x, y, r, mood, t);
}

// Small static thumbnail used by the album and level-up cards.
export function renderThumb(id, paintKey, size = 96, golden = false) {
  const m = buildCar(id, { paint: PAINTS[paintKey] || paintKey, golden });
  const c = document.createElement('canvas');
  const scale = (size * 0.9) / Math.max(m.cw, m.ch);
  c.width = size * 2;
  c.height = size * 2;
  const ctx = c.getContext('2d');
  ctx.setTransform(scale * 2, 0, 0, scale * 2, size, size);
  ctx.rotate(Math.PI / 2);
  m.drawBase(ctx);
  if (m.drawOverlay) m.drawOverlay(ctx, 0, 'happy');
  return c;
}
