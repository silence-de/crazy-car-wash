import { describe, expect, it } from 'vitest';
import { arrivalGap, challengeForDay, dayPlan } from '../src';

describe('dayPlan', () => {
  it('keeps day 1 as the untimed tutorial', () => {
    expect(dayPlan(1)).toEqual({ timed: false, time: 0, goal: 0, stars: [0, 0, 0], challenge: null });
  });

  // The table in docs/game-design-v0.3-juice-gates-bays.md.
  it.each([
    [2, 110, 300, [300, 390, 500], null],
    [3, 120, 320, [320, 420, 550], null],
    [4, 130, 400, [400, 520, 690], null],
    [5, 140, 780, [780, 1020, 1330], 'mudrace'],
    [6, 150, 900, [900, 1170, 1530], null],
    [7, 160, 1060, [1060, 1370, 1800], null],
    [8, 170, 1240, [1240, 1610, 2110], null],
    [9, 180, 1460, [1460, 1900, 2480], null],
    [10, 190, 3420, [3420, 4450, 5810], 'vipday'],
    [11, 200, 1960, [1960, 2550, 3340], null],
    [15, 180, 3240, [3240, 4210, 5510], 'storm'],
  ])('day %i: %is, goal ¥%i', (day, time, goal, stars, challenge) => {
    const p = dayPlan(day);
    expect(p.timed).toBe(true);
    expect(p.time).toBe(time);
    expect(p.goal).toBe(goal);
    expect(p.stars).toEqual(stars);
    expect(p.challenge?.id ?? null).toBe(challenge);
  });

  it('rotates the three challenges every fifth day', () => {
    expect([5, 10, 15, 20, 25, 30].map((d) => challengeForDay(d)?.id)).toEqual(['mudrace', 'vipday', 'storm', 'mudrace', 'vipday', 'storm']);
    expect(challengeForDay(4)).toBeNull();
  });

  it('brings customers faster on later days and with more bays', () => {
    expect(arrivalGap(2, 1)).toBe(13);
    expect(arrivalGap(30, 1)).toBe(6);
    expect(arrivalGap(2, 2)).toBeCloseTo(13 / 1.35, 10);
  });
});
