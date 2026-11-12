// Structural balance assertions for the v4 -> v7 rebalance. Pure Node, no browser.
//   node scripts/v7-balance-check.mjs
// It proves the tuning table has the intended shape (smooth curves, no dead stretches, capped
// stacking, fair opening hand). Whether it *feels* better is answered by v7-verify.cjs playtests.
import { V4, V7, makePerks, tuningFor } from '../src/rogue-tuning.js';

let failed = 0;
const ok = (cond, label, extra = '') => {
  if (!cond) failed++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? `  ${extra}` : ''}`);
};
const lerp = (a, b, p) => a + (b - a) * p;

// --- 1. v4 is a faithful transcription of the original constants --------------------------
ok(tuningFor('v4') === V4 && tuningFor('v7') === V7, 'version -> tuning table');
ok(V4.runTime === 270 && V4.maxBad === 3, 'v4 shift length and walk-out limit unchanged', `${V4.runTime}s / ${V4.maxBad}`);
ok(V4.boss.at === 180 && V4.boss.limit === 60 && V4.boss.armor === 0.6, 'v4 boss unchanged', `${V4.boss.at}s / ${V4.boss.limit}s / x${V4.boss.armor}`);
ok(V4.pickAt.slice(0, 5).every((n, i) => n === i + 1), 'v4 really did hand out five picks in five cars');
ok(V4.arrival.to === 4 && V4.patience.to === 26, 'v4 end-of-shift arrival / patience unchanged', `${V4.arrival.to}s / ${V4.patience.to}s`);
ok(V4.spray.multiplicative && !Number.isFinite(V4.spray.rCap), 'v4 stacking still has no ceiling');

// --- 2. difficulty curves are monotone and stay inside a playable band --------------------
const gaps = [0, 0.25, 0.5, 0.75, 1].map((p) => lerp(V7.arrival.from, V7.arrival.to, p));
const muds = [0, 0.25, 0.5, 0.75, 1].map((p) => V7.dirt.mud.base + V7.dirt.mud.gain * p);
const pats = [0, 0.25, 0.5, 0.75, 1].map((p) => lerp(V7.patience.from, V7.patience.to, p));
ok(gaps.every((g, i) => i === 0 || g < gaps[i - 1]), 'v7 arrivals tighten monotonically', gaps.map((x) => x.toFixed(1)).join(' -> '));
ok(muds.every((m, i) => i === 0 || m > muds[i - 1]), 'v7 dirt rises monotonically', muds.map((x) => x.toFixed(2)).join(' -> '));
ok(pats.every((v, i) => i === 0 || v < pats[i - 1]), 'v7 patience falls monotonically', pats.map((x) => x.toFixed(1)).join(' -> '));
ok(gaps[4] >= 6, 'v7 never outruns a competent wash at the end', `min gap ${gaps[4]}s vs v4 ${V4.arrival.to}s`);
ok(pats[4] * V7.patience.jitter[0] >= 30, 'v7 late patience stays above 30s even on a bad roll', `${(pats[4] * V7.patience.jitter[0]).toFixed(1)}s`);
ok(V7.dirt.mud.max < V4.dirt.mud.max, 'v7 caps heavy mud below v4', `${V7.dirt.mud.max} < ${V4.dirt.mud.max}`);
ok(V7.patience.lostRelief > V4.patience.lostRelief && V7.patience.lostArrivalGrace > 0, 'one walk-out cannot cascade into three', `+${V7.patience.lostRelief}s patience, +${V7.patience.lostArrivalGrace}s arrival`);

// --- 3. dirt types ramp in instead of switching on at one hard threshold -----------------
const ramps = ['stickers', 'caked', 'poop', 'oil', 'ladybugs'];
for (const key of ramps) {
  const chances = [0, 0.2, 0.4, 0.6, 0.8, 1].map((p) => V7.dirt[key].at(p)?.chance || 0);
  const steps = chances.slice(1).map((c, i) => c - chances[i]);
  ok(chances.every((c, i) => i === 0 || c >= chances[i - 1]) && Math.max(...steps) < 0.25,
    `v7 ${key} ramps in without a cliff`, chances.map((x) => x.toFixed(2)).join(' -> '));
}
const v4Jump = (V4.dirt.stickers.at(0.151)?.chance || 0) - (V4.dirt.stickers.at(0.149)?.chance || 0);
ok(v4Jump >= 0.39, 'v4 really did flip a dirt type on in one instant', `+${v4Jump.toFixed(2)}`);

// --- 4. pick cadence: no five-in-a-row opening, no long drought --------------------------
const d4 = V4.pickAt.slice(1).map((n, i) => n - V4.pickAt[i]);
const d7 = V7.pickAt.slice(1).map((n, i) => n - V7.pickAt[i]);
ok(Math.min(...d7) >= 2, 'v7 has no back-to-back picks', `min ${Math.min(...d7)} cars`);
ok(Math.max(...d7.slice(0, 8)) <= 4, 'v7 early cadence never stalls', `max ${Math.max(...d7.slice(0, 8))} cars`);
ok(d4[0] === 1 && Math.min(...d4) === 1, 'v4 opened with five consecutive picks');
ok(V7.blueWeight > V4.blueWeight, 'v7 offers build-defining blue perks more often', `${V4.blueWeight} -> ${V7.blueWeight}`);
ok(Array.isArray(V7.startGuarantee) && V7.startGuarantee.length > 0 && !V4.startGuarantee, 'v7 opening hand guarantees a spray-feel perk');

// --- 5. stacking has a ceiling, so no hand becomes a one-tap clear -----------------------
function maxSpray(T) {
  const k = T.perks;
  const flow = k.flow.cap;
  const gold = 1;
  if (T.spray.multiplicative) {
    const g = k.goldgun.r;
    return { r: (1 + k.wide.per * 5) * (1 + flow) * g, rate: (1 + k.pump.per * 5) * g };
  }
  return {
    r: Math.min(T.spray.rCap, 1 + k.wide.per * 5 + flow + (k.goldgun.r - 1)),
    rate: Math.min(T.spray.rateCap, 1 + k.pump.per * 5 + (k.goldgun.rate - 1)),
  };
}
const m4 = maxSpray(V4), m7 = maxSpray(V7);
ok(m4.r > 4 && m4.rate > 3, 'v4 full build multiplies past 4x radius / 3x power', `r x${m4.r.toFixed(2)} rate x${m4.rate.toFixed(2)}`);
ok(m7.r <= V7.spray.rCap && m7.rate <= V7.spray.rateCap && m7.r < m4.r * 0.5,
  'v7 full build is capped roughly half of v4', `r x${m7.r.toFixed(2)} rate x${m7.rate.toFixed(2)}`);
ok(V7.perks.coffee.per > V4.perks.coffee.per && V7.perks.arch.per > V4.perks.arch.per && V7.perks.crit.per > V4.perks.crit.per && V7.perks.robot.base > V4.perks.robot.base,
  'the four weak perks were lifted');
ok(V7.perks.wide.per < V4.perks.wide.per && V7.perks.pump.per < V4.perks.pump.per && V7.perks.goldgun.r < V4.perks.goldgun.r,
  'the three dominant perks were pulled back');

// --- 6. boss, economy and streak feedback ------------------------------------------------
ok(V7.boss.at < V4.boss.at && V7.boss.limit > V4.boss.limit && V7.boss.armor > V4.boss.armor,
  'boss arrives before the snowball, with more time and thinner armour',
  `${V4.boss.at}s/${V4.boss.limit}s/x${V4.boss.armor} -> ${V7.boss.at}s/${V7.boss.limit}s/x${V7.boss.armor}`);
ok(V7.boss.plan.caked < V4.boss.plan.caked && V7.boss.mud < V4.boss.mud, 'boss mud load is lighter but not trivial');
ok(V7.price.gain < V4.price.gain, 'score curve is less back-loaded', `${V4.price.gain} -> ${V7.price.gain}`);
ok(V7.flow.divisor < V4.flow.divisor && V7.flow.milestones[0][0] < V4.flow.milestones[0][0],
  'streak rewards arrive earlier', `first at n=${V7.flow.milestones[0][0]} vs ${V4.flow.milestones[0][0]}`);
const spacing = V7.flow.milestones.slice(1).map((m, i) => m[0] - V7.flow.milestones[i][0]);
ok(spacing.every((s, i) => i === 0 || s >= spacing[i - 1]), 'streak milestones widen smoothly', spacing.join(' -> '));

// --- 7. card text matches the numbers actually applied ----------------------------------
const p4 = makePerks(V4), p7 = makePerks(V7);
ok(p4.length === p7.length && p4.every((p, i) => p.id === p7[i].id && p.max === p7[i].max), 'perk roster unchanged');
ok(p4.find((p) => p.id === 'wide').desc(5).includes('90%'), 'v4 card text is unchanged', p4.find((p) => p.id === 'wide').desc(5));
ok(p7.find((p) => p.id === 'wide').desc(5).includes('60%'), 'v7 card text shows the new number', p7.find((p) => p.id === 'wide').desc(5));

// --- 8. the goal bar must not hand out three stars in the first minute -------------------
// Real Chromium playtest of the old numbers: 60s -> ¥223 (relaxed) / ¥434 (fast),
// 171s -> ¥1018 (relaxed) / ¥2907 (fast); three stars landed at 73s / 48s.
const v4Marks = V4.goal.stars.map((m) => Math.round(V4.goal.min * m));
const v7Goal = (runs) => Math.round(V7.goal.min + Math.min(V7.goal.maxAdd, V7.goal.step * runs));
const v7Marks = (runs) => V7.goal.stars.map((m) => Math.round(v7Goal(runs) * m));
ok(V4.goal.mode === 'best' && v4Marks[2] === 280, 'v4 keeps the original ¥280 three-star line', v4Marks.join(' / '));
ok(V7.goal.mode === 'ladder' && V7.goal.deferThirdStar === true, 'v7 uses a capped ladder and grades star 3 at closing');
ok(v7Marks(0)[0] > 434, 'v7 first star is beyond a fast player\'s first minute', `¥${v7Marks(0)[0]} > ¥434`);
ok(v7Marks(0)[2] > 1018, 'v7 three-star line is beyond a relaxed player at 171s', `¥${v7Marks(0)[2]} > ¥1018`);
ok(v7Marks(0)[1] === v7Goal(0), 'two stars still means hitting the displayed goal', `¥${v7Marks(0)[1]}`);
const ladder = [0, 1, 2, 3, 4, 5, 6, 8, 12].map(v7Goal);
ok(ladder.every((g, i) => i === 0 || g >= ladder[i - 1]), 'goal ladder never drops', ladder.join(' -> '));
ok(ladder[ladder.length - 1] === V7.goal.min + V7.goal.maxAdd, 'goal ladder is capped, best score cannot spike it', `¥${ladder[ladder.length - 1]}`);

console.log(`\n${failed ? `FAILED: ${failed}` : 'ALL PASS'}`);
process.exit(failed ? 1 : 0);
