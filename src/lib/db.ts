import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { refreshBestEfforts } from './efforts';
import { DEFAULT_PROFILE, type Profile } from './profile';
import { backfillSleep } from './sleepstore';

export type DB = Database.Database;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS raw (data_type TEXT, id TEXT, json TEXT NOT NULL, fetched_at TEXT NOT NULL, PRIMARY KEY (data_type, id));
CREATE TABLE IF NOT EXISTS activities (
  id TEXT PRIMARY KEY, start_utc TEXT NOT NULL, end_utc TEXT NOT NULL, local_date TEXT NOT NULL,
  type TEXT NOT NULL, name TEXT NOT NULL, km REAL NOT NULL, active_sec REAL NOT NULL, avg_hr INTEGER,
  azm INTEGER NOT NULL, elevation_m REAL NOT NULL, calories REAL, steps INTEGER, has_gps INTEGER NOT NULL,
  splits_json TEXT NOT NULL, zones_json TEXT NOT NULL, duplicate INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS activities_date ON activities(local_date);
CREATE TABLE IF NOT EXISTS route_points (
  activity_id TEXT NOT NULL, seq INTEGER NOT NULL, t_utc TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL,
  ele REAL, dist REAL NOT NULL, PRIMARY KEY (activity_id, seq)
);
CREATE TABLE IF NOT EXISTS hr_samples (activity_id TEXT NOT NULL, t_utc TEXT NOT NULL, bpm INTEGER NOT NULL, PRIMARY KEY (activity_id, t_utc));
CREATE TABLE IF NOT EXISTS sleep_nights (
  date TEXT PRIMARY KEY, bed_hour REAL NOT NULL, wake_hour REAL NOT NULL, minutes INTEGER NOT NULL, stages_json TEXT NOT NULL,
  start_utc TEXT, end_utc TEXT, in_bed_min INTEGER, awake_min INTEGER, awakenings INTEGER, segments_json TEXT NOT NULL DEFAULT '[]',
  hr_low REAL, hr_avg REAL, hr_json TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS daily_metrics (date TEXT PRIMARY KEY, rhr INTEGER, hrv REAL, vo2 REAL, spo2 REAL, temp_delta REAL);
CREATE TABLE IF NOT EXISTS plan_history (date TEXT PRIMARY KEY, kind TEXT NOT NULL, label TEXT NOT NULL, km REAL NOT NULL, expected_load INTEGER NOT NULL, gym TEXT, detail TEXT NOT NULL DEFAULT '', phase TEXT NOT NULL DEFAULT '', build_km REAL);
CREATE TABLE IF NOT EXISTS plan_overrides (date TEXT PRIMARY KEY, kind TEXT NOT NULL, label TEXT NOT NULL, km REAL NOT NULL);
CREATE TABLE IF NOT EXISTS best_efforts (activity_id TEXT NOT NULL, distance_m INTEGER NOT NULL, sec REAL NOT NULL, start_m REAL NOT NULL, PRIMARY KEY (activity_id, distance_m));
CREATE TABLE IF NOT EXISTS sleep_hr_checked (date TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS gym_labels (activity_id TEXT PRIMARY KEY, label TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS run_feel (activity_id TEXT PRIMARY KEY, date TEXT NOT NULL, feel INTEGER NOT NULL, pain TEXT NOT NULL DEFAULT '');
`;

export function openDb(file: string): DB {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const d = new Database(file);
  if (file !== ':memory:') {
    fs.chmodSync(path.dirname(file), 0o700);
    fs.chmodSync(file, 0o600);
    d.pragma('journal_mode = WAL');
  }
  d.exec(SCHEMA);
  return d;
}

let shared: DB | undefined;
export function db(): DB {
  if (!shared) {
    shared = openDb(path.join(process.cwd(), 'data', 'training.db'));
    refreshBestEfforts(shared, getProfile(shared).maxHr); // Backfills runs synced before best efforts existed.
    backfillSleep(shared);
  }
  return shared;
}

export function getKv(d: DB, key: string): string | null {
  return (d.prepare('SELECT value FROM kv WHERE key = ?').get(key) as { value: string } | undefined)?.value ?? null;
}

export function setKv(d: DB, key: string, value: string): void {
  d.prepare('INSERT INTO kv VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}

export function deleteKv(d: DB, key: string): void {
  d.prepare('DELETE FROM kv WHERE key = ?').run(key);
}

export function getProfile(d: DB): Profile {
  const stored = getKv(d, 'profile');
  return stored ? { ...DEFAULT_PROFILE, ...JSON.parse(stored), configured: true } : DEFAULT_PROFILE;
}

export function saveProfile(d: DB, p: Profile): void {
  const { configured, ...rest } = p;
  setKv(d, 'profile', JSON.stringify(rest));
}
