/** Calendar-day key in local time, e.g. "2026-10-25". Daily tasks and the ad budget reset when it changes. */
export function todayKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}
