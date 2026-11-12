// The car-wash roguelite's numbers, kept in one place so v4 and v7 play the SAME game with two
// different balance sheets. V4 is a verbatim transcription of the constants that used to live in
// rogue.js: tuningFor('v4') must reproduce the original run exactly. V7 only changes numbers and
// pacing -- no new mechanics, no new scene, no new controls.
//
// Pure data + pure functions: Node-safe, so the balance checker and the parity suite can import it.

/** A dirt type that ramps in smoothly instead of switching on at one hard threshold. */
const ramp = (c0, c1, n0, n1) => (p) => ({
  chance: c0 + (c1 - c0) * p,
  n: [n0, Math.max(n0, Math.round(n0 + (n1 - n0) * p))],
});
/** v4's original on/off gates, transcribed so the old curve is bit-for-bit the same. */
const gate = (on, chance, n0, n1) => (p) => (p > on ? { chance, n: [n0, n1] } : null);

export const V4 = {
  id: 'v4',
  runTime: 270,
  maxBad: 3,
  eliteEvery: 6,
  boss: {
    at: 180,
    limit: 60,
    armor: 0.6,
    mud: 1.9,
    splatEvery: 4,
    plan: { leaves: 5, stickers: 4, caked: 6, poop: 2, oil: 1 },
  },
  pickAt: [1, 2, 3, 4, 5, 7, 9, 11, 13, 15, 18, 21, 24, 27, 30, 34, 38, 42, 46, 50],
  convoys: [{ at: 90, n: 2 }, { at: 150, n: 3 }, { at: 225, n: 3 }],
  convoy: { patienceStep: 8, delay: 0.8 },
  arrival: { from: 14, to: 4, jitter: [0.8, 1.2], lastSecs: 12, queueMax: 4 },
  stages: [0.2, 0.45, 0.7],
  dirt: {
    mud: { base: 0.5, gain: 0.7, jitter: [0.85, 1.15], elite: 1.35, min: 0.45, max: 1.9 },
    leaves: [0, 4],
    stickers: { at: gate(0.15, 0.4, 2, 4) },
    caked: { at: gate(0.3, 0.35, 2, 4) },
    poop: { at: gate(0.35, 0.4, 1, 3) },
    oil: { at: gate(0.55, 0.25, 1, 2) },
    ladybugs: { at: gate(0.4, 0.25, 1, 2) },
    elite: { stickers: 2, caked: 2 },
    treasure: { chance: 0.42, n: [3, 9] },
  },
  price: { gain: 0.8, golden: 3, elite: 1.5, boss: 3, goldenChance: 0.05 },
  patience: { from: 40, to: 26, coffee: 0.25, jitter: [0.9, 1.1], lostRelief: 6, lostArrivalGrace: 0 },
  startPerks: ['wide', 'pump', 'splash', 'crit', 'coffee', 'fork', 'burst', 'bomb'],
  unlockOrder: ['robot', 'arch', 'flow', 'rush'],
  evolveAt: 3,
  blueWeight: 0.65,
  cash: 50,
  /** No guarantee in v4: the opening hand can be three passive perks. */
  startGuarantee: null,
  /** v4 keeps the original "chase your best score" goal, including its trivially low first run. */
  goal: { mode: 'best', min: 200, stars: [0.6, 1, 1.4] },
  perks: {
    wide: { per: 0.18 },
    pump: { per: 0.25 },
    splash: { per: 2 },
    arch: { per: 0.12, cap: 0.6 },
    crit: { per: 0.12 },
    coffee: { per: 0.25 },
    fork: { base: 0.4, per: 0.12 },
    burst: { need: 60, per: 8 },
    bomb: { base: 9, min: 4 },
    robot: { base: 0.35, per: 0.1 },
    flow: { per: 0.03, cap: 0.6 },
    rush: { per: 0.3, perSec: 1 },
    goldgun: { r: 1.5, rate: 1.5 },
    rain: { share: 0.3 },
  },
  /** v4 multiplies every boost together with no ceiling. */
  spray: { multiplicative: true, rCap: Infinity, rateCap: Infinity },
  land: { r: 13, dur: 0.5 },
  flow: { divisor: 25, milestones: [[20, '好爽！', 2], [50, '停不下来！', 5], [100, '超神了！', 10], [200, '洗车之神！', 20], [400, '传说级洗车工！', 40]] },
};

export const V7 = {
  ...V4,
  id: 'v7',
  // The boss arrives before a build can fully snowball, has more time but thinner armour/mud,
  // and re-splatters less often: a readable check instead of a build-dependent coin flip.
  boss: {
    at: 165,
    limit: 70,
    armor: 0.75,
    mud: 1.65,
    splatEvery: 5,
    plan: { leaves: 4, stickers: 3, caked: 4, poop: 2, oil: 1 },
  },
  // Picks spaced evenly instead of five in a row then a long drought: a curve, not a cliff.
  pickAt: [2, 4, 7, 10, 13, 16, 20, 24, 28, 32, 37, 42, 47, 53, 59, 66],
  convoys: [{ at: 78, n: 2 }, { at: 140, n: 2 }, { at: 220, n: 3 }],
  convoy: { patienceStep: 10, delay: 1.0 },
  // Arrivals still tighten, but never outrun a competent wash; patience no longer collapses.
  arrival: { from: 13, to: 6.5, jitter: [0.85, 1.15], lastSecs: 12, queueMax: 4 },
  stages: [0.22, 0.48, 0.72],
  eliteEvery: 7,
  dirt: {
    ...V4.dirt,
    mud: { base: 0.55, gain: 0.5, jitter: [0.9, 1.1], elite: 1.25, min: 0.5, max: 1.55 },
    leaves: [0, 4],
    stickers: { at: ramp(0.12, 0.55, 1, 4) },
    caked: { at: ramp(0.08, 0.5, 1, 4) },
    poop: { at: ramp(0.06, 0.45, 1, 3) },
    oil: { at: ramp(0, 0.3, 1, 2) },
    ladybugs: { at: ramp(0.08, 0.3, 1, 2) },
    elite: { stickers: 1, caked: 1 },
    treasure: V4.dirt.treasure,
  },
  price: { ...V4.price, gain: 0.65 },
  // A walk-out also holds the next arrival briefly, so one mistake cannot cascade into three.
  patience: { from: 42, to: 32, coffee: 0.3, jitter: [0.95, 1.05], lostRelief: 10, lostArrivalGrace: 2.5 },
  blueWeight: 0.85,
  // The opening hand always contains at least one perk that changes how the spray feels.
  startGuarantee: ['wide', 'pump', 'splash', 'fork'],
  // A 270s shift earns roughly ¥1600-3000 even at a relaxed pace (measured in real Chromium:
  // ¥1018 by 171s slow, ¥2907 fast), so v4's ¥280 three-star line is crossed at 48-73s.
  // v7 uses a slow, capped ladder instead of chasing the best score, and grades the third
  // star at closing time so the shift keeps a goal all the way to the last second.
  goal: {
    mode: 'ladder',
    min: 1100,
    step: 75,
    maxAdd: 375,
    stars: [0.6, 1, 1.35],
    deferThirdStar: true,
  },
  perks: {
    ...V4.perks,
    wide: { per: 0.12 },
    pump: { per: 0.16 },
    splash: { per: 3 },
    arch: { per: 0.18, cap: 0.75 },
    crit: { per: 0.15 },
    coffee: { per: 0.3 },
    fork: { base: 0.26, per: 0.07 },
    burst: { need: 60, per: 7 },
    bomb: { base: 9, min: 4 },
    robot: { base: 0.4, per: 0.12 },
    flow: { per: 0.02, cap: 0.36 },
    rush: V4.perks.rush,
    goldgun: { r: 1.25, rate: 1.35 },
    rain: V4.perks.rain,
  },
  // Additive stacking with hard ceilings: no single hand can turn the whole car into one tap.
  spray: { multiplicative: false, rCap: 2.1, rateCap: 2.3 },
  land: { r: 11, dur: 0.42 },
  // Earlier, denser, evenly spaced streak rewards so the feedback never goes quiet.
  flow: { divisor: 20, milestones: [[8, '好爽！', 2], [20, '停不下来！', 5], [40, '超神了！', 10], [80, '洗车之神！', 20], [160, '传说级洗车工！', 40]] },
};

export function tuningFor(version) {
  return version === 'v7' ? V7 : V4;
}

/** Card text is generated from the active tuning, so the numbers shown are the numbers applied. */
export function makePerks(T) {
  const k = T.perks;
  const pct = (v) => Math.round(v * 100);
  return [
    { id: 'wide', icon: '💦', name: '宽口喷嘴', tier: 'white', max: 5, desc: (l) => `水柱半径 +${pct(k.wide.per) * l}%` },
    { id: 'pump', icon: '⚡', name: '高压水泵', tier: 'white', max: 5, desc: (l) => `冲洗力度 +${pct(k.pump.per) * l}%` },
    { id: 'splash', icon: '💧', name: '水花溅射', tier: 'white', max: 5, desc: (l) => `冲洗时每秒溅出 ${k.splash.per * l} 颗水珠，落到哪冲到哪` },
    { id: 'arch', icon: '🚿', name: '进场冲洗', tier: 'white', max: 5, desc: (l) => `每辆车开进来先冲掉 ${pct(k.arch.per) * l}% 的泥和污垢膜` },
    { id: 'crit', icon: '💰', name: '金币暴击', tier: 'white', max: 5, desc: (l) => `蹦金币时 ${pct(k.crit.per) * l}% 概率翻倍` },
    { id: 'coffee', icon: '☕', name: '耐心咖啡', tier: 'white', max: 5, desc: (l) => `排队客人耐心 +${pct(k.coffee.per) * l}%` },
    { id: 'fork', icon: '🔱', name: '分叉水柱', tier: 'blue', max: 5, desc: (l) => `两侧多出两股水柱，力度 ${pct(k.fork.base) + pct(k.fork.per) * (l - 1)}%` },
    { id: 'burst', icon: '💥', name: '泥块爆裂', tier: 'blue', max: 5, desc: (l) => `冲掉的泥攒够了，就在附近炸开一圈（${l} 级：更频繁、更大）` },
    { id: 'bomb', icon: '🫧', name: '泡泡炸弹', tier: 'blue', max: 5, desc: (l) => `每 ${k.bomb.base - l} 秒在最脏处炸一团泡泡，顺便软化鸟屎` },
    { id: 'robot', icon: '🤖', name: '洒水机器人', tier: 'blue', max: 5, desc: (l) => `一个机器人自己在车上冲洗，力度 ${pct(k.robot.base) + pct(k.robot.per) * (l - 1)}%` },
    { id: 'flow', icon: '🌀', name: '连洗增幅', tier: 'blue', max: 5, desc: (l) => `每 10 连洗水柱 +${pct(k.flow.per) * l}%（最多 +${pct(k.flow.cap)}%）` },
    { id: 'rush', icon: '🔥', name: '超压引擎', tier: 'blue', max: 5, desc: (l) => `超压充能 +${pct(k.rush.per) * l}%，持续 +${k.rush.perSec * l} 秒` },
    {
      id: 'goldgun', icon: '👑', name: '金色喷枪', tier: 'gold', max: 1,
      desc: () => (T.spray.multiplicative
        ? `水柱半径和力度 ×${k.goldgun.r}`
        : `水柱半径 +${pct(k.goldgun.r - 1)}% · 力度 +${pct(k.goldgun.rate - 1)}%`),
    },
    { id: 'rain', icon: '🌧', name: '金币雨', tier: 'gold', max: 1, desc: () => `每洗完一辆车，天上掉一阵金币（车价 ${pct(k.rain.share)}%）` },
    { id: 'chain', icon: '🌋', name: '连环泥爆', tier: 'evo', max: 1, needs: ['burst', 'splash'], desc: () => '泥爆会接着在下一处最脏的地方炸，最多连炸 3 次' },
    { id: 'legion', icon: '🤖', name: '机器人军团', tier: 'evo', max: 1, needs: ['robot', 'fork'], desc: () => '机器人变成 3 个' },
  ];
}
