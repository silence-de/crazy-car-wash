import { apprenticeRate, TUNING } from '../content';
import { upg } from '../economy/unlocks';
import type { SaveData } from './schema';

export interface OfflineEarnings {
  /** Time away that counted, capped. */
  ms: number;
  amount: number;
  /** Cars the apprentice "washed", for the welcome-back message. */
  cars: number;
}

/**
 * What the duck apprentice earned while the player was away. Pass server time when available,
 * so changing the phone clock doesn't pay out.
 */
export function offlineEarnings(s: SaveData, now: number): OfflineEarnings | null {
  const lv = upg(s, 'apprentice');
  if (!lv) return null;
  const from = Math.max(s.offlineFrom || s.lastSeen, s.lastSeen - 1);
  const ms = Math.min(TUNING.offlineMaxHours * 3600e3, now - from);
  if (ms < 3 * 60e3) return null;
  const amount = Math.round((apprenticeRate(lv) * ms) / 3600e3);
  if (amount < 5) return null;
  return { ms, amount, cars: Math.max(1, Math.round(ms / 60e3 / 9)) };
}
