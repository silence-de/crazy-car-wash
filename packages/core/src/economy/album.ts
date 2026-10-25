import type { SaveData } from '../save/schema';
import { addCoins } from '../save/wallet';

/** Distinct car types washed that earn an album reward. */
export const ALBUM_MILESTONES = [5, 10, 14] as const;

export const albumMilestoneReward = (n: number): number => n * 60;

/** Milestones reached but not yet collected. */
export function albumReady(s: SaveData): number[] {
  const seen = Object.keys(s.album.cars).length;
  return ALBUM_MILESTONES.filter((n) => seen >= n && !s.claimed[`cars${n}`]);
}

/** Collects a milestone. Returns the coins paid (0 when not ready or already collected). */
export function claimAlbumMilestone(s: SaveData, n: number, today: string): number {
  if (!albumReady(s).includes(n)) return 0;
  s.claimed[`cars${n}`] = true;
  const coins = albumMilestoneReward(n);
  addCoins(s, coins, today);
  return coins;
}
