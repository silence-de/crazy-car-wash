// P0 solvability check for v6: is there a computable, rewarding decision BEFORE the water flows?
// Compares three policies on the SAME deterministic solver:
//   blind  = place nothing        random = budget tiles thrown anywhere
//   greedy = one-tile-lookahead search (a proxy for "a player who reads the preview")
// If greedy does not clearly beat blind/random, the mechanic has no calculable decision and
// v6 should be sent back to the drawing board instead of being polished.
//   node scripts/v6-check.mjs
import { LEVELS } from '../src/v6-levels.js';
import { simulate, searchBest, randomPlacements, grade, score } from '../src/v6-flow.js';

const pct = (v) => (v * 100).toFixed(1).padStart(5) + '%';
let allPass = true;
const rows = [];

for (const L of LEVELS) {
  const blind = simulate(L, {});
  let rndRate = 0, rndScore = 0;
  const N = 24;
  for (let s = 1; s <= N; s++) {
    const r = simulate(L, randomPlacements(L, s));
    rndRate += r.rate;
    rndScore += score(r);
  }
  rndRate /= N; rndScore /= N;
  const best = searchBest(L);
  const g = grade(best.result, L);
  const guideCount = Object.values(best.placements).filter((p) => p.type === 'guide').length;
  const foamCount = Object.values(best.placements).filter((p) => p.type === 'foam').length;
  // The decision must be worth meaningfully more than doing nothing or guessing.
  const liftBlind = best.result.rate - blind.rate;
  const liftRandom = best.result.rate - rndRate;
  const ok = liftBlind >= 0.12 && liftRandom >= 0.08 && g.stars >= 2;
  if (!ok) allPass = false;
  rows.push({
    id: L.id, name: L.name,
    blind: pct(blind.rate), random: pct(rndRate), greedy: pct(best.result.rate),
    liftBlind: '+' + pct(liftBlind).trim(), liftRandom: '+' + pct(liftRandom).trim(),
    tiles: `${guideCount}导/${foamCount}泡`, stars: g.stars,
    lost: best.result.lost, tainted: best.result.tainted, glass: best.result.glassHit,
    ok,
  });
}

console.log('\nv6 P0 solvability — does reading the preview pay off?\n');
console.log('关  名称          不放片   随机放片  看预览    vs不放   vs随机   片数      星  失物 抹油 禁水  判定');
for (const r of rows) {
  console.log(
    `${String(r.id).padEnd(3)} ${r.name.padEnd(12)} ${r.blind}  ${r.random} ${r.greedy}  ${r.liftBlind.padStart(6)} ${r.liftRandom.padStart(7)}  ${r.tiles.padEnd(8)} ${r.stars}★   ${r.lost}    ${r.tainted}    ${r.glass}   ${r.ok ? 'PASS' : 'FAIL'}`
  );
}
console.log(`\n${allPass ? 'PASS' : 'FAIL'}: ${rows.filter((r) => r.ok).length}/${rows.length} 关存在可计算且有收益的决策\n`);
process.exit(allPass ? 0 : 1);
