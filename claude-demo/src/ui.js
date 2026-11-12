// DOM overlay: HUD, toolbar, customer card, queue, toasts, coach marks and modal sheets.
import { CARS, CAR_ORDER, SPECIES, SPECIES_ORDER, TOOLS, UPGRADES, TREASURES, TASK_POOL, PROPS } from './config.js';
import { store, upgradeInfo, xpProgress, ensureDaily, taskState, toolUnlocked, PLAY_VERSIONS, playVersion, versionLink, adsLeft } from './save.js';
import { avatarURL } from './avatar.js';
import { renderThumb } from './carArt.js';
import { fmtMoney, fmtDuration } from './util.js';
import { PAINTS } from './config.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

const I = (body, vb = '0 0 48 48') => `<svg viewBox="${vb}" aria-hidden="true">${body}</svg>`;
const K = 'stroke="#23374D" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"';
export const ICON = {
  coin: I(`<circle cx="24" cy="25" r="18" fill="#C98A0B"/><circle cx="24" cy="23" r="18" fill="#FFC93C" stroke="#B07A06" stroke-width="3"/><text x="24" y="30" text-anchor="middle" font-size="20" font-weight="900" fill="#B07A06" font-family="sans-serif">¥</text>`),
  water: I(`<path d="M6 17h22a5 5 0 0 1 5 5v1a5 5 0 0 1-5 5H20l-3 13h-7l3-13H6z" fill="#67C2EE" ${K}/><rect x="31" y="18" width="9" height="8" rx="2" fill="#DCE3EA" ${K}/><circle cx="44" cy="15" r="2.6" fill="#7DDAF2"/><circle cx="45.5" cy="22" r="2.6" fill="#7DDAF2"/><circle cx="44" cy="29" r="2.6" fill="#7DDAF2"/>`),
  scraper: I(`<path d="M7 9h34l-5 13H12z" fill="#DCE3EA" ${K}/><path d="M10 15h28" stroke="#fff" stroke-width="3" stroke-linecap="round"/><rect x="19" y="22" width="10" height="20" rx="4" fill="#FFD35C" ${K}/>`),
  foam: I(`<rect x="11" y="17" width="18" height="25" rx="5" fill="#F49AC0" ${K}/><rect x="15" y="9" width="10" height="8" rx="2" fill="#DCE3EA" ${K}/><path d="M25 12h7" ${K}/><circle cx="37" cy="12" r="5" fill="#fff" ${K}/><circle cx="41" cy="23" r="4" fill="#fff" ${K}/><circle cx="35" cy="30" r="3" fill="#fff" ${K}/>`),
  polisher: I(`<path d="M30 30l11 11" stroke="#23374D" stroke-width="6" stroke-linecap="round"/><path d="M30 30l11 11" stroke="#A894EE" stroke-width="3" stroke-linecap="round"/><circle cx="21" cy="21" r="15" fill="#FFD35C" ${K}/><circle cx="21" cy="21" r="8" fill="#FFF3B5" ${K}/><path d="M40 6l1.5 4 4 1.5-4 1.5L40 17l-1.5-4-4-1.5 4-1.5z" fill="#fff" stroke="#23374D" stroke-width="2"/>`),
  lock: I(`<rect x="10" y="21" width="28" height="21" rx="5" fill="#C9D1DA" ${K}/><path d="M16 21v-6a8 8 0 0 1 16 0v6" fill="none" ${K}/><circle cx="24" cy="31" r="3" fill="#23374D"/>`),
  bolt: I(`<path d="M27 4L10 27h12l-3 17 19-25H26z" fill="#FFD35C" ${K}/>`),
  star: I(`<path d="M24 5l5.8 12 13.2 1.8-9.6 9.2 2.4 13L24 34.8 12.2 41l2.4-13L5 18.8 18.2 17z" fill="#FFD35C" ${K}/>`),
  pause: I(`<rect x="13" y="11" width="8" height="26" rx="3" fill="#23374D"/><rect x="27" y="11" width="8" height="26" rx="3" fill="#23374D"/>`),
  gear: I(`<path d="M24 6l3 5 6-1 1 6 5 3-3 5 3 5-5 3-1 6-6-1-3 5-3-5-6 1-1-6-5-3 3-5-3-5 5-3 1-6 6 1z" fill="#C9D1DA" ${K}/><circle cx="24" cy="24" r="6" fill="#fff" ${K}/>`),
  up: I(`<rect x="7" y="7" width="34" height="34" rx="10" fill="#6ED3A3" ${K}/><path d="M24 34V16M15 24l9-9 9 9" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`),
  book: I(`<path d="M8 10h14a4 4 0 0 1 4 4v26a4 4 0 0 0-4-4H8z" fill="#67C2EE" ${K}/><path d="M40 10H26a4 4 0 0 0-4 4v26a4 4 0 0 1 4-4h14z" fill="#9ED8F5" ${K}/>`),
  list: I(`<rect x="9" y="6" width="30" height="36" rx="6" fill="#FFF4DD" ${K}/><path d="M16 17h16M16 25h16M16 33h10" ${K}/><rect x="17" y="3" width="14" height="7" rx="3" fill="#FF7F66" ${K}/>`),
  home: I(`<path d="M7 23L24 8l17 15v18H7z" fill="#FFD35C" ${K}/><rect x="19" y="28" width="10" height="13" rx="2" fill="#fff" ${K}/>`),
  close: I(`<path d="M13 13l22 22M35 13L13 35" stroke="#23374D" stroke-width="5" stroke-linecap="round"/>`),
  play: I(`<path d="M15 9l25 15-25 15z" fill="#23374D"/>`),
  sofa: I(`<rect x="8" y="15" width="32" height="16" rx="6" fill="#FF7F66" ${K}/><rect x="4" y="22" width="10" height="16" rx="4" fill="#FF9F86" ${K}/><rect x="34" y="22" width="10" height="16" rx="4" fill="#FF9F86" ${K}/><rect x="12" y="27" width="24" height="11" rx="3" fill="#FFB4A2" ${K}/>`),
  coffee: I(`<path d="M10 17h24v12a10 10 0 0 1-10 10h-4a10 10 0 0 1-10-10z" fill="#fff" ${K}/><path d="M34 21h3a5 5 0 0 1 0 10h-4" fill="none" ${K}/><path d="M17 6c-2 3 2 4 0 7M24 6c-2 3 2 4 0 7" fill="none" stroke="#A8733E" stroke-width="3" stroke-linecap="round"/><rect x="10" y="23" width="24" height="5" fill="#A8733E"/>`),
  neon: I(`<rect x="6" y="12" width="36" height="22" rx="6" fill="#3F2B5C" ${K}/><path d="M13 27l4-9 4 9M25 18v9M31 18h5M33.5 18v9" fill="none" stroke="#FF8FB1" stroke-width="3" stroke-linecap="round"/><path d="M16 34l-3 7M32 34l3 7" ${K}/>`),
  duck: I(`<ellipse cx="22" cy="31" rx="15" ry="10" fill="#FFD95A" ${K}/><circle cx="27" cy="16" r="9" fill="#FFD95A" ${K}/><path d="M35 17h8l-6 4z" fill="#FFA94D" ${K}/><circle cx="29" cy="14" r="1.8" fill="#23374D"/><path d="M19 8c3-4 9-4 12 0z" fill="#67C2EE" ${K}/>`),
  rush: I(`<circle cx="24" cy="24" r="18" fill="#FFF3B5" ${K}/><path d="M27 9L15 27h9l-3 13 13-18h-9z" fill="#FFD35C" ${K}/>`),
  clock: I(`<circle cx="24" cy="26" r="17" fill="#fff" ${K}/><path d="M24 16v10l7 5" fill="none" ${K}/><path d="M18 5h12" ${K}/><path d="M24 5v4" ${K}/>`),
  bubbles: I(`<circle cx="20" cy="27" r="13" fill="#BDEBFF" ${K}/><circle cx="34" cy="16" r="8" fill="#fff" ${K}/><circle cx="35" cy="34" r="6" fill="#E6F8FF" ${K}/><path d="M14 22a7 7 0 0 1 6-5" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M31 13a3 3 0 0 1 3-2" fill="none" stroke="#BDEBFF" stroke-width="2.5" stroke-linecap="round"/>`),
  bay: I(`<path d="M6 40V18L24 7l18 11v22" fill="#9ED8F5" ${K}/><rect x="13" y="23" width="22" height="17" rx="3" fill="#2E4560" ${K}/><path d="M17 23v17M31 23v17" stroke="#67C2EE" stroke-width="3"/>`),
  gift: I(`<rect x="8" y="19" width="32" height="22" rx="4" fill="#FF7F66" ${K}/><rect x="6" y="13" width="36" height="8" rx="3" fill="#FF9F86" ${K}/><path d="M24 13v28" ${K}/><path d="M24 13c-4-8-13-6-10 0M24 13c4-8 13-6 10 0" fill="none" ${K}/>`),
};

export const TOOL_ICON = { water: ICON.water, scraper: ICON.scraper, foam: ICON.foam, polisher: ICON.polisher };

const carThumbCache = new Map();
export function carThumb(id, paint, golden = false, size = 84) {
  const key = `${id}|${paint}|${golden}|${size}`;
  if (!carThumbCache.has(key)) carThumbCache.set(key, renderThumb(id, paint, size, golden).toDataURL());
  return carThumbCache.get(key);
}

// ---------------------------------------------------------------- build

export class UI {
  constructor(stage) {
    this.stage = stage;
    this.handlers = {};
    this.wash = el(`<div class="layer wash-ui hidden">
      <header class="topbar">
        <div class="pill coin-pill" data-coins><span class="ic">${ICON.coin}</span><b data-coin-text>0</b></div>
        <div class="pill day-pill"><b data-day>第 1 天</b><span class="clock hidden" data-clock></span><span class="day-dots" data-dots></span></div>
        <button class="round-btn" data-act="pause" aria-label="暂停">${ICON.pause}</button>
      </header>
      <div class="lvbar" data-lvbar><span data-lv>Lv.1</span><div class="lvtrack"><i data-xp></i></div></div>
      <div class="stroke-hud hidden" data-stroke>
        <div class="sh-count"><b data-stroke-used>0</b><span>笔 / 标准杆 <b data-stroke-par>0</b></span></div>
        <div class="sh-meta" data-stroke-meta>历史最少 —</div>
        <div class="sh-acts">
          <button class="sh-btn" data-act="levelUndo">↶ 撤销</button>
          <button class="sh-btn" data-act="levelWash">↺ 重洗</button>
        </div>
      </div>
      <div class="goalbar hidden" data-goalbar><b data-goaltext>¥0 / ¥0</b><div class="goaltrack"><i data-goalfill></i><u data-gm="1"></u><u data-gm="2"></u><u data-gm="3"></u></div><span class="goalstars" data-goalstars>☆☆☆</span></div>
      <section class="cust" data-cust>
        <div class="cust-av"><img data-av alt="" /></div>
        <div class="cust-main">
          <div class="cust-head"><b data-name></b><span data-car></span><em class="req hidden" data-req></em></div>
          <div class="cust-line" data-line></div>
          <div class="mood"><div class="mood-track"><i data-mood></i><s></s></div><span class="mood-stars" data-stars>★★★</span></div>
        </div>
      </section>
      <div class="queue" data-queue></div>
      <div class="props" data-props></div>
      <div class="bays hidden" data-bays></div>
      <button class="shop-back" data-act="shopView">◀ 全店</button>
      <div class="combo hidden" data-combo></div>
      <div class="partrow"><div class="parts" data-parts></div><b class="pct" data-pct>0%</b></div>
      <footer class="dock">
        <div class="rushbar" data-rushbar><span class="ic">${ICON.bolt}</span><div class="rushtrack"><i data-rush></i></div><b data-rushlabel>超压</b></div>
        <div class="tools" data-tools></div>
        <div class="perks" data-perks></div>
      </footer>
    </div>`);
    this.home = el(`<div class="layer home-ui hidden">
      <header class="topbar">
        <div class="pill coin-pill" data-coins><span class="ic">${ICON.coin}</span><b data-coin-text>0</b></div>
        <div class="pill lv-pill"><b data-lv>Lv.1</b><div class="lvtrack"><i data-xp></i></div></div>
        <button class="round-btn" data-act="settings" aria-label="设置">${ICON.gear}</button>
      </header>
      <div class="home-title">
        <h1>泡泡车行</h1>
        <p data-hsub>小小洗车铺 · 第 1 天</p>
      </div>
      <div class="home-panel">
        <div class="next-unlock" data-next></div>
        <button class="big-btn" data-act="start"><span data-start>开始营业</span><small data-forecast></small></button>
        <div class="home-row">
          <button class="tile-btn" data-act="upgrades">${ICON.up}<span>升级</span><i class="badge hidden" data-badge="up"></i></button>
          <button class="tile-btn" data-act="album">${ICON.book}<span>图鉴</span><i class="badge hidden" data-badge="album"></i></button>
          <button class="tile-btn" data-act="tasks">${ICON.list}<span>任务</span><i class="badge hidden" data-badge="tasks"></i></button>
        </div>
      </div>
    </div>`);
    this.fx = el(`<div class="layer fx-ui"><div class="toasts" data-toasts></div><div class="banner" data-banner></div><div class="coach hidden" data-coach></div></div>`);
    this.modalLayer = el(`<div class="layer modal-layer hidden"></div>`);
    for (const n of [this.wash, this.home, this.fx, this.modalLayer]) stage.appendChild(n);
    stage.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || b.disabled) return;
      const act = b.dataset.act;
      if (this.handlers[act]) {
        e.preventDefault();
        this.handlers[act](b.dataset.arg, b, e);
      }
    });
    this.toolsEl = $('[data-tools]', this.wash);
    this.buildTools();
  }

  on(act, fn) {
    this.handlers[act] = fn;
  }

  show(screen) {
    this.wash.classList.toggle('hidden', screen !== 'wash');
    this.home.classList.toggle('hidden', screen !== 'home');
    this.fx.classList.toggle('with-bays', screen === 'wash' && !$('[data-bays]', this.wash).classList.contains('hidden'));
  }

  /**
   * v3: `v3` shows the boss's way back to the whole shop; `shop` switches the wash screen to the
   * whole-shop view, where the single-car panels are only made invisible so the bay keeps its size.
   */
  setShopMode(v3, shop) {
    this.wash.classList.toggle('v3', v3);
    this.wash.classList.toggle('shop-view', v3 && shop);
  }

  /** v4: the run's boosts take the tool bar's place (tools switch by themselves in a run). */
  setRogueMode(on) {
    this.wash.classList.toggle('v4', on);
    if (!on) this.setPerks([]);
  }

  /**
   * v5: hide the business-day HUD (level bar, queue, props, rush, combo) and show the stroke
   * counter instead. Called from WashScene.startDay() for every version, so switching back
   * from v5 always restores the regular HUD.
   */
  setV5Mode(on) {
    this.wash.classList.toggle('v5', !!on);
    const hud = $('[data-stroke]', this.wash);
    if (hud) hud.classList.toggle('hidden', !on);
    if (!on) return;
    $('[data-stroke-used]', hud).textContent = '0';
    $('[data-stroke-par]', hud).textContent = '0';
    $('[data-stroke-meta]', hud).textContent = '上限 — · 最少 —';
    hud.classList.remove('over');
  }

  /** Stroke budget: the only number that decides 3 stars, so it gets its own always-visible HUD. */
  setStrokeHUD(used, par, best, budget, note = '') {
    const hud = $('[data-stroke]', this.wash);
    if (!hud) return;
    $('[data-stroke-used]', hud).textContent = used;
    $('[data-stroke-par]', hud).textContent = par;
    const meta = $('[data-stroke-meta]', hud);
    meta.textContent = note ? `${note} · 上限 ${budget}` : `上限 ${budget} 笔 · 最少 ${best || '—'}`;
    meta.classList.toggle('note', !!note);
    hud.classList.toggle('over', used > par);
    if (used) {
      hud.classList.remove('pulse');
      void hud.offsetWidth;
      hud.classList.add('pulse');
    }
  }

  /** The boosts picked this run, as chips with their level, and how far it is to the next pick. */
  setPerks(list, next = '') {
    const chips = list.map((p) => `<span class="pk ${p.tier}">${p.icon}${p.tier === 'white' || p.tier === 'blue' ? `<b>${p.lv}</b>` : ''}</span>`).join('');
    const html = `${chips}${next ? `<small>${next}</small>` : ''}` || '<small>洗完车就能选强化</small>';
    const box = $('[data-perks]', this.wash);
    if (box.dataset.html === html) return;
    box.dataset.html = html;
    box.innerHTML = html;
  }

  /** Top of the bay lanes in the whole-shop view: just under the row of waiting customers (style.css). */
  shopTop() {
    return 136;
  }

  // ---------------------------------------------------------------- HUD

  setCoins(n) {
    for (const b of this.stage.querySelectorAll('[data-coin-text]')) b.textContent = fmtMoney(n);
  }

  bumpCoins() {
    for (const p of this.stage.querySelectorAll('[data-coins]')) {
      p.classList.remove('bump');
      void p.offsetWidth;
      p.classList.add('bump');
    }
  }

  coinTarget() {
    const vis = this.wash.classList.contains('hidden') ? this.home : this.wash;
    const r = $('[data-coins] .ic', vis).getBoundingClientRect();
    const s = this.stage.getBoundingClientRect();
    return [r.left + r.width / 2 - s.left, r.top + r.height / 2 - s.top];
  }

  setLevel() {
    const s = store.s;
    const xp = xpProgress();
    for (const n of this.stage.querySelectorAll('[data-lv]')) n.textContent = `Lv.${s.level}`;
    for (const n of this.stage.querySelectorAll('[data-xp]')) n.style.width = `${Math.round(xp.frac * 100)}%`;
  }

  setDay(day, served, total, lost, unit = '天') {
    $('[data-day]', this.wash).textContent = `第 ${day} ${unit}`;
    const dots = $('[data-dots]', this.wash);
    let html = '';
    for (let i = 0; i < total; i++) html += `<i class="${i < served ? 'ok' : i < served + lost ? 'lost' : ''}"></i>`;
    dots.innerHTML = html;
  }

  setCustomer(c) {
    const card = $('[data-cust]', this.wash);
    if (!c) {
      card.classList.add('empty');
      $('[data-name]', card).textContent = '';
      $('[data-car]', card).textContent = '';
      $('[data-line]', card).textContent = '等下一位客人…';
      $('[data-req]', card).classList.add('hidden');
      $('[data-av]', card).removeAttribute('src');
      return;
    }
    card.classList.remove('empty');
    card.classList.remove('pop');
    void card.offsetWidth;
    card.classList.add('pop');
    $('[data-av]', card).src = avatarURL(c.species, c.color, 'idle');
    $('[data-name]', card).textContent = c.name;
    $('[data-car]', card).textContent = `${c.golden ? '金色·' : ''}${CARS[c.type].name}`;
    $('[data-line]', card).textContent = c.line;
    const req = $('[data-req]', card);
    req.classList.toggle('hidden', !c.request);
    if (c.request) req.textContent = c.request.label;
    this.lastExpr = 'idle';
  }

  setLine(text) {
    const line = $('[data-line]', this.wash);
    line.textContent = text;
    line.classList.remove('flash');
    void line.offsetWidth;
    line.classList.add('flash');
  }

  setMood(c, frac, stars, expr) {
    const fill = $('[data-mood]', this.wash);
    fill.style.width = `${Math.max(0, frac) * 100}%`;
    fill.className = stars === 3 ? 'm3' : stars === 2 ? 'm2' : 'm1';
    $('[data-stars]', this.wash).textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    if (c && expr !== this.lastExpr) {
      this.lastExpr = expr;
      $('[data-av]', this.wash).src = avatarURL(c.species, c.color, expr);
    }
  }

  setQueue(list, nextId) {
    const q = $('[data-queue]', this.wash);
    const keep = new Set();
    for (const c of list) {
      keep.add(String(c.id));
      let chip = q.querySelector(`[data-qid="${c.id}"]`);
      if (!chip) {
        chip = el(`<button class="qchip enter" data-act="pick" data-arg="${c.id}" data-qid="${c.id}" aria-label="${c.name}"><img src="${avatarURL(c.species, c.color, 'idle', 80)}" alt=""/><i class="ring"></i>${c.request ? '<em>!</em>' : ''}${c.golden ? '<u>✦</u>' : ''}</button>`);
        q.appendChild(chip);
        setTimeout(() => chip.classList.remove('enter'), 400);
      }
      const p = Math.max(0, c.patience / c.patience0);
      const col = p > 0.5 ? '#6ED3A3' : p > 0.25 ? '#FFD35C' : '#FF7F66';
      chip.querySelector('.ring').style.background = `conic-gradient(${col} ${p * 360}deg, rgba(35,55,77,0.15) 0)`;
      chip.classList.toggle('next', String(c.id) === String(nextId));
      chip.classList.toggle('urgent', p < 0.25);
      const expr = p < 0.25 ? 'angry' : p < 0.5 ? 'wait' : 'idle';
      if (chip.dataset.expr !== expr) {
        chip.dataset.expr = expr;
        chip.querySelector('img').src = avatarURL(c.species, c.color, expr, 80);
      }
    }
    for (const chip of [...q.children]) {
      if (!keep.has(chip.dataset.qid) && !chip.classList.contains('leave')) {
        chip.classList.add('leave');
        setTimeout(() => chip.remove(), 380);
      }
    }
  }

  setCombo(n) {
    const c = $('[data-combo]', this.wash);
    c.classList.toggle('hidden', n < 2);
    if (n >= 2) {
      c.innerHTML = `连击 <b>×${n}</b><small>收入 +${Math.min(10, n - 1) * 5}%</small>`;
      c.classList.remove('bump');
      void c.offsetWidth;
      c.classList.add('bump');
    }
  }

  setParts(parts) {
    const box = $('[data-parts]', this.wash);
    const sig = parts.map((p) => `${p.name}${p.done ? 1 : 0}`).join('|');
    if (box.dataset.sig === sig) return;
    const prev = box.dataset.sig ? box.dataset.sig.split('|') : [];
    box.dataset.sig = sig;
    box.innerHTML = parts
      .map((p, i) => `<span class="part ${p.done ? 'done' : ''} ${p.done && prev[i] && prev[i].endsWith('0') ? 'just' : ''}">${p.done ? '✓ ' : ''}${p.name}</span>`)
      .join('');
  }

  setProgress(p) {
    $('[data-pct]', this.wash).textContent = `${Math.floor(p * 100)}%`;
  }

  setRush(v, active, time) {
    const bar = $('[data-rushbar]', this.wash);
    $('[data-rush]', this.wash).style.width = `${Math.round(v * 100)}%`;
    bar.classList.toggle('active', active);
    bar.classList.toggle('full', !active && v >= 0.98);
    $('[data-rushlabel]', this.wash).textContent = active ? `超压 ${time.toFixed(1)}s` : '超压';
  }

  setTimer(timed, left, day) {
    const c = $('[data-clock]', this.wash);
    c.classList.toggle('hidden', !timed);
    $('[data-dots]', this.wash).classList.toggle('hidden', timed);
    if (!timed) return;
    const sec = Math.max(0, Math.ceil(left));
    c.textContent = `⏱ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    c.classList.toggle('urgent', sec <= 15);
    void day;
  }

  setGoal(plan, earned) {
    const bar = $('[data-goalbar]', this.wash);
    $('[data-lvbar]', this.wash).classList.toggle('hidden', !!plan);
    bar.classList.toggle('hidden', !plan);
    if (!plan) return;
    const max = plan.stars[2];
    const e = Math.floor(earned);
    $('[data-goaltext]', bar).textContent = `¥${fmtMoney(e)} / ¥${fmtMoney(plan.goal)}`;
    $('[data-goalfill]', bar).style.width = `${Math.min(100, (e / max) * 100)}%`;
    plan.stars.forEach((v, i) => {
      const u = bar.querySelector(`[data-gm="${i + 1}"]`);
      u.style.left = `${(v / max) * 100}%`;
      u.classList.toggle('hit', e >= v);
    });
    // v7 keeps the third star grey until the closing screen, so crossing its mark mid-shift
    // never reads as "already won".
    const n = Math.min(plan.deferThirdStar ? 2 : 3, plan.stars.filter((v) => e >= v).length);
    const st = $('[data-goalstars]', bar);
    const txt = '★'.repeat(n) + '☆'.repeat(3 - n);
    if (st.textContent !== txt) {
      st.textContent = txt;
      if (n) {
        st.classList.remove('bump');
        void st.offsetWidth;
        st.classList.add('bump');
      }
    }
    bar.classList.toggle('reached', n > 0);
  }

  setProps(inv, avail) {
    const box = $('[data-props]', this.wash);
    box.classList.toggle('hidden', !inv);
    if (!inv) return;
    const ic = { time: ICON.clock, bomb: ICON.bubbles, rush: ICON.bolt, calm: ICON.coffee };
    if (!box.children.length) {
      box.innerHTML = PROPS.map((p) => `<button class="prop" data-act="prop" data-arg="${p.id}" data-prop="${p.id}" aria-label="${p.name}"><span class="pic">${ic[p.id]}</span><i class="pc"></i></button>`).join('');
    }
    for (const b of box.children) {
      const id = b.dataset.prop;
      const n = inv[id] || 0;
      b.classList.toggle('off', !avail[id]);
      b.classList.toggle('empty', !n);
      b.querySelector('.pc').textContent = n ? `×${n}` : '📺';
    }
  }

  setBays(list, active) {
    const box = $('[data-bays]', this.wash);
    box.classList.toggle('hidden', !list);
    this.fx.classList.toggle('with-bays', !!list); // keep toasts clear of the bay tabs
    if (!list) return;
    // Built once and then patched in place, so a tap is never lost to a re-render.
    if (box.children.length !== list.length) {
      box.innerHTML = list.map((_, i) => `<button class="bay" data-act="bay" data-arg="${i}"><span class="bn">${i + 1}</span><span class="bf"><img alt=""/><span class="free">空</span></span><b></b><i class="duck hidden">🦆</i></button>`).join('');
    }
    list.forEach((b, i) => {
      const el = box.children[i];
      el.classList.toggle('on', i === active);
      el.classList.toggle('ready', b.ready);
      const bf = el.querySelector('.bf');
      bf.style.background = `conic-gradient(#6ED3A3 ${Math.round(b.progress * 360)}deg, rgba(35,55,77,0.15) 0)`;
      const img = bf.querySelector('img');
      img.classList.toggle('hidden', !b.cur);
      bf.querySelector('.free').classList.toggle('hidden', !!b.cur);
      if (b.cur) {
        const src = avatarURL(b.cur.species, b.cur.color, b.stars === 3 ? 'idle' : b.stars === 2 ? 'wait' : 'angry', 64);
        if (img.dataset.src !== src) {
          img.src = src;
          img.dataset.src = src;
        }
      }
      el.querySelector('b').textContent = b.cur ? `${Math.floor(b.progress * 100)}%` : '';
      el.querySelector('.duck').classList.toggle('hidden', !b.helping);
    });
  }

  bayTabCenter(i) {
    const s = this.stage.getBoundingClientRect();
    const el = this.wash.querySelector(`[data-bays] .bay:nth-child(${i + 1})`);
    if (!el) return [s.width / 2, 200];
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2 - s.left, r.top + r.height / 2 - s.top];
  }

  avatarCenter() {
    const s = this.stage.getBoundingClientRect();
    const r = $('.cust-av', this.wash).getBoundingClientRect();
    return [r.left + r.width / 2 - s.left, r.top + r.height / 2 - s.top];
  }

  // ---------------------------------------------------------------- tools

  buildTools() {
    this.toolsEl.innerHTML = TOOLS.map(
      (t) => `<button class="tool" data-act="tool" data-arg="${t.id}" data-tool="${t.id}">
        <span class="tool-ic">${TOOL_ICON[t.id]}</span><span class="tool-name">${t.name}</span>
        <i class="badge hidden"></i><span class="tool-lock">${ICON.lock}<small>Lv.${t.unlock}</small></span>
      </button>`,
    ).join('');
  }

  /**
   * v5 passes `allowedTools` (a Set from LevelRun.toolSet()): a level gates its tools by zone,
   * not by shop Lv., so a fresh v5 save can use the scraper on level 7.
   */
  setTools(selected, badges = {}, need = null, allowedTools = null) {
    for (const b of this.toolsEl.children) {
      const id = b.dataset.tool;
      const unlocked = allowedTools ? allowedTools.has(id) : toolUnlocked(id);
      b.classList.toggle('locked', !unlocked);
      b.classList.toggle('sel', id === selected);
      b.classList.toggle('need', unlocked && id === need && id !== selected);
      const badge = b.querySelector('.badge');
      const n = badges[id] || 0;
      badge.classList.toggle('hidden', !unlocked || !n);
      badge.textContent = n > 9 ? '9+' : n;
      const lockText = b.querySelector('.tool-lock small');
      if (lockText) lockText.textContent = allowedTools ? '未开放' : `Lv.${TOOLS.find((t) => t.id === id)?.unlock ?? 2}`;
    }
  }

  pulseTool(id) {
    const b = this.toolsEl.querySelector(`[data-tool="${id}"]`);
    if (!b) return;
    b.classList.remove('shake');
    void b.offsetWidth;
    b.classList.add('shake');
  }

  bayRect() {
    const s = this.stage.getBoundingClientRect();
    let top = $('[data-cust]', this.wash).getBoundingClientRect().bottom - s.top;
    const bays = $('[data-bays]', this.wash);
    if (!bays.classList.contains('hidden')) top = Math.max(top, bays.getBoundingClientRect().bottom - s.top);
    // measured from the chip row's fixed bottom edge, so a car with many parts doesn't shrink the bay after it pulls in
    const bottom = $('.partrow', this.wash).getBoundingClientRect().bottom - s.top - 46;
    return { top, bottom };
  }

  // ---------------------------------------------------------------- feedback

  toast(text, kind = '', ms = 2200) {
    const box = $('[data-toasts]', this.fx);
    const t = el(`<div class="toast ${kind}">${text}</div>`);
    box.appendChild(t);
    while (box.children.length > 3) box.firstElementChild.remove();
    setTimeout(() => t.classList.add('out'), ms);
    setTimeout(() => t.remove(), ms + 400);
  }

  banner(title, sub = '', kind = '') {
    const b = $('[data-banner]', this.fx);
    b.className = `banner show ${kind}`;
    b.innerHTML = `<b>${title}</b>${sub ? `<small>${sub}</small>` : ''}`;
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => (b.className = 'banner'), 1300);
  }

  coach(html, opts = {}) {
    const c = $('[data-coach]', this.fx);
    if (!html) {
      c.classList.add('hidden');
      return;
    }
    c.className = `coach ${opts.pos || 'mid'}`;
    c.innerHTML = html;
  }

  // ---------------------------------------------------------------- home

  refreshHome(info) {
    const s = store.s;
    $('[data-hsub]', this.home).textContent = `${info.shopTitle} · 已营业 ${s.stats.days} 天 · ${PLAY_VERSIONS.find((v) => v.id === playVersion()).short}`;
    $('[data-start]', this.home).textContent = info.retry || `开始营业 · 第 ${s.day} 天`;
    $('[data-forecast]', this.home).textContent = info.forecast;
    $('[data-next]', this.home).innerHTML = info.next;
    this.badge('up', info.upgradeBadge);
    this.badge('album', info.albumBadge);
    this.badge('tasks', info.taskBadge);
  }

  badge(name, n) {
    const b = $(`[data-badge="${name}"]`, this.home);
    if (!b) return;
    b.classList.toggle('hidden', !n);
    b.textContent = n > 9 ? '9+' : n;
  }

  // ---------------------------------------------------------------- modals

  modal(html, { cls = '', onClose = null, dismiss = true } = {}) {
    this.closeModal(true);
    const layer = this.modalLayer;
    layer.classList.remove('hidden');
    const wrap = el(`<div class="modal-wrap ${cls}"><div class="scrim"></div><div class="modal">${html}</div></div>`);
    layer.appendChild(wrap);
    requestAnimationFrame(() => wrap.classList.add('in'));
    this.current = { wrap, onClose, dismiss };
    if (dismiss) wrap.querySelector('.scrim').addEventListener('click', () => this.closeModal());
    return wrap.querySelector('.modal');
  }

  closeModal(silent = false) {
    const cur = this.current;
    if (!cur) return;
    this.current = null;
    cur.wrap.classList.remove('in');
    cur.wrap.classList.add('out');
    setTimeout(() => {
      cur.wrap.remove();
      if (!this.current) this.modalLayer.classList.add('hidden');
    }, 220);
    if (!silent) cur.onClose?.();
  }

  get modalOpen() {
    return !!this.current;
  }

  /** False for sheets that must not be skipped (rewarded ad, perk pick, level select). */
  get modalDismissible() {
    return !!this.current?.dismiss;
  }
}

// ---------------------------------------------------------------- modal content builders

export function resultsHTML(r) {
  const stars = (n) => `<span class="stars">${'★'.repeat(n)}<s>${'★'.repeat(3 - n)}</s></span>`;
  const rows = [
    ['车费', r.base],
    ['小费', r.tips],
    ['连击奖励', r.combo],
    ['宝物与失物', r.treasure],
    ['洗车小奖励', r.bits],
  ].filter((x) => x[1] > 0);
  const goalLine = r.timed ? `<div class="res-goal ${r.passed ? 'ok' : ''}"><span>今日目标 ¥${fmtMoney(r.goal)}</span><b>${r.passed ? '✓ 达成' : `还差 ¥${fmtMoney(r.goal - r.earned)}`}</b></div>` : '';
  const reward = r.passed && r.challenge ? `<div class="res-reward">${r.challenge.icon} 挑战日奖励：¥${fmtMoney(r.challenge.reward.coins)} + ${propText(r.challenge.reward.props)}</div>` : '';
  return `<div class="sheet-head"><span class="kicker">第 ${r.day} 天 · 打烊啦</span><h2>${r.title}</h2>${stars(r.dayStars)}</div>${goalLine}${reward}
    <div class="res-grid">
      <div><b>${r.served}</b><span>服务顾客</span></div>
      <div><b>${r.perfect}</b><span>三星好评</span></div>
      <div><b>×${r.bestCombo}</b><span>最高连击</span></div>
      <div><b>${r.lost}</b><span>流失顾客</span></div>
    </div>
    <div class="res-money">${rows.map(([k, v]) => `<div><span>${k}</span><b>¥${fmtMoney(v)}</b></div>`).join('')}
      <div class="total"><span>今日收入</span><b data-total>¥${fmtMoney(r.total)}</b></div></div>
    ${r.highlights.length ? `<div class="res-hl">${r.highlights.map((h) => `<span>${h}</span>`).join('')}</div>` : ''}
    ${r.best ? `<div class="ba"><div class="ba-pair"><figure><img src="${r.best.beforeURL}" alt="洗车前"/><figcaption>洗车前</figcaption></figure><span class="ba-arrow">➜</span><figure><img src="${r.best.afterURL}" alt="洗车后"/><figcaption>洗车后</figcaption></figure></div>
      <div class="ba-info"><span class="kicker">今日最脏</span><b>${r.best.golden ? '金色' : ''}${CARS[r.best.type].name}</b><small>${r.best.name} · ${r.best.t} 秒 · ${'★'.repeat(r.best.stars)}</small><button class="btn small" data-act="share">生成炫耀图</button></div></div>` : ''}
    <div class="res-next">${r.nextHTML}</div>
    <div class="btn-row">
      <button class="btn ghost" data-act="claim2" ${r.adUsed ? 'disabled' : ''}>📺 双倍领取<small>广告位演示</small></button>
      <button class="btn primary" data-act="claim">收下 ¥${fmtMoney(r.total)}</button>
    </div>`;
}

export function levelUpHTML(level, cards) {
  return `<div class="lvup"><div class="lv-burst">Lv.${level}</div><span class="kicker">店铺升级</span><h2>泡泡车行更有名了！</h2>
    <div class="unlock-cards">${cards
      .map((c) => `<div class="ucard">${c.img ? `<img src="${c.img}" alt=""/>` : `<span class="uic">${c.icon}</span>`}<b>${c.title}</b><small>${c.sub}</small></div>`)
      .join('')}</div>
    <button class="btn primary wide" data-act="closeModal">太棒了</button></div>`;
}

export function upgradesHTML(tab, coins) {
  const list = UPGRADES.filter((u) => u.tab === tab);
  const ic = { water: ICON.water, scraper: ICON.scraper, foam: ICON.foam, polisher: ICON.polisher, rush: ICON.rush, sofa: ICON.sofa, coffee: ICON.coffee, neon: ICON.neon, duck: ICON.duck, bay: ICON.bay };
  return `<div class="sheet-head"><span class="kicker">花钱让小店变得更好</span><h2>升级</h2><div class="pill coin-pill small"><span class="ic">${ICON.coin}</span><b data-coin-text>${fmtMoney(coins)}</b></div></div>
    <div class="tabs"><button class="tab ${tab === 'tool' ? 'on' : ''}" data-act="upTab" data-arg="tool">工具</button><button class="tab ${tab === 'shop' ? 'on' : ''}" data-act="upTab" data-arg="shop">店铺</button></div>
    <div class="up-list">${list
      .map((u) => {
        const st = upgradeInfo(u);
        const pips = Array.from({ length: u.max }, (_, i) => `<i class="${i < st.lv ? 'on' : ''}"></i>`).join('');
        let btn;
        if (st.locked) btn = `<button class="btn locked" disabled>Lv.${u.unlock} 解锁</button>`;
        else if (st.maxed) btn = `<button class="btn done" disabled>已满级</button>`;
        else btn = `<button class="btn ${st.affordable ? 'buy' : 'poor'}" data-act="buy" data-arg="${u.id}" ${st.affordable ? '' : 'aria-disabled="true"'}><span class="ic">${ICON.coin}</span>${fmtMoney(st.cost)}</button>`;
        return `<div class="up-card ${st.locked ? 'is-locked' : ''}" data-up="${u.id}"><span class="up-ic">${ic[u.icon] || ICON.up}</span>
          <div class="up-main"><b>${u.name}</b><small>${u.desc(Math.max(1, st.lv + (st.maxed ? 0 : 1)))}</small><div class="pips">${pips}</div></div>${btn}</div>`;
      })
      .join('')}</div>
    <button class="btn ghost wide" data-act="closeModal">返回</button>`;
}

export function albumHTML(tab) {
  const s = store.s;
  let body = '';
  if (tab === 'cars') {
    const seen = CAR_ORDER.filter((id) => s.album.cars[id]).length;
    body = `<div class="album-sum">已收集 <b>${seen}</b> / ${CAR_ORDER.length} 种车 · 金色涂装 <b>${Object.keys(s.album.golden).length}</b></div>
      <div class="milestones">${[5, 10, 14]
        .map((n) => {
          const key = `cars${n}`;
          const done = seen >= n;
          const claimed = s.claimed[key];
          return `<button class="ms ${done ? 'ready' : ''} ${claimed ? 'claimed' : ''}" data-act="${done && !claimed ? 'milestone' : 'noop'}" data-arg="${key}"><b>${n} 种</b><small>${claimed ? '已领取' : `¥${n * 60}`}</small></button>`;
        })
        .join('')}</div>
      <div class="album-grid">${CAR_ORDER.map((id) => {
        const n = s.album.cars[id] || 0;
        const car = CARS[id];
        if (!n) return `<div class="acard unknown"><div class="thumb q">?</div><b>???</b><small>Lv.${car.unlock} 出现</small></div>`;
        return `<div class="acard"><img class="thumb" src="${carThumb(id, PAINTS[car.paints[0]], !!s.album.golden[id])}" alt=""/><b>${car.name}${s.album.golden[id] ? ' ✦' : ''}</b><small>洗过 ${n} 次</small></div>`;
      }).join('')}</div>`;
  } else if (tab === 'species') {
    const met = SPECIES_ORDER.filter((k) => s.album.species[k]).length;
    body = `<div class="album-sum">认识了 <b>${met}</b> / ${SPECIES_ORDER.length} 种顾客</div><div class="album-grid">${SPECIES_ORDER.map((k) => {
      const n = s.album.species[k] || 0;
      if (!n) return `<div class="acard unknown"><div class="thumb q">?</div><b>???</b><small>还没来过</small></div>`;
      return `<div class="acard"><img class="thumb av" src="${avatarURL(k, SPECIES[k].colors[0], 'happy', 96)}" alt=""/><b>${SPECIES[k].name}</b><small>光顾 ${n} 次</small></div>`;
    }).join('')}</div>`;
  } else {
    const found = TREASURES.filter((t) => s.album.items[t.id]).length;
    body = `<div class="album-sum">找到 <b>${found}</b> / ${TREASURES.length} 件宝物 · 藏在厚厚的泥巴下面</div><div class="album-grid">${TREASURES.map((t) => {
      const n = s.album.items[t.id] || 0;
      if (!n) return `<div class="acard unknown"><div class="thumb q">?</div><b>???</b><small>${t.kind === 'lost' ? '失物' : '收藏品'}</small></div>`;
      return `<div class="acard"><div class="thumb emoji">${t.emoji}</div><b>${t.name}</b><small>${t.kind === 'lost' ? `归还 ${n} 次` : `找到 ${n} 个`}</small></div>`;
    }).join('')}</div>`;
  }
  return `<div class="sheet-head"><span class="kicker">每辆车、每位客人都会记在这里</span><h2>图鉴</h2></div>
    <div class="tabs"><button class="tab ${tab === 'cars' ? 'on' : ''}" data-act="albumTab" data-arg="cars">车辆</button><button class="tab ${tab === 'species' ? 'on' : ''}" data-act="albumTab" data-arg="species">顾客</button><button class="tab ${tab === 'items' ? 'on' : ''}" data-act="albumTab" data-arg="items">宝物</button></div>
    <div class="album-body">${body}</div>
    <button class="btn ghost wide" data-act="closeModal">返回</button>`;
}

export function tasksHTML() {
  const d = ensureDaily();
  const all = d.tasks.every((t) => taskState(t).claimed);
  return `<div class="sheet-head"><span class="kicker">每天 0 点刷新</span><h2>今日任务</h2></div>
    <div class="task-list">${d.tasks
      .map((t) => {
        const def = TASK_POOL.find((x) => x.id === t.id);
        const st = taskState(t);
        const btn = st.claimed
          ? '<button class="btn done" disabled>已领取</button>'
          : st.done
            ? `<button class="btn buy" data-act="claimTask" data-arg="${t.id}"><span class="ic">${ICON.coin}</span>${t.reward}</button>`
            : `<button class="btn poor" disabled><span class="ic">${ICON.coin}</span>${t.reward}</button>`;
        return `<div class="task ${st.done ? 'done' : ''}"><div class="task-main"><b>${def.text(t.n)}</b><div class="task-track"><i style="width:${(st.p / t.n) * 100}%"></i></div><small>${st.p} / ${t.n}</small></div>${btn}</div>`;
      })
      .join('')}</div>
    <div class="task-bonus ${all ? 'ready' : ''}">${ICON.gift}<div><b>全部完成：神秘礼盒</b><small>大量金币 + 经验</small></div>
      ${d.bonus ? '<button class="btn done" disabled>已领取</button>' : `<button class="btn ${all ? 'buy' : 'poor'}" ${all ? 'data-act="claimBonus"' : 'disabled'}>打开</button>`}</div>
    <button class="btn ghost wide" data-act="closeModal">返回</button>`;
}

export function settingsHTML() {
  const st = store.s.settings;
  const row = (k, label) => `<label class="set-row"><span>${label}</span><button class="switch ${st[k] ? 'on' : ''}" data-act="toggle" data-arg="${k}" role="switch" aria-checked="${st[k]}"><i></i></button></label>`;
  return `<div class="sheet-head"><h2>设置</h2></div>
    ${row('music', '背景音乐')}${row('sfx', '音效')}${row('vibrate', '震动（安卓）')}
    <div class="set-row ver-head"><span>玩法版本</span><small>${PLAY_VERSIONS.find((v) => v.id === playVersion()).name}</small></div>${versionButtons()}
    <div class="set-note">进度自动保存在本机浏览器。<br/>这是一个可玩的设计验证 Demo：微信 / 抖音小游戏版本需要在引擎中重做 UI 和平台接口。</div>
    <div class="btn-row"><button class="btn danger" data-act="resetAsk">重置存档</button><button class="btn primary" data-act="closeModal">好的</button></div>`;
}

export function offlineHTML(o, rate) {
  const ads = adsLeft();
  const adBtn = ads > 0
    ? `<button class="btn ghost" data-act="offline2">📺 双倍领取<small>今日还可看 ${ads} 次</small></button>`
    : `<button class="btn ghost" disabled>📺 今日次数用完</button>`;
  return `<div class="offline"><div class="duck-hero">${ICON.duck}</div><span class="kicker">欢迎回来</span><h2>鸭鸭学徒一直在帮你</h2>
    <p>你离开的 ${fmtDuration(o.ms)} 里，它洗了大约 ${o.cars} 辆车。<br/><small>每小时 ¥${rate}，最多累计 8 小时</small></p>
    <div class="offline-amt">${ICON.coin}<b>¥${fmtMoney(o.amount)}</b></div>
    <div class="btn-row">${adBtn}<button class="btn primary" data-act="offline1">收下</button></div></div>`;
}

export function dayIntroHTML(day, event, plan, info) {
  const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const ch = plan.challenge;
  return `<div class="dayintro"><span class="kicker">泡泡车行</span><h2>第 ${day} 天${ch ? ' · 挑战日' : ''}</h2>
    ${ch ? `<div class="ev challenge"><span class="ev-ic">${ch.icon}</span><div><b>${ch.name}</b><small>${ch.desc}</small></div></div>` : ''}
    <div class="ev"><span class="ev-ic">${event.icon}</span><div><b>${event.name}</b><small>${event.desc}</small></div></div>
    ${plan.timed ? `<div class="goals"><div><small>营业时间</small><b>${mmss(plan.time)}</b></div><div><small>★ 达标</small><b>¥${fmtMoney(plan.stars[0])}</b></div><div><small>★★</small><b>¥${fmtMoney(plan.stars[1])}</b></div><div><small>★★★</small><b>¥${fmtMoney(plan.stars[2])}</b></div></div>` : ''}
    <p>${info}</p>
    <button class="btn primary wide" data-act="closeModal">开门营业</button></div>`;
}

export function propText(gift) {
  const names = Object.fromEntries(PROPS.map((p) => [p.id, p.name]));
  return Object.entries(gift || {})
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${names[k]}×${n}`)
    .join('、');
}

export function timeUpHTML(info, adsLeft) {
  const pct = Math.min(100, (info.earned / info.goal) * 100);
  const adOk = !info.adUsed && adsLeft > 0;
  const say = pct >= 80 ? '差一点就达标了，再给你一点时间？' : pct >= 55 ? '还差一截，加时 30 秒拼一把？' : '今天离目标还远。可以先收工，带着今天赚的钱去升级再来。';
  return `<div class="timeup"><span class="kicker">打烊时间到</span><h2>还差 ¥${fmtMoney(info.missing)}！</h2>
    <div class="goaltrack big"><i style="width:${pct}%"></i></div>
    <p>今天收入 <b>¥${fmtMoney(info.earned)}</b> / 目标 ¥${fmtMoney(info.goal)}。${say}</p>
    <div class="btn-col">
      <button class="btn primary wide" data-act="tuAd" ${adOk ? '' : 'disabled'}>📺 看广告，再营业 30 秒<small>${adOk ? '广告位演示' : info.adUsed ? '这一局已经用过了' : '今天的广告次数用完了'}</small></button>
      <button class="btn buy wide" data-act="tuProp" ${info.timeProps ? '' : 'disabled'}>⏰ 用加时卡 +30 秒（剩 ${info.timeProps} 张）</button>
      <button class="btn ghost wide" data-act="tuEnd">算了，收工结算</button>
    </div></div>`;
}

export function failHTML(r) {
  const k = r.earned / r.goal;
  return `<div class="failsheet"><span class="kicker">第 ${r.day} 天 · 未达标</span><h2>${k >= 0.85 ? '差一点点！' : k >= 0.6 ? '还差一截' : '今天没达标'}</h2>
    <div class="goaltrack big"><i style="width:${Math.min(100, (r.earned / r.goal) * 100)}%"></i></div>
    <p>今天收入 <b>¥${fmtMoney(r.earned)}</b> / 目标 ¥${fmtMoney(r.goal)}。<br/>赚到的钱已经存进钱包，可以先去升级再来。</p>
    <div class="fail-tips"><span>💪 升级水枪，洗得更快</span><span>🏠 第二工位 + 学徒预冲洗</span><span>⏰ 加时卡 / 💥 泡泡炸弹</span></div>
    <div class="btn-row"><button class="btn ghost" data-act="failHome">回店铺升级</button><button class="btn primary" data-act="failRetry">再来一次</button></div></div>`;
}

export function propGiftHTML(title, gift, note = '') {
  const ic = { time: ICON.clock, bomb: ICON.bubbles, rush: ICON.bolt, calm: ICON.coffee };
  return `<div class="giftsheet"><span class="kicker">获得道具</span><h2>${title}</h2>
    <div class="gift-grid">${PROPS.filter((p) => gift[p.id])
      .map((p) => `<div class="gcard"><span class="gic">${ic[p.id]}</span><b>${p.name} ×${gift[p.id]}</b><small>${p.desc}</small></div>`)
      .join('')}</div>
    ${note ? `<p>${note}</p>` : ''}
    <button class="btn primary wide" data-act="closeModal">收下</button></div>`;
}

// ---------------------------------------------------------------- v4: the car-wash roguelite

const TIER_NAME = { white: '普通', blue: '稀有', gold: '金色', evo: '进化' };

/** Pick one of three boosts. Cards carry their current level and, for evolution halves, a hint. */
export function perkPickHTML({ title, sub, cards }) {
  const card = (c) => {
    const lv = c.lv || 0;
    const tag = c.max > 1 && c.id !== 'cash' ? (lv ? `Lv.${lv} → ${lv + 1}` : '新') : TIER_NAME[c.tier];
    return `<button class="perk-card ${c.tier}" data-act="perk" data-arg="${c.id}">
      <span class="pk-ic">${c.icon}</span>
      <span class="pk-main"><b>${c.name}</b><small class="pk-lv">${tag}</small><span class="pk-desc">${c.desc(lv + 1)}</span>${c.hint ? `<em>${c.hint}</em>` : ''}</span>
    </button>`;
  };
  return `<div class="perk-pick"><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}<div class="perk-cards">${cards.map(card).join('')}</div></div>`;
}

export function runIntroHTML(n, best, defer = false) {
  return `<div class="run-intro"><span class="kicker">洗车肉鸽 · 第 ${n} 局</span><h2>撑到打烊！</h2>
    <ul>
      <li>车会越来越多、越来越脏，班次中段会来 <b>BOSS</b></li>
      <li>洗完车就能<b>三选一</b>强化，越往后隔得越久；强化能升级，凑齐还能进化</li>
      <li>排队的客人等太久会走，<b>3 个差评</b>就关门</li>
      <li>工具会自动切换，专心洗就好</li>
    </ul>
    <p class="best">${best ? `最高纪录 ¥${fmtMoney(best)}` : '第一局，随便洗！'}${defer ? '<br/><small>★★★ 按打烊时的总收入结算</small>' : ''}</p>
    <button class="btn primary wide" data-act="runGo">开始营业</button></div>`;
}

export function runResultHTML(r) {
  const chips = r.perks.map((p) => `<span class="pk ${p.tier}" title="${p.name}">${p.icon}${p.tier === 'white' || p.tier === 'blue' ? `<b>${p.lv}</b>` : ''}</span>`).join('');
  return `<div class="run-result">
    <span class="kicker">第 ${r.run} 局</span>
    <h2>${r.cleared ? '撑到打烊！' : '3 个差评，今天关门了'}</h2>
    <div class="run-score">¥${fmtMoney(r.score)}</div>
    ${typeof r.stars === 'number' ? `<div class="run-grade"><span class="stars">${'★'.repeat(r.stars)}<s>${'☆'.repeat(3 - r.stars)}</s></span><small>${r.cleared ? `本局目标 ¥${fmtMoney(r.goal)} · ★★★ 需 ¥${fmtMoney(r.goal3)}` : '提前关门 · 本局不评级'}</small></div>` : ''}
    ${r.record ? '<div class="run-record">新纪录！</div>' : `<p class="best">最高纪录 ¥${fmtMoney(r.best)}${r.best > r.score ? ` · 差 ¥${fmtMoney(r.best - r.score)}` : ''}</p>`}
    <p class="run-stats">洗了 ${r.cars} 辆 · 最高连洗 ${r.bestFlow} · 差评 ${r.lost}/3</p>
    ${chips ? `<div class="perk-row">${chips}</div>` : ''}
    ${r.unlock ? `<p class="run-unlock">解锁新强化：${r.unlock.icon} <b>${r.unlock.name}</b>，下一局能抽到</p>` : ''}
    <div class="btn-row"><button class="btn ghost" data-act="runHome">回到店铺</button><button class="btn primary" data-act="runAgain">再来一局</button></div></div>`;
}

// The ways to play side by side; the current one is highlighted.
function versionButtons() {
  const cur = playVersion();
  return `<div class="btn-row ver-row">${PLAY_VERSIONS.map((v) => `<button class="btn ${v.id === cur ? 'primary' : 'ghost'}" data-act="setVersion" data-arg="${v.id}">${v.short}</button>`).join('')}</div>`;
}

export function pauseHTML() {
  const v = playVersion();
  if (v === 'v8') return `<div class="pause"><h2>街坊会等你</h2><p>已完成的委托会保留。中途回店后，这份委托从第一辆车重新开始。</p><div class="btn-col"><button class="btn primary wide" data-act="closeModal">继续帮忙</button><button class="btn ghost wide" data-act="quitDay">回到店里</button><button class="btn ghost wide" data-act="settings">设置</button></div><p class="ver-note">玩法版本（独立存档）</p>${versionButtons()}</div>`;
  const back = v === 'v5' ? '回到关卡页' : '回到店铺';
  const cost = v === 'v4' || v === 'v7' ? '这局不算' : v === 'v5' ? '本关不算' : '本日进度不保存';
  return `<div class="pause"><h2>暂停中</h2><p>洗到一半的车会乖乖等你。</p>
    <div class="btn-col"><button class="btn primary wide" data-act="closeModal">继续洗车</button></div>
    <p class="ver-note">${versionLink() ? '玩法版本（每种有自己的存档，切换会打开那一版，今天的进度不保存）' : '玩法版本（工位数从下一天开始变）'}</p>${versionButtons()}
    <div class="btn-col"><button class="btn ghost wide" data-act="settings">设置</button><button class="btn ghost wide" data-act="quitDay">${back}（${cost}）</button></div></div>`;
}

export function confirmHTML(text, yesAct, yes = '确定') {
  return `<div class="confirm"><h2>确定吗？</h2><p>${text}</p><div class="btn-row"><button class="btn ghost" data-act="closeModal">取消</button><button class="btn danger" data-act="${yesAct}">${yes}</button></div></div>`;
}

// The artifact viewer blocks downloads, so that build relies on long-press / screenshot instead.
const CAN_DOWNLOAD = import.meta.env.MODE !== 'artifact';
const SAVE_HINT = CAN_DOWNLOAD ? '手机上长按图片即可保存。' : '手机上长按图片保存，或直接截图。';

export function shareHTML(url) {
  return `<div class="share"><span class="kicker">发给朋友看看这辆车有多脏</span><h2>炫耀图</h2><img class="share-img" src="${url}" alt="洗车前后对比图"/>
    <p class="share-note">${SAVE_HINT}正式版接入 <b>wx.shareAppMessage / tt.shareAppMessage</b>，一键分享到群聊或发抖音。</p>
    <div class="btn-row"><button class="btn ghost" data-act="closeModal">关闭</button>${CAN_DOWNLOAD ? `<a class="btn primary" download="泡泡车行-洗车前后.png" href="${url}">保存图片</a>` : ''}</div></div>`;
}

export function adHTML() {
  return `<div class="adsim"><div class="ad-spin"></div><b>激励视频广告位</b><small>正式版接入微信 / 抖音广告组件<br/>演示中 1.5 秒后自动发放奖励</small></div>`;
}

// ---------------------------------------------------------------- v5: level select & result
//
// v5 has no "days": the 30 levels are the whole game. Summaries come from v5.js:progressSummary(),
// which reads an independent localStorage key so v1–v4 saves stay untouched.

/** The 30 hand-authored levels, grouped in 5 zones gated by cumulative stars. */
export function levelSelectHTML(sum) {
  const zones = sum.zones.map((z) => {
    const levels = sum.levels.filter((L) => L.zone === z.id);
    const got = levels.reduce((n, L) => n + L.stars, 0);
    const cards = levels.map((L) => {
      // Defensive clamp: v5.js:progress() already sanitises localStorage, but a caller can pass
      // a hand-built summary. '★'.repeat(-4) throws RangeError and used to white-screen boot.
      const got3 = Math.max(0, Math.min(3, Math.round(Number(L.stars) || 0)));
      const stars = `<span class="ls-stars">${'★'.repeat(got3)}<s>${'★'.repeat(3 - got3)}</s></span>`;
      const cls = `ls-card${L.unlocked ? '' : ' locked'}${got3 === 3 ? ' perfect' : ''}`;
      return `<button class="${cls}" data-act="level" data-arg="${L.id}" ${L.unlocked ? '' : 'disabled'}>
        <b class="ls-no">${String(L.id).padStart(2, '0')}</b>
        <span class="ls-body"><small>${L.rule}</small><em>${CARS[L.type]?.name || ''} · 标准杆 ${L.par} 笔${L.best ? ` · 最少 ${L.best}` : ''}</em>${stars}</span>
        ${L.unlocked ? '' : `<span class="ls-lock">${ICON.lock}</span>`}
      </button>`;
    }).join('');
    const gate = z.open
      ? `本区 ${got} / 18 ★ · 已过的关可重复挑战`
      : `累计 ${z.need} ★ 解锁（当前 ${sum.stars} ★）`;
    return `<section class="ls-zone${z.open ? '' : ' closed'}">
      <header><b>${z.id} · ${z.name}</b><small>${gate}</small></header>
      <div class="ls-grid">${cards}</div>
    </section>`;
  }).join('');
  return `<div class="level-select">
    <div class="sheet-head"><span class="kicker">画一笔，松手，水会自己走完</span><h2>选择关卡</h2>
      <div class="ls-total">${ICON.star}<b>${sum.stars}</b><small>/ 90 累计星星</small></div>
      <button class="ls-close" data-act="levelClose" aria-label="回到店铺">×</button></div>
    <p class="ls-note">不超过标准杆 = 3 ★，多 1 笔 = 2 ★，多 2 笔 = 1 ★。先想好起笔和落笔，比洗得快更重要。</p>
    ${sum.nextUnlock
      ? `<p class="ls-tip">下一个能力 <b>${sum.nextUnlock.name}</b>：${sum.nextUnlock.desc} · 还差 <b>${sum.nextUnlock.left} ★</b>，回旧关补星就能解锁</p>`
      : '<p class="ls-tip">能力已全部解锁 · 回旧关刷三星记录</p>'}
    ${zones}
    <button class="btn ghost wide" data-act="levelClose">回到店铺</button>
  </div>`;
}

/** One level's result. "Next" is only offered when the next level is actually unlocked. */
export function levelResultHTML(r) {
  const stars = `<span class="stars">${'★'.repeat(r.stars)}<s>${'★'.repeat(3 - r.stars)}</s></span>`;
  const over = r.used - r.par;
  const verdict = over <= 0 ? '标准杆以内' : `比标准杆多 ${over} 笔`;
  return `<div class="level-result">
    <div class="sheet-head"><span class="kicker">第 ${r.id} 关 · ${verdict}</span>
      <h2>${r.stars === 3 ? '完美规划！' : r.stars === 2 ? '洗干净啦' : '过关'}</h2>${stars}</div>
    <div class="res-grid">
      <div><b>${r.used}</b><span>本局笔数</span></div>
      <div><b>${r.par}</b><span>标准杆</span></div>
      <div><b>${r.best}</b><span>历史最少</span></div>
      <div><b>${r.totalStars}</b><span>累计星星</span></div>
    </div>
    <p class="ls-note">本关规则：${r.rule}</p>
    ${(r.levelUps || []).length ? `<p class="ls-tip">店铺升到 <b>Lv.${r.levelUps[r.levelUps.length - 1]}</b>！回店铺升级工具，再来旧关补星会更省笔。</p>` : ''}
    ${r.stars === 3 ? '' : `<p class="ls-tip">试试让一笔顺路带走两片污渍；解锁的新笔法也能回旧关补星。</p>`}
    <div class="btn-col">
      ${r.nextUnlocked && r.id < 30 ? '<button class="btn primary wide" data-act="levelNext">下一关 →</button>' : ''}
      <button class="btn ghost wide" data-act="levelReplay">再挑战一次（同一辆车）</button>
      <button class="btn ghost wide" data-act="levelSelect">关卡页 · 回旧关补星</button>
    </div>
  </div>`;
}

