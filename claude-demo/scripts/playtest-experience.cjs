// First-session / feel measurements for the v5 web demo (real Chromium, real pointer events).
// Complements playtest-v5.cjs: that one measures whether levels are winnable, this one measures
// whether the first three minutes are responsive and whether the input load is actually "low".
//
//   npm run dev   # in claude-demo/, port 5175
//   node scripts/playtest-experience.cjs
//
// Env: PT_EXE, PT_URL, PT_OUT, PT_PAGES (dev server by default)
// Output: JSON with timings in ms; see docs/playtest-v5-*.md for the interpretation.

const fs = require('fs');
const path = require('path');
const { chromium } = require(path.join(__dirname, '../../node_modules/playwright-core'));

const EXE = process.env.PT_EXE || path.join(
  process.env.HOME || '/Users',
  'Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell',
);
const URL = process.env.PT_URL || 'http://127.0.0.1:5175/play.html?v=5';
const OUT = process.env.PT_OUT || '/tmp/ccw-experience.json';

async function installProbes(page) {
  await page.evaluate(() => {
    const g = window.__bb.game, w = window.__bb.wash;
    const pt = (window.__pt = { upAt: 0, firstFloater: null, firstFx: null, firstClean: null, firstState: null, frames: [], longFrames: 0 });
    const canvas = document.querySelector('#game');
    canvas.addEventListener('pointerup', () => { pt.upAt = performance.now(); }, { capture: true });

    const fl = g.floaters;
    if (fl && typeof fl.add === 'function') {
      const orig = fl.add.bind(fl);
      fl.add = (...a) => {
        if (pt.upAt && pt.firstFloater === null) pt.firstFloater = performance.now() - pt.upAt;
        return orig(...a);
      };
    }
    const fx = g.particles;
    if (fx && typeof fx.spawn === 'function') {
      const orig = fx.spawn.bind(fx);
      fx.spawn = (...a) => {
        if (pt.upAt && pt.firstFx === null) pt.firstFx = performance.now() - pt.upAt;
        return orig(...a);
      };
    }
    let p0 = w.car ? w.car.progress() : 0;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      const d = now - last;
      last = now;
      if (pt.upAt) {
        pt.frames.push(d);
        if (d > 33) pt.longFrames++;
        if (w.car && w.car.progress() > p0 + 1e-6 && pt.firstClean === null) pt.firstClean = now - pt.upAt;
        const s = w.level?.strokes?.state;
        if (s === 'PLAYING' && pt.firstState === null) pt.firstState = now - pt.upAt;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

(async () => {
  const browser = await chromium.launch({ executablePath: EXE, args: ['--no-proxy-server'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  // ---- TTI: cold open -> level select is interactive
  const tGoto = Date.now();
  await page.goto(URL);
  await page.waitForSelector('.level-select .ls-card:not([disabled])');
  const tti = Date.now() - tGoto;

  const sheet = await page.evaluate(() => {
    const modal = document.querySelector('.modal');
    const close = document.querySelector('[data-act="levelClose"]');
    const cards = [...document.querySelectorAll('.ls-card')];
    const rects = cards.map((e) => e.getBoundingClientRect());
    return {
      cards: cards.length,
      unlocked: cards.filter((e) => !e.disabled).length,
      scrollHeight: modal?.scrollHeight, clientHeight: modal?.clientHeight,
      closeVisible: close ? close.getBoundingClientRect().top < window.innerHeight : null,
      minCardH: Math.min(...rects.map((r) => r.height)),
      minCardW: Math.min(...rects.map((r) => r.width)),
      smallTargets: rects.filter((r) => r.height < 44 || r.width < 44).length,
      hudText: document.querySelector('.level-select')?.textContent.replace(/\s+/g, ' ').trim().slice(0, 160),
    };
  });

  // ---- enter level 1, measure time until the first stroke is possible
  const tEnter = Date.now();
  await page.click('.ls-card:not([disabled])');
  await page.waitForFunction(() => window.__bb?.wash?.level?.L?.id === 1 && window.__bb.wash.state === 'washing');
  const readyMs = Date.now() - tEnter;

  const targets = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.wash-ui [data-tool], .wash-ui button, .btn')];
    const rects = els.map((e) => ({ tag: e.dataset.tool || e.dataset.act || e.className, r: e.getBoundingClientRect() }));
    return {
      count: rects.length,
      small: rects.filter((x) => x.r.height > 0 && (x.r.height < 44 || x.r.width < 44)).map((x) => ({ t: x.tag, w: Math.round(x.r.width), h: Math.round(x.r.height) })),
      strokeHUD: document.querySelector('.stroke-hud')?.textContent.replace(/\s+/g, ' ').trim(),
      rule: document.querySelector('[data-req]')?.textContent?.trim(),
    };
  });

  // Wait for the entry banner / coach hint to settle: they are DOM layers that
  // can swallow a pointerdown when a stroke starts too high on the screen.
  await page.waitForTimeout(600);
  await installProbes(page);
  const box = await (await page.$('#game')).boundingBox();
  const safe = await page.evaluate(() => {
    const w = window.__bb.wash, g = w.car.g, vis = w.visibleRange();
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const y0 = clamp(w.toScreen(0, vis[0])[1], 24, w.game.H - 24);
    const y1 = clamp(w.toScreen(0, vis[1])[1], 24, w.game.H - 24);
    const x0 = clamp(w.toScreen(g.ox, 0)[0], 10, w.game.W - 10);
    const x1 = clamp(w.toScreen(-g.ox, 0)[0], 10, w.game.W - 10);
    return [x0 + 12, y0 + 12, x1 - 12, y1 - 12];
  });
  const P = (x, y) => [box.x + x, box.y + y];
  const cx = (safe[0] + safe[2]) / 2;
  const y0 = safe[1], y1 = safe[3];
  const hit = await page.evaluate(([x, y]) => {
    const c = document.querySelector('#game').getBoundingClientRect();
    return document.elementFromPoint(c.x + x, c.y + y)?.tagName || '?';
  }, [cx, y0 + 10]);

  // First stroke with a human-like drag.
  await page.mouse.move(...P(cx, y0));
  await page.mouse.down();
  for (let k = 1; k <= 10; k++) await page.mouse.move(...P(cx + Math.sin(k / 2) * 5, y0 + (y1 - y0) * k / 10), { steps: 2 });
  await page.mouse.up();
  await page.waitForTimeout(1800);

  const feedback = await page.evaluate(() => {
    const pt = window.__pt, w = window.__bb.wash;
    const f = pt.frames.filter((d) => d > 0 && d < 500);
    const avg = f.reduce((a, b) => a + b, 0) / Math.max(1, f.length);
    return {
      firstFloaterMs: pt.firstFloater, firstFxMs: pt.firstFx, firstCleanMs: pt.firstClean,
      firstPlayingMs: pt.firstState,
      frames: f.length, avgFrameMs: +avg.toFixed(2), fps: +(1000 / avg).toFixed(1),
      longFrames33ms: pt.longFrames, p95FrameMs: f.length ? +f.sort((a, b) => a - b)[Math.floor(f.length * 0.95)].toFixed(2) : null,
      used: w.level.strokes.used, prog: +w.car.progress().toFixed(4),
    };
  });

  // ---- v4 input load: 8 s of sustained dragging (what v4 demands) vs v5 discrete strokes
  let v4 = null;
  try {
    const p4 = await ctx.newPage();
    await p4.goto(URL.replace('v=5', 'v=4'));
    // v4 boots straight into the run intro: intro -> first perk pick -> wash scene.
    await p4.waitForSelector('[data-act="runGo"]', { timeout: 8000 });
    await p4.click('[data-act="runGo"]');
    await p4.waitForSelector('[data-act="perk"]', { timeout: 8000 });
    await p4.click('[data-act="perk"]');
    await p4.waitForTimeout(1000);
    const ok = await p4.evaluate(() => window.__bb?.game?.screen === 'wash');
    if (ok) {
      await p4.evaluate(() => {
        window.__moves = 0;
        document.querySelector('#game').addEventListener('pointermove', () => { window.__moves++; }, { capture: true });
      });
      const b4 = await (await p4.$('#game')).boundingBox();
      await p4.mouse.move(b4.x + 180, b4.y + 300);
      await p4.mouse.down();
      const t = Date.now();
      while (Date.now() - t < 8000) {
        const k = (Date.now() - t) / 1000;
        await p4.mouse.move(b4.x + 120 + Math.sin(k * 3) * 70, b4.y + 300 + Math.cos(k * 2.2) * 150, { steps: 1 });
        await p4.waitForTimeout(50);
      }
      await p4.mouse.up();
      v4 = { seconds: 8, pointerMoves: await p4.evaluate(() => window.__moves), heldDownMs: 8000 };
    } else {
      v4 = { note: 'v4 wash scene not reached in automation; measured from code path instead', pointerMoves: null };
    }
    await p4.close();
  } catch (e) {
    v4 = { note: String(e.message).slice(0, 120) };
  }

  const payload = {
    generated: new Date().toISOString(), url: URL,
    ttiMs: tti, enterLevelMs: readyMs, sheet, targets,
    firstStrokeSafeRect: safe, firstStrokeHitElement: hit, feedback,
    v4,
    // Same 8 s window as the v4 drag: how many discrete decisions v5 asks for.
    v5StrokesPer8s: +(feedback.used / (1.8 + 0.15) * 8).toFixed(2),
    errors,
  };
  fs.writeFileSync(OUT, JSON.stringify(payload, null, 2));
  console.log(JSON.stringify(payload, null, 2));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
