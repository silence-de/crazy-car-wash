// Bakes per-car geometry from the web prototype's procedural car art into @ccw/core, and records
// reference results from the prototype's own WashCar for the core's parity tests.
//
//   npm run bake            (from the repository root)
//
// Needs a Chromium headless shell for playwright-core 1.58.2 (`npx playwright install chromium-headless-shell`),
// or set CCW_CHROME to a Chrome / Chromium executable.
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const demoSrc = join(root, 'claude-demo', 'src');
const outGeometry = join(root, 'packages', 'core', 'src', 'sim', 'geometry-data.ts');
const outFixtures = join(root, 'packages', 'core', 'test', 'fixtures', 'dirt-parity.json');

// Seeded scenes compared against the prototype: a spread of cars, dirt types and a wax order.
const SCENES = [
  { car: 'sedan', seed: 101, plan: { mud: 1.0, leaves: 3, stickers: 3, caked: 0, poop: 2, oil: 0, ladybugs: 0, dull: false, treasures: [{ id: 'coin', value: 5 }] } },
  { car: 'pickup', seed: 202, plan: { mud: 1.3, leaves: 1, stickers: 0, caked: 4, poop: 0, oil: 2, ladybugs: 2, dull: false, treasures: [] } },
  { car: 'vintage', seed: 303, plan: { mud: 0.9, leaves: 0, stickers: 2, caked: 0, poop: 1, oil: 0, ladybugs: 0, dull: true, treasures: [{ id: 'ring' }] } },
  { car: 'bus', seed: 404, plan: { mud: 1.05, leaves: 4, stickers: 5, caked: 2, poop: 2, oil: 1, ladybugs: 1, dull: false, treasures: [{ id: 'coin', value: 3 }] } },
  { car: 'scooter', seed: 505, plan: { mud: 0.8, leaves: 2, stickers: 1, caked: 1, poop: 1, oil: 0, ladybugs: 1, dull: true, treasures: [] } },
  { car: 'tractor', seed: 606, plan: { mud: 1.6, leaves: 0, stickers: 0, caked: 7, poop: 0, oil: 2, ladybugs: 0, dull: false, treasures: [] } },
];

function findChrome() {
  if (process.env.CCW_CHROME) return process.env.CCW_CHROME;
  const cache = process.platform === 'darwin' ? join(homedir(), 'Library', 'Caches', 'ms-playwright') : join(homedir(), '.cache', 'ms-playwright');
  if (!existsSync(cache)) return undefined;
  const dirs = readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse();
  for (const d of dirs) {
    for (const sub of readdirSync(join(cache, d))) {
      const exe = join(cache, d, sub, 'chrome-headless-shell');
      if (existsSync(exe)) return exe;
    }
  }
  return undefined;
}

function serve(dir) {
  const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css' };
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0])).replace(/^(\.\.[/\\])+/, '');
    if (path === '/' || path === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end('<!doctype html><meta charset="utf-8"><body></body>');
    }
    const file = join(dir, path);
    if (!file.startsWith(dir) || !existsSync(file)) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// Unsigned LEB128 varints, base64 encoded.
function packInts(ints) {
  const bytes = [];
  for (let v of ints) {
    if (!Number.isInteger(v) || v < 0) throw new Error(`cannot pack ${v}`);
    do {
      let b = v & 0x7f;
      v = Math.floor(v / 128);
      if (v) b |= 0x80;
      bytes.push(b);
    } while (v);
  }
  return Buffer.from(bytes).toString('base64');
}

const server = await serve(demoSrc);
const port = server.address().port;
const browser = await chromium.launch({ executablePath: findChrome() });
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/`);
  const result = await page.evaluate(async (scenes) => {
    const art = await import('/carArt.js');
    const dirt = await import('/dirt.js');
    const cfg = await import('/config.js');
    const CS = dirt.CS;

    // Runs of equal values as [value, count, value, count, …].
    const runsOf = (arr) => {
      const out = [];
      let cur = arr[0];
      let n = 0;
      for (const v of arr) {
        if (v === cur) n++;
        else {
          out.push(cur, n);
          cur = v;
          n = 1;
        }
      }
      out.push(cur, n);
      return out;
    };
    // Bit masks: each row XORed with the row above (outlines change slowly), then run lengths
    // alternating 0s and 1s, starting with 0s.
    const bitRuns = (bits, width) => {
      const out = [];
      let cur = 0;
      let n = 0;
      for (let i = 0; i < bits.length; i++) {
        const v = i >= width ? bits[i] ^ bits[i - width] : bits[i];
        if (v === cur) n++;
        else {
          out.push(n);
          cur = v;
          n = 1;
        }
      }
      out.push(n);
      return out;
    };
    // A 1-unit-per-pixel bitmap of what `paint` fills, aligned with the cell grid.
    const bitmap = (cols, rows, ox, oy, paint) => {
      const W = cols * CS;
      const H = rows * CS;
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const ctx = c.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, -ox, -oy);
      ctx.fillStyle = '#000';
      paint(ctx);
      const d = ctx.getImageData(0, 0, W, H).data;
      const bits = new Array(W * H);
      for (let i = 0; i < bits.length; i++) bits[i] = d[i * 4 + 3] > 127 ? 1 : 0;
      return bits;
    };

    const geometry = {};
    for (const id of cfg.CAR_ORDER) {
      const m = art.buildCar(id);
      const cols = Math.ceil(m.cw / CS);
      const rows = Math.ceil(m.ch / CS);
      const g = { cols, rows, cs: CS, ox: -m.cw / 2, oy: -m.ch / 2 };
      // Same cell and part assignment as the prototype's WashCar constructor. 0 = outside, else part + 2.
      const cells = new Array(cols * rows).fill(0);
      art.withRaster(g, () => {
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const x = g.ox + (c + 0.5) * CS;
            const y = g.oy + (r + 0.5) * CS;
            if (!art.inPath(m.silhouette, x, y)) continue;
            if (m.noDirt && art.inPath(m.noDirt, x, y)) continue;
            let part = -1;
            for (let p = 0; p < m.parts.length; p++) {
              if (m.parts[p].test(x, y)) {
                part = p;
                break;
              }
            }
            cells[r * cols + c] = part + 2;
          }
        }
      });
      const clip = bitmap(cols, rows, g.ox, g.oy, (ctx) => {
        ctx.fill(m.silhouette);
        if (m.noDirt) {
          ctx.globalCompositeOperation = 'destination-out';
          ctx.fill(m.noDirt);
        }
      });
      const noWax = bitmap(cols, rows, g.ox, g.oy, (ctx) => ctx.fill(m.noWax));
      // The prototype strokes the whole compound outline, so inner edges (fenders, spare wheels) get a band too.
      const band = (width) =>
        bitmap(cols, rows, g.ox, g.oy, (ctx) => {
          ctx.clip(m.silhouette);
          ctx.lineWidth = width;
          ctx.strokeStyle = '#000';
          ctx.stroke(m.silhouette);
        });
      geometry[id] = {
        W: m.W,
        L: m.L,
        cw: m.cw,
        ch: m.ch,
        cols,
        rows,
        y0: m.y0,
        y1: m.y1,
        parts: m.parts.map((p) => ({ id: p.id, name: p.name })),
        wheels: m.wheelRects.map((w) => ({ x: w.x, y: w.y, w: w.w, h: w.h, big: w.big })),
        cells: runsOf(cells),
        clip: bitRuns(clip, cols * CS),
        noWax: bitRuns(noWax, cols * CS),
        band26: bitRuns(band(26), cols * CS),
        band18: bitRuns(band(18), cols * CS),
      };
    }

    const r3 = (v) => Math.round(v * 1000) / 1000;
    const fixtures = scenes.map(({ car, seed, plan }) => {
      const m = art.buildCar(car, { paint: '#FF7F66' });
      const wc = new dirt.WashCar(m, plan, seed, 2);
      const blocks = (layer) => {
        // Sum of starting amounts in 8×8-cell blocks, for a coarse spatial comparison.
        const B = 8;
        const bc = Math.ceil(wc.g.cols / B);
        const br = Math.ceil(wc.g.rows / B);
        const out = new Array(bc * br).fill(0);
        for (const i of wc.g.cells) out[Math.floor(Math.floor(i / wc.g.cols) / B) * bc + Math.floor((i % wc.g.cols) / B)] += layer.amt0[i];
        return out.map(r3);
      };
      return {
        car,
        seed,
        plan,
        cells: wc.g.cells.length,
        totals: { mud: r3(wc.mud.total), film: r3(wc.film.total), dull: wc.dull ? r3(wc.dull.total) : 0, foam: r3(wc.foam.total) },
        partTotals: {
          mud: Array.from(wc.mud.partTotal, r3),
          film: Array.from(wc.film.partTotal, r3),
          dull: wc.dull ? Array.from(wc.dull.partTotal, r3) : [],
        },
        blocks: { mud: blocks(wc.mud), film: blocks(wc.film), dull: wc.dull ? blocks(wc.dull) : [] },
        work0: r3(wc.work0),
        objects: wc.objects.map((o) => ({ kind: o.kind, x: r3(o.x), y: r3(o.y), r: r3(o.r ?? 0), ...(o.kind === 'treasure' ? { id: o.id } : {}) })),
      };
    });
    return { geometry, fixtures };
  }, SCENES);

  const header = '// Generated by packages/tools/bake-geometry.mjs from the web prototype\'s car art. Do not edit by hand.\n// Per car: grid size, parts, wheels; cells as value/run pairs, masks as row-XORed bit runs; varint + base64.\n';
  const entries = Object.entries(result.geometry).map(([id, g]) => {
    const { cells, clip, noWax, band26, band18, ...meta } = g;
    const packed = { ...meta, cells: packInts(cells), clip: packInts(clip), noWax: packInts(noWax), band26: packInts(band26), band18: packInts(band18) };
    return `  ${id}: ${JSON.stringify(packed)},`;
  });
  const ts = `${header}import type { BakedGeometry } from './geometry';\n\nexport const GEOMETRY_DATA: Readonly<Record<string, BakedGeometry>> = {\n${entries.join('\n')}\n};\n`;
  writeFileSync(outGeometry, ts);
  mkdirSync(dirname(outFixtures), { recursive: true });
  writeFileSync(outFixtures, `${JSON.stringify(result.fixtures, null, 1)}\n`);
  console.log(`geometry: ${Object.keys(result.geometry).length} cars → ${outGeometry} (${(ts.length / 1024).toFixed(1)} KB)`);
  console.log(`fixtures: ${result.fixtures.length} scenes → ${outFixtures}`);
} finally {
  await browser.close();
  server.close();
}
