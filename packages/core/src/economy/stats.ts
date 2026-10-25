// Numbers derived from upgrades and level.
import { TUNING } from '../content';
import type { SaveData } from '../save/schema';
import { upg } from './unlocks';

export interface ToolStats {
  waterR: number;
  waterRate: number;
  foamR: number;
  foamRate: number;
  scraperR: number;
  /** Scraper strength multiplier. */
  blade: number;
  polishR: number;
  polishRate: number;
  /** Seconds of high pressure per charge. */
  rushTime: number;
  /** High-pressure charge speed multiplier. */
  rushFill: number;
}

export function toolStats(s: SaveData): ToolStats {
  const rushLv = upg(s, 'rush');
  return {
    waterR: 28 * (1 + 0.08 * upg(s, 'nozzle')),
    waterRate: 7.5 * (1 + 0.12 * upg(s, 'pump')),
    foamR: 30 * (1 + 0.15 * upg(s, 'foamer')),
    foamRate: 3.4 * (1 + 0.15 * upg(s, 'foamer')),
    scraperR: 18,
    blade: 1 + 0.3 * upg(s, 'blade'),
    polishR: 34,
    polishRate: 3.4 * (1 + 0.25 * upg(s, 'motor')),
    rushTime: 6 + rushLv,
    rushFill: 1 + 0.1 * rushLv,
  };
}

export interface EconMultipliers {
  priceMul: number;
  tipMul: number;
  patienceMul: number;
}

export function econ(s: SaveData): EconMultipliers {
  return {
    priceMul: (1 + 0.1 * upg(s, 'neon')) * (1 + 0.04 * (s.level - 1)),
    tipMul: 1 + 0.15 * upg(s, 'coffee'),
    patienceMul: 1 + 0.2 * upg(s, 'sofa'),
  };
}

export const bayCount = (s: SaveData): number => 1 + upg(s, 'bay2') + upg(s, 'bay3');

/** Share of the base water rate at which unattended bays pre-rinse (0 without a second bay). */
export function helperRate(s: SaveData): number {
  return upg(s, 'bay2') ? TUNING.helperBase + TUNING.helperPerApprentice * upg(s, 'apprentice') : 0;
}
