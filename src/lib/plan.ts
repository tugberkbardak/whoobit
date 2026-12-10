import { addDays, fmtDate } from './dates';
import { getProfile, type DB } from './db';
import { gymLoad } from './gym';
import { adjustSession, weekStart } from './metrics';
import { buildPlan, type Override } from './planner';
import { isLegs } from './profile';
import { gymSessions, recentPain } from './queries';
import type { PlanKind, PlanSession } from './types';
import { predictTime, riegel, trainingPaces, vdot } from './vdot';

type HistoryRow = Omit<PlanSession, 'buildKm'> & { buildKm: number | null };

export function planHistory(d: DB, since = ''): PlanSession[] {
  return d.prepare(`SELECT date, kind, label, km, expected_load expectedLoad, gym, detail, phase, build_km buildKm FROM plan_history
    WHERE date >= ? ORDER BY date`).all(since) as HistoryRow[];
}

export function planOverrides(d: DB): Record<string, Override> {
  const rows = d.prepare('SELECT date, kind, label, km FROM plan_overrides').all() as (Override & { date: string })[];
  return Object.fromEntries(rows.map(({ date, ...o }) => [date, o]));
}

export function setOverride(d: DB, date: string, o: Override | null): void {
  if (o) d.prepare('INSERT OR REPLACE INTO plan_overrides VALUES (?, ?, ?, ?)').run(date, o.kind, o.label, o.km);
  else d.prepare('DELETE FROM plan_overrides WHERE date = ?').run(date);
}

// Best effort of 5 km or more in the last 120 days, by VDOT. Daniels predicts from the result closest to the goal
// distance, so efforts of at least half the race distance win when there are any (a half marathon for a marathon).
export function fitnessEffort(d: DB, today: string, raceKm?: number): { meters: number; sec: number; date: string; vdot: number } | null {
  const rows = (d.prepare(`SELECT b.distance_m meters, b.sec, a.local_date date FROM best_efforts b JOIN activities a ON a.id = b.activity_id
    WHERE a.duplicate = 0 AND b.distance_m >= 5000 AND a.local_date >= ?`).all(addDays(today, -120)) as { meters: number; sec: number; date: string }[])
    .map((r) => ({ ...r, vdot: vdot(r.meters, r.sec) }));
  const near = raceKm ? rows.filter((r) => r.meters >= raceKm * 450) : []; // 450, not 500: a half is 21097 m, a hair under half of 42195.
  return (near.length ? near : rows).reduce<ReturnType<typeof fitnessEffort>>((a, r) => (!a || r.vdot > a.vdot ? r : a), null);
}

// Daniels' table is the fast end. Riegel with exponent 1.10 is the slow end: runners on low mileage fade more over
// long races than the 1.06 that Riegel fit to trained runners (Vickers & Vertosick 2016).
export function finishRange(effort: { meters: number; sec: number; vdot: number }, km: number): [number, number] {
  const fast = predictTime(effort.vdot, km * 1000);
  const slow = km * 1000 > effort.meters * 1.5 ? riegel(effort.sec, effort.meters / 1000, km, 1.1) : fast * 1.03;
  return [Math.min(fast, slow), Math.max(fast, slow)];
}

function loadRates(d: DB, today: string) {
  const since = addDays(today, -90);
  const run = d.prepare("SELECT SUM(azm) * 1.0 / SUM(km) v FROM activities WHERE duplicate = 0 AND type = 'RUNNING' AND km > 1 AND local_date >= ?").get(since) as { v: number | null };
  const gym = gymSessions(d, since);
  // A usual non-leg session's load; plannedGymLoad scales it for leg day.
  return { loadPerKm: run.v ?? 10, gymLoad: gymLoad(gym.length ? gym.reduce((a, g) => a + g.minutes, 0) / gym.length : 60, 0, null) };
}

// Everything the plan pages need. Also stores today's and every future planned session, so each past day keeps the
// last plan it had, even on days the app was not opened (a race day in particular, which starts the recovery block).
// Today's session is stored as recovery and sleep adjusted it, which is what the athlete was asked to do.
export function planContext(d: DB, today: string, body: { recovery: number | null; sleepMinutes: number | null } = { recovery: null, sleepMinutes: null }) {
  const profile = getProfile(d);
  const race = profile.race && profile.race.date >= today ? profile.race : null;
  const history = planHistory(d, addDays(today, -120)).filter((h) => h.date < today);
  const runs = d.prepare(`SELECT local_date date, km FROM activities WHERE duplicate = 0 AND type = 'RUNNING' AND local_date >= ?`).all(addDays(today, -60)) as { date: string; km: number }[];
  const effort = fitnessEffort(d, today, race?.km);
  const paces = effort ? trainingPaces(effort.vdot) : null;
  const estimate = race && effort ? finishRange(effort, race.km) : null;
  const racePace = race?.goalSec ? race.goalSec / race.km : estimate ? estimate[1] / race!.km : null;
  const { loadPerKm, gymLoad } = loadRates(d, today);
  const legsYesterday = gymSessions(d, addDays(today, -3)).some((g) => g.date === addDays(today, -1) && isLegs(g.label));
  const hurt = recentPain(d, today);
  const pain = hurt ? `${hurt.areas.join(' and ').toLowerCase()} pain on ${fmtDate(hurt.date, { weekday: 'long' })}` : null;
  const future = buildPlan({ today, profile, runs, history, overrides: planOverrides(d), paces, racePace, loadPerKm, gymLoad });
  const insert = d.prepare('INSERT INTO plan_history VALUES (@date, @kind, @label, @km, @expectedLoad, @gym, @detail, @phase, @buildKm)');
  d.transaction(() => {
    d.prepare('DELETE FROM plan_history WHERE date >= ?').run(today);
    future.forEach((s) => {
      const a = s.date === today ? adjustSession(s, body.recovery, body.sleepMinutes, loadPerKm, gymLoad, legsYesterday, pain) : s;
      insert.run({ date: s.date, kind: a.kind, label: a.label, km: a.km, expectedLoad: a.expectedLoad, gym: a.gym ?? null, detail: a.detail ?? '', phase: s.phase ?? '', buildKm: s.buildKm ?? null });
    });
  })();
  const lastRace = history.filter((h) => h.kind === 'race' && h.date < today).at(-1);
  const from = weekStart(lastRace && lastRace.date >= addDays(today, -28) ? lastRace.date : addDays(today, -14));
  const past = history.filter((h) => h.date >= from && h.date < today);
  return { profile, race, plan: [...past, ...future], future, effort, paces, estimate, racePace, loadPerKm, gymLoad, lastRace, pain };
}

export const PLAN_KINDS: PlanKind[] = ['rest', 'easy', 'steady', 'long', 'race'];

// Today's training paces without rebuilding the plan, for pages that only read.
export function currentPaces(d: DB, today: string) {
  const effort = fitnessEffort(d, today, getProfile(d).race?.km);
  return effort ? trainingPaces(effort.vdot) : null;
}

export function plannedOn(d: DB, date: string): { kind: PlanKind; km: number } | null {
  return (d.prepare('SELECT kind, km FROM plan_history WHERE date = ?').get(date) as { kind: PlanKind; km: number } | undefined) ?? null;
}
