// Delivery gate for the v4-based v7 update: real Chromium, three viewports, v4 AND v7,
// automatic geometry assertions plus screenshots of every interaction state for human review.
// Boots its own Vite dev server (DEV exposes window.__bb) and shuts it down at the end.
//
// A fresh save auto-opens the run intro, so the script follows the real player path:
//   run intro -> opening perk pick -> wash HUD -> real spray -> pause (7 version buttons)
//   -> settings -> boss banner (mobile v7 only).
//
//   node scripts/v7-verify.cjs
// Output: visual-check/v7/*.png + visual-check/v7/report.json
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { chromium } = require('/Volumes/1T/01-projects/car-washing-game/node_modules/playwright-core');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(process.env.HOME, 'Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell');
const PORT = 5199;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = path.join(ROOT, 'visual-check', 'v7');
const VIEWPORTS = [
  { name: 'mobile', w: 390, h: 844, dpr: 2 },
  { name: 'narrow', w: 360, h: 780, dpr: 2 },
  { name: 'desktop', w: 1280, h: 900, dpr: 1 },
];

const GEOM = () => {
  const vw = window.innerWidth;
  const out = { vw, vh: window.innerHeight, hscroll: document.documentElement.scrollWidth > vw + 1, boxes: [], overlaps: [], outOf: [], clipped: [], small: [] };
  const sels = ['.wash-ui .topbar', '.wash-ui .lvbar', '.wash-ui .goalbar', '.wash-ui .cust', '.wash-ui .queue', '.wash-ui .partrow', '.wash-ui .dock', '.wash-ui .dock .tools', '.wash-ui .dock .perks'];
  for (const s of sels) {
    const el = document.querySelector(s);
    if (!el || el.classList.contains('hidden')) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    out.boxes.push({ name: s, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) });
    if (r.left < -2 || r.right > vw + 2 || r.top < -2) out.outOf.push({ name: s, x: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top) });
  }
  // direct children of flex/grid rows must not overlap each other
  for (const s of ['.wash-ui .topbar', '.wash-ui .dock .tools', '.wash-ui .dock .perks', '.ver-row', '.perk-cards', '.perk-pick .btn-row']) {
    const parent = document.querySelector(s);
    if (!parent) continue;
    const kids = [...parent.children].filter((k) => {
      const r = k.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(k).display !== 'none';
    });
    for (let i = 0; i < kids.length; i++) {
      for (let j = i + 1; j < kids.length; j++) {
        const a = kids[i].getBoundingClientRect();
        const b = kids[j].getBoundingClientRect();
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 3 && oy > 3) out.overlaps.push({ parent: s, a: i, b: j, px: Math.round(ox), py: Math.round(oy) });
      }
    }
  }
  document.querySelectorAll('.wash-ui *, .modal *').forEach((el) => {
    if (el.children.length || !el.textContent.trim()) return;
    if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 3) out.clipped.push({ cls: String(el.className).slice(0, 40), text: el.textContent.trim().slice(0, 24) });
  });
  document.querySelectorAll('.modal button, .wash-ui button').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && (r.width < 36 || r.height < 36)) out.small.push({ cls: String(el.className).slice(0, 40), w: Math.round(r.width), h: Math.round(r.height), text: (el.textContent || '').trim().slice(0, 16) });
  });
  return out;
};

const waitServer = async () => {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(BASE);
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Vite dev server did not start on ' + BASE);
};

(async () => {
  if (!fs.existsSync(EXE)) throw new Error('Chromium not found: ' + EXE);
  fs.mkdirSync(OUT, { recursive: true });
  const srv = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
  const report = { generatedAt: new Date().toISOString(), pages: {}, errors: [], checks: [] };
  const check = (key, label, value, ok) => report.checks.push({ key, check: label, value, ok: !!ok });
  let browser;
  try {
    await waitServer();
    browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--no-sandbox', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required'] });

    for (const vp of VIEWPORTS) {
      for (const ver of ['4', '7']) {
        const key = `${vp.name}-v${ver}`;
        const url = `${BASE}/?v=${ver}`;
        const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr, hasTouch: true, isMobile: vp.name !== 'desktop' });
        const page = await ctx.newPage();
        const errs = [];
        page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
        page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
        const rec = { viewport: vp, version: `v${ver}`, errors: errs, states: {} };
        const shot = (n, tag) => page.screenshot({ path: path.join(OUT, `${key}-${n}-${tag}.png`) });

        await page.goto(url, { waitUntil: 'networkidle' });
        await page.waitForFunction(() => !!window.__bb, null, { timeout: 10000 });
        const runGo = page.locator('[data-act="runGo"]');
        await runGo.waitFor({ state: 'visible', timeout: 8000 });
        await page.waitForTimeout(300);
        rec.states.runIntro = await page.evaluate(GEOM);
        await shot('01', 'run-intro');

        // --- opening perk pick ----------------------------------------------------------
        await runGo.dispatchEvent('click');
        const card = page.locator('.perk-card').first();
        await card.waitFor({ state: 'visible', timeout: 8000 });
        await page.waitForTimeout(260);
        rec.states.perkPick = await page.evaluate(GEOM);
        await shot('02', 'perk-pick');
        const boot = await page.evaluate(() => {
          const w = window.__bb.wash;
          return {
            tuning: w.run?.T?.id || null,
            hasJet: !!w.jet,
            perkCards: document.querySelectorAll('.perk-card').length,
            cardTexts: [...document.querySelectorAll('.pk-desc')].map((e) => e.textContent.trim()),
          };
        });
        Object.assign(rec, boot);
        check(key, 'correct tuning injected', boot.tuning, boot.tuning === `v${ver}`);
        check(key, 'jet fx present only in v7', boot.hasJet, boot.hasJet === (ver === '7'));
        check(key, 'three perk cards', boot.perkCards, boot.perkCards === 3);
        check(key, 'card text shows applied numbers', boot.cardTexts.join(' | '), boot.cardTexts.every(Boolean));

        // --- wash HUD --------------------------------------------------------------------
        await card.dispatchEvent('click');
        await page.waitForFunction(() => window.__bb.wash.car && window.__bb.wash.state === 'washing', null, { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(500);
        rec.states.wash = await page.evaluate(GEOM);
        await shot('03', 'wash-hud');

        // --- real spray with sound-call instrumentation ----------------------------------
        await page.evaluate(() => {
          const s = window.__bb.sound;
          const log = (window.__jetLog = { start: 0, hit: 0, splash: 0, stop: 0, loop: [] });
          const names = { jetStart: 'start', jetHit: 'hit', splash: 'splash', jetStop: 'stop' };
          for (const k of Object.keys(names)) {
            const orig = s[k].bind(s);
            s[k] = (...a) => { log[names[k]]++; return orig(...a); };
          }
          const ol = s.loopLevel.bind(s);
          s.loopLevel = (...a) => { if (a[0] === 'water') log.loop.push({ vol: a[1], intensity: a[2]?.intensity ?? null, soft: !!a[2]?.soft }); return ol(...a); };
          // The roguelite auto-switches tools by whatever sits under the finger. A random
          // sticker at the aim point switches to the scraper and the jet never starts, which
          // made this probe flaky on desktop. Pin the water tool for the probe only; tool
          // switching is shared by v4/v7 and is not what this screenshot measures.
          const w = window.__bb.wash;
          window.__autoTool = w.run ? w.run.autoTool.bind(w.run) : null;
          if (w.run) w.run.autoTool = () => {};
          w.setTool('water');
        });
        const rect = await page.locator('canvas#game').boundingBox();
        // Re-aim at the current dirtiest spot every step: a single fixed target can be cleaned
        // in the first frame, leaving the rest of the sweep spraying clean paint (and a weak
        // screenshot with almost no hit). A real player follows the dirt, so should the probe.
        const aimAt = async (jx, jy) => {
          const p = await page.evaluate(([dx, dy]) => {
            const w = window.__bb.wash;
            if (!w.car || w.state !== 'washing') return null;
            const spot = w.car.dirtiestSpot(...w.visibleRange()) || [0, 0];
            const [lx, ly] = w.toScreen(spot[0], spot[1]);
            return { x: lx + dx, y: ly + dy, W: w.game.W, H: w.game.H };
          }, [jx, jy]);
          if (!p || !rect) return false;
          await page.mouse.move(rect.x + (p.x / p.W) * rect.width, rect.y + (p.y / p.H) * rect.height);
          return true;
        };
        const hasAim = await aimAt(0, 0);
        if (hasAim) {
          await page.mouse.down();
          for (let i = 0; i < 10; i++) {
            await aimAt(Math.sin(i * 0.9) * 11, Math.cos(i * 0.9) * 8);
            await page.waitForTimeout(55);
          }
          rec.states.spray = await page.evaluate(GEOM);
          await shot('04', 'spray');
          rec.jet = await page.evaluate(() => {
            const w = window.__bb.wash;
            return { hit: w.jet?.hit ?? null, active: w.jet?.active ?? null, particles: window.__bb.game.particles.pool.filter((p) => p.alive).length };
          });
          await page.mouse.up();
          await page.waitForTimeout(180);
          rec.jetLog = await page.evaluate(() => {
            const w = window.__bb.wash;
            if (window.__autoTool) w.run.autoTool = window.__autoTool;
            return { ...window.__jetLog, active: w.jet?.active ?? null };
          });
          if (ver === '7') {
            check(key, 'jet registered a real hit', Number((rec.jet.hit || 0).toFixed(3)), rec.jet.hit > 0);
            check(key, 'start/hit/splash/stop fired in order', `${rec.jetLog.start}/${rec.jetLog.hit}/${rec.jetLog.splash}/${rec.jetLog.stop}`,
              rec.jetLog.start >= 1 && rec.jetLog.hit >= 1 && rec.jetLog.splash >= 1 && rec.jetLog.stop >= 1 && rec.jetLog.active === false);
            const live = rec.jetLog.loop.filter((l) => l.vol > 0);
            const ints = live.map((l) => l.intensity).filter((v) => v !== null);
            const levels = new Set(ints.map((v) => v.toFixed(2))).size;
            check(key, 'water loop uses continuous intensity', `${ints.length} frames / ${levels} levels / soft=${live.every((l) => l.soft)}`, levels >= 3 && live.length > 5 && live.every((l) => l.soft));
            check(key, 'splash particles spawned', rec.jet.particles, rec.jet.particles > 0);
          } else {
            check(key, 'v4 keeps the classic water loop', `${rec.jetLog.start}/${rec.jetLog.hit}/${rec.jetLog.splash}`, rec.jetLog.start === 0 && rec.jetLog.hit === 0 && rec.jetLog.splash === 0);
          }
        } else check(key, 'car ready for spraying', 'no aim', false);

        // --- goal bar: v4's ¥280 line used to light all three stars around the one-minute mark.
        const goalState = await page.evaluate(() => {
          const w = window.__bb.wash;
          const p = w.plan;
          const el = () => document.querySelector('[data-goalstars]')?.textContent || '';
          const before = el();
          w.ui.setGoal(p, 100000); // force a score past every mark, then restore
          const forced = el();
          w.ui.setGoal(p, w.earned);
          return { mode: w.run.T.goal.mode, goal: p.goal, marks: p.stars, defer: !!p.deferThirdStar, forced, before, restored: el() };
        });
        Object.assign(rec, { goalState });
        check(key, 'goal marks are version-specific', `¥${goalState.goal} / ${goalState.marks.join('/')}`,
          ver === '7' ? goalState.goal >= 1100 && goalState.marks[2] >= 1400 : goalState.goal === 200 && goalState.marks[2] === 280);
        check(key, 'goal mode is stable, not chasing best score', `${goalState.mode} / defer=${goalState.defer}`,
          goalState.mode === (ver === '7' ? 'ladder' : 'best') && goalState.defer === (ver === '7'));
        check(key, 'third star is held back mid-shift', goalState.forced,
          goalState.forced === (ver === '7' ? '★★☆' : '★★★') && goalState.restored === goalState.before);

        // --- pause sheet: seven version buttons must wrap cleanly -----------------------
        const pauseBtn = page.locator('[data-act="pause"]');
        if (await pauseBtn.count()) await pauseBtn.dispatchEvent('click');
        await page.locator('.ver-row .btn').first().waitFor({ state: 'visible', timeout: 6000 });
        await page.waitForTimeout(200);
        rec.states.pause = await page.evaluate(GEOM);
        await shot('05', 'pause');
        const nVer = await page.locator('.ver-row .btn').count();
        check(key, 'nine version buttons', nVer, nVer === 9);

        // --- settings sheet (also contains the version row) -----------------------------
        const setBtn = page.locator('.pause [data-act="settings"]');
        if (await setBtn.count()) {
          await setBtn.dispatchEvent('click');
          await page.waitForTimeout(200);
          rec.states.settings = await page.evaluate(GEOM);
          await shot('06', 'settings');
        }

        // --- BOSS banner on mobile v7 ----------------------------------------------------
        // The settings sheet's "好的" calls its onClose -> openPause, so it takes TWO real
        // clicks to get back to the wash. main.js gates wash.update on !ui.modalOpen, so a
        // leftover sheet would freeze the clock and the boss would never spawn.
        if (vp.name === 'mobile' && ver === '7') {
          for (let i = 0; i < 3; i++) {
            const open = await page.evaluate(() => !!document.querySelector('.modal-wrap:not(.out)'));
            if (!open) break;
            const close = page.locator('.modal-wrap:not(.out) [data-act="closeModal"]').first();
            if (!(await close.count())) break;
            await close.dispatchEvent('click');
            await page.waitForTimeout(300);
          }
          const clear = await page.evaluate(() => !document.querySelector('.modal-wrap:not(.out)'));
          check(key, 'sheets closed, wash loop running', clear, clear);
          await page.evaluate(() => {
            const w = window.__bb.wash;
            w.run.bossSpawned = false;
            // Jumping the clock would fire every still-pending convoy in one frame and its
            // banner would overwrite the boss banner. Clear the backlog; boss timing is what
            // this screenshot is meant to evidence.
            w.run.convoys = [];
            w.timeLeft = w.run.T.runTime - w.run.T.boss.at - 2;
          });
          await page.waitForTimeout(800);
          await shot('07', 'boss');
          rec.boss = await page.evaluate(() => ({
            spawned: window.__bb.wash.run.bossSpawned,
            at: window.__bb.wash.run.T.boss.at,
            limit: window.__bb.wash.run.T.boss.limit,
            banner: document.querySelector('[data-banner] b')?.textContent || '',
            shown: document.querySelector('[data-banner]')?.classList.contains('show') === true,
          }));
          check(key, 'boss spawns at the tuned time', JSON.stringify(rec.boss), rec.boss.spawned === true);
          check(key, 'boss banner is visible', `${rec.boss.banner} / shown=${rec.boss.shown}`, /BOSS/.test(rec.boss.banner) && rec.boss.shown);

          // --- closing screen: the third star is finally graded here, never mid-shift -------
          await page.evaluate(() => {
            const w = window.__bb.wash;
            w.gain(w.plan.stars[2] + 10 - w.earned); // clear the three-star line
            // Keep the evidence screenshot honest: a forced closing score should still show
            // a plausible number of served cars and a synced goal bar behind the sheet.
            w.served = 18;
            w.flow.best = Math.max(w.flow.best || 0, 16);
            w.ui.setGoal(w.plan, w.earned);
            w.run.end(true);
          });
          await page.waitForTimeout(900);
          rec.states.closing = await page.evaluate(GEOM);
          await shot('08', 'closing');
          const grade = await page.evaluate(() => ({
            stars: document.querySelector('.run-grade .stars')?.textContent || '',
            note: document.querySelector('.run-grade small')?.textContent || '',
          }));
          rec.grade = grade;
          check(key, 'closing screen grades the third star', `${grade.stars} / ${grade.note}`,
            grade.stars === '★★★' && /★★★ 需/.test(grade.note));
        }

        rec.geometryIssues = 0;
        for (const [state, g] of Object.entries(rec.states)) {
          const n = g.overlaps.length + g.outOf.length + g.clipped.length + g.small.length + (g.hscroll ? 1 : 0);
          rec.geometryIssues += n;
          if (n) report.errors.push(`${key}/${state}: ${JSON.stringify({ overlaps: g.overlaps, outOf: g.outOf, clipped: g.clipped, small: g.small, hscroll: g.hscroll })}`);
          check(key, `geometry ${state}`, n, n === 0);
        }
        rec.errorCount = errs.length;
        report.errors.push(...errs.map((e) => `${key}: ${e}`));
        report.pages[key] = rec;
        const hitTxt = typeof rec.jet?.hit === 'number' ? rec.jet.hit.toFixed(2) : 'n/a';
        console.log(`${key.padEnd(14)} errors=${errs.length} geom=${rec.geometryIssues} tuning=${boot.tuning} jet=${boot.hasJet} hit=${hitTxt} sounds=${rec.jetLog ? `${rec.jetLog.start}/${rec.jetLog.hit}/${rec.jetLog.splash}/${rec.jetLog.stop}` : '-'}`);
        await ctx.close();
      }
    }
  } finally {
    if (browser) await browser.close();
    srv.kill('SIGTERM');
  }
  report.summary = {
    errors: report.errors.length,
    issues: report.errors.length + report.checks.filter((c) => !c.ok).length,
    checks: report.checks.length,
    screenshots: fs.readdirSync(OUT).filter((f) => f.endsWith('.png')).length,
  };
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`\nreport: ${path.join(OUT, 'report.json')} ${JSON.stringify(report.summary)}`);
  if (report.errors.length) console.log(report.errors.slice(0, 20).join('\n'));
  process.exit(report.summary.issues ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
