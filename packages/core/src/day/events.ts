// What a business day reports to the presentation: everything to animate, play and show.
import type { CarId, ChallengeId, DirtKind, PropBundle, PropId, SpeciesId, ToolId, TreasureId } from '../content';
import type { Payout, Stars } from '../economy/pay';
import type { SimEvent } from '../sim';
import type { Customer } from './customer';

/** Coaching bubbles: the very first car, and the first car with each new dirt type. */
export type CoachKey = 'first' | DirtKind;

/** Tool tips, at most one per kind every 5 seconds. */
export type HintKind = 'foam' | 'scraper' | 'polishMud' | 'noWax';

/**
 * Where coins came from: dirt washing off, a finished part, a grime object, a found treasure,
 * a scrubbing streak, the fare at the end, or a part finished by the spray head of an unattended bay.
 */
export type CoinSource = 'clean' | 'part' | 'object' | 'treasure' | 'flow' | 'pay' | 'helper';

export type DayEvent =
  /** Joined the queue. */
  | { type: 'queue'; customer: Customer }
  /** Gave up waiting. */
  | { type: 'walkout'; customer: Customer; line: string }
  /** A car pulls into a bay: driving in for the bay on screen, already there for a background bay. */
  | { type: 'carIn'; bay: number; customer: Customer; background: boolean }
  /** The car on screen has stopped and can be washed. */
  | { type: 'carReady'; bay: number; customer: Customer }
  /** Something happened on a car (part finished, object removed, …), in car units. */
  | { type: 'sim'; bay: number; e: SimEvent }
  /** Coins earned. Car-unit position when there is one; clean coins pop out where the player is scrubbing. */
  | { type: 'coins'; amount: number; source: CoinSource; bay: number | null; x?: number; y?: number; n?: number }
  /** Today's ★, ★★ or ★★★ goal reached. */
  | { type: 'goalStar'; index: 0 | 1 | 2; next: number | null }
  | { type: 'flow'; n: number; text: string; coins: number }
  /** High pressure on or off. `first` the first time ever. */
  | { type: 'rush'; on: boolean; duration: number; first: boolean }
  | { type: 'hint'; kind: HintKind }
  | { type: 'treasure'; bay: number; id: TreasureId | 'coin'; kind: 'coin' | 'lost' | 'collect'; value: number; first: boolean; x: number; y: number }
  /** A long vehicle's section is done and the car rolls on to section `index`. */
  | { type: 'segment'; bay: number; index: number; count: number }
  /** A car is clean and paid. `washT` against `par` decided the stars. */
  | { type: 'finish'; bay: number; customer: Customer; payout: Payout; background: boolean; levels: number[]; washT: number; par: number }
  /** The car has driven off (or, for a background bay, was handed back). */
  | { type: 'carOut'; bay: number }
  | { type: 'levelUp'; level: number }
  /** Show (key) or hide (null) the coaching bubble; `cleared` when the player did what it asked. */
  | { type: 'coach'; key: CoachKey | null; cleared?: CoachKey }
  | { type: 'bay'; index: number; auto: boolean }
  | { type: 'tool'; id: ToolId }
  | { type: 'locked'; tool: ToolId; level: number }
  | { type: 'prop'; id: PropId }
  | { type: 'extend'; seconds: number; viaAd: boolean }
  /** Closing time short of the goal: offer a time card or an ad, or end the day. */
  | { type: 'timeUp'; goal: number; earned: number; missing: number; adUsed: boolean; timeCards: number }
  | { type: 'dayEnd'; summary: DaySummary }
  /** A good moment to write the save to storage. */
  | { type: 'save' };

export interface BestCar {
  customerId: number;
  type: CarId;
  name: string;
  species: SpeciesId;
  color: string;
  golden: boolean;
  dirtScore: number;
  /** Seconds it took. */
  t: number;
  stars: Stars;
}

export interface DayResults {
  /** Fares, tips, combo bonuses, lost-item rewards and found coins, part coins. */
  base: number;
  tips: number;
  combo: number;
  treasure: number;
  bits: number;
  perfect: number;
  stars: Stars[];
  found: (TreasureId | 'coin')[];
  stickers: number;
  poops: number;
  leaves: number;
  waxed: number;
  rush: number;
  props: number;
  bestFlow: number;
}

export interface DaySummary {
  day: number;
  passed: boolean;
  timed: boolean;
  goal: number;
  goals: [number, number, number];
  /** Everything earned today (whole coins). */
  earned: number;
  challenge: ChallengeId | null;
  /** Challenge-day prize, already paid. */
  reward: { coins: number; props: PropBundle } | null;
  served: number;
  lost: number;
  /** Cars still being washed when the day ended. */
  abandoned: number;
  bestCombo: number;
  /** ★ count for the day (0 when failed). */
  dayStars: number;
  dayXP: number;
  /** Levels reached today, and the props they brought (already added). */
  levelUps: number[];
  gifts: PropBundle;
  /** Time extensions bought with an ad. */
  adExtensions: number;
  best: BestCar | null;
  res: DayResults;
}
