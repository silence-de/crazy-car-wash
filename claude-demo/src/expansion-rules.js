export const EXPANSION = [null,null,{served:3,cost:40},{served:7,cost:50},{served:12,cost:60},{served:18,cost:70},{served:26,cost:80},{served:36,cost:90}];
export const HIRE_COST = 25;
export function mergeCandidates(units, ids) {
  if(ids.length!==3||new Set(ids).size!==3)return null;
  const selected=ids.map(id=>units.find(u=>u.uid===id));
  if(selected.some(u=>!u)||selected[0].stars>=3||!selected.every(u=>u.stars===selected[0].stars))return null;
  return {stars:selected[0].stars+1,consumed:ids};
}
// One equal-probability draw over distinct members ever obtained in THIS shift.
export function mergeUnits(units, ids, owned, draw, uid) {
  const recipe=mergeCandidates(units,ids),pool=[...new Set(owned)];
  if(!recipe||!pool.length)return null;
  const index=Math.min(pool.length-1,Math.floor(draw()*pool.length));
  return {units:[...units.filter(u=>!ids.includes(u.uid)),{uid,id:pool[index],stars:recipe.stars}],result:{uid,id:pool[index],stars:recipe.stars}};
}

export const SHOP_TIERS = [
  { name: '街角洗车房', cap: 4, cost: 0 },
  { name: '街坊洗车中心', cap: 8, cost: 220, clears: 1 },
  { name: '社区汽车服务站', cap: 12, cost: 550, clears: 2 },
];

export const BAY_EXTENSION = [
  ...EXPANSION,
  {served:44,cost:110}, {served:52,cost:125},
  {served:60,cost:140}, {served:68,cost:155},
];

export function starTargets(index) {
  return { orders:22+index*8, gross:[1180,1850,2640][index], retention:.82 };
}
