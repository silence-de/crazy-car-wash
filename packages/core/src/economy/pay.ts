// Fares, tips, stars and combos for one car.
import { TUNING, type RequestId } from '../content';
import { clamp } from '../util/math';

export type Stars = 1 | 2 | 3;

/** ★★★ within par time, ★★ within 1.6× par, otherwise ★. */
export function starsFor(washT: number, par: number): Stars {
  return washT <= par ? 3 : washT <= par * 1.6 ? 2 : 1;
}

export interface PriceInput {
  carPrice: number;
  /** From econ(): neon sign and shop level. */
  priceMul: number;
  /** From the day's mods. */
  modPrice?: number;
  golden: boolean;
  vip: boolean;
  wax: boolean;
}

export function customerPrice(i: PriceInput): number {
  return Math.round(i.carPrice * i.priceMul * (i.modPrice ?? 1) * (i.golden ? 3 : 1) * (i.vip ? 2 : 1) * (i.wax ? 1.35 : 1));
}

export interface PatienceInput {
  /** From econ(): waiting-room sofa. */
  patienceMul: number;
  modPatience?: number;
  day: number;
  timed: boolean;
  vip: boolean;
  /** Random factor, normally in [0.9, 1.1]. */
  roll: number;
}

/** Seconds a customer waits in the queue. Later timed days are a little less patient. */
export function customerPatience(i: PatienceInput): number {
  const fade = i.timed ? Math.max(0.7, 1 - 0.02 * (i.day - 2)) : 1;
  return TUNING.queuePatience * i.patienceMul * (i.modPatience ?? 1) * fade * (i.vip ? 1.25 : 1) * i.roll;
}

export interface PayoutInput {
  price: number;
  /** Extra coins already earned on this car (lost items, treasure). */
  bonus: number;
  request: { id: RequestId; limit?: number } | null;
  washT: number;
  stars: Stars;
  /** From econ(): coffee corner. */
  tipMul: number;
  modTip?: number;
  /** Current ★★★ streak before this car. */
  combo: number;
  /** Background-bay cars finish without touching the streak. */
  comboEligible: boolean;
}

export interface Payout {
  stars: Stars;
  tip: number;
  comboBonus: number;
  total: number;
  rushOk: boolean;
  /** Streak after this car. */
  combo: number;
}

const TIP_RATE = [0, 0.05, 0.25, 0.5] as const;

export function payout(i: PayoutInput): Payout {
  const rushOk = i.request?.id === 'rush' && i.washT <= (i.request.limit ?? 0);
  const tip = Math.round(i.price * TIP_RATE[i.stars] * i.tipMul * (i.modTip ?? 1) * (rushOk ? 2 : 1) * (i.request?.id === 'vip' ? 1.5 : 1));
  let combo = i.combo;
  let comboBonus = 0;
  if (i.comboEligible) {
    combo = i.stars === 3 ? combo + 1 : 0;
    comboBonus = combo >= 2 ? Math.round((i.price + tip) * 0.05 * clamp(combo - 1, 0, 10)) : 0;
  }
  return { stars: i.stars, tip, comboBonus, total: i.price + tip + comboBonus + i.bonus, rushOk, combo };
}
