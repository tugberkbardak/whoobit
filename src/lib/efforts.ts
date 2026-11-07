import type { DB } from './db';
import { hrSamples, routePoints } from './queries';
import { bestEfforts, buildTrack } from './track';

// Best efforts for GPS runs that do not have them yet. Route points are stored, so this needs no API call.
const VERSION = '5'; // Bump when the best-effort rules change, so stored efforts are recomputed.

export function refreshBestEfforts(d: DB, maxHr?: number, now = Date.now()): number {
  // Plain SQL instead of db.ts helpers, because db.ts imports this module.
  // Max heart rate is part of the key because the GPS-noise check uses it.
  const key = `${VERSION}:${maxHr ?? ''}`;
  if ((d.prepare("SELECT value FROM kv WHERE key = 'best_efforts_version'").pluck().get() as string | undefined) !== key) {
    d.exec('DELETE FROM best_efforts');
    d.prepare("INSERT OR REPLACE INTO kv VALUES ('best_efforts_version', ?)").run(key);
  }
  const runs = d.prepare(`SELECT a.id, a.km FROM activities a WHERE a.type = 'RUNNING' AND a.duplicate = 0 AND a.km >= 0.4
    AND EXISTS (SELECT 1 FROM route_points r WHERE r.activity_id = a.id) AND NOT EXISTS (SELECT 1 FROM best_efforts b WHERE b.activity_id = a.id)
    AND (EXISTS (SELECT 1 FROM hr_samples h WHERE h.activity_id = a.id) OR a.end_utc < ?)`).all(new Date(now - 2 * 86400000).toISOString()) as { id: string; km: number }[];
  // A run is scored once. Its heart rate can arrive a sync later (or a fetch can fail), and the GPS-glitch check needs it,
  // so a run without heart rate waits two days before it is scored without.
  const insert = d.prepare('INSERT OR REPLACE INTO best_efforts VALUES (?, ?, ?, ?)');
  runs.forEach(({ id, km }) => {
    const track = buildTrack(routePoints(d, id), hrSamples(d, id));
    // GPS that reads 8%+ longer than the watch's own distance wandered a lot (seen: 11.3 km for 10.1 km), so none of its efforts are trusted.
    const wandering = (track.d.at(-1) ?? 0) > km * 1000 * 1.08;
    const rows = wandering ? [] : bestEfforts(track, maxHr);
    // A row at 0 m marks the run as checked, so runs without efforts are not recomputed on every start.
    d.transaction(() => [...rows, { meters: 0, sec: 0, startM: 0 }].forEach((r) => insert.run(id, r.meters, r.sec, r.startM)))();
  });
  return runs.length;
}

export type RankedEffort = { activityId: string; date: string; meters: number; sec: number; startM: number; rank: number };

// All-time rank of every effort among runs that are not duplicates.
export function rankedEfforts(d: DB): RankedEffort[] {
  return d.prepare(`SELECT b.activity_id activityId, a.local_date date, b.distance_m meters, b.sec, b.start_m startM,
    RANK() OVER (PARTITION BY b.distance_m ORDER BY b.sec) rank FROM best_efforts b JOIN activities a ON a.id = b.activity_id
    WHERE a.duplicate = 0 AND b.distance_m > 0 ORDER BY b.distance_m, rank`).all() as RankedEffort[];
}
