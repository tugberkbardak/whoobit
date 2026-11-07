import { addDays } from './dates';
import type { DB } from './db';
import { recoveryScore } from './metrics';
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

export function dailyLoad(d: DB): Record<string, number> {
  const rows = d.prepare('SELECT local_date date, SUM(azm) load FROM activities WHERE duplicate = 0 GROUP BY local_date').all() as { date: string; load: number }[];
  return Object.fromEntries(rows.map((r) => [r.date, r.load]));
}

export function dailyWorkouts(d: DB): Record<string, string> {
  const rows = d.prepare("SELECT local_date date, GROUP_CONCAT(DISTINCT name) names FROM activities WHERE duplicate = 0 AND type != 'WALKING' GROUP BY local_date").all() as { date: string; names: string }[];
  return Object.fromEntries(rows.map((r) => [r.date, r.names.replaceAll(',', ', ')]));
}

// Walks are left out so the plan compares like for like.
export function dailyLog(d: DB, since: string): Record<string, DayLog> {
  const rows = d.prepare(`SELECT local_date date, SUM(CASE WHEN type = 'RUNNING' THEN km ELSE 0 END) km, SUM(azm) load,
    GROUP_CONCAT(DISTINCT name) workouts FROM activities WHERE duplicate = 0 AND type != 'WALKING' AND local_date >= ? GROUP BY local_date`).all(since) as (DayLog & { date: string })[];
  return Object.fromEntries(rows.map(({ date, ...r }) => [date, { ...r, workouts: r.workouts.replaceAll(',', ', ') }]));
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

// Seconds in each of the 5 heart rate zones per run, the same sums as metrics.zoneSeconds but added up in SQL,
// so the Runs page does not load every sample of every run.
export function runZones(d: DB, hrMax: number): Record<string, number[]> {
  const rows = d.prepare(`SELECT id, zone, SUM(sec) sec FROM (
      SELECT h.activity_id id, MIN(4, CAST((h.bpm * 1.0 / @hrMax) * 10 AS INTEGER) - 5) zone,
        COALESCE(MIN(15, unixepoch(LEAD(h.t_utc) OVER w, 'subsec') - unixepoch(h.t_utc, 'subsec')), 1) sec
      FROM hr_samples h JOIN activities a ON a.id = h.activity_id
      WHERE a.duplicate = 0 AND a.type = 'RUNNING'
      WINDOW w AS (PARTITION BY h.activity_id ORDER BY h.t_utc))
    WHERE zone >= 0 GROUP BY id, zone`).all({ hrMax }) as { id: string; zone: number; sec: number }[];
  const out: Record<string, number[]> = {};
  rows.forEach((r) => { (out[r.id] ??= [0, 0, 0, 0, 0])[r.zone] = r.sec; });
  return out;
}
