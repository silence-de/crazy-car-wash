import { UPGRADES, upgradeCost, upgradeDef, type UpgradeDef, type UpgradeId } from '../content';
import type { SaveData } from '../save/schema';
import { upg } from './unlocks';

export interface UpgradeState {
  lv: number;
  locked: boolean;
  maxed: boolean;
  /** Price of the next level (0 when maxed). */
  cost: number;
  affordable: boolean;
}

export function upgradeInfo(s: SaveData, u: UpgradeDef): UpgradeState {
  const lv = upg(s, u.id);
  const locked = u.unlock > s.level;
  const maxed = lv >= u.max;
  const cost = maxed ? 0 : upgradeCost(u, lv);
  return { lv, locked, maxed, cost, affordable: !locked && !maxed && s.coins >= cost };
}

export const affordableUpgrades = (s: SaveData): number => UPGRADES.filter((u) => upgradeInfo(s, u).affordable).length;

/** Spends the coins and raises the level. Returns false when locked, maxed or too expensive. */
export function buyUpgrade(s: SaveData, id: UpgradeId): boolean {
  const st = upgradeInfo(s, upgradeDef(id));
  if (!st.affordable) return false;
  s.coins -= st.cost;
  s.upgrades[id] = st.lv + 1;
  return true;
}
