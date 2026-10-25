// Loading, migrating and writing the save. Storage is injected: the game passes the platform's storage.
import { freshSave, SAVE_KEY, SAVE_VERSION, type SaveData } from './schema';

/** The same shape as the platform layer's storage, so the two plug together without a dependency. */
export interface KeyValueStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

type Plain = Record<string, unknown>;
const isPlain = (v: unknown): v is Plain => !!v && typeof v === 'object' && !Array.isArray(v);

/** Copies `data` over `base`, recursing into nested objects; arrays and values replace. */
export function deepMerge<T>(base: T, data: unknown): T {
  if (!isPlain(base) || !isPlain(data)) return base;
  const out = base as Plain;
  for (const k of Object.keys(data)) {
    const cur = out[k];
    const next = data[k];
    if (isPlain(cur) && isPlain(next)) deepMerge(cur, next);
    else if (next !== undefined) out[k] = next;
  }
  return base;
}

/** Brings any stored save up to the current version. Unknown or broken data gives a fresh save. */
export function migrateSave(raw: unknown, now: number, seed: number): SaveData {
  const fresh = freshSave(now, seed);
  if (!isPlain(raw)) return fresh;
  // v1 is the web prototype's layout. Future versions add their upgrade steps here, before the merge.
  const save = deepMerge(fresh, raw);
  save.v = SAVE_VERSION;
  if (!save.seed) save.seed = seed;
  return save;
}

export interface SaveStoreOptions {
  key?: string;
  now?: () => number;
  /** Seed for a brand-new player. */
  newSeed?: () => number;
}

export class SaveStore {
  data: SaveData;
  private readonly key: string;
  private readonly now: () => number;
  private readonly newSeed: () => number;

  constructor(
    private readonly storage: KeyValueStorage,
    options: SaveStoreOptions = {},
  ) {
    this.key = options.key ?? SAVE_KEY;
    this.now = options.now ?? Date.now;
    this.newSeed = options.newSeed ?? (() => (Math.random() * 1e9) | 0);
    this.data = freshSave(this.now(), this.newSeed());
  }

  load(): SaveData {
    let raw: unknown = null;
    try {
      const text = this.storage.get(this.key);
      raw = text ? JSON.parse(text) : null;
    } catch {
      raw = null;
    }
    this.data = migrateSave(raw, this.now(), this.newSeed());
    return this.data;
  }

  /** Returns false when the platform refused the write (storage full or unavailable). */
  save(): boolean {
    try {
      this.data.lastSeen = this.now();
      this.storage.set(this.key, JSON.stringify(this.data));
      return true;
    } catch {
      return false;
    }
  }

  /** Replace the save with data handed back from elsewhere (a cloud copy, the web viewer). */
  hydrate(raw: unknown): SaveData {
    this.data = migrateSave(raw, this.now(), this.newSeed());
    return this.data;
  }

  reset(): void {
    try {
      this.storage.remove(this.key);
    } catch {
      /* nothing stored, nothing to remove */
    }
    this.data = freshSave(this.now(), this.newSeed());
  }
}
