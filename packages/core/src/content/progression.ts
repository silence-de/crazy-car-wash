// Tools, dirt types, features and the level curve that unlocks them.
import type { CarId } from './cars';

export type ToolId = 'water' | 'scraper' | 'foam' | 'polisher';

export interface ToolDef {
  id: ToolId;
  name: string;
  unlock: number;
  hint: string;
}

export const TOOLS: readonly ToolDef[] = [
  { id: 'water', name: '水枪', unlock: 1, hint: '冲泥巴 · 冲泡沫' },
  { id: 'scraper', name: '刮刀', unlock: 2, hint: '撕小广告 · 刮干泥块' },
  { id: 'foam', name: '泡沫', unlock: 3, hint: '软化鸟屎和油污' },
  { id: 'polisher', name: '抛光', unlock: 5, hint: '打蜡，让车漆发亮' },
];

export type DirtKind = 'mud' | 'leaf' | 'sticker' | 'caked' | 'poop' | 'ladybug' | 'oil' | 'dull';

export const DIRT_UNLOCK: Readonly<Record<DirtKind, number>> = {
  mud: 1,
  leaf: 1,
  sticker: 2,
  caked: 2,
  poop: 3,
  ladybug: 3,
  oil: 4,
  dull: 5,
};

export const DIRT_INFO: Readonly<Record<DirtKind, { name: string; tool: ToolId | 'any' }>> = {
  mud: { name: '泥巴', tool: 'water' },
  leaf: { name: '落叶', tool: 'any' },
  sticker: { name: '小广告', tool: 'scraper' },
  caked: { name: '干泥块', tool: 'scraper' },
  poop: { name: '鸟屎', tool: 'foam' },
  oil: { name: '油污', tool: 'foam' },
  ladybug: { name: '小瓢虫', tool: 'any' },
  dull: { name: '氧化车漆', tool: 'polisher' },
};

/** Coaching shown the first time a dirt type appears. Text may use RichText tags (<b>). */
export const NEW_DIRT: Readonly<Partial<Record<DirtKind, { tool: ToolId | null; title: string; text: string }>>> = {
  sticker: { tool: 'scraper', title: '新污渍：小广告', text: '选【刮刀】，在小广告上来回划，<b>撕下来</b>超解压！' },
  caked: { tool: 'scraper', title: '新污渍：干泥块', text: '用【刮刀】刮碎它，水枪也能慢慢冲掉。' },
  poop: { tool: 'foam', title: '新污渍：鸟屎', text: '水冲不动！先用【泡沫】盖住软化，再用水冲掉。' },
  oil: { tool: 'foam', title: '新污渍：油污', text: '和鸟屎一样：<b>泡沫软化 → 水枪冲走</b>。' },
  ladybug: { tool: null, title: '小瓢虫来串门', text: '靠近它们就会飞走，有的还会飞回来，追上去！' },
  dull: { tool: 'polisher', title: '打蜡订单', text: '先冲干净，再用【抛光】来回擦，让车漆闪闪发亮。' },
};

export type FeatureId = 'requests' | 'lost' | 'golden' | 'vip' | 'events';

export const FEATURE_UNLOCK: Readonly<Record<FeatureId, number>> = {
  requests: 4,
  lost: 5,
  golden: 7,
  vip: 9,
  events: 3,
};

export const FEATURE_NAMES: Readonly<Record<Exclude<FeatureId, 'events'>, string>> = {
  requests: '顾客特殊要求',
  lost: '失物招领',
  golden: '稀有金色涂装',
  vip: '金卡 VIP 顾客',
};

export interface LevelUnlock {
  tools?: readonly ToolId[];
  cars?: readonly CarId[];
  dirt?: readonly DirtKind[];
  features?: readonly FeatureId[];
}

export const LEVEL_UNLOCKS: Readonly<Record<number, LevelUnlock>> = {
  2: { tools: ['scraper'], cars: ['pickup'], dirt: ['sticker', 'caked'] },
  3: { tools: ['foam'], cars: ['suv', 'scooter'], dirt: ['poop', 'ladybug'] },
  4: { cars: ['van', 'icecream'], dirt: ['oil'], features: ['requests'] },
  5: { tools: ['polisher'], cars: ['convertible'], dirt: ['dull'], features: ['lost'] },
  6: { cars: ['bus'] },
  7: { cars: ['vintage'], features: ['golden'] },
  8: { cars: ['firetruck'] },
  9: { cars: ['limo'], features: ['vip'] },
  10: { cars: ['tractor'] },
};

/** XP needed to reach each level (index = level). Past the table each level costs 650 more. */
export const LEVEL_XP: readonly number[] = [0, 0, 50, 200, 400, 650, 950, 1300, 1700, 2150, 2650, 3200, 3800, 4450];

export function xpForLevel(level: number): number {
  if (level < LEVEL_XP.length) return LEVEL_XP[level];
  return LEVEL_XP[LEVEL_XP.length - 1] + (level - LEVEL_XP.length + 1) * 650;
}
