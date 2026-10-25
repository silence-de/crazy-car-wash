// Shop upgrades and one-shot props.
import { roundTo } from '../util/math';

export type UpgradeId =
  | 'nozzle'
  | 'pump'
  | 'blade'
  | 'rush'
  | 'foamer'
  | 'motor'
  | 'sofa'
  | 'coffee'
  | 'neon'
  | 'apprentice'
  | 'bay2'
  | 'bay3';

export interface UpgradeDef {
  id: UpgradeId;
  tab: 'tool' | 'shop';
  icon: string;
  name: string;
  max: number;
  base: number;
  growth: number;
  unlock: number;
  /** Effect text at the given level (0 = not bought yet). */
  desc: (level: number) => string;
}

/** Offline income per hour for each apprentice level. */
export function apprenticeRate(level: number): number {
  return [0, 60, 110, 180, 270, 400][level] ?? 0;
}

export const UPGRADES: readonly UpgradeDef[] = [
  { id: 'nozzle', tab: 'tool', icon: 'water', name: '扩口喷嘴', max: 8, base: 45, growth: 1.68, unlock: 1, desc: (l) => `水柱更粗：范围 +${Math.round(l * 8)}%` },
  { id: 'pump', tab: 'tool', icon: 'water', name: '增压水泵', max: 8, base: 60, growth: 1.7, unlock: 1, desc: (l) => `冲洗力度 +${Math.round(l * 12)}%` },
  { id: 'blade', tab: 'tool', icon: 'scraper', name: '锋利刀片', max: 5, base: 90, growth: 1.8, unlock: 2, desc: (l) => `撕广告、刮泥块 +${l * 30}%` },
  { id: 'rush', tab: 'tool', icon: 'rush', name: '超压引擎', max: 5, base: 120, growth: 1.8, unlock: 2, desc: (l) => `超压 +${l} 秒，充能 +${l * 10}%` },
  { id: 'foamer', tab: 'tool', icon: 'foam', name: '大容量泡沫罐', max: 5, base: 110, growth: 1.8, unlock: 3, desc: (l) => `泡沫范围与速度 +${l * 15}%` },
  { id: 'motor', tab: 'tool', icon: 'polisher', name: '高速抛光电机', max: 5, base: 160, growth: 1.8, unlock: 5, desc: (l) => `抛光速度 +${l * 25}%` },
  { id: 'sofa', tab: 'shop', icon: 'sofa', name: '候车沙发', max: 5, base: 100, growth: 1.9, unlock: 2, desc: (l) => `排队顾客耐心 +${l * 20}%` },
  { id: 'coffee', tab: 'shop', icon: 'coffee', name: '咖啡角', max: 5, base: 150, growth: 1.9, unlock: 3, desc: (l) => `小费 +${l * 15}%` },
  { id: 'neon', tab: 'shop', icon: 'neon', name: '霓虹招牌', max: 5, base: 260, growth: 1.95, unlock: 4, desc: (l) => `车费 +${l * 10}%` },
  {
    id: 'apprentice',
    tab: 'shop',
    icon: 'duck',
    name: '鸭鸭学徒',
    max: 5,
    base: 300,
    growth: 2,
    unlock: 4,
    desc: (l) => (l ? `离线每小时赚 ¥${apprenticeRate(l)} · 帮你预冲其他工位 +${l * 40}%` : '离线时帮你洗车赚钱'),
  },
  { id: 'bay2', tab: 'shop', icon: 'bay', name: '第二工位', max: 1, base: 480, growth: 1, unlock: 4, desc: () => '同时停两辆车；你没在洗的那辆，喷头会自动预冲洗' },
  { id: 'bay3', tab: 'shop', icon: 'bay', name: '第三工位', max: 1, base: 2200, growth: 1, unlock: 8, desc: () => '三个工位轮流洗，高峰期不再手忙脚乱' },
];

export function upgradeDef(id: UpgradeId): UpgradeDef {
  const u = UPGRADES.find((x) => x.id === id);
  if (!u) throw new Error(`unknown upgrade: ${id}`);
  return u;
}

/** Price of buying `level + 1`, rounded to ¥5. */
export function upgradeCost(u: UpgradeDef, level: number): number {
  return roundTo(u.base * Math.pow(u.growth, level), 5);
}

export type PropId = 'time' | 'bomb' | 'rush' | 'calm';
export type PropBundle = Partial<Record<PropId, number>>;

export interface PropDef {
  id: PropId;
  name: string;
  desc: string;
}

// Earned from level-ups, challenge days, the daily chest, or a rewarded ad.
export const PROPS: readonly PropDef[] = [
  { id: 'time', name: '加时卡', desc: '营业时间 +30 秒' },
  { id: 'bomb', name: '泡泡炸弹', desc: '当前这辆车瞬间洗掉一大半' },
  { id: 'rush', name: '超压瓶', desc: '立刻进入 8 秒超压' },
  { id: 'calm', name: '安抚咖啡', desc: '排队客人的耐心全部回满' },
];

export const LEVEL_GIFTS: Readonly<Record<number, PropBundle>> = {
  2: { time: 1, bomb: 2, rush: 1, calm: 1 },
  4: { bomb: 1, time: 1 },
  6: { rush: 1, calm: 1, time: 1 },
  8: { bomb: 2, time: 1 },
  10: { time: 2, rush: 1 },
};

/** The daily-tasks chest. */
export const DAILY_CHEST: PropBundle = { bomb: 1, time: 1 };
