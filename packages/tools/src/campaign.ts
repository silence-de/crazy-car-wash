// Plays consecutive business days from a new save, the way the v0.3 calibration did: the bot washes;
// at closing time short of the goal it may spend time cards or watch one ad; after every day it buys
// the cheapest upgrades it can afford (tools first, up to six); a failed day is played again.
import {
  bayCount,
  BusinessDay,
  buyUpgrade,
  forecastEvent,
  freshSave,
  hashStr,
  noteAd,
  REFERENCE_VIEWPORT,
  REFERENCE_VIEWPORT_BAYS,
  Rng,
  TUNING,
  UPGRADES,
  upgradeInfo,
  type CarId,
  type SaveData,
  type UpgradeId,
} from '@ccw/core';
import { Bot } from './bot';

export interface Profile {
  id: string;
  name: string;
  skill: number;
  useProps: boolean;
  useAds: boolean;
}

export const PROFILES: Readonly<Record<'strong' | 'human' | 'humanProps', Profile>> = {
  strong: { id: 'strong', name: '强玩家', skill: 1, useProps: false, useAds: false },
  human: { id: 'human', name: '拟人 · 不用道具', skill: 0.55, useProps: false, useAds: false },
  humanProps: { id: 'humanProps', name: '拟人 · 用道具和广告', skill: 0.55, useProps: true, useAds: true },
};

export interface CarRecord {
  day: number;
  type: CarId;
  washT: number;
  par: number;
  stars: number;
  pay: number;
  background: boolean;
}

export interface DayRecord {
  day: number;
  /** 0 for the first try, 1 for the first replay… */
  attempt: number;
  passed: boolean;
  earned: number;
  goal: number;
  challenge: string | null;
  event: string;
  /** Shop level and bays at the start of the day. */
  level: number;
  bays: number;
  served: number;
  lost: number;
  bestFlow: number;
  timeCards: number;
  ads: number;
  /** Wallet after the day and the upgrades bought with it. */
  coins: number;
  buys: UpgradeId[];
}

export interface CampaignResult {
  profile: Profile;
  seed: number;
  days: DayRecord[];
  cars: CarRecord[];
  save: SaveData;
  stalls: string[];
  /** Day the run gave up on after too many tries, if any. */
  stuck: number | null;
}

export interface CampaignOptions {
  profile: Profile;
  seed: number;
  /** Days to pass. */
  days: number;
  /** Tries per day before giving up. */
  maxAttempts?: number;
  /** Game seconds per frame (the browser runs had 0.05: 60 fps at 3× speed). */
  dt?: number;
  /** Calendar day for daily tasks and the ad budget. */
  today?: string;
  onDay?: (r: DayRecord) => void;
}

/** After a day: the cheapest affordable upgrade, tools before shop items, up to six times. */
export function shopAfterDay(save: SaveData): UpgradeId[] {
  const buys: UpgradeId[] = [];
  for (let n = 0; n < 6; n++) {
    let bought = false;
    for (const tab of ['tool', 'shop'] as const) {
      const offers = UPGRADES.filter((u) => u.tab === tab)
        .map((u) => ({ id: u.id, st: upgradeInfo(save, u) }))
        .filter((o) => o.st.affordable)
        .sort((a, b) => a.st.cost - b.st.cost);
      if (!offers.length) continue;
      buyUpgrade(save, offers[0].id);
      buys.push(offers[0].id);
      bought = true;
      break;
    }
    if (!bought) break;
  }
  return buys;
}

export function playCampaign(opts: CampaignOptions): CampaignResult {
  const { profile, seed } = opts;
  const dt = opts.dt ?? 0.05;
  const today = opts.today ?? '2026-10-20';
  const maxAttempts = opts.maxAttempts ?? 8;
  const save = freshSave(0, seed);
  const bot = new Bot({ skill: profile.skill, useProps: profile.useProps, useAds: profile.useAds, rng: new Rng(hashStr(`bot:${seed}`)) });
  const days: DayRecord[] = [];
  const cars: CarRecord[] = [];
  const last = save.day + opts.days;
  let stuck: number | null = null;
  while (save.day < last) {
    const d = save.day;
    const attempt = days.filter((r) => r.day === d).length;
    if (attempt >= maxAttempts) {
      stuck = d;
      break;
    }
    const event = forecastEvent(save);
    const level = save.level;
    const bays = bayCount(save);
    const day = new BusinessDay({ save, today, seed: hashStr(`day:${seed}:${d}:${attempt}`), event, viewport: bays > 1 ? REFERENCE_VIEWPORT_BAYS : REFERENCE_VIEWPORT });
    let timeCards = 0;
    let ads = 0;
    for (let t = 0; !day.ended; t += dt) {
      if (t > 3600) throw new Error(`day ${d} did not end`);
      if (day.closing) {
        bot.step(day, dt); // lets go of the screen, as for the closing-time dialog
        if (profile.useProps && save.props.time > 0) {
          day.useTimeCard();
          timeCards++;
        } else if (profile.useAds && day.canExtendWithAd()) {
          noteAd(save, today);
          day.extend(TUNING.timeAd, true);
          ads++;
        } else day.end(false);
        continue;
      }
      bot.step(day, dt);
      day.update(dt);
      for (const e of day.takeEvents()) {
        if (e.type !== 'finish') continue;
        cars.push({ day: d, type: e.customer.type, washT: Math.round(e.washT * 10) / 10, par: e.par, stars: e.payout.stars, pay: e.payout.total, background: e.background });
      }
    }
    const sum = day.summary!;
    const buys = shopAfterDay(save);
    const rec: DayRecord = {
      day: d,
      attempt,
      passed: sum.passed,
      earned: sum.earned,
      goal: sum.goal,
      challenge: sum.challenge,
      event: day.event.id,
      level,
      bays,
      served: sum.served,
      lost: sum.lost,
      bestFlow: sum.res.bestFlow,
      timeCards,
      ads,
      coins: save.coins,
      buys,
    };
    days.push(rec);
    opts.onDay?.(rec);
  }
  return { profile, seed, days, cars, save, stalls: bot.stalls, stuck };
}
