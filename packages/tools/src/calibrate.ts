// Balance calibration: the v0.3 bots play the first days from a new save, several seeds each.
//
//   npm run calibrate                                   all three players, 10 days, 3 seeds
//   npm run calibrate -- --days 6 --seeds 5 --players strong,human --json out.json
//
// --dt sets the game seconds per frame (default 0.05: 60 fps at the browser runs' 3× speed).
// --check asserts the balance guard rails (npm run balance).
//
// Prints one line per day played and a table per player: what each day earned against its goal.
import { writeFileSync } from 'node:fs';
import { playCampaign, PROFILES, type CampaignResult, type DayRecord, type Profile } from './campaign';

function arg(name: string, def: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const days = Number(arg('days', '10'));
const seeds = Number(arg('seeds', '3'));
const firstSeed = Number(arg('seed', '1'));
const players = arg('players', 'strong,human,humanProps')
  .split(',')
  .map((id) => (PROFILES as Record<string, Profile>)[id])
  .filter((p): p is Profile => !!p);
const dt = Number(arg('dt', '0.05'));
const jsonOut = arg('json', '');
const verbose = process.argv.includes('--verbose');

const median = (xs: number[]): number => {
  const a = [...xs].sort((x, y) => x - y);
  return a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : NaN;
};

function line(r: DayRecord): string {
  const tag = r.challenge ? `(${r.challenge})` : r.event !== 'sunny' ? `[${r.event}]` : '';
  const ext = r.timeCards || r.ads ? ` 加时卡${r.timeCards} 广告${r.ads}` : '';
  return `  第${r.day}天${tag}${r.attempt ? ` 第${r.attempt + 1}次` : ''} ${r.passed ? '过' : '未过'} ¥${r.earned}/${r.goal} (${(r.earned / r.goal).toFixed(2)}) Lv${r.level} 工位${r.bays} 洗${r.served} 跑${r.lost} 连洗${r.bestFlow}${ext} 买:${r.buys.join(',') || '-'}`;
}

const results: CampaignResult[] = [];
const t0 = Date.now();
for (const profile of players) {
  for (let k = 0; k < seeds; k++) {
    const seed = firstSeed + k;
    const t = Date.now();
    console.log(`${profile.name} · 种子 ${seed}`);
    const r = playCampaign({ profile, seed, days, dt, onDay: (d) => console.log(line(d)) });
    results.push(r);
    const stars = r.cars.filter((c) => !c.background);
    console.log(
      `  → Lv${r.save.level} ¥${r.save.coins} 车 ${r.cars.length}（三星 ${stars.filter((c) => c.stars === 3).length}）${r.stuck ? ` 卡在第 ${r.stuck} 天` : ''}${r.stalls.length ? ` 无事可做 ${r.stalls.length} 次` : ''} · ${((Date.now() - t) / 1000).toFixed(1)}s`,
    );
    if (verbose) for (const c of r.cars) console.log(`    d${c.day} ${c.type.padEnd(11)} ${String(c.washT).padStart(5)}s / ${c.par}s ★${c.stars} ¥${c.pay}${c.background ? ' 后台' : ''}`);
  }
}

// One table per player: earned on the first try of each day (median over seeds), tries needed, worst case.
for (const profile of players) {
  const runs = results.filter((r) => r.profile.id === profile.id);
  console.log(`\n${profile.name}（${runs.length} 个种子）`);
  console.log('天 | 目标 | 首次收入中位数 | 首次收入/目标 | 首次过关 | 平均尝试 | 最低');
  const maxDay = Math.max(...runs.flatMap((r) => r.days.map((d) => d.day)));
  for (let d = 2; d <= maxDay; d++) {
    const first = runs.map((r) => r.days.find((x) => x.day === d && x.attempt === 0)).filter((x): x is DayRecord => !!x);
    if (!first.length) continue;
    const goal = first[0].goal;
    const tries = runs.map((r) => r.days.filter((x) => x.day === d).length).filter((n) => n > 0);
    const earned = first.map((x) => x.earned);
    const ch = first[0].challenge ? ` ${first[0].challenge}` : '';
    console.log(
      `${d}${ch} | ${goal} | ${Math.round(median(earned))} | ${(median(earned) / goal).toFixed(2)} | ${first.filter((x) => x.passed).length}/${first.length} | ${(tries.reduce((a, b) => a + b, 0) / tries.length).toFixed(1)} | ${Math.min(...earned)}`,
    );
  }
}
console.log(`\n用时 ${((Date.now() - t0) / 1000).toFixed(0)} 秒`);

// --check: the balance guard rails from the architecture doc; exits non-zero when one is broken.
if (process.argv.includes('--check')) {
  const problems: string[] = [];
  const firstTries = (id: string, d: number): DayRecord[] => results.filter((r) => r.profile.id === id).flatMap((r) => r.days.filter((x) => x.day === d && x.attempt === 0));
  const ratio = (xs: DayRecord[]): number => median(xs.map((x) => x.earned / x.goal));
  for (const r of results) {
    if (r.stuck) problems.push(`${r.profile.name} 种子 ${r.seed} 卡在第 ${r.stuck} 天`);
    if (r.stalls.length) problems.push(`${r.profile.name} 种子 ${r.seed} 有车洗不完：${r.stalls.join(' ')}`);
  }
  for (const r of results.filter((x) => x.profile.id === 'strong')) {
    const failed = r.days.filter((x) => !x.passed);
    if (failed.length) problems.push(`强玩家 种子 ${r.seed} 第 ${failed.map((x) => x.day).join('、')} 天没过`);
  }
  if (results.some((r) => r.profile.id === 'human')) {
    for (const d of [2, 3, 4]) {
      const v = ratio(firstTries('human', d));
      if (!(v >= 1.2)) problems.push(`拟人玩家第 ${d} 天只有目标的 ${v.toFixed(2)} 倍（要 ≥ 1.2）`);
    }
    for (const d of [5, 10, 15].filter((x) => x <= days)) {
      const v = ratio(firstTries('human', d));
      if (!(v >= 0.9 && v <= 1.3)) problems.push(`拟人玩家挑战日第 ${d} 天是目标的 ${v.toFixed(2)} 倍（要在 0.9–1.3）`);
    }
  }
  console.log(problems.length ? `\n数值底线没守住：\n- ${problems.join('\n- ')}` : '\n数值底线都守住了');
  if (problems.length) process.exitCode = 1;
}

if (jsonOut) {
  writeFileSync(jsonOut, JSON.stringify(results.map((r) => ({ profile: r.profile.id, seed: r.seed, days: r.days, cars: r.cars, stalls: r.stalls, stuck: r.stuck, level: r.save.level, coins: r.save.coins, upgrades: r.save.upgrades })), null, 1));
  console.log(`写入 ${jsonOut}`);
}
