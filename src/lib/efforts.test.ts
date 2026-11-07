import { expect, it } from 'vitest';
import { openDb } from './db';
import { rankedEfforts, refreshBestEfforts } from './efforts';

it('ranks efforts across runs and skips runs whose GPS wandered', () => {
  const d = openDb(':memory:');
  const run = d.prepare(`INSERT INTO activities VALUES (?, '2026-11-01T08:00:00Z', '2026-11-01T09:00:00Z', ?, 'RUNNING', 'Run', ?, 600, 150, 10, 0, NULL, NULL, 1, '[]', '{}', 0)`);
  const point = d.prepare('INSERT INTO route_points VALUES (?, ?, ?, 45, 7, 100, ?)');
  // Two clean 1.2 km runs at 3 and 4 m/s, and one whose GPS reads 1.2 km for a 1.0 km run.
  ([['slow', 3, 1.2], ['fast', 4, 1.2], ['wander', 4, 1.0]] as const).forEach(([id, speed, km], n) => {
    run.run(id, `2026-11-0${n + 1}`, km);
    for (let t = 0; t * speed <= 1200; t++) point.run(id, t, new Date(Date.UTC(2026, 10, n + 1, 8, 0, t)).toISOString(), t * speed);
  });
  expect(refreshBestEfforts(d, 190)).toBe(3);
  expect(refreshBestEfforts(d, 190)).toBe(0); // Checked runs are not recomputed.
  const k = rankedEfforts(d).filter((e) => e.meters === 1000);
  expect(k.map((e) => [e.activityId, e.rank, Math.round(e.sec)])).toEqual([['fast', 1, 250], ['slow', 2, 333]]);
});

it('recomputes when max heart rate changes and waits for the heart rate of a new run', () => {
  const d = openDb(':memory:');
  const run = d.prepare(`INSERT INTO activities VALUES (?, ?, ?, '2026-11-30', 'RUNNING', 'Run', 1.2, 600, 150, 10, 0, NULL, NULL, 1, '[]', '{}', 0)`);
  const point = d.prepare('INSERT INTO route_points VALUES (?, ?, ?, 45, 7, 100, ?)');
  const now = Date.parse('2026-12-01T12:00:00Z');
  [['old', '2026-11-20T08:00:00Z'], ['new', '2026-12-01T08:00:00Z']].forEach(([id, start]) => {
    run.run(id, start, start.replace('T08', 'T09'));
    for (let t = 0; t * 3 <= 1200; t++) point.run(id, t, new Date(Date.parse(start) + t * 1000).toISOString(), t * 3);
  });
  expect(refreshBestEfforts(d, 190, now)).toBe(1); // The new run has no heart rate yet.
  d.prepare("INSERT INTO hr_samples VALUES ('new', '2026-12-01T08:00:01Z', 150)").run();
  expect(refreshBestEfforts(d, 190, now)).toBe(1);
  expect(refreshBestEfforts(d, 180, now)).toBe(2); // A new max heart rate rescores every run.
});
