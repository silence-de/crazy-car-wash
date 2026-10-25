// The calibration bot plays the real business day: the quick player sails through the first days,
// the human-like one passes day 2, and a run replays exactly from its seed.
import { describe, expect, it } from 'vitest';
import { playCampaign, PROFILES, shopAfterDay } from '../src/campaign';
import { freshSave } from '@ccw/core';

describe('calibration bot', () => {
  it('passes the first days as a quick player, three stars every car', () => {
    const r = playCampaign({ profile: PROFILES.strong, seed: 1, days: 3 });
    expect(r.stuck).toBeNull();
    expect(r.days.map((d) => [d.day, d.passed])).toEqual([
      [1, true],
      [2, true],
      [3, true],
    ]);
    expect(r.days[1].earned).toBeGreaterThan(r.days[1].goal * 1.5);
    expect(r.cars.every((c) => c.stars === 3)).toBe(true);
    expect(r.stalls).toEqual([]);
    expect(r.save.level).toBeGreaterThanOrEqual(3);
  });

  it('passes day 2 as a human-like player, more slowly', () => {
    const quick = playCampaign({ profile: PROFILES.strong, seed: 4, days: 2 });
    const human = playCampaign({ profile: PROFILES.human, seed: 4, days: 2 });
    expect(human.days.at(-1)).toMatchObject({ day: 2, passed: true });
    expect(human.days.at(-1)!.earned).toBeLessThan(quick.days.at(-1)!.earned);
  });

  it('replays a run exactly from its seed', () => {
    const a = playCampaign({ profile: PROFILES.human, seed: 9, days: 2 });
    const b = playCampaign({ profile: PROFILES.human, seed: 9, days: 2 });
    expect(b.days).toEqual(a.days);
    expect(b.save).toEqual(a.save);
  });

  it('shops for the cheapest tool upgrade first', () => {
    const s = freshSave(0, 1);
    s.coins = 200;
    expect(shopAfterDay(s)).toEqual(['nozzle', 'pump', 'nozzle']);
    expect(s.coins).toBe(200 - 45 - 60 - 75);
  });
});
