// Toy model of the "一笔洗净" idea (docs/game-design-v0.6-mechanics-research.md): each stroke sprays water
// along a short path on a car seen from above; water runs downhill as streams (the roof is the peak),
// loosens mud on the way and drops it again where the stream cannot carry it; muddy streams leave streaks;
// water still on the car dries where it stands. Caked mud dams the water until it is soaked or foamed,
// grease sheds water and smears when sprayed until it is foamed. The question it answers: does a planned
// stroke beat scrubbing by a lot? Run experiments.mjs next to it for the numbers in the doc.
const W = 22;
const H = 44;
const N = W * H;
const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function inCar(x, y) {
  if (x < 0 || y < 0 || x >= W || y >= H) return false;
  const rx = Math.min(x, W - 1 - x);
  const ry = Math.min(y, H - 1 - y);
  return rx >= 3 || ry >= 3 || rx + ry >= 3;
}

// Height: hood rises to the windshield, flat roof, rear window down to the trunk; every row falls away
// to both sides, steeply over the doors.
function height(x, y) {
  let base;
  if (y < 9) base = 3 + (y / 9) * 3;
  else if (y < 14) base = 6 + ((y - 9) / 5) * 4;
  else if (y < 29) base = 10;
  else if (y < 33) base = 10 - ((y - 29) / 4) * 4;
  else base = 6 - ((y - 33) / 11) * 3;
  const side = Math.abs(x - (W - 1) / 2);
  return base - side * 0.35 - (side > 7 ? (side - 7) * 1.6 : 0);
}

// static neighbour lists: [cell, weight] for each lower neighbour, -1 meaning the drain off the car's edge
const NBR = [];
const ORDER = [];
for (let i = 0; i < N; i++) {
  const x = i % W;
  const y = (i / W) | 0;
  NBR.push([]);
  if (!inCar(x, y)) continue;
  ORDER.push(i);
  for (const [dx, dy] of NB) {
    const nx = x + dx;
    const ny = y + dy;
    if (!inCar(nx, ny)) {
      NBR[i].push([-1, 1.5]);
      continue;
    }
    const drop = height(x, y) - height(nx, ny);
    if (drop > 0) NBR[i].push([ny * W + nx, drop / (dx && dy ? 1.41 : 1)]);
  }
}
ORDER.sort((a, b) => height(b % W, (b / W) | 0) - height(a % W, (a / W) | 0));

export class Car {
  constructor(seed, { caked = 0, grease = 0 } = {}) {
    const r = rng(seed);
    this.in = new Uint8Array(N);
    this.z = new Float32Array(N);
    this.m = new Float32Array(N); // mud
    this.g = new Float32Array(N); // grease
    this.hard = new Uint8Array(N);
    this.wet = new Uint8Array(N);
    this.foam = new Float32Array(N);
    this.loose = new Uint8Array(N); // foam has done its work here
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!inCar(x, y)) continue;
        this.in[i] = 1;
        this.z[i] = height(x, y);
        const side = Math.abs(x - (W - 1) / 2);
        // dust everywhere, heavier low down (doors, sills) and on the nose
        this.m[i] = Math.min(1, 0.25 + 0.5 * r() * r() + (side > 7 ? 0.35 : 0) + (y < 3 ? 0.3 : 0));
      }
    }
    const blob = (cx, cy, rad, f) => {
      for (let y = cy - rad; y <= cy + rad; y++) for (let x = cx - rad; x <= cx + rad; x++) {
        const i = y * W + x;
        if (inCar(x, y) && Math.hypot(x - cx, y - cy) <= rad) f(i);
      }
    };
    for (let k = 0; k < caked; k++) {
      const cx = r() < 0.5 ? 2 + Math.floor(r() * 3) : W - 3 - Math.floor(r() * 3);
      blob(cx, 4 + Math.floor(r() * (H - 8)), 2, (i) => { this.hard[i] = 1; this.m[i] = 1; });
    }
    for (let k = 0; k < grease; k++) blob(5 + Math.floor(r() * (W - 10)), 2 + Math.floor(r() * (H - 4)), 3, (i) => { this.g[i] = 0.9; });
    this.dirt0 = this.dirt();
  }

  clone() {
    const c = Object.create(Car.prototype);
    for (const k of ['in', 'z', 'm', 'g', 'hard', 'wet', 'foam', 'loose']) c[k] = this[k].slice();
    c.dirt0 = this.dirt0;
    return c;
  }

  dirt() {
    let s = 0;
    for (let i = 0; i < N; i++) s += this.m[i] + this.g[i];
    return s;
  }

  // the outside of the car counts as a drain one step lower than the edge; grease sheds water and
  // caked mud stands in the way like a dam until it has been soaked or foamed
  lower(i) {
    return NBR[i].filter(([j]) => j < 0 || !((this.g[j] > 0.05 || this.hard[j]) && !this.loose[j]));
  }
}

export const NOZZLES = {
  jet: { width: 0, water: 8, direct: 0.6, len: 14 },
  fan: { width: 1, water: 4, direct: 0.4, len: 9 },
  foam: { width: 1, foam: true, len: 9 },
};

function cellsOf(path, width) {
  const set = new Set();
  for (const [x, y] of path) {
    for (let dx = -width; dx <= width; dx++) for (let dy = -width; dy <= width; dy++) {
      if (Math.abs(dx) + Math.abs(dy) > width) continue;
      if (inCar(x + dx, y + dy)) set.add((y + dy) * W + x + dx);
    }
  }
  return [...set];
}

/** Plays one stroke; returns how much dirt left the car. Water runs as streams: every cell passes its
 * water to its steepest open neighbour (or off the edge), loosening mud on the way; a stream can only
 * carry so much, and what it cannot carry, or what is left where the water stops, settles again. */
export const P = { erode: 0.35, cap: 1.0, absorb: 0.01, soak: 5, smear: 0.4, streak: 0.08 };
export function stroke(car, path, nozzle) {
  const nz = NOZZLES[nozzle];
  const before = car.dirt();
  // foam laid on the previous stroke has had time to work
  for (let i = 0; i < N; i++) {
    if (car.foam[i] > 0.3) {
      car.loose[i] = 1;
      car.hard[i] = 0;
    }
  }
  const cells = cellsOf(path, nz.width);
  if (nz.foam) {
    for (const i of cells) car.foam[i] = 1;
    // foam creeps a couple of cells downhill
    for (const i of cells) {
      let k = i;
      for (let n = 0; n < 2; n++) {
        const nx = car.lower(k)[0];
        if (!nx || nx[0] < 0) break;
        k = nx[0];
        car.foam[k] = Math.max(car.foam[k], 0.6);
      }
    }
    return before - car.dirt();
  }
  const w = new Float32Array(N);
  const s = new Float32Array(N);
  const take = (i, amt) => {
    const loose = car.hard[i] ? 0.08 : 1;
    const fromM = Math.min(car.m[i], amt * loose);
    car.m[i] -= fromM;
    let fromG = 0;
    if (car.g[i] > 0 && car.loose[i]) {
      fromG = Math.min(car.g[i], amt);
      car.g[i] -= fromG;
    }
    s[i] += fromM + fromG;
  };
  for (const i of cells) {
    w[i] += nz.water;
    take(i, nz.direct);
    car.foam[i] = 0;
    // water straight onto untreated grease smears it downhill
    if (car.g[i] > 0.05 && !car.loose[i]) {
      const nx = NBR[i].filter(([j]) => j >= 0).sort((a, b) => b[1] - a[1])[0];
      if (nx) {
        const moved = car.g[i] * P.smear;
        car.g[i] -= moved;
        car.g[nx[0]] = Math.min(1.5, car.g[nx[0]] + moved);
      }
    }
  }
  for (const i of ORDER) {
    if (w[i] < 0.01) continue;
    if (w[i] > 0.5) {
      if (car.wet[i] < 255) car.wet[i]++;
      if (car.hard[i] && car.wet[i] >= P.soak) car.hard[i] = 0;
    }
    take(i, P.erode * w[i]);
    car.foam[i] *= 0.5; // running water rinses foam away
    const cap = P.cap * w[i];
    if (s[i] > cap) {
      car.m[i] += s[i] - cap;
      s[i] = cap;
    }
    // muddy water leaves streaks on whatever it runs over: the muddier, the more
    if (w[i] > 0.01 && s[i] > 0) {
      const dep = P.streak * (s[i] / w[i]) * s[i];
      car.m[i] += dep;
      s[i] -= dep;
    }
    // a little water stays behind to wet the surface, with its share of the dirt
    const keep = P.absorb;
    car.m[i] += s[i] * keep;
    s[i] *= 1 - keep;
    w[i] *= 1 - keep;
    const low = car.lower(i);
    if (!low.length) continue; // a puddle: dries where it stands
    let j = low[0][0];
    let best = low[0][1];
    for (const [k, d] of low) if (d > best) { best = d; j = k; }
    if (j >= 0) {
      w[j] += w[i];
      s[j] += s[i];
    }
    w[i] = 0;
    s[i] = 0;
  }
  // whatever water is still on the car dries where it stands and leaves its dirt
  for (let i = 0; i < N; i++) if (s[i] > 0) car.m[i] += s[i];
  return before - car.dirt();
}

// ---------------------------------------------------------------- strategies

const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
function segment(x, y, [dx, dy], len) {
  const p = [];
  for (let k = 0; k < len; k++) {
    const px = x + dx * k;
    const py = y + dy * k;
    if (!inCar(px, py)) break;
    p.push([px, py]);
  }
  return p;
}
export function centred(x, y, dir, len) {
  const p = [];
  for (let k = -Math.floor(len / 2); k < len - Math.floor(len / 2); k++) if (inCar(x + dir[0] * k, y + dir[1] * k)) p.push([x + dir[0] * k, y + dir[1] * k]);
  return p;
}

function candidates(nozzles) {
  const out = [];
  for (const nozzle of nozzles) {
    const len = NOZZLES[nozzle].len;
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
      if (!inCar(x, y)) continue;
      for (const d of DIRS) {
        const p = segment(x, y, d, len);
        if (p.length >= 4) out.push({ path: p, nozzle });
      }
    }
  }
  return out;
}

const dirtiest = (car, f = (i) => car.m[i] + car.g[i]) => {
  let best = -1;
  let bv = -1;
  for (let i = 0; i < N; i++) if (car.in[i] && f(i) > bv) { bv = f(i); best = i; }
  return best;
};

export const STRATEGIES = {
  // a player who scrubs across whatever looks dirtiest (the v1 habit)
  scrub: (car) => {
    const i = dirtiest(car);
    return { path: centred(i % W, (i / W) | 0, [1, 0], NOZZLES.jet.len), nozzle: 'jet' };
  },
  // starts with the low, dirtiest-looking sills and bumpers and works up
  bottomUp: (car) => {
    const i = dirtiest(car, (k) => (car.m[k] + car.g[k] > 0.15 ? 20 - car.z[k] : -1));
    return { path: centred(i % W, (i / W) | 0, [0, 1], NOZZLES.jet.len), nozzle: 'jet' };
  },
  // knows the rule "start high": strokes through the highest still-dirty spot
  topDown: (car) => {
    const i = dirtiest(car, (k) => (car.m[k] + car.g[k] > 0.15 ? car.z[k] : -1));
    return { path: centred(i % W, (i / W) | 0, [0, 1], NOZZLES.jet.len), nozzle: 'jet' };
  },
  // a casual player: strokes somewhere dirty (weighted by how dirty), any direction, either nozzle
  casual: (() => {
    const r = rng(7);
    return (car) => {
      let tot = 0;
      for (let i = 0; i < N; i++) if (car.in[i]) tot += car.m[i] + car.g[i];
      let pick = r() * tot;
      let i = 0;
      for (; i < N; i++) if (car.in[i] && (pick -= car.m[i] + car.g[i]) <= 0) break;
      const nozzle = r() < 0.5 ? 'jet' : 'fan';
      return { path: centred(i % W, (i / W) | 0, DIRS[Math.floor(r() * 4)], NOZZLES[nozzle].len), nozzle };
    };
  })(),
  // tries every stroke one move ahead and keeps the best (an upper bound for a sharp player)
  greedy: makeGreedy(['jet', 'fan', 'foam']),
  greedyNoFoam: makeGreedy(['jet', 'fan']),
};

function makeGreedy(nozzles) {
  const cands = candidates(nozzles);
  return (car) => {
    let best = null;
    let bv = -Infinity;
    for (const c of cands) {
      const t = car.clone();
      let gain = stroke(t, c.path, c.nozzle);
      // foam only pays off on the stroke after: value it as foam plus a fan rinse of the same path, per stroke
      if (c.nozzle === 'foam') gain = (gain + stroke(t, c.path, 'fan')) / 2;
      if (gain > bv) { bv = gain; best = c; }
    }
    return best;
  };
}
