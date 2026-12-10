import { addDays } from './dates';
import { plannedGymLoad } from './gym';
import { buildTimeline } from './parse';
import { isLegs } from './profile';
import type { Activity, HrSample, RoutePoint, AdjustedSession, DayLog, FitnessPoint, PlanSession } from './types';

type RecoveryDay = { date: string; hrv: number | null; rhr: number | null; sleepMinutes: number | null };
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

// Heuristic: 60 is a normal day, then HRV, resting heart rate and sleep move it up or down.
export function recoveryScore(days: RecoveryDay[], date: string): number | null {
  const today = days.find((d) => d.date === date);
  if (!today || today.hrv == null || today.rhr == null || today.sleepMinutes == null) return null;
  const earlier = days.filter((d) => d.date < date && d.date >= addDays(date, -28));
  const hrv = earlier.flatMap((d) => (d.hrv == null ? [] : [d.hrv]));
  const rhr = earlier.flatMap((d) => (d.rhr == null ? [] : [d.rhr]));
  if (hrv.length < 7 || rhr.length < 7) return null;
  const spread = Math.max(3, Math.sqrt(mean(hrv.map((v) => (v - mean(hrv)) ** 2)))); // HRV swings daily, so score it against its usual spread.
  const score = 60 + (12 * (today.hrv - mean(hrv))) / spread + 3 * (mean(rhr) - today.rhr) + (10 * (today.sleepMinutes - 450)) / 60;
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function band(score: number | null): 'high' | 'mid' | 'low' | 'none' {
  if (score == null) return 'none';
  return score >= 67 ? 'high' : score >= 34 ? 'mid' : 'low';
}

export function markOverlaps(activities: Activity[]): Activity[] {
  const kept: Activity[] = [];
  const longestFirst = [...activities].sort((a, b) => b.activeSec - a.activeSec);
  const duplicates = new Set<string>();
  for (const row of longestFirst) {
    const overlap = kept.some((k) => k.type === row.type && row.startUtc < k.endUtc && k.startUtc < row.endUtc);
    if (overlap) duplicates.add(row.id);
    else kept.push(row);
  }
  return activities.map((a) => ({ ...a, duplicate: duplicates.has(a.id) }));
}

export function sevenDayLoad(load: Record<string, number>, date: string): number {
  return Array.from({ length: 7 }, (_, i) => load[addDays(date, -i)] ?? 0).reduce((a, b) => a + b, 0);
}

export function peakWeekLoad(load: Record<string, number>, date: string): number {
  const values = Array.from({ length: 84 }, (_, i) => sevenDayLoad(load, addDays(date, -i)));
  return Math.max(1, ...values);
}

export function fitnessSeries(load: Record<string, number>, plan: PlanSession[], today: string, race: string): FitnessPoint[] {
  const start = addDays(today, -89);
  const planned = Object.fromEntries(plan.map((p) => [p.date, p.expectedLoad]));
  const first = mean(Array.from({ length: 30 }, (_, i) => load[addDays(start, i)] ?? 0));
  let ctl = first;
  let atl = first;
  const series: FitnessPoint[] = [];
  for (let day = start; day <= race; day = addDays(day, 1)) {
    const value = day <= today ? load[day] ?? 0 : planned[day] ?? 0;
    ctl += (value - ctl) / 42;
    atl += (value - atl) / 7;
    series.push({ date: day, ctl: Math.round(ctl * 10) / 10, atl: Math.round(atl * 10) / 10, form: Math.round((ctl - atl) * 10) / 10, future: day > today });
  }
  return series;
}

export function adjustSession(session: PlanSession, recovery: number | null, sleepMinutes: number | null = null, loadPerKm = 7.5, gymLoad = 20, legsYesterday = false, pain: string | null = null): AdjustedSession {
  const base = { ...session, actual: null, past: false, gymDone: null };
  const hard = session.kind === 'steady' || session.kind === 'long';
  // Pain you logged beats every number: pushing through it is how a niggle becomes an injury.
  if (hard && pain) {
    const km = session.kind === 'long' ? Math.round(session.km * 0.6) : Math.min(session.km, 5);
    return { ...base, kind: 'easy', label: 'Easy run', km, expectedLoad: Math.round(km * loadPerKm) + plannedGymLoad(gymLoad, session.gym), detail: '', changed: true, reason: `You logged ${pain}, so no hard running until it settles. If it hurts while running, stop and walk.` };
  }
  if (hard && ((recovery != null && recovery < 34) || (sleepMinutes != null && sleepMinutes < 360))) {
    const km = session.kind === 'long' ? Math.round(session.km * 0.6) : Math.min(session.km, 5);
    const why = recovery != null && recovery < 34 ? 'Recovery is low' : 'You slept under 6 hours';
    return { ...base, kind: 'easy', label: 'Easy run', km, expectedLoad: Math.round(km * loadPerKm) + plannedGymLoad(gymLoad, session.gym), detail: '', changed: true, reason: `${why}, so hard work becomes easy running.` };
  }
  // The plan keeps workouts off the day after leg day, but a moved or extra leg session only shows up here.
  if (session.kind === 'steady' && legsYesterday) {
    return { ...base, kind: 'easy', label: 'Easy run', expectedLoad: Math.round(session.km * loadPerKm) + plannedGymLoad(gymLoad, session.gym), detail: '', changed: true, reason: 'Yesterday was leg day, so today\'s workout is easy running.' };
  }
  if (hard && ((recovery != null && recovery < 50) || (sleepMinutes != null && sleepMinutes < 390))) {
    const km = Math.round(session.km * 0.8);
    return { ...base, km, expectedLoad: Math.round(session.expectedLoad * 0.8), changed: true, reason: 'Recovery or sleep is a bit short, so this run is 20% shorter.' };
  }
  return { ...base, changed: false, reason: recovery == null && sleepMinutes == null ? 'Not enough recovery data today.' : 'Your recovery supports this session.' };
}

// Past days show what was done. Today follows recovery and sleep. If the last 7 days ran well over the planned load, the next run in 3 days is cut by 20%.
export function adaptPlan(plan: PlanSession[], today: string, log: Record<string, DayLog>, recovery: number | null, sleepMinutes: number | null, loadPerKm = 7.5, gymLoad = 20, pain: string | null = null): AdjustedSession[] {
  const week = plan.filter((p) => p.date <= today && p.date > addDays(today, -7));
  const extra = week.reduce((sum, p) => sum + (log[p.date]?.load ?? 0) - p.expectedLoad, 0);
  const planned = week.reduce((sum, p) => sum + p.expectedLoad, 0);
  let trimmed = !(extra > 40 && extra > planned * 0.25);
  return plan.map((p) => {
    const actual = log[p.date] ?? null;
    const gymDone = actual?.gymMin ? { label: actual.gym ?? 'Gym', min: actual.gymMin } : null;
    if (p.date < today || (p.date === today && (actual?.km || (!p.km && actual)))) {
      const reason = actual?.km && p.km ? `Done ${actual.km.toFixed(1)} km of ${p.km} km planned.` : actual ? 'Done.' : p.km ? 'Missed. The plan does not add it back.' : 'Rest day.';
      return { ...p, changed: false, reason, actual, past: true, gymDone };
    }
    if (p.date === today) return { ...adjustSession(p, recovery, sleepMinutes, loadPerKm, gymLoad, isLegs(log[addDays(today, -1)]?.gym), pain), gymDone };
    if (!trimmed && p.km && p.kind !== 'race' && p.date <= addDays(today, 3)) {
      trimmed = true;
      const km = Math.round(p.km * 0.8);
      return { ...p, km, expectedLoad: p.expectedLoad - Math.round((p.km - km) * loadPerKm), changed: true, reason: `Shortened from ${p.km} km: the last 7 days were ${Math.round(extra)} load above plan.`, actual: null, past: false, gymDone: null };
    }
    return { ...p, changed: false, reason: '', actual: null, past: false, gymDone };
  });
}

export function weekStart(date: string): string {
  return addDays(date, -((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7));
}

export function weeklyKm(runs: { localDate: string; km: number }[], today: string): { week: string; km: number; runs: number }[] {
  if (!runs.length) return [];
  const first = weekStart(runs.reduce((a, r) => (r.localDate < a ? r.localDate : a), runs[0].localDate));
  const weeks: { week: string; km: number; runs: number }[] = [];
  for (let w = first; w <= today; w = addDays(w, 7)) {
    const these = runs.filter((r) => weekStart(r.localDate) === w);
    weeks.push({ week: w, km: Math.round(these.reduce((a, r) => a + r.km, 0) * 10) / 10, runs: these.length });
  }
  return weeks;
}

// counts[i] holds values below edges[i] and at or above edges[i - 1]; the last slot holds everything above.
export function buckets(values: number[], edges: number[]): number[] {
  const counts = Array<number>(edges.length + 1).fill(0);
  values.forEach((v) => {
    const i = edges.findIndex((e) => v < e);
    counts[i === -1 ? edges.length : i]++;
  });
  return counts;
}

// Groups runs whose start points are within 50 km of an area's first run, biggest area first.
export function areas(starts: { id: string; lat: number; lon: number }[]): string[][] {
  const groups: { lat: number; lon: number; ids: string[] }[] = [];
  starts.forEach((s) => {
    const km = (g: { lat: number; lon: number }) => 111 * Math.hypot(s.lat - g.lat, (s.lon - g.lon) * Math.cos((s.lat * Math.PI) / 180));
    const group = groups.find((g) => km(g) < 50);
    if (group) group.ids.push(s.id); else groups.push({ lat: s.lat, lon: s.lon, ids: [s.id] });
  });
  return groups.sort((a, b) => b.ids.length - a.ids.length).map((g) => g.ids);
}

// Garmin's default zones: 50-60, 60-70, 70-80, 80-90 and 90+ % of max heart rate. Each sample counts until the next, at most 15 s.
export function zoneSeconds(samples: HrSample[], hrMax: number): number[] {
  const out = [0, 0, 0, 0, 0];
  samples.forEach((s, i) => {
    const next = samples[i + 1];
    const sec = next ? Math.min(15, (Date.parse(next.tUtc) - Date.parse(s.tUtc)) / 1000) : 1;
    const zone = Math.min(4, Math.floor((s.bpm / hrMax) * 10) - 5);
    if (zone >= 0) out[zone] += sec;
  });
  return out;
}

// Firstbeat-style VO2 max, the method behind Garmin's number: running speed gives oxygen use (ACSM formula),
// heart rate reserve gives the share of your maximum, and the ratio projects to 100%. Median per run, then median of recent runs.
export function vo2Estimate(runs: { points: RoutePoint[]; samples: HrSample[] }[], rhr: number, hrMax: number): number | null {
  const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
  const perRun = runs.flatMap(({ points, samples }) => {
    const values = buildTimeline(points, samples).flatMap((p) => {
      if (p.t < 600 || p.pace == null || p.hr == null) return []; // Skip the first 10 minutes while heart rate catches up.
      const reserve = (p.hr - rhr) / (hrMax - rhr);
      if (reserve < 0.65 || reserve > 0.95) return [];
      return [3.5 + (0.2 * (60000 / p.pace)) / reserve];
    });
    return values.length >= 20 ? [median(values)] : [];
  });
  return perRun.length ? Math.round(median(perRun) * 10) / 10 : null;
}
