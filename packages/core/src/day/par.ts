// Par time: how long a decent player with un-upgraded tools needs for a car. Washing within par earns
// ★★★, within 1.6× par ★★. Tools are a fixed size on screen, so a car shown bigger takes longer.
import type { RequestId } from '../content';
import { CS, FILM_W, type WashCar } from '../sim';

/** Un-upgraded tool sizes (screen pixels) and strengths, as in toolStats() at level 0. */
export const BASE_TOOLS = { waterR: 28, waterRate: 7.5, polishR: 34, polishRate: 3.4 } as const;

const EFFICIENCY = 0.42;

/**
 * @param scale screen pixels per car unit (CarLayout.s)
 * @param carsWashed lifetime cars before this one: the first three get extra time
 */
export function estimatePar(car: WashCar, request: RequestId | null, scale: number, carsWashed: number): number {
  const cell = CS * CS * scale * scale;
  const waterCap = BASE_TOOLS.waterRate * Math.PI * BASE_TOOLS.waterR ** 2 * 0.5 * EFFICIENCY;
  let par = 4 + ((car.mud.total + car.film.total * FILM_W) * cell) / waterCap;
  const n = car.counts;
  par += (n.sticker ?? 0) * 1.4 + (n.caked ?? 0) * 1.8 + (n.poop ?? 0) * 1.9 + (n.oil ?? 0) * 2.3 + (n.leaf ?? 0) * 0.25 + (n.ladybug ?? 0) * 1.1;
  let tools = 1;
  if (n.sticker || n.caked) tools++;
  if (n.poop || n.oil) tools++;
  if (car.dull) {
    tools++;
    par += (car.dull.total * cell) / (BASE_TOOLS.polishRate * Math.PI * BASE_TOOLS.polishR ** 2 * 0.5 * EFFICIENCY);
  }
  par += (tools - 1) * 1.6;
  if (request === 'vip') par *= 0.9;
  par *= carsWashed < 3 ? 1.6 : 0.72;
  return Math.max(8, Math.round(par));
}
