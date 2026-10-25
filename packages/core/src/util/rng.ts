// Seeded randomness. The same seed and the same calls give the same results on every platform,
// which is what lets the balance bots and bug reports be replayed exactly.

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a hash of a string, for turning names and dates into seeds. */
export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export class Rng {
  private readonly f: () => number;

  constructor(seed: number = (Math.random() * 2 ** 32) >>> 0) {
    this.f = mulberry32(seed);
  }

  next(): number {
    return this.f();
  }

  range(a: number, b: number): number {
    return a + (b - a) * this.f();
  }

  /** Integer in [a, b], both ends included. */
  int(a: number, b: number): number {
    return Math.floor(a + (b - a + 1) * this.f());
  }

  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.f() * arr.length)];
  }

  chance(p: number): boolean {
    return this.f() < p;
  }

  sign(): 1 | -1 {
    return this.f() < 0.5 ? -1 : 1;
  }

  weighted<T>(items: readonly T[], weight: (item: T) => number): T {
    let total = 0;
    for (const it of items) total += weight(it);
    let r = this.f() * total;
    for (const it of items) {
      r -= weight(it);
      if (r <= 0) return it;
    }
    return items[items.length - 1];
  }

  /** Shuffles in place and returns the same array. */
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.f() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }
}
