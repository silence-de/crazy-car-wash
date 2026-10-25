// Three daily tasks per calendar day plus a chest for finishing all of them.
import { TASK_POOL, type TaskStat } from '../content';
import { dirtUnlocked } from '../economy/unlocks';
import { hashStr, Rng } from '../util/rng';
import type { DailyState, DailyTask, SaveData } from './schema';

/** Today's tasks, rolling new ones when the calendar day changed. Same date + level tier = same tasks. */
export function ensureDaily(s: SaveData, today: string): DailyState {
  if (s.daily.key === today && s.daily.tasks.length) return s.daily;
  const rng = new Rng(hashStr(today) ^ 0x5bd1e995);
  const pool = TASK_POOL.filter((t) => !t.needs || dirtUnlocked(s, t.needs));
  rng.shuffle(pool);
  const tier = Math.min(2, Math.floor((s.level - 1) / 3));
  s.daily = {
    key: today,
    tasks: pool.slice(0, 3).map((t) => ({ id: t.id, stat: t.stat, n: t.ns[tier], max: !!t.max, reward: 40 + 25 * tier + rng.int(0, 4) * 5 })),
    progress: {},
    claimed: [],
    bonus: false,
  };
  return s.daily;
}

/** Counts progress toward today's tasks. Stats without a task today are ignored. */
export function trackStat(s: SaveData, stat: TaskStat, n: number, today: string): void {
  if (s.daily.key !== today) ensureDaily(s, today);
  const t = s.daily.tasks.find((x) => x.stat === stat);
  if (!t) return;
  const cur = s.daily.progress[stat] ?? 0;
  s.daily.progress[stat] = t.max ? Math.max(cur, n) : cur + n;
}

export function taskState(s: SaveData, t: DailyTask): { p: number; done: boolean; claimed: boolean } {
  const p = Math.min(t.n, s.daily.progress[t.stat] ?? 0);
  return { p, done: p >= t.n, claimed: s.daily.claimed.includes(t.id) };
}

/** Finished-but-unclaimed tasks, plus one when the chest is ready. */
export function claimableTasks(s: SaveData, today: string): number {
  const d = ensureDaily(s, today);
  let n = d.tasks.filter((t) => {
    const st = taskState(s, t);
    return st.done && !st.claimed;
  }).length;
  if (!d.bonus && d.tasks.every((t) => taskState(s, t).claimed)) n++;
  return n;
}
