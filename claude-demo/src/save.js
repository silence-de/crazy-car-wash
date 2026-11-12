// Persistent progress (localStorage) plus the numbers derived from it.
import { UPGRADES, TOOLS, CARS, TASK_POOL, TUNING, xpForLevel, apprenticeRate } from './config.js';
import { todayKey, hashStr, Rng } from './util.js';

// A version opened from its own link (?v=1 ... ?v=8) keeps its own save, so comparing them starts
// each one from day 1; without the parameter the original save is used.
const VERSION_LINK = (() => {
  try {
    const v = new URLSearchParams(location.search).get('v');
    return ['1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(v) ? v : null;
  } catch {
    return null;
  }
})();
const KEY = VERSION_LINK ? `bubblebay.claude.v1.play${VERSION_LINK}` : 'bubblebay.claude.v1';
/** True when the page was opened from a version's own link (and so plays that version's own save). */
export const versionLink = () => VERSION_LINK !== null;

export const DIRT_UNLOCK = { mud: 1, leaf: 1, sticker: 2, caked: 2, poop: 3, ladybug: 3, oil: 4, dull: 5 };
export const FEATURE_UNLOCK = { requests: 4, lost: 5, golden: 7, vip: 9, events: 3 };

export function freshSave() {
  return {
    v: 1,
    coins: 0,
    xp: 0,
    level: 1,
    day: 1,
    upgrades: {},
    seen: {},
    album: { cars: {}, golden: {}, species: {}, items: {} },
    claimed: {},
    stats: { cars: 0, perfect: 0, stickers: 0, poops: 0, treasures: 0, rush: 0, leaves: 0, waxed: 0, earned: 0, bestCombo: 0, days: 0, lost: 0 },
    daily: { key: '', tasks: [], progress: {}, claimed: [], bonus: false },
    settings: { music: true, sfx: true, vibrate: true, version: 'v4' },
    props: { time: 0, bomb: 0, rush: 0, calm: 0 },
    ads: { key: '', n: 0 },
    lastFail: null,
    dayStars: {},
    lastSeen: Date.now(),
    offlineFrom: Date.now(),
  };
}

function merge(base, data) {
  for (const k of Object.keys(data || {})) {
    if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) && data[k] && typeof data[k] === 'object' && !Array.isArray(data[k])) merge(base[k], data[k]);
    else base[k] = data[k];
  }
  return base;
}

export const store = {
  s: freshSave(),
  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) this.s = merge(freshSave(), JSON.parse(raw));
    } catch {
      this.s = freshSave();
    }
    return this.s;
  },
  save() {
    try {
      this.s.lastSeen = Date.now();
      localStorage.setItem(KEY, JSON.stringify(this.s));
    } catch {
      /* storage can be unavailable in private mode; progress then lives for this session only */
    }
  },
  // Restore progress handed back by the artifact viewer after a republish.
  hydrate(data) {
    if (data && typeof data === 'object') this.s = merge(freshSave(), data);
    return this.s;
  },
  reset() {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
    this.s = freshSave();
  },
};

export const S = () => store.s;
export const upg = (id) => store.s.upgrades[id] || 0;
export const level = () => store.s.level;
export const toolUnlocked = (id) => (TOOLS.find((t) => t.id === id)?.unlock || 99) <= store.s.level;
export const carUnlocked = (id) => CARS[id].unlock <= store.s.level;
export const dirtUnlocked = (k) => (DIRT_UNLOCK[k] || 99) <= store.s.level;
export const featureUnlocked = (k) => (FEATURE_UNLOCK[k] || 99) <= store.s.level;

export function toolStats() {
  const rushLv = upg('rush');
  return {
    waterR: 28 * (1 + 0.08 * upg('nozzle')),
    waterRate: 7.5 * (1 + 0.12 * upg('pump')),
    foamR: 30 * (1 + 0.15 * upg('foamer')),
    foamRate: 3.4 * (1 + 0.15 * upg('foamer')),
    scraperR: 18,
    blade: 1 + 0.3 * upg('blade'),
    polishR: 34,
    polishRate: 3.4 * (1 + 0.25 * upg('motor')),
    rushTime: 6 + rushLv,
    rushFill: 1 + 0.1 * rushLv,
  };
}

/** The ways to play, kept side by side for comparison (docs/game-design-v0.8-v4-rebalance.md). */
export const PLAY_VERSIONS = [
  { id: 'v1', name: '拖动洗车', short: 'v1 拖动' },
  { id: 'v2', name: '泡泡喷头', short: 'v2 喷头' },
  { id: 'v3', name: '经营 · 老板出手', short: 'v3 经营' },
  { id: 'v4', name: '洗车肉鸽', short: 'v4 肉鸽' },
  { id: 'v5', name: '一笔洗净 · 关卡制', short: 'v5 一笔' },
  { id: 'v6', name: '水路设计 · 离散导流', short: 'v6 水路' },
  { id: 'v7', name: '洗车肉鸽 · 平衡调优', short: 'v7 调优' },
  { id: 'v9', name: '员工肉鸽 · 试营业', short: 'v9 员工' },
  { id: 'v8', name: '街坊洗车店 · 社区篇', short: 'v8 街坊' },
];
export const playVersion = () => (PLAY_VERSIONS.some((v) => v.id === store.s.settings.version) ? store.s.settings.version : 'v4');
/** True for the two versions that play the roguelite run (v4 and its rebalanced v7). */
export const isRogueVersion = (v = playVersion()) => v === 'v4' || v === 'v7';
/** True only for the v4-based rebalance: new numbers, stronger water-jet feedback. */
export const isTunedVersion = (v = playVersion()) => v === 'v7';

// v3 opens with two bays (the boss plus one employee); the two bay upgrades add the third and fourth.
// Roguelite runs always have one bay: the build is the point, not juggling cars.
export const bayCount = () => (isRogueVersion() || playVersion() === 'v8' ? 1 : (playVersion() === 'v3' ? 2 : 1) + upg('bay2') + upg('bay3'));
export function helperRate() {
  return upg('bay2') ? TUNING.helperBase + TUNING.helperPerApprentice * upg('apprentice') : 0;
}

export function addProps(gift) {
  const p = store.s.props;
  for (const [k, n] of Object.entries(gift || {})) p[k] = (p[k] || 0) + n;
}

export function useProp(id) {
  const p = store.s.props;
  if (!p[id]) return false;
  p[id]--;
  return true;
}

// Rewarded-ad budget per calendar day (the demo only simulates the ad).
export const AD_DAILY = 12;
export function adsLeft() {
  const a = store.s.ads;
  if (a.key !== todayKey()) {
    a.key = todayKey();
    a.n = 0;
  }
  return Math.max(0, AD_DAILY - a.n);
}
export function noteAd() {
  adsLeft();
  store.s.ads.n++;
}

export function econ() {
  const s = store.s;
  return {
    priceMul: (1 + 0.1 * upg('neon')) * (1 + 0.04 * (s.level - 1)),
    tipMul: 1 + 0.15 * upg('coffee'),
    patienceMul: 1 + 0.2 * upg('sofa'),
  };
}

export function addCoins(n) {
  store.s.coins += Math.round(n);
  if (n > 0) {
    store.s.stats.earned += Math.round(n);
    track('earned', Math.round(n));
  }
}

// Returns the list of levels reached by this XP gain.
export function addXP(n) {
  const s = store.s;
  s.xp += Math.round(n);
  const gained = [];
  while (s.xp >= xpForLevel(s.level + 1)) {
    s.level++;
    gained.push(s.level);
  }
  return gained;
}

export function xpProgress() {
  const s = store.s;
  const a = xpForLevel(s.level);
  const b = xpForLevel(s.level + 1);
  return { cur: s.xp - a, need: b - a, frac: (s.xp - a) / (b - a) };
}

// ---------------------------------------------------------------- daily tasks

export function ensureDaily() {
  const s = store.s;
  const key = todayKey();
  if (s.daily.key === key && s.daily.tasks.length) return s.daily;
  const rng = new Rng(hashStr(key) ^ 0x5bd1e995);
  const pool = TASK_POOL.filter((t) => !t.needs || dirtUnlocked(t.needs));
  rng.shuffle(pool);
  const tier = Math.min(2, Math.floor((s.level - 1) / 3));
  s.daily = {
    key,
    tasks: pool.slice(0, 3).map((t) => ({ id: t.id, stat: t.stat, n: t.ns[tier], max: !!t.max, reward: 40 + 25 * tier + rng.int(0, 4) * 5 })),
    progress: {},
    claimed: [],
    bonus: false,
  };
  store.save();
  return s.daily;
}

export function track(stat, n = 1) {
  const s = store.s;
  if (s.daily.key !== todayKey()) ensureDaily();
  const t = s.daily.tasks.find((x) => x.stat === stat);
  if (!t) return;
  if (t.max) s.daily.progress[stat] = Math.max(s.daily.progress[stat] || 0, n);
  else s.daily.progress[stat] = (s.daily.progress[stat] || 0) + n;
}

export function taskState(t) {
  const s = store.s;
  const p = Math.min(t.n, s.daily.progress[t.stat] || 0);
  return { p, done: p >= t.n, claimed: s.daily.claimed.includes(t.id) };
}

export function claimableTasks() {
  const d = ensureDaily();
  let n = d.tasks.filter((t) => {
    const st = taskState(t);
    return st.done && !st.claimed;
  }).length;
  if (!d.bonus && d.tasks.every((t) => taskState(t).claimed)) n++;
  return n;
}

// ---------------------------------------------------------------- upgrades

export function upgradeInfo(u) {
  const lv = upg(u.id);
  const locked = u.unlock > store.s.level;
  const maxed = lv >= u.max;
  const cost = maxed ? 0 : Math.round((u.base * Math.pow(u.growth, lv)) / 5) * 5;
  return { lv, locked, maxed, cost, affordable: !locked && !maxed && store.s.coins >= cost };
}

export function affordableUpgrades() {
  return UPGRADES.filter((u) => upgradeInfo(u).affordable).length;
}

// ---------------------------------------------------------------- offline income

export function offlineEarnings(now = Date.now()) {
  const s = store.s;
  const lv = upg('apprentice');
  if (!lv || !Number.isFinite(now)) return null;
  // A tampered / NaN timestamp used to slip through every guard and write NaN into the wallet.
  const a = Number.isFinite(s.offlineFrom) ? s.offlineFrom : 0;
  const b = Number.isFinite(s.lastSeen) ? s.lastSeen : 0;
  const from = Math.max(a || b, b - 1);
  const ms = Math.min(8 * 3600e3, Math.max(0, now - from));
  if (!Number.isFinite(ms) || ms < 3 * 60e3) return null;
  const amount = Math.round((apprenticeRate(lv) * ms) / 3600e3);
  if (!Number.isFinite(amount) || amount < 5) return null;
  return { ms, amount, cars: Math.max(1, Math.round(ms / 60e3 / 9)) };
}
