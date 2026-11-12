// Visual verification for the four standalone style prototypes + comparison hub.
// Real Chromium, three viewports, two states per page, geometry assertions, screenshots.
// Usage: node scripts/visual-verify.cjs   (from claude-demo/)
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { chromium } = require('/Volumes/1T/01-projects/car-washing-game/node_modules/playwright-core');

const EXE = path.join(process.env.HOME,
  'Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell');
const DIR = path.resolve(__dirname, '../styles');
const OUT = path.resolve(__dirname, '../visual-check');

const PAGES = [
  { id: 'hub',     file: 'index.html',   actions: null },
  { id: 'tunnel',  file: 'tunnel.html',  actions: 'tunnel' },
  { id: 'tactics', file: 'tactics.html', actions: 'tactics' },
  { id: 'craft',   file: 'craft.html',   actions: 'craft' },
  { id: 'rhythm',  file: 'rhythm.html',  actions: 'rhythm' }
];
const VIEWPORTS = [
  { name: 'mobile', w: 390, h: 844, dpr: 2 },
  { name: 'narrow', w: 360, h: 780, dpr: 2 },
  { name: 'desktop', w: 1280, h: 900, dpr: 1 }
];

const GEOMETRY = () => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
  };
  const els = Array.from(document.querySelectorAll('[data-check]')).filter(visible);
  const boxes = els.map((el) => {
    const r = el.getBoundingClientRect();
    return { name: el.getAttribute('data-check'), el,
             x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
             right: Math.round(r.right), bottom: Math.round(r.bottom),
             overflowX: el.scrollWidth - el.clientWidth, overflowY: el.scrollHeight - el.clientHeight };
  });
  const overlaps = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
    const iw = Math.min(a.right, b.right) - Math.max(a.x, b.x);
    const ih = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
    if (iw > 6 && ih > 6) overlaps.push({ a: a.name, b: b.name, w: iw, h: ih });
  }
  const outOfViewport = boxes.filter((b) => b.x < -1 || b.right > vw + 1).map((b) => ({ name: b.name, x: b.x, right: b.right, vw }));
  const innerOverflow = boxes.filter((b) => b.overflowX > 3 && b.el.getAttribute('data-allow-scroll') !== 'x')
    .map((b) => ({ name: b.name, px: b.overflowX }));
  const smallTargets = [];
  Array.from(document.querySelectorAll('button, a')).filter(visible).forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.height < 40 || r.width < 40) smallTargets.push({ label: (el.textContent || '').trim().slice(0, 16), w: Math.round(r.width), h: Math.round(r.height) });
  });
  const clipped = [];
  Array.from(document.querySelectorAll('.dev .dname,.slot .nm,.chip b,.tool b,.face b,.card b,.pad,.lamp,.title b,.title small,.step'))
    .filter(visible).forEach((el) => {
      if (el.scrollWidth > el.clientWidth + 2) clipped.push({ text: (el.textContent || '').trim().slice(0, 22), by: el.scrollWidth - el.clientWidth });
    });
  return {
    vw, vh,
    bodyScrollWidth: document.body.scrollWidth,
    docScrollWidth: document.documentElement.scrollWidth,
    horizontalScroll: document.documentElement.scrollWidth > vw + 1,
    boxes, overlaps, outOfViewport, innerOverflow, smallTargets, clipped,
    overlayVisible: Array.from(document.querySelectorAll('.overlay')).some(visible)
  };
};

async function runActions(page, kind) {
  if (kind === 'tunnel') {
    await page.click('[data-dev="pre"]');
    await page.click('[data-slot="0"]');
    await page.click('[data-dev="brush"]');
    await page.click('[data-slot="1"]');
  } else if (kind === 'tactics') {
    await page.click('[data-tool="jet"]');
    await page.click('[data-i="8"]');
    await page.click('#hinter');
  } else if (kind === 'craft') {
    await page.click('[data-card="pre"]');
    await page.click('[data-face="0"]');
    await page.click('#play');
  } else if (kind === 'rhythm') {
    await page.click('#startBtn');
    await page.waitForTimeout(900);
  }
  await page.waitForTimeout(180);
}

(async () => {
  if (!fs.existsSync(EXE)) throw new Error('Chromium not found: ' + EXE);
  fs.mkdirSync(OUT, { recursive: true });
  const report = { generatedAt: new Date().toISOString(), pages: {}, summary: { errors: 0, issues: 0 } };
  const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--no-sandbox', '--no-proxy-server'] });

  for (const spec of PAGES) {
    const url = pathToFileURL(path.join(DIR, spec.file)).href;
    report.pages[spec.id] = { file: spec.file, viewports: {} };
    for (const vp of VIEWPORTS) {
      const page = await browser.newPage({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr,
                                           hasTouch: vp.name !== 'desktop', isMobile: vp.name !== 'desktop' });
      const errs = [];
      page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
      await page.goto(url, { waitUntil: 'load' });
      await page.waitForTimeout(320);
      const initial = await page.evaluate(GEOMETRY);
      const shot0 = path.join(OUT, `${spec.id}-${vp.name}-initial.png`);
      await page.screenshot({ path: shot0, fullPage: false });

      let interacted = null, shot1 = null;
      if (spec.actions && vp.name === 'mobile') {
        await runActions(page, spec.actions);
        interacted = await page.evaluate(GEOMETRY);
        shot1 = path.join(OUT, `${spec.id}-${vp.name}-interacted.png`);
        await page.screenshot({ path: shot1, fullPage: false });
      }
      let overlayShot = null;
      if (vp.name === 'mobile' && spec.id !== 'hub') {
        await page.click('#helpBtn');
        await page.waitForTimeout(120);
        overlayShot = path.join(OUT, `${spec.id}-${vp.name}-overlay.png`);
        await page.screenshot({ path: overlayShot, fullPage: false });
      }
      const entry = { geometry: initial, interacted, errors: errs,
                       screenshots: [shot0, shot1, overlayShot].filter(Boolean).map((p) => path.relative(path.resolve(__dirname, '..'), p)) };
      report.pages[spec.id].viewports[vp.name] = entry;
      const count = errs.length + initial.overlaps.length + initial.outOfViewport.length +
                    (initial.horizontalScroll ? 1 : 0) + (interacted ? interacted.overlaps.length + interacted.outOfViewport.length : 0);
      report.summary.errors += errs.length;
      report.summary.issues += count;
      console.log(`${spec.id.padEnd(8)} ${vp.name.padEnd(8)} errors=${errs.length} overlaps=${initial.overlaps.length} out=${initial.outOfViewport.length} hscroll=${initial.horizontalScroll} smallTargets=${initial.smallTargets.length} clipped=${initial.clipped.length}`);
      if (errs.length) console.log('   ', errs.slice(0, 4).join(' | '));
      if (initial.overlaps.length) console.log('    overlaps:', JSON.stringify(initial.overlaps.slice(0, 4)));
      await page.close();
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log('\nreport:', path.join(OUT, 'report.json'), 'issues:', report.summary.issues);
})().catch((e) => { console.error(e); process.exit(1); });
