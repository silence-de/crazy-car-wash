import { EVENTS, type EventDef } from '../content';
import type { SaveData } from '../save/schema';
import { hashStr, Rng } from '../util/rng';
import { dirtUnlocked, featureUnlocked } from './unlocks';

/**
 * Weather for the next business day. Deterministic per player and day, and remembered in the save
 * so it doesn't change when the game is reopened. Days 1–2 are always sunny.
 */
export function forecastEvent(s: SaveData): EventDef {
  const kept = s.forecast?.day === s.day ? EVENTS.find((e) => e.id === s.forecast?.id) : undefined;
  if (kept) return kept;
  let ev = EVENTS[0];
  if (s.day >= 3) {
    const rng = new Rng(hashStr(`ev${s.day}:${s.seed}`));
    if (rng.chance(0.55)) {
      const pool = EVENTS.slice(1).filter((e) => !e.needs || (e.needs === 'golden' ? featureUnlocked(s, 'golden') : dirtUnlocked(s, e.needs)));
      if (pool.length) ev = rng.pick(pool);
    }
  }
  s.forecast = { day: s.day, id: ev.id };
  return ev;
}
