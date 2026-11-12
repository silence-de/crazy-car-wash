// Real-Chromium smoke playtest for v6, using REAL pointer clicks (not direct scene calls).
// The bot reads the offline solver's best layout, then clicks those cells on the canvas and
// checks that the on-screen preview and the flush result agree with the solver. That is the
// end-to-end proof that "what you see before releasing the water is what happens".
// It also walks the level-1 onboarding once, step by step, to prove the tutorial actually
// advances on real player actions rather than on a "next" button.
//
//   python3 -m http.server 8788 --bind 127.0.0.1   (from dist-pages/, after build:pages)
//   node scripts/playtest-v6.cjs
const path = require('path');
const fs = require('fs');
const { chromium } = require('/Volumes/1T/01-projects/car-washing-game/node_modules/playwright-core');

const EXE = path.join(process.env.HOME, 'Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell');
const URL = 'http://127.0.0.1:8788/play.html?v=6';
const GX = 29, GY = 258, CELL = 44, STEP = 48;
const DIR_LIST = ['D', 'L', 'R', 'U'];

(async () => {
  if (!fs.existsSync(EXE)) throw new Error('Chromium not found: ' + EXE);
  const { LEVELS } = await import('../src/v6-levels.js');
  const { searchBest, grade, xy } = await import('../src/v6-flow.js');

  const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--no-sandbox', '--no-proxy-server'] });
  const page = await browser.newPage({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });

  await page.goto(URL, { waitUntil: 'networkidle' });
  // A fresh save auto-enters the first level; an existing save shows the home sheet first.
  if (await page.locator('.home-ui').isVisible()) await page.locator('[data-act="start"]').dispatchEvent('click');
  await page.waitForSelector('.v6-ui:not(.hidden)', { timeout: 5000 });
  const title = (await page.locator('[data-v6-title]').textContent() || '').trim();
  if (title !== '第 1 关') throw new Error('v6 level did not boot: ' + title);
  const rect = await page.locator('canvas#game').boundingBox();

  const toPage = (lx, ly) => [rect.x + (lx / 390) * rect.width, rect.y + (ly / 844) * rect.height];
  const clickCell = async (i) => {
    const [c, r] = xy(i);
    const [x, y] = toPage(GX + c * STEP + CELL / 2, GY + r * STEP + CELL / 2);
    await page.mouse.click(x, y);
  };
  const rate = async () => (await page.locator('[data-v6-rate]').textContent() || '').trim();
  const budget = async () => (await page.locator('[data-v6-budget]').textContent() || '').trim();
  const stepText = async () => (await page.locator('[data-v6-coach-step]').textContent() || '').trim();
  const coach = page.locator('.v6-coach');

  // --- onboarding: every step must advance on a REAL action -------------------------------
  let tutorialOK = false;
  if (await coach.isVisible()) {
    if (!(await stepText()).includes('1 / 4')) throw new Error('tutorial did not start at step 1');
    await page.click('[data-v6="tutorial-ack"]');
    if (!(await stepText()).includes('2 / 4')) throw new Error('ack step did not advance');
    const before = await rate();
    await clickCell(0);
    if (!(await stepText()).includes('3 / 4')) throw new Error('placement step did not advance');
    const after = await rate();
    if (before === after) throw new Error('tutorial placement had no visible payoff on the HUD');
    const note = (await page.locator('[data-v6-coach-note]').textContent() || '').trim();
    if (!note.includes('预计洗净')) throw new Error('tutorial feedback missing: ' + note);
    await clickCell(6);
    if (!(await stepText()).includes('4 / 4')) throw new Error('second placement step did not advance');
    await page.click('[data-v6="flush"]');
    await page.waitForSelector('.v6-result:not(.hidden)', { timeout: 10000 });
    if (await coach.isVisible()) throw new Error('tutorial card did not close after flush');
    tutorialOK = true;
    await page.click('[data-v6="replay"]');
    await page.waitForTimeout(80);
  }

  // --- rules sheet ---------------------------------------------------------------------
  await page.click('[data-v6="help"]');
  await page.waitForSelector('.v6-help:not(.hidden)', { timeout: 3000 });
  if (!(await page.locator('.help-card').textContent()).includes('水从车顶喷头流出')) {
    throw new Error('rules sheet content missing');
  }
  await page.click('[data-v6="help-close"]');

  const report = [];
  for (const L of LEVELS) {
    // Tutorials on levels 2/3 are skipped so the bot can drive the solver's exact layout.
    if (await coach.isVisible()) await page.click('[data-v6="tutorial-skip"]');
    const blind = await rate();
    const best = searchBest(L);
    const expected = grade(best.result, L);

    for (const [key, p] of Object.entries(best.placements)) {
      const i = Number(key);
      await page.click(`[data-v6="tool"][data-arg="${p.type === 'foam' ? 'foam' : 'guide'}"]`);
      await clickCell(i);
      if (p.type === 'guide' && p.dir !== 'D') {
        const turns = DIR_LIST.indexOf(p.dir);
        for (let k = 0; k < turns; k++) await clickCell(i);
      }
    }
    const shown = await rate();
    const wantRate = Math.round(best.result.rate * 100) + '%';
    if (shown !== wantRate) throw new Error(`L${L.id} preview mismatch: HUD ${shown} vs solver ${wantRate}`);
    if (Number(await budget()) !== L.budget - Object.keys(best.placements).length) {
      throw new Error(`L${L.id} budget mismatch`);
    }

    await page.click('[data-v6="flush"]');
    await page.waitForSelector('.v6-result:not(.hidden)', { timeout: 10000 });
    const stars = (await page.locator('[data-v6-stars]').textContent() || '').trim();
    const body = (await page.locator('[data-v6-rbody]').textContent() || '').trim();
    if (stars !== '★'.repeat(expected.stars) + '☆'.repeat(3 - expected.stars)) {
      throw new Error(`L${L.id} star mismatch: UI ${stars} vs solver ${expected.stars} stars`);
    }
    if (!body.includes(`洗净 ${Math.round(best.result.rate * 100)}%`)) {
      throw new Error(`L${L.id} result body mismatch: ${body}`);
    }
    report.push({ id: L.id, name: L.name, blind, preview: shown, tiles: Object.keys(best.placements).length, stars: expected.stars });
    if (L.id < LEVELS.length) {
      await page.click('[data-v6="next"]');
      await page.waitForTimeout(80);
    }
  }

  // --- level 2 / 3 onboarding must also be walkable end-to-end ------------------------
  let laterTutorialOK = false;
  {
    const t = await browser.newPage({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    t.on('pageerror', (e) => errs.push('tutorial pageerror: ' + e.message));
    t.on('console', (m) => { if (m.type() === 'error') errs.push('tutorial console: ' + m.text()); });
    await t.goto(URL, { waitUntil: 'networkidle' });
    if (await t.locator('.home-ui').isVisible()) await t.locator('[data-act="start"]').dispatchEvent('click');
    await t.waitForSelector('.v6-ui:not(.hidden)');
    const r = await t.locator('canvas#game').boundingBox();
    const cc = async (i) => {
      const [c, row] = xy(i);
      const x = r.x + ((GX + c * STEP + CELL / 2) / 390) * r.width;
      const y = r.y + ((GY + row * STEP + CELL / 2) / 844) * r.height;
      await t.mouse.click(x, y);
    };
    const st = async () => (await t.locator('[data-v6-coach-step]').textContent() || '').trim();
    const expectStep = async (n) => {
      const s = await st();
      if (!s.includes(`${n} /`)) throw new Error(`tutorial step expected ${n}, got "${s}"`);
    };
    // Fast-forward level 1, then walk levels 2 and 3 exactly as a new player would.
    if (await t.locator('.v6-coach').isVisible()) await t.click('[data-v6="tutorial-skip"]');
    await t.click('[data-v6="flush"]');
    await t.waitForSelector('.v6-result:not(.hidden)', { timeout: 10000 });
    await t.click('[data-v6="next"]');
    await t.waitForTimeout(100);
    if (!(await t.locator('.v6-coach').isVisible())) throw new Error('L2 tutorial did not start');
    await expectStep(1);
    await t.click('[data-v6="tutorial-ack"]'); await expectStep(2);
    await cc(2); await expectStep(3);
    await cc(2); await cc(2); await expectStep(4);
    await cc(4); await expectStep(5);
    await cc(4); await expectStep(6);
    await t.click('[data-v6="flush"]');
    await t.waitForSelector('.v6-result:not(.hidden)', { timeout: 10000 });
    if (await t.locator('.v6-coach').isVisible()) throw new Error('L2 tutorial did not finish');

    await t.click('[data-v6="next"]');
    await t.waitForTimeout(100);
    if (!(await t.locator('.v6-coach').isVisible())) throw new Error('L3 tutorial did not start');
    await expectStep(1);
    await t.click('[data-v6="tutorial-ack"]'); await expectStep(2);
    await t.click('[data-v6="tool"][data-arg="foam"]'); await expectStep(3);
    await cc(15); await expectStep(4);
    await cc(17); await cc(19); await expectStep(5);
    await t.click('[data-v6="flush"]');
    await t.waitForSelector('.v6-result:not(.hidden)', { timeout: 10000 });
    if (await t.locator('.v6-coach').isVisible()) throw new Error('L3 tutorial did not finish');
    laterTutorialOK = true;
    await t.close();
  }

  // Other versions must still boot with zero errors.
  const other = [];
  for (const v of ['1', '4', '5']) {
    const p2 = await browser.newPage({ viewport: { width: 430, height: 932 } });
    p2.on('pageerror', (e) => errs.push(`v${v} pageerror: ` + e.message));
    p2.on('console', (m) => { if (m.type() === 'error') errs.push(`v${v} console: ` + m.text()); });
    await p2.goto(`http://127.0.0.1:8788/play.html?v=${v}`, { waitUntil: 'networkidle' });
    if (await p2.locator('.home-ui').isVisible()) await p2.locator('[data-act="start"]').dispatchEvent('click');
    await p2.waitForTimeout(500);
    other.push('v' + v);
    await p2.close();
  }

  await browser.close();
  console.log('\nv6 real-Chromium playtest (390x844 logical, real pointer clicks)\n');
  console.log('关  名称          不放片  看预览   片数  星  预览/结算与求解器一致');
  for (const r of report) {
    console.log(`${String(r.id).padEnd(3)} ${r.name.padEnd(12)} ${r.blind.padStart(5)} ${r.preview.padStart(7)}  ${String(r.tiles).padStart(3)}   ${r.stars}★  YES`);
  }
  console.log(`\n${report.length}/${LEVELS.length} 关跑通；引导 L1 ${tutorialOK ? 'PASS' : '未触发'} / L2+L3 ${laterTutorialOK ? 'PASS' : 'FAIL'}；玩法说明 PASS；回归 ${other.join(' / ')} 正常启动；错误 ${errs.length} 条`);
  if (errs.length) { console.log(errs.slice(0, 12).join('\n')); process.exit(1); }
})().catch((e) => { console.error('PLAYTEST_FAIL', e.message); process.exit(1); });
