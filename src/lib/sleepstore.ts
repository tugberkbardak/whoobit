import type { DB } from './db';
import type { HealthClient } from './google';
import { parseHeartRate, parseSleep } from './parse';

// Upserts so a later sync of the same night keeps its overnight heart rate.
export function storeSleep(d: DB, points: Record<string, unknown>[]): void {
  const upsert = d.prepare(`INSERT INTO sleep_nights (date, bed_hour, wake_hour, minutes, stages_json, start_utc, end_utc, in_bed_min, awake_min, awakenings, segments_json)
    VALUES (@date, @bedHour, @wakeHour, @minutes, @stagesJson, @startUtc, @endUtc, @inBedMin, @awakeMin, @awakenings, @segmentsJson)
    ON CONFLICT(date) DO UPDATE SET bed_hour = excluded.bed_hour, wake_hour = excluded.wake_hour, minutes = excluded.minutes, stages_json = excluded.stages_json,
    start_utc = excluded.start_utc, end_utc = excluded.end_utc, in_bed_min = excluded.in_bed_min, awake_min = excluded.awake_min,
    awakenings = excluded.awakenings, segments_json = excluded.segments_json`);
  d.transaction(() => points.map(parseSleep).forEach((s) => s && upsert.run({
    ...s, stagesJson: JSON.stringify(s.stages), segmentsJson: JSON.stringify(s.segments ?? []),
    startUtc: s.startUtc ?? null, endUtc: s.endUtc ?? null, inBedMin: s.inBedMin ?? null, awakeMin: s.awakeMin ?? null, awakenings: s.awakenings ?? null,
  })))();
}

// Nights synced before stage timelines were kept are rebuilt from the raw API responses, once.
export function backfillSleep(d: DB): void {
  if (d.prepare("SELECT 1 FROM kv WHERE key = 'sleep_backfill' AND value = '1'").get()) return;
  const raw = d.prepare("SELECT json FROM raw WHERE data_type = 'sleep'").pluck().all() as string[];
  storeSleep(d, raw.map((j) => JSON.parse(j)));
  d.prepare("INSERT OR REPLACE INTO kv VALUES ('sleep_backfill', '1')").run();
}

// Overnight heart rate as 5-minute averages. The lowest 5-minute average is the night's low, like Fitbit's sleeping heart rate.
export function binHeartRate(startUtc: string, samples: { tUtc: string; bpm: number }[]): { hr: [number, number][]; low: number | null; avg: number | null } {
  const start = Date.parse(startUtc);
  const bins = new Map<number, number[]>();
  samples.forEach((s) => { const k = Math.floor((Date.parse(s.tUtc) - start) / 300000) * 5; if (k >= 0) bins.set(k, [...(bins.get(k) ?? []), s.bpm]); });
  const hr = [...bins].filter(([, v]) => v.length >= 10).sort((a, b) => a[0] - b[0]).map(([k, v]): [number, number] => [k, Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10]);
  return {
    hr, low: hr.length ? Math.min(...hr.map(([, v]) => v)) : null,
    avg: samples.length ? Math.round((samples.reduce((a, s) => a + s.bpm, 0) / samples.length) * 10) / 10 : null,
  };
}

// Recent nights only: the sleep page shows 30 days and the trends 60, and each night is about 13,000 samples.
export async function syncSleepHeartRate(d: DB, client: HealthClient, since: string,
  each: <T>(items: T[], fn: (item: T) => Promise<unknown>) => Promise<number> = async (items, fn) => { for (const i of items) await fn(i); return 0; }): Promise<number> {
  const nights = d.prepare(`SELECT date, start_utc startUtc, end_utc endUtc FROM sleep_nights WHERE date >= ? AND start_utc IS NOT NULL
    AND date NOT IN (SELECT date FROM sleep_hr_checked)`).all(since) as { date: string; startUtc: string; endUtc: string }[];
  const save = d.prepare('UPDATE sleep_nights SET hr_low = ?, hr_avg = ?, hr_json = ? WHERE date = ?');
  const mark = d.prepare('INSERT OR REPLACE INTO sleep_hr_checked VALUES (?)');
  await each(nights, async (n) => {
    const filter = `heart_rate.sample_time.physical_time >= "${n.startUtc}" AND heart_rate.sample_time.physical_time < "${n.endUtc}"`;
    const samples = (await client.list('heart-rate', filter, false, 10000)).map(parseHeartRate);
    const { hr, low, avg } = binHeartRate(n.startUtc, samples);
    // The watch can upload a night's heart rate after the sleep itself, so an empty night is asked again for a day.
    const settled = samples.length > 0 || Date.parse(n.endUtc) < Date.now() - 86400000;
    d.transaction(() => { save.run(low, avg, JSON.stringify(hr), n.date); if (settled) mark.run(n.date); })();
  });
  return nights.length;
}
