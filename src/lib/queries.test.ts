import { expect, it } from 'vitest';
import { openDb } from './db';
import { zoneSeconds } from './metrics';
import { dailyLoad, dayViews, runRoutes, runZones } from './queries';

it('builds days with gaps and ignores duplicate load', () => {
  const d = openDb(':memory:');
  d.prepare(`INSERT INTO daily_metrics VALUES ('2026-11-07', 55, 72, 45, 97, 0)`).run();
  d.prepare(`INSERT INTO sleep_nights (date, bed_hour, wake_hour, minutes, stages_json) VALUES ('2026-11-07', 1, 9, 480, '{}')`).run();
  const insert = d.prepare(`INSERT INTO activities VALUES (?, 's', 'e', '2026-11-06', 'RUNNING', 'Run', 6, 100, 150, ?, 0, NULL, NULL, 1, '[]', '{}', ?)`);
  insert.run('a', 60, 0);
  insert.run('b', 50, 1);
  const days = dayViews(d, 2, '2026-11-07');
  expect(days.map((x) => [x.date, x.hrv, x.sleep?.minutes ?? null])).toEqual([['2026-11-06', null, null], ['2026-11-07', 72, 480]]);
  expect(dailyLoad(d)).toEqual({ '2026-11-06': 60 });
});

it('returns thinned routes for runs only, without duplicates', () => {
  const d = openDb(':memory:');
  const insert = d.prepare(`INSERT INTO activities VALUES (?, 's', 'e', '2026-11-06', ?, 'Run', 6, 100, 150, 10, 0, NULL, NULL, 1, '[]', '{}', ?)`);
  insert.run('run', 'RUNNING', 0);
  insert.run('dup', 'RUNNING', 1);
  insert.run('walk', 'WALKING', 0);
  const point = d.prepare(`INSERT INTO route_points VALUES (?, ?, 't', ?, 7.123456789, NULL, 0)`);
  for (const id of ['run', 'dup', 'walk']) for (let seq = 0; seq < 11; seq++) point.run(id, seq, 45 + seq / 1000);
  const routes = runRoutes(d);
  expect(Object.keys(routes)).toEqual(['run']);
  expect(routes.run).toEqual([[45, 7.12346], [45.005, 7.12346], [45.01, 7.12346]]);
});

it('adds up heart rate zones per run in SQL the same way zoneSeconds does', () => {
  const d = openDb(':memory:');
  d.prepare(`INSERT INTO activities (id, start_utc, end_utc, local_date, type, name, km, active_sec, azm, elevation_m, has_gps, splits_json, zones_json)
    VALUES ('r', '2026-11-06T17:00:00Z', '2026-11-06T18:00:00Z', '2026-11-06', 'RUNNING', 'Run', 5, 1800, 30, 0, 1, '[]', '[]')`).run();
  const samples = [['17:00:00', 100], ['17:00:02.500', 125], ['17:00:05', 150], ['17:01:00', 180], ['17:01:03', 190], ['17:01:04', 114]]
    .map(([t, bpm]) => ({ tUtc: `2026-11-06T${t}Z`, bpm: bpm as number }));
  samples.forEach((s) => d.prepare("INSERT INTO hr_samples VALUES ('r', ?, ?)").run(s.tUtc, s.bpm));
  expect(runZones(d, 190).r).toEqual(zoneSeconds(samples, 190));
});
