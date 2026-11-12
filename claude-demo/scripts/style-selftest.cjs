// End-to-end playability checks for the four standalone style prototypes.
// Uses the same engines the player uses: real DOM clicks for S1, pure-rule beam search for S3,
// a deterministic turn-by-turn bot for S2, and an autoplay hit loop for S4.
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('/Volumes/1T/01-projects/car-washing-game/node_modules/playwright-core');

const EXE = path.join(process.env.HOME,
  'Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell');
const DIR = path.resolve(__dirname, '../styles');
const url = (f) => pathToFileURL(path.join(DIR, f)).href;

const TACTICS_BOT = (lvIdx) => {
  const A = window.__styleTactics, S = A.state;
  A.loadLevelRaw(lvIdx);
  let guard = 0;
  const dirty = ['dry', 'bird', 'mark', 'mud', 'dust'];
  while (S.phase === 'play' && guard++ < 240) {
    if (S.ap <= 0) { A.applyTurnNow(); continue; }
    const g = S.grid;
    const ring = g.findIndex((c) => c.type === 'ring');
    if (ring >= 0) { A.playRaw('sponge', ring); A.checkEnd(false); continue; }
    // 先冲已经挂上泡沫的油，避免泡沫过期变成水渍
    let oil = g.findIndex((c) => c.type === 'oil' && (c.foamedForJet || c.foam > 0));
    if (oil >= 0) {
      const right = (oil % 6) < 5 ? oil + 1 : -1;
      if (right >= 0 && g[right].type === 'ring') A.playRaw('sponge', oil);
      else A.playRaw('jet', oil);
      A.checkEnd(false); continue;
    }
    // 水渍标记要整行刮掉
    const markedRow = g.findIndex((c) => c.markFlag);
    if (markedRow >= 0 && S.ap >= 2) {
      A.playRaw('blade', Math.floor(markedRow / 6) * 6); A.checkEnd(false); continue;
    }
    // 每回合最多新铺两片泡沫，铺完立刻在下一轮冲掉
    const foamed = g.filter((c) => c.type === 'oil' && c.foam > 0).length;
    if (foamed < 2) {
      const bare = g.findIndex((c) => c.type === 'oil' && !c.foamedForJet && c.foam === 0);
      if (bare >= 0) { A.playRaw('foam', bare); A.checkEnd(false); continue; }
    }
    let bestRow = -1, bestN = 0;
    for (let r = 0; r < 5; r++) {
      let n = 0;
      for (let c = 0; c < 6; c++) { const t = g[r * 6 + c].type; if (t === 'dust' || t === 'mark' || t === 'bird') n++; }
      if (n > bestN) { bestN = n; bestRow = r; }
    }
    if (bestN >= 3 && S.ap >= 2) { A.playRaw('blade', bestRow * 6); A.checkEnd(false); continue; }
    let target = -1;
    for (const t of dirty) { const i = g.findIndex((c) => c.type === t); if (i >= 0) { target = i; break; } }
    if (target >= 0) {
      const right = (target % 6) < 5 ? target + 1 : -1;
      if (right >= 0 && g[right].type === 'ring') {
        if (g[target].foam > 0) { A.playRaw('sponge', target); A.checkEnd(false); continue; }
        const alt = g.findIndex((c, i) => dirty.indexOf(c.type) >= 0 && ((i % 6) < 5 ? i + 1 : -1) !== ring);
        if (alt >= 0) { A.playRaw('jet', alt); A.checkEnd(false); continue; }
      } else { A.playRaw('jet', target); A.checkEnd(false); continue; }
    }
    A.applyTurnNow();
  }
  return { level: lvIdx + 1, phase: S.phase, turn: S.turn, clean: A.cleanRate(S),
           defects: A.defectCount(S), ringLost: S.ringLost,
           sheet: (document.querySelector('#sheet') || {}).textContent?.slice(0, 60) || '' };
};

(async () => {
  const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--no-sandbox', '--no-proxy-server'] });
  const results = {};
  let failed = 0;

  // ---- S1 洗车隧道：真实点击编排 + 开线 + 结算 ---------------------------------
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(url('tunnel.html'), { waitUntil: 'load' });
    results.tunnel = [];
    for (let i = 0; i < 4; i++) {
      const sol = await page.evaluate((n) => window.__styleTunnel.solve(n), i);
      if (!sol.best) { results.tunnel.push({ level: i + 1, ok: false, why: 'no solution' }); failed++; continue; }
      await page.evaluate((n) => window.__styleTunnel.state.lv = n, i);
      await page.evaluate((line) => window.__styleTunnel.setLine(line), sol.best.line);
      await page.click('#run');
      await page.click('#reset'); // 加速演出
      await page.waitForSelector('#overlay:not(.hidden)', { timeout: 20000 });
      const title = (await page.locator('#sheet h2').textContent()).trim();
      const ok = title.indexOf('开线成功') >= 0;
      results.tunnel.push({ level: i + 1, ok, title, min: sol.best.ev.min, line: sol.best.line });
      if (!ok) failed++;
      await page.click('[data-act="back"]');
    }
    results.tunnelErrors = errs;
    if (errs.length) failed++;
    await page.close();
  }

  // ---- S3 工序格：同一套纯规则的 beam 搜索证明每关可解 --------------------------
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(url('craft.html'), { waitUntil: 'load' });
    results.craft = await page.evaluate(() => [0, 1, 2, 3].map((i) => {
      const r = window.__styleCraft.solve(i, 140);
      return { level: i + 1, solved: r.solved, depth: r.depth || 0, stepsLeft: r.stepsLeft || 0 };
    }));
    results.craft.forEach((r) => { if (!r.solved) failed++; });
    await page.close();
  }

  // ---- S2 脏车战棋：确定性回合机器人 ------------------------------------------
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(url('tactics.html'), { waitUntil: 'load' });
    await page.evaluate(() => window.__styleTactics.setFast(true));
    results.tactics = [];
    for (let i = 0; i < 4; i++) {
      const r = await page.evaluate(TACTICS_BOT, i);
      const ok = r.phase === 'result' && r.sheet.indexOf('过关') >= 0;
      results.tactics.push(Object.assign({ ok }, r));
      if (!ok) failed++;
    }
    results.tacticsErrors = errs;
    if (errs.length) failed++;
    await page.close();
  }

  // ---- S4 洗车节拍：加速自动演奏，检查结算评级 ---------------------------------
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(url('rhythm.html'), { waitUntil: 'load' });
    results.rhythm = [];
    for (let i = 0; i < 4; i++) {
      await page.evaluate((n) => {
        const A = window.__styleRhythm;
        A.setSpeed(6); A.autoplay(true); A.loadLevel(n); A.start();
      }, i);
      await page.waitForFunction(() => window.__styleRhythm.snapshot().phase === 'result', { timeout: 25000 });
      const s = await page.evaluate(() => window.__styleRhythm.snapshot());
      const target = await page.evaluate((n) => window.__styleRhythm.levels[n].target, i);
      const ok = s.pct >= target;
      results.rhythm.push({ level: i + 1, ok, pct: s.pct, perfect: s.perfect, good: s.good, miss: s.miss, maxCombo: s.maxCombo, target });
      if (!ok) failed++;
    }
    results.rhythmErrors = errs;
    if (errs.length) failed++;
    await page.close();
  }

  await browser.close();
  console.log(JSON.stringify(results, null, 2));
  console.log('\nFAILED:', failed);
  if (failed) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
