// Grime objects on a car. They keep the shape data the prototype generated (outlines, crack lines,
// sticker text) so the renderer can draw them exactly as before.
import type { TreasureId } from '../content';
import type { Point } from './shapes';

export const STICKER_PAPERS = ['#FFFDF4', '#FFF3B5', '#FFE0E8', '#E2F3FF', '#E9FFE6'] as const;
export const STICKER_INKS = ['#E5484D', '#2F6FB0', '#2C3240', '#D9480F'] as const;
export const STICKER_ADS = ['开锁', '办证', '通下水道', '高价回收', '搬家', '租房', '刻章', '家电维修', '收旧车', '清洗油烟机'] as const;
export const STICKER_ADS_SUB = ['138****6688', '全城最低价', '24小时上门', '诚信经营', '一个电话就到'] as const;
export const LEAF_COLORS = ['#E8A33D', '#D96B3B', '#F2C94C', '#8BBF5A', '#C4553A', '#E07B39'] as const;

/** How much each grime object counts toward a car's cleaning progress. */
export const OBJECT_WEIGHT = { sticker: 110, poop: 120, oil: 170, caked: 120, leaf: 10, ladybug: 45 } as const;

interface Base {
  x: number;
  y: number;
  r: number;
  dead?: boolean;
}

/** Dried mud: scrape it, or water it slowly. */
export interface CakedObject extends Base {
  kind: 'caked';
  outline: Point[];
  cracks: [number, number, number, number][];
  hp: number;
  softened: boolean;
  hitT: number;
}

/** Needs foam to soften before water works. */
export interface OilObject extends Base {
  kind: 'oil';
  outline: Point[];
  hp: number;
  softened: boolean;
  hitT: number;
}

/** Peeled off with the scraper, from the corner nearest the first stroke. */
export interface StickerObject extends Base {
  kind: 'sticker';
  w: number;
  h: number;
  rot: number;
  color: string;
  ink: string;
  text: string;
  sub: string;
  peel: number;
  dir: Point | null;
  corner: Point | null;
  /** Length of the peel along `dir`. */
  D: number;
}

/** Needs foam to soften; then water or the scraper. */
export interface PoopObject extends Base {
  kind: 'poop';
  drops: [number, number, number][];
  outline: Point[];
  inner: Point[];
  hp: number;
  softened: boolean;
  hitT: number;
}

/** Flicked away by any tool. */
export interface LeafObject extends Base {
  kind: 'leaf';
  rot: number;
  color: string;
  vx?: number;
  vy?: number;
}

/** Flies off when a tool comes close; some land again elsewhere. */
export interface LadybugObject extends Base {
  kind: 'ladybug';
  rot: number;
  state: 'sit' | 'fly';
  t: number;
  walkT: number;
  heading: number;
  relanded: boolean;
  wing: number;
  z: number;
  land: Point | null;
  from?: Point;
  vx?: number;
  vy?: number;
}

/** Hidden under mud; revealed (and collected) once the dirt over it is mostly gone. */
export interface TreasureObject extends Base {
  kind: 'treasure';
  id: TreasureId | 'coin';
  tkind: 'lost' | 'collect' | 'coin';
  emoji: string;
  name?: string;
  value: number;
  revealed: boolean;
  revealT: number;
}

export type DirtObject = CakedObject | OilObject | StickerObject | PoopObject | LeafObject | LadybugObject | TreasureObject;
export type ObjectKind = DirtObject['kind'];

/** What dirt a car arrives with (built per customer by the business day). */
export interface DirtPlan {
  /** Mud level, roughly 0.45–1.7. */
  mud: number;
  leaves: number;
  stickers: number;
  caked: number;
  poop: number;
  oil: number;
  ladybugs: number;
  /** Oxidised paint for a wax order. */
  dull: boolean;
  treasures: { id: TreasureId | 'coin'; value?: number }[];
}

export interface BBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export type RemovedHow = 'scrape' | 'water' | 'bomb' | 'flick' | 'away' | 'found';

/** What happened on the car, for sound, particles, coins and coaching. */
export type SimEvent =
  | { type: 'part'; p: number; name: string; x: number; y: number; bbox: BBox }
  | { type: 'removed'; kind: ObjectKind; x: number; y: number; how: RemovedHow; o: DirtObject }
  | { type: 'bugfly' | 'bugland' | 'soften'; x: number; y: number }
  | { type: 'reveal'; x: number; y: number; o: TreasureObject };
