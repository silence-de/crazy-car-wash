import { xpForLevel } from '../content';
import type { SaveData } from '../save/schema';

/** Adds XP and returns every level reached by it (empty when none). */
export function addXP(s: SaveData, n: number): number[] {
  s.xp += Math.round(n);
  const gained: number[] = [];
  while (s.xp >= xpForLevel(s.level + 1)) {
    s.level++;
    gained.push(s.level);
  }
  return gained;
}

export function xpProgress(s: SaveData): { cur: number; need: number; frac: number } {
  const a = xpForLevel(s.level);
  const b = xpForLevel(s.level + 1);
  return { cur: s.xp - a, need: b - a, frac: (s.xp - a) / (b - a) };
}

/** XP for one washed car. */
export const carXp = (stars: number, price: number): number => Math.round(4 + stars * 2 + price / 12);

/** XP at the end of a business day. A failed day still gives a little. */
export const dayXp = (passed: boolean, stars: number, challenge: boolean): number => (passed ? 15 + 15 * stars + (challenge ? 40 : 0) : 10);
