// Prints the tables in docs/game-design-v0.6-mechanics-research.md §4. `node docs/research/experiments.mjs`
import { Car, STRATEGIES, stroke, centred, P } from './flow-sim.mjs';

const SEEDS = [11, 22, 33, 44, 55];
const TOUGH = { caked: 4, grease: 2 };
const pct = (x) => `${(x * 100).toFixed(1)}%`;

console.log('1. One stroke on a fresh car (share of all the dirt it removes)');
for (const [name, path, nozzle] of [
  ['along the roof ridge, jet', centred(10, 21, [0, 1], 14), 'jet'],
  ['along the roof ridge, fan', centred(10, 21, [0, 1], 9), 'fan'],
  ['across the hood, jet', centred(10, 4, [1, 0], 14), 'jet'],
  ['along the sill, jet', centred(2, 21, [0, 1], 14), 'jet'],
  ['across the doors, jet', centred(10, 21, [1, 0], 14), 'jet'],
]) {
  const car = new Car(11);
  console.log(`   ${name.padEnd(26)} ${pct(stroke(car, path, nozzle) / car.dirt0)}`);
}

console.log('\n2. Strokes needed to get the car 50% / 80% / 90% clean (average of 5 cars; 41+ = not within 40)');
const marks = [0.5, 0.8, 0.9];
for (const [label, opts, names] of [
  ['plain mud', {}, ['bottomUp', 'scrub', 'casual', 'topDown', 'greedy']],
  ['mud + caked mud + grease', TOUGH, ['casual', 'topDown', 'greedyNoFoam', 'greedy']],
]) {
  console.log(`   ${label}`);
  for (const name of names) {
    const rows = SEEDS.map((sd) => {
      const car = new Car(sd, opts);
      const hit = {};
      let foam = 0;
      for (let n = 1; n <= 40 && !hit[0.9]; n++) {
        const c = STRATEGIES[name](car);
        if (c.nozzle === 'foam') foam++;
        stroke(car, c.path, c.nozzle);
        for (const m of marks) if (!hit[m] && 1 - car.dirt() / car.dirt0 >= m) hit[m] = n;
      }
      return { hit, foam };
    });
    const avg = (m) => {
      const v = rows.map((r) => r.hit[m] ?? 41);
      return `${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)}${v.some((x) => x > 40) ? '+' : ''}`;
    };
    const foam = rows.reduce((a, r) => a + r.foam, 0) / rows.length;
    console.log(`     ${name.padEnd(13)} ${marks.map((m) => avg(m).padStart(6)).join('')}${foam ? `   (foam ${foam.toFixed(1)} times)` : ''}`);
  }
}

console.log('\n3. Does order matter? The planner\'s first 8 strokes, replayed in reverse');
for (const [label, opts] of [['plain mud', {}], ['mud + caked mud + grease', TOUGH]]) {
  let fwd = 0;
  let rev = 0;
  for (const sd of SEEDS) {
    const car = new Car(sd, opts);
    const seq = [];
    for (let n = 0; n < 8; n++) {
      const c = STRATEGIES.greedy(car);
      seq.push(c);
      stroke(car, c.path, c.nozzle);
    }
    fwd += 1 - car.dirt() / car.dirt0;
    const back = new Car(sd, opts);
    for (const c of [...seq].reverse()) stroke(back, c.path, c.nozzle);
    rev += 1 - back.dirt() / back.dirt0;
  }
  console.log(`   ${label.padEnd(26)} planned order ${pct(fwd / SEEDS.length)}, reversed ${pct(rev / SEEDS.length)}`);
}
const roof = Array.from({ length: 14 }, (_, k) => [10, 15 + k]);
const door = Array.from({ length: 14 }, (_, k) => [3, 15 + k]);
console.log('   one stroke on the roof and one on the door right below it, by how much muddy water streaks:');
for (const streak of [0, 0.08, 0.2]) {
  P.streak = streak;
  let a = 0;
  let b = 0;
  for (const sd of SEEDS) {
    const c1 = new Car(sd);
    stroke(c1, roof, 'jet');
    stroke(c1, door, 'jet');
    a += 1 - c1.dirt() / c1.dirt0;
    const c2 = new Car(sd);
    stroke(c2, door, 'jet');
    stroke(c2, roof, 'jet');
    b += 1 - c2.dirt() / c2.dirt0;
  }
  console.log(`     streak ${String(streak).padEnd(4)} roof first ${pct(a / SEEDS.length)}, door first ${pct(b / SEEDS.length)}`);
}
