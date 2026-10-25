import { CARS, DIRT_UNLOCK, FEATURE_UNLOCK, TOOLS, type CarId, type DirtKind, type FeatureId, type ToolId, type UpgradeId } from '../content';
import type { SaveData } from '../save/schema';

export const upg = (s: SaveData, id: UpgradeId): number => s.upgrades[id] ?? 0;

export const toolUnlocked = (s: SaveData, id: ToolId): boolean => (TOOLS.find((t) => t.id === id)?.unlock ?? 99) <= s.level;

export const carUnlocked = (s: SaveData, id: CarId): boolean => CARS[id].unlock <= s.level;

export const dirtUnlocked = (s: SaveData, k: DirtKind): boolean => DIRT_UNLOCK[k] <= s.level;

export const featureUnlocked = (s: SaveData, k: FeatureId): boolean => FEATURE_UNLOCK[k] <= s.level;
