// Treasures, daily tasks, flow milestones and tuning constants.
import type { DirtKind } from './progression';

export type TreasureId =
  | 'key'
  | 'ring'
  | 'clip'
  | 'duck'
  | 'clover'
  | 'shell'
  | 'marble'
  | 'feather'
  | 'oldcoin'
  | 'ticket'
  | 'dice'
  | 'gem';

export interface TreasureDef {
  id: TreasureId;
  name: string;
  /** Lost items belong to a customer and pay a reward; collectibles go into the album. */
  kind: 'lost' | 'collect';
  reward?: number;
  emoji: string;
}

export const TREASURES: readonly TreasureDef[] = [
  { id: 'key', name: '车钥匙', kind: 'lost', reward: 60, emoji: '🔑' },
  { id: 'ring', name: '钻戒', kind: 'lost', reward: 120, emoji: '💍' },
  { id: 'clip', name: '小熊发卡', kind: 'lost', reward: 45, emoji: '🎀' },
  { id: 'duck', name: '橡皮小鸭', kind: 'collect', emoji: '🐤' },
  { id: 'clover', name: '四叶草', kind: 'collect', emoji: '🍀' },
  { id: 'shell', name: '海边贝壳', kind: 'collect', emoji: '🐚' },
  { id: 'marble', name: '彩色弹珠', kind: 'collect', emoji: '🔮' },
  { id: 'feather', name: '彩色羽毛', kind: 'collect', emoji: '🪶' },
  { id: 'oldcoin', name: '古铜钱', kind: 'collect', emoji: '🪙' },
  { id: 'ticket', name: '电影票根', kind: 'collect', emoji: '🎟️' },
  { id: 'dice', name: '幸运骰子', kind: 'collect', emoji: '🎲' },
  { id: 'gem', name: '小宝石', kind: 'collect', emoji: '💎' },
];

export const LOST = TREASURES.filter((t) => t.kind === 'lost');
export const COLLECTIBLES = TREASURES.filter((t) => t.kind === 'collect');

/** Lifetime counters in the save; daily tasks track a subset of them. */
export type StatKey =
  | 'cars'
  | 'perfect'
  | 'stickers'
  | 'poops'
  | 'treasures'
  | 'rush'
  | 'leaves'
  | 'waxed'
  | 'earned'
  | 'bestCombo'
  | 'days'
  | 'lost';

/** What a daily task counts. `combo` is the best combo of the day, not a lifetime stat. */
export type TaskStat = Exclude<StatKey, 'bestCombo' | 'days' | 'lost'> | 'combo';

export interface TaskDef {
  id: string;
  stat: TaskStat;
  text: (n: number) => string;
  /** Target for each tier (levels 1–3, 4–6, 7+). */
  ns: readonly [number, number, number];
  needs?: DirtKind;
  /** Counts the best single value instead of adding up. */
  max?: boolean;
}

export const TASK_POOL: readonly TaskDef[] = [
  { id: 'cars', stat: 'cars', text: (n) => `洗完 ${n} 辆车`, ns: [6, 8, 10] },
  { id: 'perfect', stat: 'perfect', text: (n) => `获得 ${n} 次三星好评`, ns: [3, 5, 6] },
  { id: 'treasure', stat: 'treasures', text: (n) => `发现 ${n} 个宝物`, ns: [2, 3, 4] },
  { id: 'rush', stat: 'rush', text: (n) => `触发 ${n} 次超压`, ns: [2, 3, 4] },
  { id: 'leaves', stat: 'leaves', text: (n) => `清走 ${n} 片落叶`, ns: [15, 25, 35] },
  { id: 'stickers', stat: 'stickers', text: (n) => `撕掉 ${n} 张小广告`, ns: [8, 12, 16], needs: 'sticker' },
  { id: 'poops', stat: 'poops', text: (n) => `清理 ${n} 坨鸟屎`, ns: [6, 9, 12], needs: 'poop' },
  { id: 'waxed', stat: 'waxed', text: (n) => `完成 ${n} 次打蜡抛光`, ns: [2, 3, 4], needs: 'dull' },
  { id: 'combo', stat: 'combo', text: (n) => `单日达成 ${n} 连击`, ns: [3, 4, 5], max: true },
];

/** Continuous-scrubbing milestones: [strokes, banner, bonus coins]. */
export const FLOW_MILESTONES: readonly (readonly [number, string, number])[] = [
  [20, '好爽！', 2],
  [50, '停不下来！', 5],
  [100, '超神了！', 10],
  [200, '洗车之神！', 20],
  [400, '传说级洗车工！', 40],
];

export const TUNING = {
  waterRadius: 24,
  waterRate: 3.1,
  foamRadius: 30,
  foamRate: 3.4,
  scraperRadius: 18,
  polishRadius: 30,
  polishRate: 1.9,
  rushTime: 6,
  rushBoost: { radius: 1.45, rate: 2.2 },
  queuePatience: 55,
  /** Share of a part's dirt that must be gone before it counts as clean. */
  partDone: 0.93,
  queueMax: 4,
  /** Share of the car price that pops out of the dirt as coins while you wash. */
  cleanCoins: 0.35,
  /** Unattended bays pre-rinse at this share of the base water rate… */
  helperBase: 0.16,
  /** …plus this much per apprentice level. */
  helperPerApprentice: 0.06,
  /** Seconds added by the time-up ad or a time card. */
  timeAd: 30,
  /** Rewarded ads a player can watch per calendar day. */
  adDaily: 12,
  /** Offline income cap. */
  offlineMaxHours: 8,
} as const;
