export const SPECIAL_MANUAL_SHARE = .2;
export const SPECIAL_FIRST_SERIAL = 5;
export const SPECIAL_INTERVAL = 14;

const BOOST_MARKS = [2, 6, 12, 20, 30, 42];
const BOOST_LEVEL_STEPS = [0, 1, 2, 4, 6, 8];
const BOOST_TIME_FRACTIONS = [0, .12, .26, .42, .60, .78];

export function boostOrderMark(levelIndex, pickIndex) {
  return BOOST_MARKS[pickIndex] + levelIndex * BOOST_LEVEL_STEPS[pickIndex];
}

export function boostTimeFraction(pickIndex) {
  return BOOST_TIME_FRACTIONS[pickIndex];
}

export function isSpecialOrder(serial, interval = SPECIAL_INTERVAL) {
  return serial >= SPECIAL_FIRST_SERIAL && (serial - SPECIAL_FIRST_SERIAL) % interval === 0;
}

export function specialBonus(basePrice, manualShare, modifier) {
  return manualShare >= SPECIAL_MANUAL_SHARE ? Math.round(basePrice * (1 + (modifier?.specialBonus || 0))) : 0;
}

export const STANDARD_MODIFIER = {
  id: 'standard', name: '街坊日常', desc: '标准车流与订单',
  arrivalScale: 1, patience: 0, mud: 0, wave: 0, specialBonus: 0,
};

const REPLAY_MODIFIERS = [
  {...STANDARD_MODIFIER, id: 'rush', name: '车流加密', desc: '来车 +12% · 顾客耐心 +3 秒', arrivalScale: 1/1.12, patience: 3},
  {...STANDARD_MODIFIER, id: 'heavy', name: '重污精洗', desc: '车辆更脏 · 精洗额外奖励 +50%', mud: .12, specialBonus: .5},
  {...STANDARD_MODIFIER, id: 'convoy', name: '双车队', desc: '每波车队 +2 辆 · 精洗订单更密集', wave: 2, specialInterval: 10},
];

export function replayModifier(attempt) {
  return attempt > 0 ? REPLAY_MODIFIERS[(attempt - 1) % REPLAY_MODIFIERS.length] : STANDARD_MODIFIER;
}

export function specialInterval(modifier) {
  return modifier.specialInterval || SPECIAL_INTERVAL;
}
