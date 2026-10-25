// Who comes to the wash: car, animal, dirt, fare, patience, request and what they say.
// The random draws happen in the same order as in the prototype, so the same seed brings the same customers.
import {
  CAR_ORDER,
  CARS,
  COLLECTIBLES,
  GOLDEN_PAINT,
  LINE_REGULAR,
  LINES,
  LOST,
  NEW_DIRT,
  PAINTS,
  REQUEST_LABELS,
  SPECIES,
  type CarId,
  type ChallengeDef,
  type DayMods,
  type DirtKind,
  type RequestId,
  type SpeciesId,
  type TreasureDef,
} from '../content';
import { customerPatience, customerPrice } from '../economy/pay';
import { econ } from '../economy/stats';
import { carUnlocked, dirtUnlocked, featureUnlocked } from '../economy/unlocks';
import type { SaveData } from '../save/schema';
import type { DirtPlan } from '../sim';
import { clamp } from '../util/math';
import type { Rng } from '../util/rng';

export interface CustomerRequest {
  id: RequestId;
  label: string;
  /** Rush orders: seconds allowed for the double tip, set when the car pulls in. */
  limit?: number;
}

export interface Customer {
  /** 1, 2, 3… in order of arrival. */
  id: number;
  type: CarId;
  species: SpeciesId;
  name: string;
  /** Fur colour. */
  color: string;
  paint: string;
  golden: boolean;
  plan: DirtPlan;
  price: number;
  /** Seconds they will wait in the queue, and how much of it is left. */
  patience0: number;
  patience: number;
  request: CustomerRequest | null;
  /** The lost item to find, for a lost-item request. */
  lost: TreasureDef | null;
  line: string;
  /** Seed for the car's dirt. */
  seed: number;
  /** Lost-item rewards earned on this car, paid with the fare. */
  bonus: number;
}

/** What the day knows when a customer is generated. The two sets are updated as customers come. */
export interface CustomerContext {
  save: SaveData;
  rng: Rng;
  timed: boolean;
  day: number;
  tutorial: boolean;
  mods: DayMods;
  challenge: ChallengeDef | null;
  speciesPool: readonly SpeciesId[];
  /** Dirt types already given an introduction car today. */
  introduced: Set<DirtKind>;
  /** Never-washed car types already sent today. */
  freshUsed: Set<CarId>;
}

const TUTORIAL_CARS: readonly CarId[] = ['mini', 'sedan', 'taxi'];

/** A weather event's and a challenge's mods together: counts and chances add up, multipliers multiply. */
export function mergeMods(a: DayMods = {}, b: DayMods = {}): DayMods {
  const out: DayMods = { ...a };
  for (const [k, v] of Object.entries(b) as [keyof DayMods, number][]) {
    if (k === 'time' || k === 'customers' || k === 'vip') out[k] = (out[k] || 0) + v;
    else out[k] = (out[k] || 1) * v;
  }
  return out;
}

export function makeCustomer(ctx: CustomerContext, k: number): Customer {
  const { save: s, rng, mods: ev, tutorial } = ctx;
  const lvl = s.level;
  let unlocked = CAR_ORDER.filter((id) => carUnlocked(s, id));
  const only = ctx.challenge?.cars;
  if (only) {
    const pool = unlocked.filter((id) => only.includes(id));
    if (pool.length) unlocked = pool;
  }
  // every car type gets washed once before the random mix starts
  const fresh = unlocked.filter((id) => !s.album.cars[id] && !ctx.freshUsed.has(id));
  let type: CarId;
  if (tutorial) type = TUTORIAL_CARS[k] ?? 'mini';
  else if (fresh.length) type = fresh[0];
  else type = rng.weighted(unlocked, (id) => (CARS[id].unlock === lvl ? 2.2 : lvl - CARS[id].unlock >= 4 ? 0.55 : 1) * (id === 'scooter' ? 0.7 : 1));
  ctx.freshUsed.add(type);
  const car = CARS[type];
  const species = ctx.speciesPool[k % ctx.speciesPool.length];
  const sp = SPECIES[species];
  const golden = !tutorial && featureUnlocked(s, 'golden') && rng.chance(0.05 * (ev.golden || 1));
  let request: RequestId | null = null;
  // a challenge's own rule works at any level (VIP day brings VIPs even before they unlock normally)
  if (!tutorial && ev.vip && (featureUnlocked(s, 'vip') || ctx.challenge?.mods.vip) && rng.chance(ev.vip)) request = 'vip';
  else if (!tutorial && featureUnlocked(s, 'requests') && rng.chance(0.38)) {
    const opts: { id: RequestId; w: number }[] = [{ id: 'rush', w: 3 }];
    if (dirtUnlocked(s, 'dull')) opts.push({ id: 'wax', w: 2 });
    if (featureUnlocked(s, 'lost')) opts.push({ id: 'lost', w: 2 });
    if (featureUnlocked(s, 'vip')) opts.push({ id: 'vip', w: 1.2 });
    request = rng.weighted(opts, (o) => o.w).id;
  }
  const lvF = clamp((lvl - 1) / 8);
  const plan: DirtPlan = {
    mud: clamp((0.62 + 0.38 * lvF) * car.mud * (ev.mud || 1) * rng.range(0.85, 1.15), 0.45, 1.7),
    leaves: Math.round(rng.int(0, 4) * (ev.leaves || 1)),
    stickers: 0,
    caked: 0,
    poop: 0,
    oil: 0,
    ladybugs: 0,
    dull: false,
    treasures: [],
  };
  if (dirtUnlocked(s, 'sticker') && rng.chance(type === 'bus' || type === 'van' ? 0.85 : 0.5)) plan.stickers = Math.round(rng.int(2, type === 'bus' ? 6 : 4) * (ev.sticker || 1));
  if (dirtUnlocked(s, 'caked') && rng.chance(type === 'tractor' || type === 'pickup' || type === 'suv' ? 0.85 : 0.35)) plan.caked = Math.round((rng.int(2, 4) + (type === 'tractor' ? 3 : 0)) * (ev.caked || 1));
  if (dirtUnlocked(s, 'poop') && rng.chance(0.45)) plan.poop = Math.round(rng.int(1, 3) * (ev.poop || 1));
  if (dirtUnlocked(s, 'ladybug') && rng.chance(0.28)) plan.ladybugs = rng.int(1, 3);
  if (dirtUnlocked(s, 'oil') && rng.chance(type === 'pickup' || type === 'tractor' ? 0.5 : 0.25)) plan.oil = rng.int(1, 2);
  if (dirtUnlocked(s, 'dull') && (request === 'wax' || ((type === 'convertible' || type === 'vintage' || type === 'limo') && rng.chance(0.55)))) plan.dull = true;
  if (rng.chance(0.42)) plan.treasures.push({ id: 'coin', value: rng.int(3, 9) });
  if (rng.chance(0.12)) {
    const unfound = COLLECTIBLES.filter((t) => !s.album.items[t.id]);
    plan.treasures.push({ id: rng.pick(unfound.length ? unfound : COLLECTIBLES).id });
  }
  let lost: TreasureDef | null = null;
  if (request === 'lost') {
    lost = rng.pick(LOST);
    plan.treasures.push({ id: lost.id });
  }
  if (tutorial) {
    Object.assign(plan, { mud: [0.5, 0.62, 0.72][k], leaves: [0, 3, 4][k], stickers: 0, caked: 0, poop: 0, oil: 0, ladybugs: 0, dull: false });
    plan.treasures = k === 2 ? [{ id: 'coin', value: 8 }] : [];
  }
  // the first car after a dirt type unlocks is sure to bring some of it
  const newDirt = (Object.keys(NEW_DIRT) as DirtKind[]).find((d) => dirtUnlocked(s, d) && !s.seen[`d_${d}`] && !ctx.introduced.has(d));
  if (newDirt && !tutorial) {
    ctx.introduced.add(newDirt);
    if (newDirt === 'sticker') plan.stickers = Math.max(plan.stickers, 3);
    if (newDirt === 'caked') plan.caked = Math.max(plan.caked, 3);
    if (newDirt === 'poop') plan.poop = Math.max(plan.poop, 2);
    if (newDirt === 'oil') plan.oil = Math.max(plan.oil, 1);
    if (newDirt === 'ladybug') plan.ladybugs = Math.max(plan.ladybugs, 2);
    if (newDirt === 'dull') plan.dull = true;
  }
  const vip = request === 'vip';
  const wax = plan.dull;
  const e = econ(s);
  const price = customerPrice({ carPrice: car.price, priceMul: e.priceMul, modPrice: ev.price, golden, vip, wax });
  const patience0 = customerPatience({ patienceMul: e.patienceMul, modPatience: ev.patience, day: ctx.day, timed: ctx.timed, vip, roll: rng.range(0.9, 1.1) });
  let line: string;
  if (tutorial && k === 0) line = LINES.first[0];
  else if (request === 'rush') line = rng.pick(LINES.rush);
  else if (request === 'wax' || wax) line = rng.pick(LINES.wax);
  else if (request === 'lost') line = (lost && LINES.lost[LOST.indexOf(lost)]) || rng.pick(LINES.lost);
  else if (request === 'vip') line = rng.pick(LINES.vip);
  else if (golden) line = rng.pick(LINES.golden);
  else if (plan.stickers >= 3) line = rng.pick(LINES.sticker);
  else if (plan.poop >= 2) line = rng.pick(LINES.poop);
  else if (plan.oil) line = rng.pick(LINES.oil);
  else if (plan.ladybugs) line = rng.pick(LINES.ladybug);
  else if (plan.leaves >= 4) line = rng.pick(LINES.leaves);
  else line = (s.album.species[species] ?? 0) >= 2 && rng.chance(0.35) ? LINE_REGULAR : rng.pick(LINES.arrive);
  return {
    id: k + 1,
    type,
    species,
    name: `${sp.name}·${rng.pick(sp.names)}`,
    color: rng.pick(sp.colors),
    paint: golden ? GOLDEN_PAINT : PAINTS[rng.pick(car.paints)],
    golden,
    plan,
    price,
    patience0,
    patience: patience0,
    request: request ? { id: request, label: REQUEST_LABELS[request] } : null,
    lost,
    line,
    seed: rng.int(1, 1e9),
    bonus: 0,
  };
}
