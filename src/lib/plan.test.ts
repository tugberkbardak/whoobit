import { describe, expect, it } from 'vitest';
import { openDb, saveProfile } from './db';
import { finishRange, fitnessEffort, planContext, planHistory, setOverride } from './plan';
import { readiness, summarizeWeeks } from './planner';
import { DEFAULT_PROFILE } from './profile';
import { vdot } from './vdot';

const setup = (race = { name: '10K', date: '2026-12-10', km: 10, goalSec: null }) => {
  const d = openDb(':memory:');
  saveProfile(d, { ...DEFAULT_PROFILE, configured: true, gym: Array(7).fill(null), race });
  return d;
};

const effort = (d: ReturnType<typeof openDb>, id: string, date: string, meters: number, sec: number) => {
  d.prepare(`INSERT INTO activities (id, start_utc, end_utc, local_date, type, name, km, active_sec, azm, elevation_m, has_gps, splits_json, zones_json)
    VALUES (?, ?, ?, ?, 'RUNNING', 'Run', ?, ?, 50, 0, 1, '[]', '[]')`).run(id, `${date}T08:00:00Z`, `${date}T10:00:00Z`, date, meters / 1000, sec);
  d.prepare('INSERT INTO best_efforts VALUES (?, ?, ?, 0)').run(id, meters, sec);
};

describe('planContext', () => {
  it('remembers a race day the app was never opened on, so recovery still follows it', () => {
    const d = setup();
    planContext(d, '2026-12-01');
    const after = planContext(d, '2026-12-12');
    expect(after.lastRace?.date).toBe('2026-12-10');
    expect(after.future[0].phase).toBe('recovery');
    expect(planHistory(d).filter((h) => h.date >= '2026-12-02' && h.date < '2026-12-12')).toHaveLength(9); // Dec 2 to the race on Dec 10; the old plan ended there.
  });

  it('stores today as recovery adjusted it and keeps a changed day', () => {
    const d = setup({ name: 'Spring Marathon', date: '2027-04-11', km: 42.195, goalSec: null });
    setOverride(d, '2026-12-03', { kind: 'long', label: 'My long run', km: 16 });
    planContext(d, '2026-12-03', { recovery: 20, sleepMinutes: 480 });
    expect(planHistory(d, '2026-12-03')[0]).toMatchObject({ kind: 'easy', km: 10 });
    setOverride(d, '2026-12-03', null);
    planContext(d, '2026-12-03');
    expect(planHistory(d, '2026-12-03')[0].label).not.toBe('My long run');
  });
});

describe('fitness and finish', () => {
  it('prefers an effort near the race distance over a faster short one', () => {
    const d = setup({ name: 'Spring Marathon', date: '2027-04-11', km: 42.195, goalSec: null });
    effort(d, 'fast5k', '2026-11-20', 5000, 1500);
    effort(d, 'half', '2026-11-29', 21097, 7800);
    expect(fitnessEffort(d, '2026-12-01', 42.195)?.meters).toBe(21097);
    expect(fitnessEffort(d, '2026-12-01')?.meters).toBe(5000);
  });

  it('uses Riegel for the slow end only when the race is much longer than the effort', () => {
    const half = { meters: 21097, sec: 7800, vdot: vdot(21097, 7800) };
    const [fast, slow] = finishRange(half, 42.195);
    expect(slow).toBeGreaterThan(fast * 1.03);
    const [f2, s2] = finishRange(half, 25);
    expect(s2).toBeCloseTo(f2 * 1.03, 5);
  });
});

describe('readiness', () => {
  it('counts last week only up to this Monday and planned runs over the same window', () => {
    const plan = [
      { date: '2026-11-25', kind: 'easy' as const, label: 'Easy run', km: 5, expectedLoad: 40, gym: null },
      { date: '2026-11-29', kind: 'long' as const, label: 'Long run', km: 12, expectedLoad: 120, gym: null },
      { date: '2026-12-06', kind: 'long' as const, label: 'Long run', km: 14, expectedLoad: 140, gym: null, weekKm: 30 },
    ];
    const runs = [{ date: '2026-11-10', km: 8 }, { date: '2026-11-25', km: 5 }, { date: '2026-11-29', km: 12 }, { date: '2026-12-01', km: 4 }];
    const r = readiness(plan, runs, '2026-12-02');
    expect(r.volume).toEqual({ done: 17, target: 30 });
    expect(r.consistency).toEqual({ done: 2, target: 2 });
    expect(summarizeWeeks(plan, runs, '2026-12-02').map((w) => [w.start, w.planned, w.done])).toEqual([['2026-11-23', 17, 17], ['2026-11-30', 14, 4]]);
  });
});
