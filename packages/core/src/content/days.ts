// Business days: daily goals, weather events and every-fifth-day challenges.
import { roundTo } from '../util/math';
import type { CarId } from './cars';
import type { PropBundle } from './shop';

/** Multipliers and offsets a weather event or challenge applies to a day. */
export interface DayMods {
  mud?: number;
  caked?: number;
  leaves?: number;
  poop?: number;
  sticker?: number;
  price?: number;
  tip?: number;
  patience?: number;
  golden?: number;
  /** Added: extra customers on an untimed day. */
  customers?: number;
  /** Added: chance that a customer is a VIP. */
  vip?: number;
  /** Added: seconds of opening time. */
  time?: number;
}

export type ChallengeId = 'mudrace' | 'vipday' | 'storm';

export interface ChallengeDef {
  id: ChallengeId;
  name: string;
  icon: string;
  desc: string;
  goalMul: number;
  mods: DayMods;
  /** If set, only these cars come (filtered to what is unlocked). */
  cars?: readonly CarId[];
  reward: { coins: number; props: PropBundle };
}

// Every fifth day is a harder showcase day: the main choke point before the next stretch.
export const CHALLENGES: readonly ChallengeDef[] = [
  {
    id: 'mudrace',
    name: '泥巴越野赛',
    icon: '🏁',
    desc: '来的全是泥猴子：泥巴更厚、干泥块更多',
    goalMul: 1.3,
    mods: { mud: 1.45, caked: 2 },
    cars: ['suv', 'pickup', 'tractor', 'mini', 'scooter'],
    reward: { coins: 300, props: { bomb: 1, time: 1 } },
  },
  {
    id: 'vipday',
    name: 'VIP 车队',
    icon: '👑',
    desc: '金卡客人扎堆，出手大方但没耐心',
    goalMul: 2.0,
    mods: { vip: 0.4, tip: 1.2, patience: 0.8 },
    reward: { coins: 600, props: { rush: 1, calm: 1, time: 1 } },
  },
  {
    id: 'storm',
    name: '暴雨夜',
    icon: '⛈️',
    desc: '泥巴、落叶满天飞，营业时间更短',
    goalMul: 1.3,
    mods: { mud: 1.35, leaves: 3, time: -20 },
    reward: { coins: 900, props: { bomb: 2, time: 1 } },
  },
];

export type EventId = 'sunny' | 'rain' | 'autumn' | 'birds' | 'flyers' | 'weekend' | 'influencer';

export interface EventDef {
  id: EventId;
  name: string;
  icon: string;
  desc: string;
  mods: DayMods;
  /** Only rolled once this dirt type or feature is unlocked. */
  needs?: 'poop' | 'sticker' | 'golden';
}

export const EVENTS: readonly EventDef[] = [
  { id: 'sunny', name: '晴天', icon: '☀️', desc: '适合营业的好天气', mods: {} },
  { id: 'rain', name: '雨后', icon: '🌧️', desc: '泥巴更多 · 小费 +20%', mods: { mud: 1.3, tip: 1.2 } },
  { id: 'autumn', name: '落叶季', icon: '🍂', desc: '落叶特别多', mods: { leaves: 2.6 } },
  { id: 'birds', name: '鸟群过境', icon: '🐦', desc: '鸟屎翻倍 · 车费 +10%', mods: { poop: 2.2, price: 1.1 }, needs: 'poop' },
  { id: 'flyers', name: '小广告突袭', icon: '📄', desc: '小广告翻倍 · 车费 +10%', mods: { sticker: 2.2, price: 1.1 }, needs: 'sticker' },
  { id: 'weekend', name: '周末', icon: '🎉', desc: '顾客 +2 · 大家都有点急', mods: { customers: 2, patience: 0.85 } },
  { id: 'influencer', name: '网红打卡日', icon: '📸', desc: '稀有车更多 · 小费 +30%', mods: { golden: 4, tip: 1.3 }, needs: 'golden' },
];

// Income per second of opening time each day asks for (before the challenge multiplier).
// Depends on the day only, so a failed day retried after upgrades is strictly easier.
// Tuned against the human-like bot: comfortable until day 4, a squeeze on every challenge day, and from
// day ~8 the margin shrinks so upgrades, a second bay, props or the ad extension start to matter.
export const GOAL = {
  perSec: [0, 0, 2.7, 2.7, 3.1, 4.3, 6.0, 6.6, 7.3, 8.1, 9.0] as readonly number[],
  growth: 1.09,
  starMul: [1, 1.3, 1.7] as const,
};

export function goalRate(day: number): number {
  const t = GOAL.perSec;
  return day < t.length ? t[day] : t[t.length - 1] * Math.pow(GOAL.growth, day - t.length + 1);
}

export interface DayPlan {
  /** Day 1 is the untimed tutorial. */
  timed: boolean;
  /** Opening time in seconds. */
  time: number;
  /** ★ goal; `stars` holds the ★ / ★★ / ★★★ thresholds. */
  goal: number;
  stars: [number, number, number];
  challenge: ChallengeDef | null;
}

export function challengeForDay(day: number): ChallengeDef | null {
  return day > 0 && day % 5 === 0 ? CHALLENGES[(day / 5 - 1) % CHALLENGES.length] : null;
}

export function dayPlan(day: number): DayPlan {
  if (day <= 1) return { timed: false, time: 0, goal: 0, stars: [0, 0, 0], challenge: null };
  const challenge = challengeForDay(day);
  const time = Math.min(200, 110 + (day - 2) * 10) + (challenge?.mods.time ?? 0);
  const raw = time * goalRate(day) * (challenge ? challenge.goalMul : 1);
  const [a, b, c] = GOAL.starMul;
  return { timed: true, time, goal: roundTo(raw, 10), stars: [roundTo(raw * a, 10), roundTo(raw * b, 10), roundTo(raw * c, 10)], challenge };
}

/** Seconds between customer arrivals on a timed day; more bays bring customers faster. */
export function arrivalGap(day: number, bays: number): number {
  return Math.max(6, 13 - 0.5 * (day - 2)) / (1 + 0.35 * (bays - 1));
}

/** Customers on an untimed day (only day 1 today). */
export function customersForDay(day: number): number {
  const table = [0, 3, 4, 4, 5, 5, 6, 6, 6, 7, 7];
  return day < table.length ? table[day] : Math.min(9, 7 + Math.floor((day - 10) / 4));
}
