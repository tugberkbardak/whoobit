import { createHash } from 'node:crypto';
import { addDays } from './dates';
import { getKv, getProfile, setKv, type DB } from './db';
import { ReconnectError, type HealthClient } from './google';
import { refreshBestEfforts } from './efforts';
import { markOverlaps } from './metrics';
import { parseDaily, parseExercise, parseHeartRate, parseTcx } from './parse';
import { storeSleep, syncSleepHeartRate } from './sleepstore';
import type { Activity, DailyMetric } from './types';

const DAILY_TYPES = ['daily-resting-heart-rate', 'daily-heart-rate-variability', 'daily-vo2-max', 'daily-oxygen-saturation', 'daily-sleep-temperature-derivations'];

function saveRaw(d: DB, dataType: string, points: Record<string, unknown>[]) {
  const insert = d.prepare('INSERT OR REPLACE INTO raw VALUES (?, ?, ?, ?)');
  const now = new Date().toISOString();
  d.transaction(() => points.forEach((p) => {
    const json = JSON.stringify(p);
    // Daily points may have no ID, so identical content gets the same key.
    insert.run(dataType, String(p.dataPointName ?? p.name ?? createHash('sha1').update(json).digest('hex')), json, now);
  }))();
}

function saveActivities(d: DB, rows: Activity[]) {
  const insert = d.prepare(`INSERT OR REPLACE INTO activities VALUES (@id, @startUtc, @endUtc, @localDate, @type, @name, @km, @activeSec, @avgHr, @azm, @elevationM, @calories, @steps, @hasGps, @splitsJson, @zonesJson, @duplicateFlag)`);
  d.transaction(() => rows.forEach((a) => insert.run({ ...a, hasGps: a.hasGps ? 1 : 0, splitsJson: JSON.stringify(a.splits), zonesJson: JSON.stringify(a.zones), duplicateFlag: a.duplicate ? 1 : 0 })))();
}

function allActivities(d: DB): Activity[] {
  const rows = d.prepare('SELECT id, start_utc startUtc, end_utc endUtc, type, active_sec activeSec FROM activities').all() as Activity[];
  return rows.map((r) => ({ ...r, duplicate: false }));
}

function flagOverlaps(d: DB) {
  const update = d.prepare('UPDATE activities SET duplicate = ? WHERE id = ?');
  const rows = markOverlaps(allActivities(d));
  d.transaction(() => rows.forEach((a) => update.run(a.duplicate ? 1 : 0, a.id)))();
}

async function saveRoute(d: DB, client: HealthClient, run: Activity) {
  const route = parseTcx(await client.tcx(run.id));
  const point = d.prepare('INSERT OR REPLACE INTO route_points VALUES (?, ?, ?, ?, ?, ?, ?)');
  d.transaction(() => route.forEach((p, i) => point.run(run.id, i, p.tUtc, p.lat, p.lon, p.ele, p.dist)))();
}

async function saveHeartRate(d: DB, client: HealthClient, a: Activity) {
  const filter = `heart_rate.sample_time.physical_time >= "${a.startUtc}" AND heart_rate.sample_time.physical_time < "${a.endUtc}"`;
  const samples = (await client.list('heart-rate', filter, false, 10000)).map(parseHeartRate);
  const heart = d.prepare('INSERT OR REPLACE INTO hr_samples VALUES (?, ?, ?)');
  d.transaction(() => samples.forEach((s) => heart.run(a.id, s.tUtc, s.bpm)))();
}

function saveDaily(d: DB, rows: DailyMetric[]) {
  const insert = d.prepare(`INSERT INTO daily_metrics VALUES (@date, @rhr, @hrv, @vo2, @spo2, @tempDelta)
    ON CONFLICT(date) DO UPDATE SET rhr = COALESCE(excluded.rhr, rhr), hrv = COALESCE(excluded.hrv, hrv), vo2 = COALESCE(excluded.vo2, vo2), spo2 = COALESCE(excluded.spo2, spo2), temp_delta = COALESCE(excluded.temp_delta, temp_delta)`);
  d.transaction(() => rows.forEach((r) => insert.run({ rhr: null, hrv: null, vo2: null, spo2: null, tempDelta: null, ...r })))();
}

// One failed request in a backfill loop should not stop the sync before sleep and daily metrics are saved.
// The loops pick up whatever is still missing on the next sync, so a skipped item is only delayed.
async function each<T>(items: T[], fn: (item: T) => Promise<unknown>): Promise<number> {
  let failed = 0;
  for (const item of items) {
    try { await fn(item); } catch (error) {
      if (error instanceof ReconnectError) throw error;
      failed++;
      console.error('Sync skipped one item:', error instanceof Error ? error.message : error);
    }
  }
  return failed;
}

export async function syncAll(d: DB, client: HealthClient, today: string) {
  const last = getKv(d, 'last_sync_date');
  const since = last ? addDays(last, -3) : addDays(today, -365);

  const exercises = await client.list('exercise', `exercise.interval.civil_start_time >= "${since}"`, true);
  saveRaw(d, 'exercise', exercises);
  const activities = exercises.map(parseExercise);
  saveActivities(d, activities);
  flagOverlaps(d);

  const missing = d.prepare(`SELECT id, start_utc startUtc, end_utc endUtc FROM activities
    WHERE type = 'RUNNING' AND has_gps = 1 AND duplicate = 0 AND id NOT IN (SELECT DISTINCT activity_id FROM route_points)`).all() as Activity[];
  let failed = await each(missing, (run) => saveRoute(d, client, run));
  // Every workout gets heart rate for the 5 zones. A workout with no samples is asked for again each sync; store a marker if that gets slow.
  const noHeart = d.prepare(`SELECT id, start_utc startUtc, end_utc endUtc FROM activities
    WHERE type != 'WALKING' AND duplicate = 0 AND id NOT IN (SELECT DISTINCT activity_id FROM hr_samples)`).all() as Activity[];
  failed += await each(noHeart, (a) => saveHeartRate(d, client, a));
  // After heart rate: the GPS-glitch check on best efforts needs it, and a run is only scored once.
  refreshBestEfforts(d, getProfile(d).maxHr);

  const sleep = await client.list('sleep', `sleep.interval.civil_end_time >= "${since}T00:00:00"`, true);
  saveRaw(d, 'sleep', sleep);
  storeSleep(d, sleep);
  const nightsWithHeartRate = await syncSleepHeartRate(d, client, addDays(today, -60), (items, fn) => each(items, fn).then((n) => { failed += n; return n; }));

  for (const type of DAILY_TYPES) {
    const points = await client.list(type, `${type.replaceAll('-', '_')}.date >= "${since}"`);
    saveRaw(d, type, points);
    saveDaily(d, points.map((p) => parseDaily(type, p)));
  }

  setKv(d, 'last_sync_date', today);
  setKv(d, 'last_sync_at', new Date().toISOString());
  return { activities: activities.length, runsWithRoutes: missing.length, workoutsWithHeartRate: noHeart.length, nightsWithHeartRate, failed };
}
