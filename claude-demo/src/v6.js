// v6 "water routing" playable scene. Standalone: it owns its own canvas render, pointer input
// and DOM HUD, and deliberately does NOT touch WashScene / dirt.js / the business-day loop.
// That keeps v1-v5 and the Node parity tests completely untouched.
//
// The preview on screen, the release animation and scripts/v6-check.mjs all call the SAME
// deterministic solver (v6-flow.js:simulate). Nothing is faked for the animation.
import { LEVELS, levelById, COLS, ROWS, DIR_LIST, DIR_NAME } from './v6-levels.js';
import { board, preview, grade, idx, xy, sourceIndex, height, CELL_COUNT } from './v6-flow.js';
import { ART, drawBackdrop, drawCar, drawPanel, drawTrunk, drawSplash, drawFocus } from './v6-art.js';
import { Tutorial, hasTutorial, TUTORIAL_STORAGE_KEY } from './v6-tutorial.js';

const CELL = 44, GAP = 4, STEP = CELL + GAP;
const GX = 29, GY = 258;
const FRAME = 0.026; // seconds per cell during the flush animation
const PROGRESS_KEY = 'bubblebay.v6.progress';
const GEOM = { GX, GY, CELL, STEP, COLS, ROWS };

export class V6Scene {
  constructor(game, stage) {
    this.game = game;
    this.root = document.createElement('div');
    this.root.className = 'layer v6-ui hidden';
    this.root.innerHTML = `
      <header class="v6-top">
        <button class="v6-mini" data-v6="exit">←</button>
        <div class="v6-title"><b data-v6-title>第 1 关</b><span data-v6-sub>车顶分水岭</span></div>
        <button class="v6-mini v6-mini-help" data-v6="help">? 玩法</button>
        <button class="v6-mini" data-v6="reset">↺</button>
      </header>
      <div class="v6-stats">
        <div><span>水量</span><b data-v6-water>36</b></div>
        <div><span>剩余道具</span><b data-v6-budget>3</b></div>
        <div><span>预计洗净</span><b data-v6-rate>0%</b></div>
        <div><span>过关线</span><b data-v6-pass>70%</b></div>
      </div>
      <p class="v6-tip" data-v6-tip></p>
      <div class="v6-legend">
        <span><i class="lg-water"></i>水流会经过</span>
        <span><i class="lg-wash"></i>会被洗净</span>
        <span><i class="lg-bad"></i>会出事</span>
      </div>
      <div class="v6-tools" data-v6-tools>
        <button data-v6="tool" data-arg="guide" class="on">导流槽 <small>聚成一股</small></button>
        <button data-v6="tool" data-arg="foam">泡沫 <small>软化油膜</small></button>
        <button data-v6="tool" data-arg="erase">擦除 <small>退还道具</small></button>
      </div>
      <div class="v6-actions">
        <p data-v6-hint>点格子放导流槽；再点一下换方向。蓝色是放水后会走的路 —— 先看清楚再放水。</p>
        <button class="v6-flush" data-v6="flush">放 水</button>
      </div>

      <div class="v6-coach hidden" data-v6-coach>
        <div class="coach-top">
          <span data-v6-coach-step>引导 1 / 4</span>
          <div class="coach-btns">
            <button data-v6="tutorial-skip">跳过</button>
            <button class="coach-ack hidden" data-v6="tutorial-ack">知道了 →</button>
          </div>
        </div>
        <b data-v6-coach-title></b>
        <p data-v6-coach-body></p>
        <p class="coach-note hidden" data-v6-coach-note></p>
      </div>

      <div class="v6-help hidden" data-v6-help>
        <div class="help-card">
          <h2>怎么玩 · 水路设计</h2>
          <ol>
            <li><b>水从车顶喷头流出</b>，只会往低处走，散开的路洗不到车尾。</li>
            <li><b>点格子摆导流槽</b>，把散水收成一条深蓝主干；再点同一格换箭头方向。紫色油膜要先铺泡沫。</li>
            <li><b>放水前看预览</b>：绿点＝会被洗净，红点＝会出事（抹开油、冲走戒指、水进禁水区）。</li>
            <li><b>按「放 水」</b>，一次冲完整台车。洗净率过线才通关，用片越少星越多。</li>
          </ol>
          <div class="help-legend">
            <span><i class="sw sw-mud"></i>泥</span><span><i class="sw sw-dam"></i>干泥块（坝）</span>
            <span><i class="sw sw-oil"></i>油膜</span><span><i class="sw sw-item"></i>失物</span>
            <span><i class="sw sw-zone"></i>禁水区</span>
          </div>
          <div class="help-btns">
            <button data-v6="tutorial-replay">重看本关引导</button>
            <button class="primary" data-v6="help-close">明白了</button>
          </div>
        </div>
      </div>

      <div class="v6-result hidden" data-v6-result>
        <div class="v6-result-card">
          <div class="v6-stars" data-v6-stars>☆☆☆</div>
          <h2 data-v6-rhead>洗完啦</h2>
          <p data-v6-rbody></p>
          <div class="v6-rbtns">
            <button data-v6="replay">再试一次</button>
            <button class="primary" data-v6="next">下一关</button>
          </div>
        </div>
      </div>`;
    stage.appendChild(this.root);
    this.$ = (k) => this.root.querySelector(`[data-v6-${k}]`);
    this.root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-v6]');
      if (!b || b.disabled) return;
      this.act(b.dataset.v6, b.dataset.arg, b);
    });
    this.levelId = 1;
    this.state = 'edit';
    this.hover = -1;
    this.animK = 0;
    this.animT = 0;
    this.clock = 0;
    this.placements = {};
    this.tool = 'guide';
    this.bgCanvas = null;
  }

  show(on) { this.root.classList.toggle('hidden', !on); }

  read(key) {
    try {
      const raw = localStorage.getItem(key);
      const p = raw ? JSON.parse(raw) : null;
      return p && typeof p === 'object' ? p : null;
    } catch { return null; }
  }
  progress() { return this.read(PROGRESS_KEY) || {}; }
  tutorialSeen() {
    const p = this.read(TUTORIAL_STORAGE_KEY);
    return Array.isArray(p?.seen) ? p.seen.filter((n) => Number.isInteger(n)) : [];
  }
  markTutorialSeen() {
    try {
      const seen = this.tutorialSeen();
      if (!seen.includes(this.levelId)) {
        seen.push(this.levelId);
        localStorage.setItem(TUTORIAL_STORAGE_KEY, JSON.stringify({ seen }));
      }
    } catch { /* storage disabled: onboarding is optional */ }
  }
  record(stars) {
    try {
      const p = this.progress();
      p[this.levelId] = Math.max(p[this.levelId] || 0, stars);
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(p));
    } catch { /* storage disabled: progress is optional */ }
  }

  start(id = 1, opts = {}) {
    this.levelId = Math.max(1, Math.min(LEVELS.length, Number(id) || 1));
    this.L = levelById(this.levelId);
    this.initial = board(this.L);
    this.placements = {};
    this.tool = 'guide';
    this.state = 'edit';
    this.hover = -1;
    this.animK = 0;
    this.animT = 0;
    this.result = null;
    this.tutorial = new Tutorial(this.levelId, { seen: opts.tutorial ? [] : this.tutorialSeen() });
    this.$('result').classList.add('hidden');
    this.$('help').classList.add('hidden');
    this.$('title').textContent = `第 ${this.levelId} 关`;
    this.$('sub').textContent = this.L.name;
    this.$('water').textContent = this.L.water;
    this.$('pass').textContent = Math.round((this.L.pass ?? 0.65) * 100) + '%';
    this.$('tip').textContent = this.L.tip;
    this.root.querySelector('[data-v6="flush"]').disabled = false;
    this.recompute();
    this.updateCoach();
    this.show(true);
  }

  recompute() {
    this.pred = preview(this.L, this.placements);
    this.g = grade(this.pred, this.L);
    const left = this.L.budget - Object.keys(this.placements).length;
    this.$('budget').textContent = left;
    this.$('rate').textContent = Math.round(this.pred.rate * 100) + '%';
    this.$('rate').style.color = this.g.passed ? ART.washed : ART.danger;
    this.$('hint').textContent = this.tutorial?.active
      ? '跟着黄色引导卡做：它让你点哪，就点哪。每一步都会让右上角的数字变一下。'
      : left > 0
        ? '点格子放导流槽；再点一下换方向。蓝色是放水后会走的路 —— 先看清楚再放水。'
        : `道具用完了。预览里 ${Math.round(this.pred.rate * 100)}% 会洗净，满意就放水。`;
    this.root.querySelectorAll('[data-v6="tool"]').forEach((b) => b.classList.toggle('on', b.dataset.arg === this.tool));
    this.$('result').classList.add('hidden');
    // A "get the rate above 85%" step advances on the REAL preview, not on a button.
    if (this.tutorial?.active) {
      const r = this.tutorial.handle({ type: 'preview', rate: this.pred.rate });
      if (r.matched) this.onTutorialAdvance(r);
    }
  }

  onTutorialAdvance(r) {
    if (r.after) this.$('coach-note').textContent = r.after;
    if (this.tutorial.finished) this.markTutorialSeen();
    this.updateCoach();
  }

  updateCoach() {
    const t = this.tutorial;
    const card = this.$('coach');
    card.classList.toggle('hidden', !t?.active);
    this.root.classList.toggle('coaching', Boolean(t?.active));
    this.root.querySelectorAll('.v6-mini, .v6-tools button, .v6-flush').forEach((b) => b.classList.remove('focused'));
    if (!t?.active) return;
    const s = t.current;
    if (!s) return;
    const [n, total] = t.progress;
    this.$('coach-step').textContent = `引导 ${n} / ${total}`;
    this.$('coach-title').textContent = s.title;
    this.$('coach-body').textContent = s.body;
    const note = this.$('coach-note');
    note.classList.toggle('hidden', !t.feedback);
    this.$('coach').querySelector('[data-v6="tutorial-ack"]').classList.toggle('hidden', s.expect.type !== 'ack');
    if (s.focus?.type === 'button') {
      const sel = s.focus.name === 'flush' ? '[data-v6="flush"]' : `[data-v6="tool"][data-arg="${s.focus.name.split('-')[1]}"]`;
      this.root.querySelector(sel)?.classList.add('focused');
    }
    if (s.focus?.type === 'source' || s.focus?.type === 'cell') {
      // Canvas highlight is drawn in render(); nothing to do in the DOM here.
    }
  }

  act(name, arg) {
    if (name === 'tool') {
      this.tool = arg;
      if (this.tutorial?.active) {
        const r = this.tutorial.handle({ type: 'tool', tool: arg });
        if (r.matched) this.onTutorialAdvance(r);
      }
      this.recompute();
      this.updateCoach();
      return;
    }
    if (name === 'tutorial-ack') {
      const r = this.tutorial.handle({ type: 'ack' });
      if (r.matched) this.onTutorialAdvance(r);
      return;
    }
    if (name === 'tutorial-skip') { this.tutorial.skip(); this.markTutorialSeen(); this.updateCoach(); this.recompute(); return; }
    if (name === 'tutorial-replay') {
      this.$('help').classList.add('hidden');
      if (hasTutorial(this.levelId)) this.start(this.levelId, { tutorial: true });
      return;
    }
    if (name === 'help') { this.$('help').classList.remove('hidden'); return; }
    if (name === 'help-close') { this.$('help').classList.add('hidden'); return; }
    if (name === 'reset' || name === 'replay') { this.start(this.levelId); return; }
    if (name === 'next') { this.start(this.levelId >= LEVELS.length ? 1 : this.levelId + 1); return; }
    if (name === 'exit') { this.show(false); this.game.onV6Exit?.(); return; }
    if (name === 'flush') {
      if (this.tutorial?.active) {
        const r = this.tutorial.handle({ type: 'flush' });
        if (r.matched) this.onTutorialAdvance(r);
      }
      this.flush();
      return;
    }
  }

  cellAt(x, y) {
    const c = Math.floor((x - GX) / STEP), r = Math.floor((y - GY) / STEP);
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return -1;
    if (x - (GX + c * STEP) > CELL || y - (GY + r * STEP) > CELL) return -1;
    return idx(c, r);
  }

  tutorialEvent(ev) {
    if (!this.tutorial?.active) return;
    const r = this.tutorial.handle(ev);
    if (r.matched) this.onTutorialAdvance(r);
  }

  pointerDown(x, y) {
    if (this.state !== 'edit' || !this.L) return;
    const i = this.cellAt(x, y);
    if (i < 0 || i === sourceIndex()) return;
    const cur = this.placements[i];
    const free = this.L.budget - Object.keys(this.placements).length;

    if (this.tool === 'erase') {
      if (cur) { delete this.placements[i]; this.recompute(); }
      return;
    }
    if (this.tool === 'foam') {
      if (this.initial[i] !== 'o') return;
      if (cur?.type === 'foam') return;
      if (!cur && free <= 0) return;
      this.placements[i] = { type: 'foam' };
      this.tutorialEvent({ type: 'place', cell: i, tool: 'foam' });
      this.recompute();
      return;
    }
    // guide: place pointing down, or rotate an existing guide
    if (cur?.type === 'guide') {
      cur.dir = DIR_LIST[(DIR_LIST.indexOf(cur.dir) + 1) % DIR_LIST.length];
      this.tutorialEvent({ type: 'rotate', cell: i, dir: cur.dir });
    } else if (cur?.type === 'foam') {
      this.placements[i] = { type: 'guide', dir: 'D' };
      this.tutorialEvent({ type: 'place', cell: i, tool: 'guide' });
    } else {
      if (free <= 0 || this.initial[i] === 'c') return;
      this.placements[i] = { type: 'guide', dir: 'D' };
      this.tutorialEvent({ type: 'place', cell: i, tool: 'guide' });
    }
    this.recompute();
  }

  pointerMove(x, y) {
    this.hover = this.state === 'edit' ? this.cellAt(x, y) : -1;
  }
  pointerUp() { /* discrete taps only: no drag state to commit */ }
  pointerCancel() { this.hover = -1; }

  flush() {
    if (this.state !== 'edit') return;
    // Same solver result as the preview. The animation merely reveals it cell by cell.
    this.result = this.pred;
    this.state = 'flowing';
    this.animT = 0;
    this.animK = 0;
    this.hover = -1;
    this.$('hint').textContent = '水正在沿你设计的水路流……';
    this.root.querySelector('[data-v6="flush"]').disabled = true;
    this.updateCoach();
  }

  finish() {
    this.state = 'done';
    const g = this.g;
    this.record(g.stars);
    const r = this.result;
    this.$('stars').textContent = '★'.repeat(g.stars) + '☆'.repeat(3 - g.stars);
    this.$('stars').style.color = g.stars >= 2 ? ART.washed : ART.warn;
    this.$('rhead').textContent = g.passed ? (g.stars === 3 ? '漂亮，全洗到了' : '过关') : '没洗干净';
    const notes = [];
    if (r.lost) notes.push(`冲走失物 ${r.lost}`);
    if (r.tainted) notes.push(`油膜被抹开 ${r.tainted}`);
    if (r.glassHit) notes.push(`水进了禁水区 ${r.glassHit}`);
    let body = `洗净 ${Math.round(r.rate * 100)}%（过关线 ${Math.round((this.L.pass ?? 0.65) * 100)}%）· 用了 ${r.used} 片道具` +
      (notes.length ? ` · ${notes.join(' · ')}` : ' · 没有失误');
    if (this.tutorial?.step >= this.tutorial?.steps?.length && this.tutorial.steps.length && this.levelId === 1) {
      body += '　｜　你已学会：摆片 → 看预览 → 放水';
    }
    this.$('rbody').textContent = body;
    this.root.querySelector('[data-v6="next"]').textContent = this.levelId >= LEVELS.length ? '回到第 1 关' : '下一关';
    this.$('hint').textContent = '这一局结束了。点「再试一次」换个摆法，或进下一关。';
    this.$('result').classList.remove('hidden');
    this.root.querySelector('[data-v6="flush"]').disabled = false;
  }

  update(dt) {
    this.clock += dt;
    if (this.state !== 'flowing') return;
    this.animT += dt;
    const k = Math.min(this.result.visited.length, Math.floor(this.animT / FRAME));
    this.animK = k;
    if (k >= this.result.visited.length) this.finish();
  }

  ensureBackdrop() {
    if (this.bgCanvas) return;
    // Static art is rasterised once at 2x; only the 42 panels and the water move each frame.
    const c = document.createElement('canvas');
    c.width = 780; c.height = 1688;
    const b = c.getContext('2d');
    b.scale(2, 2);
    drawBackdrop(b, GEOM, 0);
    drawCar(b, GEOM, 0);
    this.bgCanvas = c;
  }

  render(ctx) {
    // resize() sets game.W/H to the stage's real CSS size (e.g. 398x916), not the 390x844
    // design grid. Draw in a fixed virtual 390x844 space and scale once, so pointer math,
    // cell layout and the offline solver all share the SAME coordinate system.
    ctx.save();
    ctx.scale(this.game.W / 390, this.game.H / 844);
    this.ensureBackdrop();
    ctx.clearRect(0, 0, 390, 844);
    ctx.drawImage(this.bgCanvas, 0, 0, 780, 1688, 0, 0, 390, 844);

    let visitedSet = new Set(), oilSet = new Set(), doneSet = new Set(),
        slotSet = new Set(), washedSet = new Set(), justClean = new Set(), showPred = false;
    if (this.state === 'edit' && this.pred) {
      visitedSet = new Set(this.pred.visited);
      oilSet = new Set(this.pred.oilSpread);
      slotSet = new Set(this.pred.slotPath);
      for (const i of visitedSet) {
        if (this.initial[i] === 'm' || (this.initial[i] === 'o' && this.placements[i]?.type === 'foam')) washedSet.add(i);
      }
      showPred = true;
    } else if (this.result) {
      doneSet = new Set(this.result.visited.slice(0, this.animK));
      for (const i of doneSet) {
        if (this.initial[i] === 'm' || this.initial[i] === 'o') justClean.add(i);
      }
    }

    if (showPred && this.pred.slotPath.length > 1) drawTrunk(ctx, GEOM, this.pred.slotPath, this.clock);

    const src = sourceIndex();
    for (let i = 0; i < CELL_COUNT; i++) {
      const ch = doneSet.has(i) ? this.result.final[i] : this.initial[i];
      const [c, r] = xy(i);
      this.drawPanelAt(ctx, i, c, r, ch, {
        visitedSet, washedSet, oilSet, slotSet, doneSet, justClean, showPred, src,
      });
    }

    if (this.state === 'flowing' && this.animK > 0) {
      const i = this.result.visited[this.animK - 1];
      const [c, r] = xy(i);
      drawSplash(ctx, GX + c * STEP + CELL / 2, GY + r * STEP + CELL / 2, this.animT);
    }

    const focus = this.tutorial?.active ? this.tutorial.focus : null;
    if (focus && this.state === 'edit') {
      let fi = -1;
      if (focus.type === 'cell') fi = focus.index;
      else if (focus.type === 'source') fi = src;
      if (fi >= 0) {
        const [c, r] = xy(fi);
        drawFocus(ctx, GX + c * STEP, GY + r * STEP, CELL, this.clock);
      }
    }

    // Height hint sits at the right edge: the DOM legend occupies the centre-top strip,
    // so drawing these labels in the middle used to overlap "会出事顶·高".
    ctx.fillStyle = ART.inkSoft; ctx.font = '600 10px ui-rounded, system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('车顶 高', 374, 196);
    ctx.fillText('车底 低', 374, 574);
    ctx.restore();
  }

  drawPanelAt(ctx, i, c, r, ch, st) {
    const x = GX + c * STEP, y = GY + r * STEP;
    const bad = st.showPred && (st.oilSet.has(i) ||
      ((this.initial[i] === 'i' || this.initial[i] === 'g') && st.visitedSet.has(i)));
    drawPanel(ctx, GEOM, i, ch, {
      x, y, s: CELL, h: height(c, r), t: this.clock, sourceIndex: st.src,
      justClean: st.justClean.has(i),
      inWater: st.showPred && st.visitedSet.has(i),
      inSlot: st.showPred && st.slotSet.has(i),
      washedMark: st.showPred && st.washedSet.has(i),
      badMark: bad,
      placement: this.state === 'edit' ? this.placements[i] : null,
      hover: i === this.hover && this.state === 'edit',
    });
  }
}

export const v6LevelCount = LEVELS.length;
