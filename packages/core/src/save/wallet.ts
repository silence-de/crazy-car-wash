// Coins, props and the daily rewarded-ad budget.
import { TUNING, type PropBundle, type PropId } from '../content';
import { trackStat } from './daily';
import type { SaveData } from './schema';

/** Adds (or with a negative amount, removes) coins. Earnings also count toward stats and daily tasks. */
export function addCoins(s: SaveData, n: number, today: string): void {
  const v = Math.round(n);
  s.coins += v;
  if (v > 0) {
    s.stats.earned += v;
    trackStat(s, 'earned', v, today);
  }
}

export function addProps(s: SaveData, gift: PropBundle | undefined): void {
  for (const [k, n] of Object.entries(gift ?? {}) as [PropId, number][]) s.props[k] = (s.props[k] ?? 0) + n;
}

/** Spends one prop. Returns false when none are left. */
export function useProp(s: SaveData, id: PropId): boolean {
  if (!s.props[id]) return false;
  s.props[id]--;
  return true;
}

/** Rewarded ads still allowed today (resets when the calendar day changes). */
export function adsLeft(s: SaveData, today: string): number {
  if (s.ads.key !== today) s.ads = { key: today, n: 0 };
  return Math.max(0, TUNING.adDaily - s.ads.n);
}

export function noteAd(s: SaveData, today: string): void {
  adsLeft(s, today);
  s.ads.n++;
}
