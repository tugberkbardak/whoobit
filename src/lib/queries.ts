import { addDays } from './dates';
import type { DB } from './db';
import { GYM_SQL, gymLoad, labelSessions } from './gym';
import { recoveryScore } from './metrics';
import { weekday } from './profile';
import type { Activity, DayLog, DayView, HrSample, RoutePoint, SleepNight } from './types';

type ActivityRow = Omit<Activity, 'splits' | 'zones' | 'hasGps' | 'duplicate'> & { hasGps: number; splitsJson: string; zonesJson: string };
const ACTIVITY = `SELECT id, start_utc startUtc, end_utc endUtc, local_date localDate, type, name, km, active_sec activeSec,
  avg_hr avgHr, azm, elevation_m elevationM, calories, steps, has_gps hasGps, splits_json splitsJson, zones_json zonesJson FROM activities`;

function activity(row: ActivityRow): Activity {
  const { splitsJson, zonesJson, hasGps, ...rest } = row;
  return { ...rest, hasGps: hasGps === 1, splits: JSON.parse(splitsJson), zones: JSON.parse(zonesJson), duplicate: false };
}

export function dayViews(d: DB, count: number, today: string): DayView[] {
  const from = addDays(today, -(count + 29));
  const metrics = d.prepare('SELECT date, rhr, hrv, vo2, spo2, temp_delta tempDelta FROM daily_metrics WHERE date >= ?').all(from) as Omit<DayView, 'sleep' | 'recovery'>[];
  const nights = d.prepare(`SELECT date, bed_hour bedHour, wake_hour wakeHour, minutes, stages_json stagesJson, start_utc startUtc, end_utc endUtc,
    in_bed_min inBedMin, awake_min awakeMin, awakenings, segments_json segmentsJson, hr_low hrLow, hr_avg hrAvg, hr_json hrJson FROM sleep_nights WHERE date >= ?`)
    .all(from) as (Omit<SleepNight, 'stages' | 'segments' | 'hr'> & { stagesJson: string; segmentsJson: string; hrJson: string })[];
  const metric = new Map(metrics.map((m) => [m.date, m]));
  const sleep = new Map(nights.map(({ stagesJson, segmentsJson, hrJson, ...n }) => [n.date, { ...n, stages: JSON.parse(stagesJson), segments: JSON.parse(segmentsJson), hr: JSON.parse(hrJson) } as SleepNight]));
  const recoveryDays = Array.from({ length: count + 30 }, (_, i) => {
    const date = addDays(from, i);
    return { date, hrv: metric.get(date)?.hrv ?? null, rhr: metric.get(date)?.rhr ?? null, sleepMinutes: sleep.get(date)?.minutes ?? null };
  });
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(today, i - count + 1);
    const m = metric.get(date);
    return {
      date, hrv: m?.hrv ?? null, rhr: m?.rhr ?? null, vo2: m?.vo2 ?? null, spo2: m?.spo2 ?? null, tempDelta: m?.tempDelta ?? null,
      sleep: sleep.get(date) ?? null, recovery: recoveryScore(recoveryDays, date),
    };
  });
}

export type GymSession = { id: string; date: string; startUtc: string; minutes: number; azm: number; avgHr: number | null; calories: number | null; label: string; auto: boolean; load: number };

// Every gym session since a date, oldest first, with its label and duration-based load (see gym.ts).
export function gymSessions(d: DB, since = ''): GymSession[] {
  const rows = d.prepare(`SELECT id, local_date date, start_utc startUtc, active_sec / 60.0 minutes, azm, avg_hr avgHr, calories FROM activities
    WHERE duplicate = 0 AND type IN (${GYM_SQL}) AND local_date >= ? ORDER BY start_utc`).all(since) as Omit<GymSession, 'label' | 'auto' | 'load'>[];
  const planned = d.prepare('SELECT date, gym FROM plan_history WHERE gym IS NOT NULL AND date >= ?').all(since && addDays(since, -2)) as { date: string; gym: string }[];
  const manual = d.prepare('SELECT activity_id id, label FROM gym_labels').all() as { id: string; label: string }[];
  const plan: Record<string, string> = Object.fromEntries(planned.map((p) => [p.date, p.gym]));
  // Days before the plan was first stored have no history; the gym week in Settings stands in for them.
  // This assumes today's gym week also held back then. A dated gym week would fix that for people who change splits often.
  const first = (d.prepare('SELECT MIN(date) v FROM plan_history').get() as { v: string | null }).v ?? '9999';
  const week = (JSON.parse((d.prepare("SELECT value FROM kv WHERE key = 'profile'").get() as { value: string } | undefined)?.value ?? '{}').gym ?? []) as (string | null)[];
  rows.forEach((r) => [0, 1, 2].forEach((k) => { const day = addDays(r.date, -k); if (day < first && week[weekday(day)]) plan[day] = week[weekday(day)]!; }));
  return labelSessions(rows, plan, Object.fromEntries(manual.map((m) => [m.id, m.label])))
    .map((s) => ({ ...s, load: gymLoad(s.minutes, s.azm, s.label) }));
}

export const isGymActivity = (d: DB, id: string) => Boolean(d.prepare(`SELECT 1 FROM activities WHERE id = ? AND type IN (${GYM_SQL})`).get(id));

export function setGymLabel(d: DB, id: string, label: string | null): void {
  if (label) d.prepare('INSERT OR REPLACE INTO gym_labels VALUES (?, ?)').run(id, label);
  else d.prepare('DELETE FROM gym_labels WHERE activity_id = ?').run(id);
}

// Training load per day: active zone minutes, except gym sessions, which count by duration.
export function dailyLoad(d: DB): Record<string, number> {
  const rows = d.prepare(`SELECT local_date date, SUM(azm) load FROM activities WHERE duplicate = 0 AND type NOT IN (${GYM_SQL}) GROUP BY local_date`).all() as { date: string; load: number }[];
  const out: Record<string, number> = Object.fromEntries(rows.map((r) => [r.date, r.load]));
  gymSessions(d).forEach((g) => { out[g.date] = (out[g.date] ?? 0) + g.load; });
  return out;
}

export function dailyWorkouts(d: DB): Record<string, string> {
  const rows = d.prepare("SELECT local_date date, GROUP_CONCAT(DISTINCT name) names FROM activities WHERE duplicate = 0 AND type != 'WALKING' GROUP BY local_date").all() as { date: string; names: string }[];
  return Object.fromEntries(rows.map((r) => [r.date, r.names.replaceAll(',', ', ')]));
}

// Walks are left out so the plan compares like for like.
export function dailyLog(d: DB, since: string): Record<string, DayLog> {
  const rows = d.prepare(`SELECT local_date date, SUM(CASE WHEN type = 'RUNNING' THEN km ELSE 0 END) km, SUM(CASE WHEN type IN (${GYM_SQL}) THEN 0 ELSE azm END) load,
    GROUP_CONCAT(DISTINCT name) workouts FROM activities WHERE duplicate = 0 AND type != 'WALKING' AND local_date >= ? GROUP BY local_date`).all(since) as { date: string; km: number; load: number; workouts: string }[];
  const out: Record<string, DayLog> = Object.fromEntries(rows.map(({ date, ...r }) => [date, { ...r, workouts: r.workouts.replaceAll(',', ', '), gymMin: 0, gym: null }]));
  gymSessions(d, since).forEach((g) => {
    const day = out[g.date];
    if (!day) return;
    day.load += g.load;
    day.gymMin += Math.round(g.minutes);
    day.gym = day.gym && day.gym !== g.label ? `${day.gym} + ${g.label}` : g.label;
  });
  return out;
}

export function workoutSamples(d: DB, since: string): { date: string; samples: HrSample[] }[] {
  const rows = d.prepare(`SELECT a.id, a.local_date date, h.t_utc tUtc, h.bpm FROM hr_samples h JOIN activities a ON a.id = h.activity_id
    WHERE a.duplicate = 0 AND a.type != 'WALKING' AND a.local_date >= ? ORDER BY a.id, h.t_utc`).all(since) as { id: string; date: string; tUtc: string; bpm: number }[];
  const byId = new Map<string, { date: string; samples: HrSample[] }>();
  rows.forEach((r) => { const w = byId.get(r.id) ?? byId.set(r.id, { date: r.date, samples: [] }).get(r.id)!; w.samples.push({ tUtc: r.tUtc, bpm: r.bpm }); });
  return [...byId.values()];
}

export function highestRunHeartRate(d: DB): number | null {
  return (d.prepare("SELECT MAX(h.bpm) v FROM hr_samples h JOIN activities a ON a.id = h.activity_id WHERE a.type = 'RUNNING' AND a.duplicate = 0").get() as { v: number | null }).v;
}

export function restingHeartRate(d: DB, since: string): number | null {
  return (d.prepare('SELECT AVG(rhr) rhr FROM daily_metrics WHERE rhr IS NOT NULL AND date >= ?').get(since) as { rhr: number | null }).rhr;
}

export function recentActivities(d: DB, limit: number): Activity[] {
  return (d.prepare(`${ACTIVITY} WHERE duplicate = 0 AND type != 'WALKING' ORDER BY start_utc DESC LIMIT ?`).all(limit) as ActivityRow[]).map(activity);
}

export function activityById(d: DB, id: string): Activity | null {
  const row = d.prepare(`${ACTIVITY} WHERE id = ?`).get(id) as ActivityRow | undefined;
  return row ? activity(row) : null;
}

export function latestRun(d: DB): Activity | null {
  const row = d.prepare(`${ACTIVITY} WHERE duplicate = 0 AND type = 'RUNNING' ORDER BY start_utc DESC LIMIT 1`).get() as ActivityRow | undefined;
  return row ? activity(row) : null;
}

export function runsSince(d: DB, date: string): Activity[] {
  return (d.prepare(`${ACTIVITY} WHERE duplicate = 0 AND type = 'RUNNING' AND local_date >= ? ORDER BY start_utc`).all(date) as ActivityRow[]).map(activity);
}

export function routePoints(d: DB, id: string): RoutePoint[] {
  return d.prepare('SELECT t_utc tUtc, lat, lon, ele, dist FROM route_points WHERE activity_id = ? ORDER BY seq').all(id) as RoutePoint[];
}

export function hrSamples(d: DB, id: string): HrSample[] {
  return d.prepare('SELECT t_utc tUtc, bpm FROM hr_samples WHERE activity_id = ? ORDER BY t_utc').all(id) as HrSample[];
}

export function sportTotals(d: DB, since: string) {
  return d.prepare(`SELECT type, COUNT(*) count, SUM(km) km, SUM(active_sec) / 3600.0 hours FROM activities
    WHERE duplicate = 0 AND local_date >= ? GROUP BY type ORDER BY hours DESC`).all(since) as { type: string; count: number; km: number; hours: number }[];
}

// Every 5th point keeps the map light. Fixed thinning is fine for a few hundred runs; past that, simplify by tolerance.
export function runRoutes(d: DB): Record<string, [number, number][]> {
  const rows = d.prepare(`SELECT r.activity_id id, r.lat, r.lon FROM route_points r JOIN activities a ON a.id = r.activity_id
    WHERE a.duplicate = 0 AND a.type = 'RUNNING' AND r.seq % 5 = 0 ORDER BY r.activity_id, r.seq`).all() as { id: string; lat: number; lon: number }[];
  const routes: Record<string, [number, number][]> = {};
  rows.forEach((r) => { (routes[r.id] ??= []).push([Math.round(r.lat * 1e5) / 1e5, Math.round(r.lon * 1e5) / 1e5]); });
  return routes;
}

// Seconds in each of the 5 heart rate zones per activity (runs unless types says otherwise), the same sums as
// metrics.zoneSeconds but added up in SQL, so the Runs and Gym pages do not load every sample.
export function runZones(d: DB, hrMax: number, types = "'RUNNING'"): Record<string, number[]> {
  const rows = d.prepare(`SELECT id, zone, SUM(sec) sec FROM (
      SELECT h.activity_id id, MIN(4, CAST((h.bpm * 1.0 / @hrMax) * 10 AS INTEGER) - 5) zone,
        COALESCE(MIN(15, unixepoch(LEAD(h.t_utc) OVER w, 'subsec') - unixepoch(h.t_utc, 'subsec')), 1) sec
      FROM hr_samples h JOIN activities a ON a.id = h.activity_id
      WHERE a.duplicate = 0 AND a.type IN (${types})
      WINDOW w AS (PARTITION BY h.activity_id ORDER BY h.t_utc))
    WHERE zone >= 0 GROUP BY id, zone`).all({ hrMax }) as { id: string; zone: number; sec: number }[];
  const out: Record<string, number[]> = {};
  rows.forEach((r) => { (out[r.id] ??= [0, 0, 0, 0, 0])[r.zone] = r.sec; });
  return out;
}

export const isRunActivity = (d: DB, id: string) => (d.prepare("SELECT local_date date FROM activities WHERE id = ? AND type = 'RUNNING'").get(id) as { date: string } | undefined)?.date ?? null;

export type RunFeel = { feel: number; pain: string[] };
export function runFeel(d: DB, id: string): RunFeel | null {
  const row = d.prepare('SELECT feel, pain FROM run_feel WHERE activity_id = ?').get(id) as { feel: number; pain: string } | undefined;
  return row ? { feel: row.feel, pain: row.pain ? row.pain.split(',') : [] } : null;
}

export function setRunFeel(d: DB, id: string, date: string, f: RunFeel): void {
  d.prepare('INSERT OR REPLACE INTO run_feel VALUES (?, ?, ?, ?)').run(id, date, f.feel, f.pain.join(','));
}

// The latest pain logged in the 3 days up to today, which keeps hard running off the plan.
export function recentPain(d: DB, today: string): { date: string; areas: string[] } | null {
  const row = d.prepare("SELECT date, pain FROM run_feel WHERE pain != '' AND date >= ? AND date <= ? ORDER BY date DESC LIMIT 1").get(addDays(today, -2), today) as { date: string; pain: string } | undefined;
  return row ? { date: row.date, areas: row.pain.split(',') } : null;
}
