import { describe, expect, it } from 'vitest';
import { adaptPlan, adjustSession, areas, band, buckets, fitnessSeries, markOverlaps, peakWeekLoad, recoveryScore, sevenDayLoad, vo2Estimate, weeklyKm, zoneSeconds } from './metrics';
import type { Activity, PlanSession } from './types';

const history = (n: number) => Array.from({ length: n }, (_, i) => ({
  date: `2026-10-${String(i + 1).padStart(2, '0')}`, hrv: 80, rhr: 50, sleepMinutes: 450,
}));

describe('recoveryScore', () => {
  it('needs seven baseline days', () => {
    expect(recoveryScore([...history(6), { date: '2026-10-31', hrv: 80, rhr: 50, sleepMinutes: 450 }], '2026-10-31')).toBeNull();
  });

  it('needs today HRV, resting heart rate and sleep', () => {
    expect(recoveryScore([...history(10), { date: '2026-10-31', hrv: null, rhr: 50, sleepMinutes: 450 }], '2026-10-31')).toBeNull();
  });

  it('scores against the baseline', () => {
    expect(recoveryScore([...history(10), { date: '2026-10-31', hrv: 80, rhr: 50, sleepMinutes: 450 }], '2026-10-31')).toBe(60);
    expect(recoveryScore([...history(10), { date: '2026-10-31', hrv: 88, rhr: 49, sleepMinutes: 510 }], '2026-10-31')).toBe(100);
    expect(recoveryScore([...history(10), { date: '2026-10-31', hrv: 40, rhr: 60, sleepMinutes: 300 }], '2026-10-31')).toBe(0);
  });
});

it('calculates bands', () => {
  expect([band(67), band(66), band(34), band(33), band(null)]).toEqual(['high', 'mid', 'mid', 'low', 'none']);
});

it('marks shorter overlapping activities of the same type', () => {
  const base = { type: 'RUNNING', duplicate: false } as Activity;
  const rows = markOverlaps([
    { ...base, id: 'a', startUtc: '2026-09-01T10:00:00Z', endUtc: '2026-09-01T10:30:00Z', activeSec: 1780 },
    { ...base, id: 'b', startUtc: '2026-09-01T10:01:00Z', endUtc: '2026-09-01T10:29:00Z', activeSec: 1680 },
    { ...base, id: 'c', type: 'WALKING', startUtc: '2026-09-01T10:05:00Z', endUtc: '2026-09-01T10:10:00Z', activeSec: 300 },
  ]);
  expect(rows.filter((r) => r.duplicate).map((r) => r.id)).toEqual(['b']);
});

it('sums seven-day and peak load', () => {
  const load = { '2026-11-01': 100, '2026-11-07': 10, '2026-10-01': 500 };
  expect(sevenDayLoad(load, '2026-11-07')).toBe(110);
  expect(peakWeekLoad(load, '2026-11-07')).toBe(500);
});

it('projects fitness through planned sessions', () => {
  const plan: PlanSession[] = [{ date: '2026-11-08', kind: 'race', label: 'Race', km: 21.1, expectedLoad: 230, gym: null }];
  const series = fitnessSeries({ '2026-11-07': 100 }, plan, '2026-11-07', '2026-11-08');
  expect(series).toHaveLength(91);
  expect(series.at(-1)).toMatchObject({ date: '2026-11-08', future: true });
  expect(series.at(-1)!.atl).toBeGreaterThan(series.at(-2)!.atl);
});

describe('adjustSession', () => {
  const steady: PlanSession = { date: '2026-11-11', kind: 'steady', label: 'Steady run', km: 8, expectedLoad: 95, gym: 'Upper' };
  const long: PlanSession = { date: '2026-11-15', kind: 'long', label: 'Long run', km: 14, expectedLoad: 120, gym: null };

  it('keeps the plan on good and unknown days', () => {
    expect(adjustSession(steady, 80)).toMatchObject({ kind: 'steady', changed: false });
    expect(adjustSession(steady, null)).toMatchObject({ kind: 'steady', changed: false });
  });

  it('turns hard work easy on a low day', () => {
    expect(adjustSession(steady, 20)).toMatchObject({ kind: 'easy', km: 5, gym: 'Upper', expectedLoad: 58, changed: true });
    expect(adjustSession(long, 20)).toMatchObject({ kind: 'easy', km: 8, changed: true });
    expect(adjustSession(steady, 20, null, 7.5, 35).expectedLoad).toBe(38 + 35); // The measured gym load, not a fixed 20.
  });

  it('never changes rest or the race', () => {
    expect(adjustSession({ ...steady, kind: 'race' }, 10).changed).toBe(false);
    expect(adjustSession({ ...steady, kind: 'rest', km: 0 }, 10).changed).toBe(false);
  });
});

it('eases a workout the day after a real leg day', () => {
  const steady: PlanSession = { date: '2026-11-10', kind: 'steady', label: 'Threshold 3 × 1.6 km', km: 9, expectedLoad: 100, gym: null };
  expect(adjustSession(steady, 80, 480, 10, 36, true)).toMatchObject({ kind: 'easy', km: 9, expectedLoad: 90, changed: true });
  expect(adjustSession(steady, 80, 480, 10, 36, false)).toMatchObject({ kind: 'steady', changed: false });
  expect(adjustSession(steady, 90, 480, 10, 36, false, 'calf pain on Tuesday')).toMatchObject({ kind: 'easy', km: 5, changed: true, reason: expect.stringContaining('calf pain on Tuesday') });
  expect(adjustSession({ ...steady, kind: 'long', km: 20 }, 90, 480, 10, 36, false, 'knee pain on Monday')).toMatchObject({ kind: 'easy', km: 12 });
  expect(adjustSession({ ...steady, kind: 'easy', km: 6 }, 90, 480, 10, 36, false, 'knee pain on Monday').changed).toBe(false); // Easy running stays.
  expect(adjustSession({ ...steady, kind: 'long' }, 80, 480, 10, 36, true).changed).toBe(false);
  const log = { '2026-11-09': { km: 0, load: 54, workouts: 'Strength training', gymMin: 60, gym: 'Legs' } };
  expect(adaptPlan([steady], '2026-11-10', log, 80, 480)[0]).toMatchObject({ kind: 'easy' });
  expect(adaptPlan([steady], '2026-11-10', { '2026-11-09': { ...log['2026-11-09'], gym: 'Push' } }, 80, 480)[0]).toMatchObject({ kind: 'steady' });
});

describe('adaptPlan', () => {
  const plan: PlanSession[] = [
    { date: '2026-11-07', kind: 'rest', label: 'Rest', km: 0, expectedLoad: 0, gym: null },
    { date: '2026-11-08', kind: 'long', label: 'Long run', km: 14, expectedLoad: 140, gym: 'Upper' },
    { date: '2026-11-09', kind: 'easy', label: 'Easy run', km: 6, expectedLoad: 45, gym: null },
    { date: '2026-11-10', kind: 'long', label: 'Long run', km: 16, expectedLoad: 140, gym: null },
  ];

  it('shows what was done and trims only the next run after going over plan', () => {
    const out = adaptPlan(plan, '2026-11-08', { '2026-11-08': { km: 15, load: 205, workouts: 'Run, Strength training', gymMin: 50, gym: 'Upper' } }, 80, 470);
    expect(out[1]).toMatchObject({ past: true, actual: { km: 15 }, reason: 'Done 15.0 km of 14 km planned.' });
    expect(out[2]).toMatchObject({ km: 5, changed: true });
    expect(out[3]).toMatchObject({ km: 16, changed: false });
  });

  it('keeps gym next to the run: done, or missed when planned', () => {
    const out = adaptPlan(plan, '2026-11-09', { '2026-11-07': { km: 0, load: 40, workouts: 'Strength training', gymMin: 55, gym: 'Gym' } }, 80, 470);
    expect(out[0]).toMatchObject({ past: true, gymDone: { label: 'Gym', min: 55 } });
    expect(out[1]).toMatchObject({ past: true, gym: 'Upper', gymDone: null });
  });

  it('marks missed runs and adapts today to short sleep', () => {
    const out = adaptPlan(plan, '2026-11-10', {}, 60, 370);
    expect(out[1]).toMatchObject({ past: true, actual: null, reason: 'Missed. The plan does not add it back.' });
    expect(out[3]).toMatchObject({ km: 13, changed: true });
    expect(adaptPlan(plan, '2026-11-10', {}, 60, 300)[3]).toMatchObject({ kind: 'easy', km: 10 });
  });
});

describe('run distribution', () => {
  it('sums weeks from Monday and keeps empty weeks', () => {
    const runs = [{ localDate: '2026-11-02', km: 5 }, { localDate: '2026-11-08', km: 6.25 }, { localDate: '2026-11-17', km: 3 }];
    expect(weeklyKm(runs, '2026-11-18')).toEqual([
      { week: '2026-11-02', km: 11.3, runs: 2 }, { week: '2026-11-09', km: 0, runs: 0 }, { week: '2026-11-16', km: 3, runs: 1 },
    ]);
    expect(weeklyKm([], '2026-11-18')).toEqual([]);
  });

  it('counts values into buckets with an open last bucket', () => {
    expect(buckets([1, 3, 4.9, 5, 20], [3, 5, 8])).toEqual([1, 2, 1, 1]);
  });

  it('groups run starts into areas, biggest first', () => {
    const starts = [
      { id: 'c1', lat: 10.2, lon: 20.3 },
      { id: 't1', lat: 50.07, lon: 10.65 }, { id: 't2', lat: 50.1, lon: 10.7 }, { id: 't3', lat: 50.3, lon: 10.6 },
    ];
    expect(areas(starts)).toEqual([['t1', 't2', 't3'], ['c1']]);
  });
});

describe('heart rate zones and VO2 max', () => {
  const at = (sec: number) => new Date(Date.UTC(2026, 10, 8, 8, 0, sec)).toISOString();

  it('splits time into Garmin zones by percent of max', () => {
    const samples = [80, 100, 125, 145, 165, 185].map((bpm, i) => ({ tUtc: at(i * 5), bpm }));
    expect(zoneSeconds(samples, 190)).toEqual([5, 5, 5, 5, 1]);
  });

  it('projects pace and heart rate to a VO2 max', () => {
    // 5:00/km at 160 bpm with resting 50 and max 190 is 79% of reserve: 3.5 + 0.2 * 200 / 0.786 = 54.4.
    const points = Array.from({ length: 1000 }, (_, i) => ({ tUtc: at(i), lat: 0, lon: 0, ele: 0, dist: i / 0.3 }));
    const samples = points.map((p) => ({ tUtc: p.tUtc, bpm: 160 }));
    expect(vo2Estimate([{ points, samples }], 50, 190)).toBe(54.4);
    expect(vo2Estimate([], 50, 190)).toBeNull();
  });
});
