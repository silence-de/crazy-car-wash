// Collecting daily-task coins and the chest.
import { DAILY_CHEST, type PropBundle } from '../content';
import { addXP } from '../economy/level';
import { ensureDaily, taskState } from './daily';
import type { SaveData } from './schema';
import { addCoins, addProps } from './wallet';

/** Pays a finished task. Returns the coins paid (0 when not claimable). */
export function claimTask(s: SaveData, id: string, today: string): number {
  const d = ensureDaily(s, today);
  const t = d.tasks.find((x) => x.id === id);
  if (!t || !taskState(s, t).done || d.claimed.includes(id)) return 0;
  d.claimed.push(id);
  addCoins(s, t.reward, today);
  return t.reward;
}

export interface ChestReward {
  coins: number;
  xp: number;
  props: PropBundle;
  /** Levels reached by the chest's XP. */
  levels: number[];
}

/** Opens the chest once all three tasks are claimed. */
export function claimDailyChest(s: SaveData, today: string): ChestReward | null {
  const d = ensureDaily(s, today);
  if (d.bonus || !d.tasks.every((t) => taskState(s, t).claimed)) return null;
  d.bonus = true;
  const coins = 150 + s.level * 40;
  const xp = 60;
  addCoins(s, coins, today);
  const levels = addXP(s, xp);
  addProps(s, DAILY_CHEST);
  return { coins, xp, props: { ...DAILY_CHEST }, levels };
}
