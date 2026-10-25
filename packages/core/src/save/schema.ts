// The save file. Version 1 keeps the web prototype's layout, so its saves can be migrated as-is.
import type { CarId, EventId, PropId, SpeciesId, StatKey, TaskStat, TreasureId, UpgradeId } from '../content';

export const SAVE_VERSION = 1;
export const SAVE_KEY = 'crazycarwash.save';

export interface DailyTask {
  id: string;
  stat: TaskStat;
  /** Target count. */
  n: number;
  /** Counts the best single value instead of adding up. */
  max: boolean;
  /** Coins paid when claimed. */
  reward: number;
}

export interface DailyState {
  /** Calendar day these tasks belong to (see todayKey). */
  key: string;
  tasks: DailyTask[];
  progress: Partial<Record<TaskStat, number>>;
  claimed: string[];
  /** Whether the chest for finishing all three tasks was opened. */
  bonus: boolean;
}

export interface SaveData {
  v: number;
  coins: number;
  xp: number;
  level: number;
  /** Next business day to play (a failed day is replayed). */
  day: number;
  /** Per-player seed for deterministic weather forecasts. */
  seed: number;
  upgrades: Partial<Record<UpgradeId, number>>;
  /** One-time hints already shown, e.g. `tutorial`, `d_sticker`. */
  seen: Record<string, boolean>;
  album: {
    cars: Partial<Record<CarId, number>>;
    golden: Partial<Record<CarId, boolean>>;
    species: Partial<Record<SpeciesId, number>>;
    items: Partial<Record<TreasureId, number>>;
  };
  /** Album milestone rewards already collected, e.g. `cars5`. */
  claimed: Record<string, boolean>;
  stats: Record<StatKey, number>;
  daily: DailyState;
  settings: { music: boolean; sfx: boolean; vibrate: boolean };
  props: Record<PropId, number>;
  /** Rewarded ads watched on calendar day `key`. */
  ads: { key: string; n: number };
  lastFail: { day: number; missing: number } | null;
  /** Best ★ count per finished day (JSON keys are strings). */
  dayStars: Record<string, number>;
  /** Weather picked for `day`, kept so it doesn't change on reload. */
  forecast?: { day: number; id: EventId };
  lastSeen: number;
  offlineFrom: number;
}

export function freshStats(): Record<StatKey, number> {
  return { cars: 0, perfect: 0, stickers: 0, poops: 0, treasures: 0, rush: 0, leaves: 0, waxed: 0, earned: 0, bestCombo: 0, days: 0, lost: 0 };
}

export function freshSave(now: number, seed = 0): SaveData {
  return {
    v: SAVE_VERSION,
    coins: 0,
    xp: 0,
    level: 1,
    day: 1,
    seed,
    upgrades: {},
    seen: {},
    album: { cars: {}, golden: {}, species: {}, items: {} },
    claimed: {},
    stats: freshStats(),
    daily: { key: '', tasks: [], progress: {}, claimed: [], bonus: false },
    settings: { music: true, sfx: true, vibrate: true },
    props: { time: 0, bomb: 0, rush: 0, calm: 0 },
    ads: { key: '', n: 0 },
    lastFail: null,
    dayStars: {},
    lastSeen: now,
    offlineFrom: now,
  };
}
