import { expect, it } from 'vitest';
import { openDb } from './db';
import { backfillSleep, binHeartRate, storeSleep } from './sleepstore';

const night = (minutes: number) => ({ sleep: {
  interval: { startTime: '2026-11-27T21:25:00Z', startUtcOffset: '3600s', endTime: '2026-11-28T06:25:00Z', endUtcOffset: '3600s' },
  type: 'STAGES', metadata: { mainSleep: true },
  summary: { minutesAsleep: String(minutes), minutesInSleepPeriod: '540', minutesAwake: '20', stagesSummary: [{ type: 'AWAKE', minutes: '20', count: '3' }, { type: 'DEEP', minutes: '90', count: '4' }] },
  stages: [{ startTime: '2026-11-27T21:25:00Z', endTime: '2026-11-27T21:40:00Z', type: 'LIGHT' }, { startTime: '2026-11-27T21:40:00Z', endTime: '2026-11-27T22:25:00Z', type: 'DEEP' }],
} });

it('stores stage timelines and keeps heart rate when a night is synced again', () => {
  const d = openDb(':memory:');
  storeSleep(d, [night(500)]);
  d.prepare("UPDATE sleep_nights SET hr_low = 48 WHERE date = '2026-11-28'").run();
  storeSleep(d, [night(510)]);
  expect(d.prepare("SELECT minutes, in_bed_min inBed, awakenings, segments_json seg, hr_low low FROM sleep_nights").get()).toEqual({
    minutes: 510, inBed: 540, awakenings: 3, seg: JSON.stringify([{ s: 0, e: 15, stage: 'LIGHT' }, { s: 15, e: 60, stage: 'DEEP' }]), low: 48,
  });
});

it('rebuilds old nights from raw responses once', () => {
  const d = openDb(':memory:');
  d.prepare("INSERT INTO raw VALUES ('sleep', 'n1', ?, 'now')").run(JSON.stringify(night(480)));
  backfillSleep(d);
  expect(d.prepare('SELECT minutes FROM sleep_nights').pluck().get()).toBe(480);
  d.exec('DELETE FROM sleep_nights');
  backfillSleep(d);
  expect(d.prepare('SELECT COUNT(*) n FROM sleep_nights').get()).toEqual({ n: 0 });
});

it('bins overnight heart rate into 5-minute averages and finds the low', () => {
  const start = Date.parse('2026-11-27T21:25:00Z');
  const samples = Array.from({ length: 300 }, (_, i) => ({ tUtc: new Date(start + i * 3000).toISOString(), bpm: i < 100 ? 60 : 50 }));
  const { hr, low, avg } = binHeartRate('2026-11-27T21:25:00Z', samples);
  expect(hr).toEqual([[0, 60], [5, 50], [10, 50]]);
  expect(low).toBe(50);
  expect(avg).toBeCloseTo(53.3, 1);
});
