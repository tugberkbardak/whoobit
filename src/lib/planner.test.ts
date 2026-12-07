import { describe, expect, it } from 'vitest';
import { addDays } from './dates';
import { buildPlan, runPattern, tally, type PlanInput } from './planner';
import { DEFAULT_PROFILE, type Profile } from './profile';
import type { AdjustedSession, PlanSession } from './types';
import { trainingPaces } from './vdot';

const profile: Profile = {
  ...DEFAULT_PROFILE, configured: true, maxHr: 190, runDays: 3, longRunDay: 6,
  gym: ['Upper', 'Legs', null, 'Upper', 'Core', null, 'Upper'],
  race: { name: 'Spring Marathon', date: '2027-04-11', km: 42.195, goalSec: null },
};
// Four weeks of about 18 km, then a half marathon on Sunday Nov 29.
const runs = [
  { date: '2026-11-03', km: 6 }, { date: '2026-11-08', km: 13 }, { date: '2026-11-12', km: 9 }, { date: '2026-11-17', km: 7 },
  { date: '2026-11-23', km: 5 }, { date: '2026-11-25', km: 7 }, { date: '2026-11-29', km: 21.1 },
];
const race: PlanSession = { date: '2026-11-29', kind: 'race', label: 'Half marathon', km: 21.1, expectedLoad: 230, gym: null };
const input = (over: Partial<PlanInput> = {}): PlanInput => ({
  today: '2026-12-01', profile, runs, history: [race], overrides: {}, paces: trainingPaces(33.4), racePace: 396, loadPerKm: 11.4, gymLoad: 20, ...over,
});
describe('runPattern', () => {
  it('keeps the quality run off tired legs and spaces the runs', () => {
    expect(runPattern(profile)).toEqual({ days: [2, 4], quality: 4 });
  });

  it('places more runs for more days', () => {
    expect(runPattern({ ...profile, runDays: 5 }).days).toHaveLength(4);
  });
});

describe('buildPlan', () => {
  const plan = buildPlan(input());
  const by = (date: string) => plan.find((s) => s.date === date)!;

  it('runs from today to race day and ends with the race', () => {
    expect(plan[0].date).toBe('2026-12-01');
    expect(plan.at(-1)).toMatchObject({ date: '2027-04-11', kind: 'race', km: 42.195 });
  });

  it('rests after the half marathon, then keeps 10 days easy', () => {
    expect(['2026-12-01', '2026-12-02'].map((d) => by(d).km)).toEqual([0, 0]);
    expect(plan.filter((s) => s.date <= '2026-12-09' && s.km > 0).every((s) => s.kind === 'easy' && s.km <= 6)).toBe(true);
  });

  it('never grows the week by more than 10% or 3 km', () => {
    // Lighter weeks drop below the build level and the next week returns to it, so the build level is what must grow slowly.
    const levels = [...new Set(plan.map((s) => s.buildKm!))];
    expect(levels.length).toBeGreaterThan(8);
    levels.slice(1).forEach((km, i) => expect(km - levels[i]).toBeLessThanOrEqual(Math.max(0.1 * levels[i], 3) + 0.1));
    expect(Math.max(...plan.map((s) => s.weekKm!))).toBeLessThanOrEqual(46);
  });

  it('has lighter weeks every fourth week and peaks the long run three weeks out', () => {
    const longs = plan.filter((s) => s.kind === 'long');
    const peak = longs.reduce((a, s) => (s.km >= a.km ? s : a)); // The last longest run.
    expect(peak.date).toBe(addDays('2027-04-11', -21));
    expect(peak.km).toBeGreaterThanOrEqual(26);
    expect(peak.km).toBeLessThanOrEqual(32);
    expect(by('2027-01-03').km).toBeLessThan(by('2026-12-27').km); // Christmas week is a lighter week.
  });

  it('tapers three weeks for a marathon', () => {
    const week = (start: string) => plan.filter((s) => s.date >= start && s.date < addDays(start, 7) && s.kind !== 'race').reduce((a, s) => a + s.km, 0);
    const peak = week('2027-03-15');
    expect(week('2027-03-22') / peak).toBeCloseTo(0.75, 1);
    expect(week('2027-04-05') / peak).toBeLessThan(0.45);
    expect(by('2027-04-10').km).toBe(0);
  });

  it('keeps quality off the day after leg day and gym away from race week', () => {
    expect(plan.filter((s) => s.kind === 'steady').every((s) => new Date(`${s.date}T12:00:00Z`).getUTCDay() === 5)).toBe(true);
    expect(plan.filter((s) => s.date >= '2027-04-08').every((s) => s.gym === null)).toBe(true);
    expect(by('2027-04-06').gym).toBe('Legs (light)');
  });

  it('keeps manual changes', () => {
    const changed = buildPlan(input({ overrides: { '2026-12-20': { kind: 'easy', label: 'Trail run', km: 9 } } }));
    expect(changed.find((s) => s.date === '2026-12-20')).toMatchObject({ kind: 'easy', label: 'Trail run', km: 9, overridden: true });
  });

  it('continues the ramp after a completed week and restarts from reality after a missed one', () => {
    const history = [race, ...['2026-12-07', '2026-12-08'].map((date) => ({ date, kind: 'rest' as const, label: 'Rest', km: 0, expectedLoad: 0, gym: null, buildKm: 30 })),
      { date: '2026-12-09', kind: 'easy' as const, label: 'Easy', km: 10, expectedLoad: 0, gym: null, buildKm: 30 }];
    const later = { today: '2026-12-15', history };
    const done = buildPlan(input({ ...later, runs: [...runs, { date: '2026-12-09', km: 10 }] }));
    const missed = buildPlan(input({ ...later, runs }));
    expect(done[0].weekKm).toBe(33);
    expect(missed[0].weekKm!).toBeLessThan(25);
  });

  it('builds a base block when there is no race', () => {
    const base = buildPlan(input({ profile: { ...profile, race: null }, history: [] }));
    expect(base.length).toBe(56);
    expect(base.every((s) => s.phase === 'base' && s.kind !== 'race')).toBe(true);
  });
});

it('tallies gym and running side by side', () => {
  const day = (date: string, km: number, gym: string | null, actual: number | null, gymDone: string | null) => ({
    date, kind: km ? 'easy' : 'rest', label: '', km, expectedLoad: 0, gym, changed: false, reason: '', past: true,
    actual: actual == null && !gymDone ? null : { km: actual ?? 0, load: 0, workouts: '', gymMin: gymDone ? 60 : 0, gym: gymDone },
    gymDone: gymDone ? { label: gymDone, min: 60 } : null,
  }) as AdjustedSession;
  const t = tally([day('a', 6, 'Push', 6.2, 'Push'), day('b', 0, 'Legs', null, null), day('c', 8, null, null, 'Legs'), day('d', 0, null, null, null)]);
  expect(t).toEqual({ gym: { done: 2, planned: 2, min: 120 }, legs: { done: 1, planned: 1 }, runs: { done: 1, planned: 2 }, km: { done: 6.2, planned: 14 } });
});
