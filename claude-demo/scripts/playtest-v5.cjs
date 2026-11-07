// Automated "real play" harness for the v5 web demo.
//
// It drives a real Chromium with real pointer events against a real Vite dev server,
// at human pacing (a short pause between decisions, slight hand wobble while drawing).
// It is NOT a substitute for human playtesting: it can measure what the car does,
// how many strokes a reasoned strategy needs, and whether feedback appears in time,
// but it cannot tell whether the game is fun or whether anybody comes back on day 3.
//
//   npm run dev                      # in claude-demo/, port 5175
//   node scripts/playtest-v5.cjs     # from claude-demo/
//
// Env:
//   PT_MODE=current|legacy|calibrated
//        current    = use whatever V5_STATS ships in src/v5-levels.js (default, the calibrated values)
//        legacy     = overwrite with the pre-playtest values (reproduces the broken baseline)
//        calibrated = explicitly overwrite with the calibrated values (checks source/override parity)
//   PT_LEVELS=1,2,7          subset of levels (default 1..30)
//   PT_STRATEGY=reasoned|naive  reasoned uses the rule-aware tool + dirt-column plan
//   PT_OUT=/tmp/out.json      result path (default /tmp/ccw-playtest-<mode>.json)
//   PT_EXE=/path/to/chrome-headless-shell
//   PT_CONCURRENCY=3
//
// Spec: docs/game-design-v0.7-v5-web-demo.md chapter 9/10, report: docs/playtest-v5-*.md

const fs = require('fs');
const path = require('path');
const { chromium } = require(path.join(__dirname, '../../node_modules/playwright-core'));

const ROOT = path.join(__dirname, '../..');
const EXE = process.env.PT_EXE || path.join(
  process.env.HOME || '/Users',
  'Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell',
);
const URL = process.env.PT_URL || 'http://127.0.0.1:5175/play.html?v=5';
const MODE = process.env.PT_MODE || 'current';
const STRATEGY = process.env.PT_STRATEGY || 'reasoned';
const LEVELS = process.env.PT_LEVELS
  ? process.env.PT_LEVELS.split(',').map(Number)
  : Array.from({ length: 30 }, (_, i) => i + 1);
const CONCURRENCY = Number(process.env.PT_CONCURRENCY || 3);
const OUT = process.env.PT_OUT || `/tmp/ccw-playtest-${MODE}-${STRATEGY}.json`;
const THINK_MS = 150; // a human glance at the car between strokes

// The pre-playtest values (28 px band / 7.5 power) and the values calibrated by the
// stroke-width x power sweep (report chapter 3). `calibrated` is what V5_STATS now ships.
const LEGACY = { waterR: 28, waterRate: 7.5, foamR: 30, foamRate: 3.4, scraperR: 18, blade: 1, polishR: 34, polishRate: 3.4 };
const CALIBRATED = { waterR: 70, foamR: 70, polishR: 70, scraperR: 42, waterRate: 30, foamRate: 13.5, polishRate: 13.5, blade: 2.5 };
const OVERRIDE = MODE === 'legacy' ? LEGACY : MODE === 'calibrated' ? CALIBRATED : null;

async function setup(browser, id) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(URL);
  // Simulate a player who three-starred every earlier level: the verbs/tools a real
  // playthrough would have at this point, not an artificial zero-progress save.
  await page.evaluate((levelId) => {
    const prog = {};
    for (let i = 1; i < levelId; i++) prog[i] = { stars: 3, bestStrokes: 1, plays: 1 };
    localStorage.setItem('bubblebay.v5.progress', JSON.stringify(prog));
  }, id);
  await page.reload();
  await page.waitForSelector('.level-select .ls-card:not([disabled])');
  await page.click('.ls-card:not([disabled])');
  await page.waitForTimeout(320);

  await page.evaluate(async ([levelId, override]) => {
    const mod = await import('/src/v5.js');
    mod.startLevel(window.__bb.wash, levelId);
    if (override) Object.assign(window.__bb.wash.stats, override);
  }, [id, OVERRIDE]);
  await page.waitForTimeout(220);

  const box = await (await page.$('#game')).boundingBox();
  return { ctx, page, errors, box };
}

/** Everything a player can see, plus the car's internal state for measurement. */
async function state(page) {
  return page.evaluate(() => {
    const w = window.__bb.wash, c = w.car, g = c.g;
    // Long cars are washed in segments: only the visible band is reachable.
    const vis = w.visibleRange();
    const objects = c.objects.filter((o) => c.blocking(o) && o.y >= vis[0] && o.y <= vis[1]).map((o) => ({
      kind: o.kind, softened: !!o.softened, peel: +(o.peel || 0).toFixed(2),
      x: +o.x.toFixed(1), y: +o.y.toFixed(1),
    }));
    // Dirtiest vertical column of the VISIBLE band, for the "reasoned" plan.
    const colSum = new Float64Array(g.cols);
    for (const i of g.cells) {
      const cy = g.oy + (Math.floor(i / g.cols) + 0.5) * g.cs;
      if (cy < vis[0] || cy > vis[1]) continue;
      // `dull` is a uniform whole-car layer: including it here makes every column look equally
      // dirty, so the "dirtiest column" heuristic locks onto column 0 and never rinses the rest.
      const v = c.mud.amt[i] + c.film.amt[i] * 0.6 + c.foam.amt[i] * 0.4;
      colSum[i % g.cols] += v;
    }
    let bestCol = 0;
    for (let k = 1; k < g.cols; k++) if (colSum[k] > colSum[bestCol]) bestCol = k;
    const colX = g.ox + (bestCol + 0.5) * g.cs;
    const toolSet = [...(w.level.toolSet() || [])];
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const sy0 = clamp(w.toScreen(0, vis[0])[1], 24, w.game.H - 24);
    const sy1 = clamp(w.toScreen(0, vis[1])[1], 24, w.game.H - 24);
    const sx0 = clamp(w.toScreen(g.ox, 0)[0], 10, w.game.W - 10);
    const sx1 = clamp(w.toScreen(-g.ox, 0)[0], 10, w.game.W - 10);
    return {
      used: w.level.strokes.used,
      strokeState: w.level.strokes.state,
      finished: w.level.finished,
      resultShown: w.level.resultShown,
      prog: c.progress(),
      complete: c.isComplete(),
      parts: `${c.parts.filter((p) => p.done).length}/${c.parts.length}`,
      budget: w.level.strokes.budget,
      par: w.level.par,
      tool: w.tool,
      toolSet,
      verbs: w.level.verbs(),
      objects,
      foamLeft: c.foam.left,
      dullLeft: c.dull ? c.dull.left : 0,
      mudLeft: c.mud.left,
      filmLeft: c.film.left,
      work0: c.work0,
      // Judge "rinsed" on the VISIBLE segment: whole-car mud never reaches zero on a segmented
      // car, and wash.js:segmentLeft() counts the whole-car `dull` layer too, so a bot waiting on
      // either would keep rinsing an already clean front half until the budget ran out.
      rinsed: (() => {
        const seg = w.segs && w.segs[w.segIdx];
        if (!seg) return (c.mud.left + c.film.left) < c.work0 * 0.1 && c.foam.left < 40;
        let total = 0, left = 0;
        for (const i of g.cells) {
          const y = g.oy + (Math.floor(i / g.cols) + 0.5) * g.cs;
          if (y < seg.y0 || y > seg.y1) continue;
          total += c.mud.amt0[i] + c.film.amt0[i] * 0.385; // FILM_W
          left += c.mud.amt[i] + c.film.amt[i] * 0.385 + c.foam.amt[i] * 0.5;
        }
        return total > 0 && left / total < 0.06 && c.foam.left < 40;
      })(),
      colX,
      colScreenX: clamp(w.toScreen(colX, 0)[0], sx0, sx1),
      spot: c.dirtiestSpot(),
      rect: { tl: [sx0, sy0], br: [sx1, sy1] },
      safe: [sx0 + 12, sy0 + 12, sx1 - 12, sy1 - 12],
      vis,
      washState: w.state,
      carPos: { x: w.carPos.x, y: w.carPos.y },
      scale: w.carScale,
      work0: c.work0,
    };
  });
}

function chooseStroke(s, idx) {
  const [x0, y0] = s.rect.tl, [x1, y1] = s.rect.br;
  const W = x1 - x0, H = y1 - y0;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const live = s.objects;
  let tool = 'water';
  let pts = null;

  if (STRATEGY === 'reasoned') {
    const sticker = live.find((o) => o.kind === 'sticker');
    const caked = live.find((o) => o.kind === 'caked' && !o.softened);
    const needsFoam = live.find((o) => (o.kind === 'poop' || o.kind === 'oil') && !o.softened);
    if (sticker && s.toolSet.includes('scraper')) {
      tool = 'scraper';
      pts = { k: 'c', a: [sticker.x - 40, sticker.y - 45], b: [sticker.x + 40, sticker.y + 45] };
    } else if (caked && s.toolSet.includes('scraper')) {
      tool = 'scraper';
      pts = { k: 'c', a: [caked.x - 35, caked.y - 40], b: [caked.x + 35, caked.y + 40] };
    } else if (needsFoam && s.toolSet.includes('foam')) {
      tool = 'foam';
      pts = { k: 'c', a: [needsFoam.x - 45, needsFoam.y - 45], b: [needsFoam.x + 45, needsFoam.y + 45] };
    } else if (s.dullLeft > 1 && s.rinsed && s.toolSet.includes('polisher')) {
      tool = 'polisher';
      pts = { k: 's', a: [cx, y0 + 12], b: [cx, y1 - 12] };
    }
  }

  if (!pts) {
    if (STRATEGY === 'reasoned') {
      // One stroke is a decision about WHERE to draw, not about painting column by column: the
      // v5 band is wide enough to cover the car's width. Bias towards the dirtiest column but
      // cap the offset to the car's middle, then rotate a little on repeats. Pure "dirtiest
      // column" trapped the bot on column 0; pure centre wasted strokes on narrow mini cars.
      const bias = Math.max(-45, Math.min(45, s.colScreenX - cx));
      const x = Math.max(x0 + 10, Math.min(x1 - 10, cx + bias + ((idx % 3) - 1) * 25));
      pts = { k: 's', a: [x, y0 + 12], b: [x, y1 - 12] };
    } else {
      // "Naive" player: one long stroke down the middle, repeated with small offsets.
      const x = cx + ((idx % 5) - 2) * 14;
      pts = { k: 's', a: [x, y0 + 12], b: [x, y1 - 12] };
    }
  }
  return { tool, pts };
}

async function draw(page, box, pts, safe) {
  const conv = async (pt) => pts.k === 'c'
    ? page.evaluate(([x, y]) => window.__bb.wash.toScreen(x, y), pt)
    : pt;
  const a = await conv(pts.a), b = await conv(pts.b);
  // The DOM HUD overlays the top of the canvas: a pointerdown there never reaches
  // #game and the game gives no feedback at all. Keep every stroke inside the bay.
  const [x0, y0, x1, y1] = safe;
  const P = (q) => [
    Math.max(box.x + x0, Math.min(box.x + x1, box.x + q[0])),
    Math.max(box.y + y0, Math.min(box.y + y1, box.y + q[1])),
  ];
  await page.mouse.move(...P(a));
  await page.mouse.down();
  // Real finger paths are not perfectly straight; keep the wobble small because
  // without the "fold" verb the game intentionally plays only start -> end.
  for (let k = 1; k <= 8; k++) {
    const t = k / 8;
    const q = [
      a[0] + (b[0] - a[0]) * t + Math.sin(k * 1.7) * 3,
      a[1] + (b[1] - a[1]) * t + Math.cos(k * 1.3) * 3,
    ];
    await page.mouse.move(...P(q), { steps: 2 });
  }
  await page.mouse.up();
  for (let i = 0; i < 45; i++) {
    if ((await page.evaluate(() => window.__bb.wash.level.strokes.state)) === 'IDLE') break;
    await page.waitForTimeout(55);
  }
}

async function setTool(page, id) {
  const sel = `[data-act="tool"][data-arg="${id}"]`;
  const el = await page.$(sel);
  if (!el) return false;
  const disabled = await el.evaluate((e) => e.disabled || e.classList.contains('locked'));
  if (disabled) return false;
  try {
    await el.click({ timeout: 2500, force: true });
    return true;
  } catch {
    return false;
  }
}

async function runLevel(browser, id) {
  const { ctx, page, errors, box } = await setup(browser, id);
  try {
    let s = await state(page);
    const t0 = Date.now();
    const strokes = [];
    let forced = false;
    let stalled = false;
    let retries = 0;
    while (s.used < s.budget && !s.complete) {
      // A long car shifts to its next segment between strokes; wait for it.
      let wait = 0;
      while (s.washState !== 'washing' && wait++ < 40) {
        await page.waitForTimeout(100);
        s = await state(page);
      }
      if (s.complete || s.finished || s.washState !== 'washing') break;
      const plan = chooseStroke(s, strokes.length);
      if (plan.tool !== s.tool) {
        const ok = await setTool(page, plan.tool);
        if (!ok) plan.tool = s.tool;
      }
      await page.waitForTimeout(THINK_MS);
      await draw(page, box, plan.pts, s.safe);
      const n = await state(page);
      if (n.used === s.used) {
        if (process.env.PT_DEBUG) {
          const pick = (x) => ({ used: x.used, washState: x.washState, strokeState: x.strokeState, finished: x.finished, prog: +x.prog.toFixed(3), tool: x.tool, toolSet: x.toolSet, rect: x.rect, vis: x.vis, objects: x.objects, spot: x.spot });
          console.log('STALL', JSON.stringify({ id, plan, before: pick(s), after: pick(n) }));
        }
        if (n.washState !== 'washing' && retries++ < 4) { s = n; continue; }
        stalled = true;
        break;
      }
      retries = 0;
      const gain = +(n.prog - s.prog).toFixed(4);
      if (process.env.PT_TRACE) {
        console.log('TRACE', JSON.stringify({
          id, used: n.used, gain, prog: +n.prog.toFixed(3),
          mud: Math.round(n.mudLeft), film: Math.round(n.filmLeft),
          foam: Math.round(n.foamLeft), dull: Math.round(n.dullLeft),
          work0: Math.round(n.work0), rinsed: n.rinsed, parts: n.parts,
          objects: n.objects.map((o) => o.kind).slice(0, 6), tool: n.tool,
          colX: Math.round(n.colScreenX), vis: n.vis.map(Math.round),
        }));
      }
      // finishAll() on the budget stroke jumps the number in one frame.
      if (gain > 0.3 && n.used >= n.budget && s.prog < 0.85) forced = true;
      strokes.push({ n: n.used, tool: plan.tool, gain, prog: +n.prog.toFixed(4), parts: n.parts });
      s = n;
    }
    const stars = s.used <= s.par ? 3 : s.used <= s.par + 1 ? 2 : 1;
    return {
      id, mode: MODE, strategy: STRATEGY,
      par: s.par, budget: s.budget, used: s.used, stars,
      complete: s.complete, prog: +s.prog.toFixed(4), forced, stalled,
      parts: s.parts, work0: +s.work0.toFixed(1),
      verbs: s.verbs, toolSet: s.toolSet,
      leftovers: s.objects.map((o) => o.kind),
      ms: Date.now() - t0,
      strokes, errors,
    };
  } finally {
    await ctx.close();
  }
}

(async () => {
  if (!fs.existsSync(EXE)) throw new Error(`Chromium not found: ${EXE}`);
  const browser = await chromium.launch({ executablePath: EXE, args: ['--no-proxy-server'] });
  const results = new Array(LEVELS.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(CONCURRENCY, LEVELS.length) }, async () => {
    for (;;) {
      const i = cursor++;
      if (i >= LEVELS.length) return;
      const id = LEVELS[i];
      const r = await runLevel(browser, id);
      results[i] = r;
      console.log(JSON.stringify({ id: r.id, used: r.used, par: r.par, stars: r.stars, prog: r.prog, forced: r.forced, stalled: r.stalled, ms: r.ms, tools: r.strokes.map((x) => x.tool), gains: r.strokes.map((x) => x.gain), errs: r.errors.length }));
    }
  });
  await Promise.all(workers);
  await browser.close();
  const payload = { generated: new Date().toISOString(), url: URL, mode: MODE, strategy: STRATEGY, statsOverride: OVERRIDE, results };
  fs.writeFileSync(OUT, JSON.stringify(payload, null, 2));
  console.log(`WROTE ${OUT} (${results.length} levels)`);
})().catch((e) => { console.error(e); process.exit(1); });
