// v6 deterministic water-flow solver. PURE LOGIC: zero DOM / browser globals at module load.
// Imported by the browser scene (v6.js) and by scripts/v6-check.mjs under plain Node.
// The SAME function drives the on-screen preview, the release animation and the offline
// solver check -- so "what you see before releasing the water" is exactly what happens.
import { COLS, ROWS, COL_HEIGHT, SOURCE, DIR_LIST } from './v6-levels.js';

export const DIRS = { D: [0, 1], L: [-1, 0], R: [1, 0], U: [0, -1] };
export const CELL_COUNT = COLS * ROWS;

export function idx(c, r) {
  return c < 0 || c >= COLS || r < 0 || r >= ROWS ? -1 : r * COLS + c;
}
export function xy(i) {
  return [i % COLS, (i / COLS) | 0];
}
/** Car height profile: roof ridge in the middle, falling toward both bumpers and downward. */
export function height(c, r) {
  return COL_HEIGHT[c] - r;
}
export function neighbors(i) {
  const [c, r] = xy(i);
  return [idx(c, r + 1), idx(c - 1, r), idx(c + 1, r), idx(c, r - 1)].filter((n) => n >= 0);
}
export function sourceIndex() {
  return idx(SOURCE[0], SOURCE[1]);
}

/** Flat, read-only starting board. 'S' becomes a clean water source. */
export function board(level) {
  const cells = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const ch = level.rows[r][c];
      cells.push(ch === 'S' ? '.' : ch);
    }
  }
  return cells;
}

/**
 * Run the whole flush. `placements` is a plain object: { [cellIndex]: {type:'guide',dir}|{type:'foam'} }.
 * No randomness anywhere: identical input always produces identical output.
 */
export function simulate(level, placements = {}) {
  const base = board(level);
  const dyn = base.slice();
  const totalDirt = base.reduce((n, ch) => n + (ch === 'm' || ch === 'o' ? 1 : 0), 0);
  const seen = new Set();
  const visited = [];
  const slotPath = [];
  const oilSpread = [];
  // Queue items carry the "slot" state: once water enters a guide tile it stays a single
  // pressurised stream along that direction until another guide turns it. ONE tile therefore
  // designs a whole water route, not just a single corner -- that is the actual decision.
  const slotQ = [];
  const fanQ = [{ i: sourceIndex(), slot: null }];
  const queued = new Set(['' + sourceIndex() + ':-']);
  let water = level.water;
  let washed = 0, lost = 0, tainted = 0, glassHit = 0, blocked = 0;

  while ((slotQ.length || fanQ.length) && water > 0) {
    // A designed stream always drains BEFORE the natural fan. This is what makes a guide tile
    // worth placing: it gets first claim on the cells along its whole route.
    const { i, slot } = slotQ.length ? slotQ.shift() : fanQ.shift();
    if (i < 0 || seen.has(i) || dyn[i] === 'c') continue;
    seen.add(i);
    visited.push(i);
    if (slot) slotPath.push(i);
    water--;

    const [c, r] = xy(i);
    const p = placements[i];
    let ch = dyn[i];
    if (p && p.type === 'foam' && ch === 'o') ch = 'm'; // foam softens oil into washable grime

    if (ch === 'm') {
      washed++;
      dyn[i] = '.';
    } else if (ch === 'o') {
      tainted++;
      // Clear water smears oil downstream: exactly one lower, unvisited, still-clean neighbour
      // turns oily, so a bad route can create NEW dirt instead of merely wasting a step.
      const cand = neighbors(i)
        .filter((n) => !seen.has(n) && dyn[n] !== 'c' && (dyn[n] === '.' || dyn[n] === 'm'))
        .sort((a, b) => {
          const [ac, ar] = xy(a); const [bc, br] = xy(b);
          return height(ac, ar) - height(bc, br);
        });
      if (cand.length) {
        const t = cand[0];
        if (dyn[t] === '.' || dyn[t] === 'm') { dyn[t] = 'o'; oilSpread.push(t); }
      }
    } else if (ch === 'i') lost++;
    else if (ch === 'g') glassHit++;

    let nexts;
    if (p && p.type === 'guide') {
      // Gather the fan into one stream. The slot direction propagates downstream.
      const [dc, dr] = DIRS[p.dir] || DIRS.D;
      nexts = [{ i: idx(c + dc, r + dr), slot: p.dir }];
    } else if (slot) {
      // Inside a slot the stream keeps going (even uphill) and does not fan out.
      const [dc, dr] = DIRS[slot];
      nexts = [{ i: idx(c + dc, r + dr), slot }];
    } else {
      // Open surface: fan out to every LOWER neighbour -- wide but shallow.
      nexts = neighbors(i)
        .filter((n) => {
          const [nc, nr] = xy(n);
          return height(nc, nr) < height(c, r);
        })
        .map((n) => ({ i: n, slot: null }));
    }
    for (const nx of nexts) {
      const n = nx.i;
      if (n < 0 || dyn[n] === 'c') { blocked++; continue; }
      if (seen.has(n)) continue;
      const key = n + ':' + (nx.slot || '-');
      if (queued.has(key)) continue;
      queued.add(key);
      if (nx.slot) slotQ.push(nx); else fanQ.push(nx);
    }
  }

  return {
    visited, washed, totalDirt, lost, tainted, glassHit, blocked, oilSpread, slotPath,
    rate: totalDirt ? washed / totalDirt : 1,
    used: Object.keys(placements).length,
    waterLeft: water,
    final: dyn,
  };
}

/** The live on-screen preview is literally the solver result. */
export const preview = simulate;

/** One number for the offline search. Washing wins, but mistakes cost more than a saved tile. */
export function score(res) {
  return res.washed * 12 - res.lost * 30 - res.tainted * 10 - res.glassHit * 8 - res.used * 1;
}

export function grade(res, level) {
  const passed = res.rate >= (level.pass ?? 0.65);
  let stars = 0;
  if (passed) {
    stars = 1;
    if (res.rate >= 0.72 && res.lost === 0) stars = 2;
    if (res.rate >= 0.85 && res.lost === 0 && res.tainted === 0 && res.glassHit === 0 && res.used <= (level.par ?? 3)) stars = 3;
  }
  return { passed, stars, rate: res.rate };
}

const OPTIONS = [
  ...DIR_LIST.map((dir) => ({ type: 'guide', dir })),
  { type: 'foam' },
];

/**
 * Beam search over placements, used only by the offline solvability check. A plain one-tile
 * greedy search gets stuck on local optima here (a tile can look useless until another one
 * turns the stream toward it), so keep a few candidate layouts at each depth.
 */
export function searchBest(level, beamWidth = 4) {
  const base = board(level);
  const src = sourceIndex();
  let beam = [{ placements: {}, score: score(simulate(level, {})) }];
  let bestEver = beam[0];
  const seenLayouts = new Set();
  for (let k = 0; k < level.budget; k++) {
    const cands = [];
    for (const node of beam) {
      for (let i = 0; i < CELL_COUNT; i++) {
        if (node.placements[i] || base[i] === 'c' || i === src) continue;
        for (const opt of OPTIONS) {
          if (opt.type === 'foam' && base[i] !== 'o') continue;
          const placements = { ...node.placements, [i]: opt };
          cands.push({ placements, score: score(simulate(level, placements)) });
        }
      }
    }
    if (!cands.length) break;
    cands.sort((a, b) => b.score - a.score);
    const next = [];
    for (const c of cands) {
      const key = Object.entries(c.placements)
        .map(([i, p]) => `${i}${p.type}${p.dir || ''}`).sort().join('|');
      if (seenLayouts.has(key)) continue;
      seenLayouts.add(key);
      next.push(c);
      if (next.length >= beamWidth) break;
    }
    if (!next.length) break;
    beam = next;
    if (beam[0].score > bestEver.score) bestEver = beam[0];
  }
  return {
    placements: bestEver.placements,
    result: simulate(level, bestEver.placements),
    score: bestEver.score,
  };
}

/** Deterministic pseudo-random baseline for "blind placement" comparison. */
export function randomPlacements(level, seed = 1) {
  const base = board(level);
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const placements = {};
  const pool = [];
  for (let i = 0; i < CELL_COUNT; i++) {
    if (base[i] !== 'c' && i !== sourceIndex()) pool.push(i);
  }
  for (let k = 0; k < level.budget && pool.length; k++) {
    const j = (rnd() * pool.length) | 0;
    const i = pool.splice(j, 1)[0];
    placements[i] = { type: 'guide', dir: DIR_LIST[(rnd() * DIR_LIST.length) | 0] };
  }
  return placements;
}
