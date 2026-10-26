// Bakes the web prototype's car and driver art into images for the Cocos project
// (packages/game/assets/resources/art), plus a manifest the game reads.
//
//   npm run bake:art            (from the repository root)
//
// Cars are drawn twice, with white and with black paint. Everything the paint goes into is linear in the
// paint colour (fills, shades, translucent overlays), so with paint p a pixel is p·k + s, where k = A − B
// is the same in every channel and s = B. Two images per car:
//   <id>-detail.png  pixels the paint doesn't touch (outlines, tyres, glass, lights): drawn normally;
//   <id>-body.png    R = k, G = s premultiplied by alpha (gray: the overlays are nearly colourless),
//                    A = alpha. The car-body effect draws paint·R·A + G with premultiplied blending.
// Drivers are baked apart, one head per species and fur colour: seen through the windscreen, and in the open.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';
import { chromium } from 'playwright-core';
import { findChrome, serve } from './lib/prototype.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const demoSrc = join(root, 'claude-demo', 'src');
const out = join(root, 'packages', 'game', 'assets', 'resources', 'art');

/** Pixels per car unit. */
const SCALE = 2;
/** Head radius the heads are drawn at; the game scales them to each car's driver seat. */
const HEAD_R = 24;

// ---------------------------------------------------------------- PNG encoding

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}

/** 8-bit PNG, colour type 6 (RGBA), with per-row adaptive filtering and maximum compression. */
function encodePng(w, h, rgba) {
  const bpp = 4;
  const stride = w * bpp;
  const raw = Buffer.alloc((stride + 1) * h);
  const cand = Array.from({ length: 5 }, () => Buffer.alloc(stride));
  for (let y = 0; y < h; y++) {
    const cur = rgba.subarray(y * stride, (y + 1) * stride);
    const prev = y ? rgba.subarray((y - 1) * stride, y * stride) : null;
    let best = 0;
    let bestCost = Infinity;
    for (let f = 0; f < 5; f++) {
      const o = cand[f];
      let cost = 0;
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? cur[i - bpp] : 0;
        const b = prev ? prev[i] : 0;
        const c = prev && i >= bpp ? prev[i - bpp] : 0;
        let v;
        if (f === 0) v = cur[i];
        else if (f === 1) v = cur[i] - a;
        else if (f === 2) v = cur[i] - b;
        else if (f === 3) v = cur[i] - ((a + b) >> 1);
        else {
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          v = cur[i] - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
        }
        o[i] = v & 255;
        cost += o[i] < 128 ? o[i] : 256 - o[i];
      }
      if (cost < bestCost) {
        bestCost = cost;
        best = f;
      }
    }
    raw[y * (stride + 1)] = best;
    cand[best].copy(raw, y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9, memLevel: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- drawing in the prototype

const server = await serve(demoSrc);
const browser = await chromium.launch({ executablePath: findChrome() });
const files = {};
const manifest = { scale: SCALE, headR: HEAD_R, headSize: 0, cars: {}, heads: {} };
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const setup = await page.evaluate(async ({ S, R }) => {
    const art = await import('/carArt.js');
    const avatar = await import('/avatar.js');
    const cfg = await import('/config.js');
    const util = await import('/util.js');
    const b64 = (data) => {
      let s = '';
      for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode.apply(null, data.subarray(i, i + 0x8000));
      return btoa(s);
    };
    const canvas = (w, h) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c.getContext('2d');
    };
    window.__car = (id) => {
      const m = art.buildCar(id);
      const driver = m.spec.driver ?? null;
      const open = !!m.spec.open;
      const rider = !!m.spec.rider;
      // the driver is a separate sprite
      m.spec = { ...m.spec, driver: undefined };
      const w = Math.ceil(m.cw * S);
      const h = Math.ceil(m.ch * S);
      const draw = (paint) => {
        const ctx = canvas(w, h);
        ctx.setTransform(S, 0, 0, S, w / 2, h / 2);
        m.colors.paint = paint;
        m.drawBase(ctx);
        return b64(ctx.getImageData(0, 0, w, h).data);
      };
      return { w, h, cw: m.cw, ch: m.ch, driver, open, rider, A: draw('#FFFFFF'), B: draw('#000000') };
    };
    const size = Math.ceil(R * 3 * S);
    window.__head = (sp, n, kind) => {
      const color = cfg.SPECIES[sp].colors[n];
      const ctx = canvas(size, size);
      ctx.setTransform(S, 0, 0, S, size / 2, size / 2);
      if (kind === 'glass') avatar.drawHeadTop(ctx, sp, util.mixHex(color, '#3A5674', 0.45), 0, 0, R, 'idle', 0, true);
      else avatar.drawHeadTop(ctx, sp, color, 0, 0, R, 'idle', 0);
      return b64(ctx.getImageData(0, 0, size, size).data);
    };
    return { cars: cfg.CAR_ORDER, species: Object.fromEntries(cfg.SPECIES_ORDER.map((sp) => [sp, cfg.SPECIES[sp].colors])), size };
  }, { S: SCALE, R: HEAD_R });

  for (const id of setup.cars) {
    const r = await page.evaluate((id) => window.__car(id), id);
    const A = Buffer.from(r.A, 'base64');
    const B = Buffer.from(r.B, 'base64');
    const detail = Buffer.alloc(A.length);
    const body = Buffer.alloc(A.length);
    for (let i = 0; i < A.length; i += 4) {
      const a = A[i + 3];
      if (!a) continue;
      const dr = A[i] - B[i];
      const dg = A[i + 1] - B[i + 1];
      const db = A[i + 2] - B[i + 2];
      if (Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db)) <= 2 || B[i + 3] !== a) {
        A.copy(detail, i, i, i + 4);
        continue;
      }
      body[i] = Math.max(0, Math.round((dr + dg + db) / 3));
      body[i + 1] = Math.round((((B[i] + B[i + 1] + B[i + 2]) / 3) * a) / 255);
      body[i + 3] = a;
    }
    files[`cars/${id}-detail.png`] = encodePng(r.w, r.h, detail);
    files[`cars/${id}-body.png`] = encodePng(r.w, r.h, body);
    manifest.cars[id] = { cw: r.cw, ch: r.ch, w: r.w, h: r.h, driver: r.driver, open: r.open, rider: r.rider };
  }

  manifest.headSize = setup.size;
  for (const [sp, colors] of Object.entries(setup.species)) {
    manifest.heads[sp] = [];
    for (let n = 0; n < colors.length; n++) {
      const entry = { color: colors[n] };
      for (const kind of ['glass', 'open']) {
        const px = Buffer.from(await page.evaluate(({ sp, n, kind }) => window.__head(sp, n, kind), { sp, n, kind }), 'base64');
        const name = `heads/${sp}-${n}-${kind}`;
        files[`${name}.png`] = encodePng(setup.size, setup.size, px);
        entry[kind] = name;
      }
      manifest.heads[sp].push(entry);
    }
  }
} finally {
  await browser.close();
  server.close();
}

// Overwrite in place, so Creator keeps each image's .meta (and its uuid).
let bytes = 0;
for (const [name, buf] of Object.entries(files)) {
  const file = join(out, name);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, buf);
  bytes += buf.length;
}
writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 1)}\n`);
console.log(`art: ${Object.keys(files).length} images, ${(bytes / 1024).toFixed(0)} KB → ${out}`);
