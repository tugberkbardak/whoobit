import { addDays } from './dates';
import type { SleepNight } from './types';

// This app's own sleep metrics. Structure borrowed from the big wearables, numbers our own:
// - Need (Whoop): your goal, plus a quarter of the last 7 nights' debt (max +60 min), plus extra after a heavy training day (max +45 min).
// - Performance (Whoop): time asleep against need.
// - Efficiency (all of them): time asleep against time in bed.
// - Consistency (Whoop): how much tonight's sleep window overlaps the previous 3 nights.
// - Score (Fitbit's split): duration 50, deep + REM 25, restoration 25 (efficiency, and overnight low heart rate against resting).
export type NightMetrics = {
  date: string; minutes: number; need: number; debt: number; strain: number; performance: number;
  efficiency: number | null; consistency: number | null; restorative: number; restorativePct: number;
  score: number; parts: { duration: number; quality: number; restoration: number };
};

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
// Minutes since noon the day before, so a night never wraps past midnight.
const window = (n: SleepNight): [number, number] => {
  const bed = (n.bedHour > 14 ? n.bedHour - 24 : n.bedHour) + 12;
  return [bed * 60, (n.wakeHour + 12) * 60 + (n.wakeHour + 12 < bed ? 24 * 60 : 0)];
};

export function overlap(a: [number, number], b: [number, number]): number {
  const inter = Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]));
  const union = Math.max(a[1], b[1]) - Math.min(a[0], b[0]);
  return union > 0 ? inter / union : 0;
}

export function nightMetrics(night: SleepNight, nights: Map<string, SleepNight>, goal: number, load: Record<string, number>, rhr: number | null): NightMetrics {
  const date = night.date;
  const debt = Array.from({ length: 7 }, (_, k) => nights.get(addDays(date, -k - 1))).reduce((a, n) => a + (n ? Math.max(0, goal - n.minutes) : 0), 0);
  const avgLoad = Array.from({ length: 28 }, (_, k) => load[addDays(date, -k - 2)] ?? 0).reduce((a, b) => a + b, 0) / 28;
  const strain = Math.min(45, Math.max(0, (load[addDays(date, -1)] ?? 0) - avgLoad) * 0.3);
  const need = Math.round(goal + Math.min(60, debt / 4) + strain);
  const efficiency = night.inBedMin ? night.minutes / night.inBedMin : null;
  const previous = [1, 2, 3].flatMap((k) => { const n = nights.get(addDays(date, -k)); return n ? [overlap(window(night), window(n))] : []; });
  const consistency = previous.length >= 2 ? Math.round((previous.reduce((a, b) => a + b, 0) / previous.length) * 100) : null;
  const restorative = (night.stages.DEEP ?? 0) + (night.stages.REM ?? 0);
  const restorativePct = night.minutes ? restorative / night.minutes : 0;
  const effPart = efficiency == null ? 0.8 : clamp((efficiency - 0.75) / 0.2);
  const hrPart = night.hrLow != null && rhr != null ? clamp(1 - (night.hrLow - rhr) / 10) : null;
  const parts = {
    duration: 50 * clamp(night.minutes / need),
    quality: 25 * clamp(restorativePct / 0.4), // Deep 13-23% plus REM 20-25% puts a good night near 40%.
    restoration: hrPart == null ? 25 * effPart : 15 * effPart + 10 * hrPart,
  };
  return {
    date, minutes: night.minutes, need, debt, strain: Math.round(strain), performance: night.minutes / need, efficiency, consistency,
    restorative, restorativePct, score: Math.round(parts.duration + parts.quality + parts.restoration), parts,
  };
}

// Middle half of the last nights, for showing a personal usual range next to the textbook one.
export function personalRange(values: number[]): [number, number] | null {
  if (values.length < 5) return null;
  const s = [...values].sort((a, b) => a - b);
  return [s[Math.floor(s.length * 0.25)], s[Math.floor(s.length * 0.75)]];
}

export const TYPICAL: Record<string, [number, number]> = { DEEP: [0.13, 0.23], REM: [0.2, 0.25] };
