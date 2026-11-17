export const SPECIAL_TARGET_RADIUS = 48;
export const SPECIAL_TARGET_SHARE = .28;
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

export function specialBonus(basePrice, completed, modifier) {
  return completed ? Math.round(basePrice * (1 + (modifier?.specialBonus || 0))) : 0;
}

export const STANDARD_MODIFIER = {
  id: 'standard', name: '街坊日常', desc: '标准车流与订单',
  arrivalScale: 1, patience: 0, mud: 0, wave: 0, specialBonus: 0,
};

export const REPLAY_MODIFIERS = [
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

// Each ring samples only its own dirt cells. Automatic washing never scores a ring.
export function precisionTargets(car, reverse = false) {
  const {cols,cs,ox,oy,cells} = car.g;
  const points = cells.map(i=>({i,x:ox+(i%cols+.5)*cs,y:oy+(Math.floor(i/cols)+.5)*cs}));
  const targets = [-1,1].map(side=>{
    const wantedY=side*car.g.rows*cs*.24;
    const best=points.reduce((nearest,p)=>{
      const score=Math.hypot(p.x,p.y-wantedY);
      return !nearest||score<nearest.score?{...p,score}:nearest;
    },null);
    if(!best)return null;
    const indices=points.filter(p=>Math.hypot(p.x-best.x,p.y-best.y)<=SPECIAL_TARGET_RADIUS).map(p=>p.i);
    const initial=zoneDirt(car,indices);
    return {x:best.x,y:best.y,indices,goal:Math.max(.05,initial*SPECIAL_TARGET_SHARE),removed:0};
  }).filter(Boolean);
  return reverse?targets.reverse():targets;
}

export function zoneDirt(car, indices) {
  return indices.reduce((sum,i)=>sum+car.mud.amt[i]+car.film.amt[i],0);
}
