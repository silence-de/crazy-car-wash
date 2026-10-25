import { describe, expect, it } from 'vitest';
import {
  addCoins,
  addProps,
  adsLeft,
  claimableTasks,
  claimDailyChest,
  claimTask,
  ensureDaily,
  freshSave,
  noteAd,
  offlineEarnings,
  SAVE_KEY,
  SaveStore,
  taskState,
  trackStat,
  useProp,
  type KeyValueStorage,
  type SaveData,
} from '../src';

class MemoryStorage implements KeyValueStorage {
  map = new Map<string, string>();
  failWrites = false;
  get(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  set(key: string, value: string): void {
    if (this.failWrites) throw new Error('quota');
    this.map.set(key, value);
  }
  remove(key: string): void {
    this.map.delete(key);
  }
}

const save = (patch: Partial<SaveData> = {}): SaveData => Object.assign(freshSave(0, 777), patch);

describe('SaveStore', () => {
  it('round-trips through storage and stamps lastSeen', () => {
    const storage = new MemoryStorage();
    let now = 1000;
    const store = new SaveStore(storage, { now: () => now, newSeed: () => 42 });
    store.load();
    expect(store.data.seed).toBe(42);
    store.data.coins = 321;
    now = 5000;
    expect(store.save()).toBe(true);
    const again = new SaveStore(storage, { now: () => now, newSeed: () => 99 });
    expect(again.load()).toMatchObject({ coins: 321, seed: 42, lastSeen: 5000 });
  });

  it('starts fresh from missing or broken data', () => {
    const storage = new MemoryStorage();
    storage.set(SAVE_KEY, '{not json');
    const store = new SaveStore(storage, { now: () => 7, newSeed: () => 5 });
    expect(store.load()).toEqual(freshSave(7, 5));
  });

  it('upgrades a prototype save, keeping progress and filling new fields', () => {
    const storage = new MemoryStorage();
    // A save written by the web prototype before props, ads and seeds existed.
    storage.set(SAVE_KEY, JSON.stringify({ v: 1, coins: 50, level: 3, day: 4, upgrades: { nozzle: 2 }, stats: { cars: 12 }, album: { cars: { mini: 3 } } }));
    const s = new SaveStore(storage, { now: () => 0, newSeed: () => 11 }).load();
    expect(s).toMatchObject({ coins: 50, level: 3, day: 4, seed: 11, upgrades: { nozzle: 2 }, props: { time: 0, bomb: 0, rush: 0, calm: 0 } });
    expect(s.stats.cars).toBe(12);
    expect(s.stats.perfect).toBe(0);
    expect(s.album.cars).toEqual({ mini: 3 });
    expect(s.album.items).toEqual({});
  });

  it('reports a refused write instead of throwing', () => {
    const storage = new MemoryStorage();
    const store = new SaveStore(storage);
    storage.failWrites = true;
    expect(store.save()).toBe(false);
  });

  it('hydrates from a cloud copy and resets', () => {
    const storage = new MemoryStorage();
    const store = new SaveStore(storage, { now: () => 0, newSeed: () => 3 });
    store.hydrate({ coins: 9, day: 6 });
    expect(store.data).toMatchObject({ coins: 9, day: 6 });
    store.save();
    store.reset();
    expect(storage.get(SAVE_KEY)).toBeNull();
    expect(store.data.coins).toBe(0);
  });
});

describe('wallet', () => {
  it('counts earnings toward stats but not spending', () => {
    const s = save();
    addCoins(s, 10.4, 'd1');
    addCoins(s, -4, 'd1');
    expect(s.coins).toBe(6);
    expect(s.stats.earned).toBe(10);
  });

  it('adds and spends props', () => {
    const s = save();
    addProps(s, { bomb: 2, time: 1 });
    expect(useProp(s, 'bomb')).toBe(true);
    expect(useProp(s, 'calm')).toBe(false);
    expect(s.props).toEqual({ time: 1, bomb: 1, rush: 0, calm: 0 });
  });

  it('allows 12 rewarded ads per calendar day', () => {
    const s = save();
    for (let i = 0; i < 12; i++) noteAd(s, 'd1');
    expect(adsLeft(s, 'd1')).toBe(0);
    expect(adsLeft(s, 'd2')).toBe(12);
  });
});

describe('daily tasks', () => {
  it('rolls three tasks per date, the same ones for the same date and level', () => {
    const a = ensureDaily(save({ level: 1 }), '2026-10-25');
    const b = ensureDaily(save({ level: 1 }), '2026-10-25');
    expect(a.tasks).toHaveLength(3);
    expect(a.tasks).toEqual(b.tasks);
    expect(ensureDaily(save({ level: 1 }), '2026-10-26').tasks).not.toEqual(a.tasks);
    const later = ensureDaily(save({ level: 7 }), '2026-10-25');
    expect(later.tasks.map((t) => t.reward).every((r) => r >= 90)).toBe(true); // tier 2
  });

  it('skips tasks for dirt the player has not met yet', () => {
    for (let d = 1; d <= 28; d++) {
      const ids = ensureDaily(save({ level: 1 }), `2026-2-${d}`).tasks.map((t) => t.id);
      expect(ids).not.toContain('stickers');
      expect(ids).not.toContain('waxed');
    }
  });

  it('tracks, pays each task once and opens the chest after all three', () => {
    const s = save({ level: 4 });
    const today = '2026-10-25';
    const d = ensureDaily(s, today);
    for (const t of d.tasks) {
      expect(claimTask(s, t.id, today)).toBe(0);
      trackStat(s, t.stat, t.n, today);
      expect(taskState(s, t).done).toBe(true);
    }
    expect(claimableTasks(s, today)).toBe(3);
    expect(claimDailyChest(s, today)).toBeNull();
    const paid = d.tasks.reduce((sum, t) => sum + claimTask(s, t.id, today), 0);
    expect(paid).toBe(d.tasks.reduce((sum, t) => sum + t.reward, 0));
    expect(claimTask(s, d.tasks[0].id, today)).toBe(0);
    expect(claimableTasks(s, today)).toBe(1);
    const chest = claimDailyChest(s, today);
    expect(chest).toMatchObject({ coins: 150 + 4 * 40, xp: 60, props: { bomb: 1, time: 1 } });
    expect(claimDailyChest(s, today)).toBeNull();
    expect(s.coins).toBe(paid + 310);
  });

  it('keeps the best value for max-type tasks', () => {
    const s = save();
    const today = 'combo-day';
    s.daily = { key: today, tasks: [{ id: 'combo', stat: 'combo', n: 4, max: true, reward: 40 }], progress: {}, claimed: [], bonus: false };
    trackStat(s, 'combo', 3, today);
    trackStat(s, 'combo', 2, today);
    expect(s.daily.progress.combo).toBe(3);
  });
});

describe('offline earnings', () => {
  const H = 3600e3;
  it('needs the apprentice and at least three minutes away', () => {
    expect(offlineEarnings(save({ lastSeen: 0, offlineFrom: 0 }), 2 * H)).toBeNull();
    expect(offlineEarnings(save({ upgrades: { apprentice: 1 }, lastSeen: 0, offlineFrom: 0 }), 60e3)).toBeNull();
  });

  it('pays the hourly rate, capped at eight hours', () => {
    const s = save({ upgrades: { apprentice: 2 }, lastSeen: 0, offlineFrom: 0 });
    expect(offlineEarnings(s, 2 * H)).toEqual({ ms: 2 * H, amount: 220, cars: 13 });
    expect(offlineEarnings(s, 30 * H)?.amount).toBe(880);
  });
});
