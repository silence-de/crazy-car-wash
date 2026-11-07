// v5 level data. Pure data only: no imports, no DOM, no localStorage at module load.
// wash.js imports this transitively, and packages/core/test/day-parity.test.ts imports wash.js
// under a Node DOM stand-in -- so touching document/window/localStorage here would break 151 tests.
//
// Spec: docs/game-design-v0.7-v5-web-demo.md (chapter 4 = the 30-level table, chapter 3 = params).
// Every par / tuning value below is a first-pass design assumption (🔬 in the spec), pending playtest.

/** A complete WashCar plan; only the interesting fields need to be overridden per level. */
const P = (o = {}) => ({
  mud: 0.8,
  leaves: 0,
  stickers: 0,
  caked: 0,
  poop: 0,
  oil: 0,
  ladybugs: 0,
  dull: false,
  treasures: [],
  ...o,
});

/**
 * Fixed, replay-safe cleaning stats. MUST NOT depend on store.s.upgrades: toolStats() would make
 * each stroke stronger as the player buys upgrades, which silently invalidates every par.
 *
 * These are NOT the level-1 baseline of save.js:toolStats(). v1-v4 spray for as long as the
 * player keeps a finger down; v5 replays one stroke in 0.6-1.2 s. With the baseline radius
 * (28 px) and rate (7.5) a stroke covers only a narrow band: a 30-level automated playtest
 * measured 15/30 levels being force-cleaned by the budget fallback and 23/30 stuck at 1 star,
 * which also deadlocked progress at the B-zone star gate. Widening the band and raising the
 * per-stroke power compensates for that lost spray time.
 *
 * Calibrated 2026-11-07 by claude-demo/scripts/playtest-v5.cjs (see docs/playtest-v5-*.md).
 * Robot play only -- the values still need a human pass on real phones.
 */
export const V5_STATS = {
  // Target: ONE stroke cleans a meaningful REGION of the car (roughly 1/4 - 1/6), so a level
  // is 3-12 decisions. Calibration history (scripts/playtest-v5.cjs, 30-level runs):
  //   v1 baseline (28 px / 7.5)  -> 15/30 force-finished, 23/30 one star, B-zone deadlock.
  //   first fix   (70 px / 30)   -> 8.27 strokes, 13/30 three stars, 4 forced.
  //   normalised  (70 px / 30 + 1.45x band / 1.8x power on big cars) -> 3.87 strokes,
  //       29/30 three stars, level 19/22 cleaned in ONE stroke: par became meaningless.
  //   THIS pass reduces the band and rate again while keeping the long-path and segmented-car
  //   fixes, so the robot's reasoned play lands near par and a human has room to improve.
  waterR: 52,
  waterRate: 18,
  foamR: 52,
  foamRate: 9,
  // A scraper stroke used to remove ~0.05 of a sticker/caked cluster, so sticker levels needed
  // 5-6 identical scrapes with no decision -- the exact chore v5 was meant to remove. Widen the
  // blade to the water band so one stroke clears a whole cluster (still needs a tool decision).
  scraperR: 50,
  blade: 2.8,
  // `dull` is a WHOLE-CAR layer, not a local stain: a water-width band would need 10+ repeats
  // with no decision, so polish stays wider than water. Still far below the earlier 170 px
  // (which polished an entire limo in one stroke).
  polishR: 80,
  polishRate: 20,
  rushTime: 6,
  rushFill: 1,
};

/** All v5 numbers live here so a playtest can retune them in one file. 🔬 = unvalidated. */
export const V5_TUNING = {
  progressKey: 'bubblebay.v5.progress',
  tapMs: 320,           // nozzle.js:13
  tapSlop: 14,          // nozzle.js:14
  samplePx: 8,          // polyline resampling, keeps applyTool's 48-step cap safe
  strokeMinSec: 0.6,    // 🔬
  strokeMaxSec: 1.2,    // 🔬
  // A stroke drawn from roof to bumper is ~450-550 screen px on a 390x844 viewport. The old
  // 330 px cap silently truncated every long stroke, so the car's lower half never got washed no
  // matter where the player aimed -- the number one cause of the inverted A-zone difficulty.
  maxPathPx: 520,
  // ONE source of truth for the verb multipliers. commit() (the real stroke) and draw() (the
  // pre-lift coverage preview) must use the same numbers; a 2026-11-07 re-audit caught the
  // preview still drawing 1.8x wide while the stroke played 1.3x wide -- a lying preview.
  wideMul: 1.3,         // 'wide' verb: radius multiplier
  foamWideMul: 1.35,    // 'slowfoam' verb: foam radius multiplier
  widePathMul: 1.25,    // 'wide' verb: max path length multiplier
  budgetExtra: 4,       // 🔬 strokes above par before auto-finish
  budgetEarly: 5,       // 🔬 first 6 levels are gentler
  earlyLevels: 6,
  // sweepUp() marks every clean part done. At 0.90 it gifted a free stroke on ~half the levels,
  // which is why D/E buses finished in 2-3 strokes. 0.94 keeps the "don't hunt the last speck"
  // safety net without replacing a real decision.
  sweepAt: 0.94,        // car.progress() >= this -> sweepUp() instead of hunting the last 6%
  sweepAtDryer: 0.88,   // 'dryer' verb sweeps earlier (star upgrade makes old levels cheaper)
  starPar: 0,           // <= par -> 3 stars
  star2: 1,             // par + 1 -> 2 stars (anything above is 1 star)
  // work0 ranges 1384..9601 across the 30 levels, so a fully fixed band makes par track dirt
  // mass instead of the teaching curve. Normalise GENTLY: the first attempt (1.45x band / 1.8x
  // power) overshot so far that a single stroke cleaned a whole bus. These caps only keep the
  // largest cars within reach of their par; they must never make a stroke cover the whole car.
  // Calibrated 2026-11-07 with scripts/playtest-v5.cjs; see docs/playtest-v5-2026-11-07.md.
  refWork: 2800,
  // A full-scale test with these at 1 (no boost at all) made level 22 regress to 14 strokes
  // with SEVEN zero-gain strokes: the centre band was clean but the 52 px radius could not
  // reach the remaining edge grime, so the bot kept re-washing the same strip. That is a worse
  // experience than a slightly flat difficulty curve. Keep the gentle boost; the inverted curve
  // is a CONTENT problem (plan/type per zone), to be fixed by re-balancing the 30-level table
  // after a designer pass, not by silently weakening the tools.
  maxBandScale: 1.18,   // radius multiplier at high dirt load (sqrt curve)
  maxPowerScale: 1.25,  // cleaning-rate multiplier at high dirt load (linear curve)
};

/**
 * Zones. `need` is the cumulative star count required to OPEN the zone (chapter 4.4 of the spec).
 * Inside a zone, level n unlocks level n+1 by clearing it (>= 1 star), keeping the teaching order.
 * `verb` is granted automatically on entering the zone so its levels are always playable.
 */
// `need` = cumulative stars required to open the zone. The ORIGINAL gates (8/18/30/44)
// assumed ~2 stars per level and deadlocked real play: a 1-star player clears A with 6 stars,
// cannot enter B, and cannot earn stars because replaying was the only way to improve them.
// The new gates equal "every previous level cleared with 1 star", so any player who keeps
// clearing levels can always continue. Replaying for stars still pays off via V5_VERBS
// (fold at 12 stars, dryer at 60) and via three-star records on old levels.
export const ZONES = [
  { id: 'A', name: '小区', from: 1, to: 6, need: 0, verb: 'straight' },
  { id: 'B', name: '工地', from: 7, to: 12, need: 6, verb: 'scraper' },
  { id: 'C', name: '菜市场', from: 13, to: 18, need: 12, verb: 'foam' },
  { id: 'D', name: '公园', from: 19, to: 24, need: 18, verb: 'wide' },
  { id: 'E', name: '车展', from: 25, to: 30, need: 24, verb: 'polish' },
];

/**
 * Verbs = "a new thing one stroke can do", not +X% numbers.
 * Main-line verbs are granted by zone; extras come from stars or the existing shop upgrades.
 * Extras are what make OLD levels easier to three-star (retroactive achievement).
 */
export const V5_VERBS = [
  { id: 'straight', name: '直喷', desc: '基础水枪一笔', unlock: { zone: 'A' } },
  { id: 'scraper', name: '刮刀笔', desc: '一笔处理小广告 / 干泥块', unlock: { zone: 'B' } },
  { id: 'foam', name: '泡沫笔', desc: '铺泡沫，下一笔冲掉鸟屎 / 油污', unlock: { zone: 'C' } },
  { id: 'wide', name: '扇喷／宽笔', desc: '笔宽 ×1.3、路径更长，适合长平顶', unlock: { zone: 'D' } },
  { id: 'polish', name: '抛光笔', desc: '一笔处理氧化车漆', unlock: { zone: 'E' } },
  { id: 'fold', name: '折线笔', desc: '一笔可画折线（默认只允许近似直线）', unlock: { stars: 12 } },
  // Shop upgrades must actually change what a stroke can do: v5 uses frozen V5_STATS, so a
  // +% water radius in the shop would silently invalidate every par. Each of these four verbs
  // is applied in v5.js (see applyVerbs / draw / settle) and lowers the reachable stroke count.
  { id: 'prewash', name: '预洗', desc: '出手前圈出最脏的一处，少画冤枉笔', unlock: { upgrade: 'nozzle', lv: 2 } },
  { id: 'slowfoam', name: '缓干泡沫', desc: '泡沫笔铺得更宽，一次盖住更多污渍', unlock: { upgrade: 'foamer', lv: 1 } },
  { id: 'warm', name: '温水', desc: '干泥块一笔即软化，不用先刮', unlock: { upgrade: 'pump', lv: 3 } },
  { id: 'dryer', name: '吹风机', desc: '洗到 88% 就自动收尾，省最后一笔', unlock: { stars: 60 } },
];

/**
 * The 30-level hand-authored rhythm table (spec chapter 4.3).
 * `seed` is derived as 1000 + id, so replaying / undoing reproduces the exact same car.
 * `paint` is always a valid entry of CARS[type].paints; `species` a valid SPECIES key.
 */
export const LEVELS = [
  { id: 1, zone: 'A', type: 'mini', plan: P({ mud: 0.5 }), rule: '从车顶往下画一笔，看水自己走完；没洗净就再补一笔', par: 5, teach: '教', verb: '直喷', paint: 'coral', species: 'cat' },
  { id: 2, zone: 'A', type: 'sedan', plan: P({ mud: 0.58 }), rule: '两片泥，试着一笔连起来', par: 4, teach: '练', verb: '—', paint: 'cherry', species: 'dog' },
  { id: 3, zone: 'A', type: 'taxi', plan: P({ mud: 0.62, leaves: 3 }), rule: '落叶顺路带走，别单独为它多画一笔', par: 5, teach: '练', verb: '—', paint: 'lemon', species: 'duck' },
  { id: 4, zone: 'A', type: 'mini', plan: P({ mud: 0.7, leaves: 2 }), rule: '先上后下，同一笔别来回折', par: 5, teach: '变', verb: '折线笔（星数）', paint: 'mint', species: 'rabbit' },
  { id: 5, zone: 'A', type: 'sedan', plan: P({ mud: 0.75, leaves: 4 }), rule: '车顶和车侧分两笔，别横着切', par: 5, teach: '变', verb: '—', paint: 'navy', species: 'bear' },
  { id: 6, zone: 'A', type: 'taxi', plan: P({ mud: 0.85, leaves: 5 }), rule: '按标准杆收工（本区小考）', par: 4, teach: '考', verb: '—', paint: 'lemon', species: 'pig' },

  { id: 7, zone: 'B', type: 'pickup', plan: P({ mud: 0.9, stickers: 3 }), rule: '小广告要用刮刀笔，水冲不掉', par: 7, teach: '教', verb: '刮刀笔（自动）', paint: 'red', species: 'dog' },
  { id: 8, zone: 'B', type: 'suv', plan: P({ mud: 1.0, caked: 2 }), rule: '干泥块先刮碎，再一笔冲掉', par: 5, teach: '练', verb: '—', paint: 'green', species: 'fox' },
  { id: 9, zone: 'B', type: 'pickup', plan: P({ mud: 1.0, stickers: 4, caked: 2 }), rule: '刮刀笔只能走直线，先想好起笔', par: 7, teach: '练', verb: '—', paint: 'teal', species: 'cat' },
  { id: 10, zone: 'B', type: 'suv', plan: P({ mud: 1.1, caked: 4, leaves: 3 }), rule: '干泥块挡路：绕开它，还是先刮？', par: 7, teach: '变', verb: '温水（商店）', paint: 'cream', species: 'koala' },
  { id: 11, zone: 'B', type: 'pickup', plan: P({ mud: 1.2, stickers: 5, caked: 3 }), rule: '货箱那块泥最厚，留到最后一笔', par: 9, teach: '变', verb: '—', paint: 'orange', species: 'bear' },
  { id: 12, zone: 'B', type: 'tractor', plan: P({ mud: 1.4, caked: 5, stickers: 4 }), rule: '按标准杆收工（本区小考）', par: 7, teach: '考', verb: '—', paint: 'green', species: 'pig' },

  { id: 13, zone: 'C', type: 'van', plan: P({ mud: 0.9, poop: 2 }), rule: '鸟屎要先铺泡沫，下一笔才冲得掉', par: 6, teach: '教', verb: '泡沫笔（自动）', paint: 'white', species: 'panda' },
  { id: 14, zone: 'C', type: 'icecream', plan: P({ mud: 1.0, oil: 1 }), rule: '油污没泡沫几乎冲不动：先铺泡沫，下一笔冲', par: 4, teach: '练', verb: '—', paint: 'pink', species: 'rabbit' },
  { id: 15, zone: 'C', type: 'scooter', plan: P({ mud: 0.8, poop: 3, leaves: 4 }), rule: '两笔一组：泡沫笔 + 冲水笔', par: 6, teach: '练', verb: '—', paint: 'sky', species: 'hamster' },
  { id: 16, zone: 'C', type: 'van', plan: P({ mud: 1.1, oil: 2, poop: 2 }), rule: '顺序错了要多两笔，先想再画', par: 6, teach: '变', verb: '缓干泡沫（商店）', paint: 'sky', species: 'duck' },
  { id: 17, zone: 'C', type: 'icecream', plan: P({ mud: 1.1, oil: 2, stickers: 3 }), rule: '泡沫、刮刀、冲水，三笔别乱序', par: 8, teach: '变', verb: '—', paint: 'mint', species: 'frog' },
  { id: 18, zone: 'C', type: 'van', plan: P({ mud: 1.2, poop: 3, oil: 2, caked: 2 }), rule: '按标准杆收工（本区小考）', par: 9, teach: '考', verb: '—', paint: 'lemon', species: 'penguin' },

  { id: 19, zone: 'D', type: 'bus', plan: P({ mud: 1.2, leaves: 6 }), rule: '长车分两段：前半段洗完会往前挪', par: 6, teach: '教', verb: '扇喷／宽笔（自动）', paint: 'bus', species: 'bear' },
  { id: 20, zone: 'D', type: 'vintage', plan: P({ mud: 1.1, dull: true }), rule: '先把泥冲净，再用抛光笔提亮氧化车漆', par: 4, teach: '练', verb: '—', paint: 'cream', species: 'cat' },
  { id: 21, zone: 'D', type: 'firetruck', plan: P({ mud: 1.3, caked: 3, leaves: 5 }), rule: '梯子那一段单独留一笔', par: 9, teach: '练', verb: '—', paint: 'red', species: 'dog' },
  { id: 22, zone: 'D', type: 'bus', plan: P({ mud: 1.25, ladybugs: 3 }), rule: '小瓢虫会自己飞走，别为它多画一笔', par: 6, teach: '变', verb: '预洗（商店）', paint: 'bus', species: 'duck' },
  { id: 23, zone: 'D', type: 'vintage', plan: P({ mud: 1.2, dull: true, oil: 1 }), rule: '抛光前先把泥和泡沫都冲干净', par: 5, teach: '变', verb: '—', paint: 'teal', species: 'fox' },
  { id: 24, zone: 'D', type: 'firetruck', plan: P({ mud: 1.35, caked: 4, dull: true, leaves: 6 }), rule: '按标准杆收工（本区小考）', par: 10, teach: '考', verb: '—', paint: 'red', species: 'panda' },

  { id: 25, zone: 'E', type: 'limo', plan: P({ mud: 1.2, dull: true, oil: 1 }), rule: '先冲净泥和泡沫，最后一笔抛光', par: 6, teach: '教', verb: '抛光笔（自动）', paint: 'black', species: 'penguin' },
  { id: 26, zone: 'E', type: 'convertible', plan: P({ mud: 1.0, stickers: 4, poop: 2 }), rule: '敞篷车顶窄，竖着一笔更划算', par: 9, teach: '练', verb: '—', paint: 'red', species: 'rabbit' },
  { id: 27, zone: 'E', type: 'tractor', plan: P({ mud: 1.5, caked: 6, oil: 2 }), rule: '最脏的车：先规划，别急着画', par: 11, teach: '练', verb: '—', paint: 'red', species: 'pig' },
  { id: 28, zone: 'E', type: 'limo', plan: P({ mud: 1.3, dull: true, poop: 3, stickers: 4 }), rule: '泡沫 → 刮 → 冲，三笔链别断', par: 11, teach: '变', verb: '吹风机（星数）', paint: 'white', species: 'koala' },
  { id: 29, zone: 'E', type: 'firetruck', plan: P({ mud: 1.4, caked: 5, oil: 2, ladybugs: 3 }), rule: '规则叠加：顺序 + 绕开车窗', par: 11, teach: '变', verb: '—', paint: 'red', species: 'frog' },
  { id: 30, zone: 'E', type: 'limo', plan: P({ mud: 1.5, caked: 5, stickers: 5, oil: 2, poop: 3, dull: true, leaves: 6 }), rule: '终考：按标准杆收工，全部规则都算', par: 17, teach: '考', verb: '—', paint: 'black', species: 'hamster' },
];

export const levelById = (id) => LEVELS[Math.max(0, Math.min(LEVELS.length - 1, id - 1))];
export const zoneOf = (id) => ZONES.find((z) => id >= z.from && id <= z.to) || ZONES[0];
export const levelSeed = (id) => 1000 + id;

/** Cumulative stars from a progress object shaped { [id]: { stars, bestStrokes, plays } }. */
export function totalStars(progress) {
  let n = 0;
  for (const key of Object.keys(progress || {})) n += Math.max(0, Number(progress[key]?.stars) || 0);
  return n;
}

/** True when a level is playable: zone star gate passed AND the previous level in the zone was cleared. */
export function isUnlocked(id, progress) {
  const z = zoneOf(id);
  if (totalStars(progress) < z.need) return false;
  if (id === z.from) return true;
  return !!progress?.[id - 1]?.stars;
}

/** Verb ids available to the player right now (zone grants + star gates + shop upgrades). */
export function unlockedVerbs(progress, upgrades = {}) {
  const stars = totalStars(progress);
  const clearedZones = new Set(ZONES.filter((z) => stars >= z.need).map((z) => z.id));
  return V5_VERBS.filter((v) => {
    const u = v.unlock || {};
    if (u.zone) return clearedZones.has(u.zone);
    if (u.stars) return stars >= u.stars;
    if (u.upgrade) return (upgrades[u.upgrade] || 0) >= u.lv;
    return true;
  }).map((v) => v.id);
}
