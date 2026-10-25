import { describe, expect, it } from 'vitest';
import { clamp, Emitter, lerp, Rng, roundTo, smoothstep, todayKey } from '../src';

describe('math', () => {
  it('clamps, interpolates and rounds', () => {
    expect(clamp(2)).toBe(1);
    expect(clamp(-1, 0, 5)).toBe(0);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
    expect(roundTo(127, 5)).toBe(125);
    expect(roundTo(784.4, 10)).toBe(780);
  });

  it('formats the calendar-day key in local time', () => {
    expect(todayKey(new Date(2026, 9, 5, 23, 59))).toBe('2026-10-5');
  });
});

describe('Rng', () => {
  it('repeats the same sequence for the same seed', () => {
    const a = new Rng(7);
    const b = new Rng(7);
    expect(Array.from({ length: 10 }, () => a.next())).toEqual(Array.from({ length: 10 }, () => b.next()));
  });

  it('keeps int() inside both ends', () => {
    const r = new Rng(1);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) seen.add(r.int(2, 5));
    expect([...seen].sort()).toEqual([2, 3, 4, 5]);
  });

  it('respects weights and shuffles without losing items', () => {
    const r = new Rng(3);
    let heavy = 0;
    for (let i = 0; i < 1000; i++) if (r.weighted(['a', 'b'], (x) => (x === 'a' ? 9 : 1)) === 'a') heavy++;
    expect(heavy).toBeGreaterThan(850);
    expect(r.shuffle([1, 2, 3, 4, 5]).sort()).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('Emitter', () => {
  it('delivers typed events and unsubscribes', () => {
    const e = new Emitter<{ coins: { amount: number }; done: void }>();
    const got: number[] = [];
    const off = e.on('coins', (p) => got.push(p.amount));
    e.emit('coins', { amount: 3 });
    off();
    e.emit('coins', { amount: 4 });
    expect(got).toEqual([3]);
  });
});
