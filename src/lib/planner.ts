import { pace } from './charts';
import { addDays } from './dates';
import { plannedGymLoad } from './gym';
import { weekStart } from './metrics';
import { isLegs, weekday, type Profile } from './profile';
import type { AdjustedSession, Phase, PlanKind, PlanSession } from './types';

export type Paces = { easy: [number, number]; marathon: number; threshold: number; interval: number };
export type Override = { kind: PlanKind; label: string; km: number };
export type PlanInput = {
  today: string; profile: Profile; runs: { date: string; km: number }[]; history: PlanSession[];
  overrides: Record<string, Override>; paces: Paces | null; racePace: number | null; loadPerKm: number; gymLoad: number;
};

// Coaching rules, each from a common source:
// - Recovery after a race: roughly one easy day per mile for a marathon (Higdon reverse taper), less for shorter races.
// - Volume grows by at most 10% or 3 km a week, whichever is more; Nielsen 2014 links >30% jumps to injury.
// - Every 4th week drops 25% (3:1 loading, Pfitzinger and Higdon).
// - Long run share: about 60% of the week on 3 runs a week (FIRST, Furman), less with more runs. Capped at 3:15 on feet.
// - Taper: 2-3 weeks, volume down 40-60%, intensity kept (Bosquet 2007 meta-analysis).
const LONG_SHARE: Record<number, number> = { 3: 0.6, 4: 0.5, 5: 0.42 };
const QUALITY_SHARE: Record<number, number> = { 3: 0.55, 4: 0.4, 5: 0.31 };
const LOAD_FACTOR: Record<PlanKind, number> = { rest: 0, easy: 1, steady: 1.15, long: 1.05, race: 1.1 };
const LONG_CAP_SEC = 3.25 * 3600;
const round = (km: number) => Math.round(km * 2) / 2;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

export const recoveryDays = (km: number) => (km > 30 ? 21 : km > 15 ? 10 : km > 7 ? 5 : 3);
export const taperWeeks = (km: number) => (km > 30 ? 3 : km > 15 ? 2 : 1);
const TAPER: Record<number, number[]> = { 3: [0.35, 0.55, 0.75], 2: [0.45, 0.7], 1: [0.6] }; // indexed by weeks to race
export const peakVolume = (km: number | null, runDays: number) => (km == null ? 30 : km > 30 ? 46 : km > 15 ? 34 : km > 7 ? 28 : 24) + (runDays - 3) * 6;
export const peakLong = (km: number | null) => (km == null ? 16 : km > 30 ? 32 : km > 15 ? 19 : km > 7 ? 14 : 11);

// Picks the weekdays to run. Penalties keep runs apart, off leg day, and keep the quality run away from tired legs and the long run.
export function runPattern(p: Profile): { days: number[]; quality: number } {
  const long = p.longRunDay;
  const candidates = [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== long && d !== (long + 6) % 7);
  const n = Math.min(p.runDays - 1, candidates.length);
  const near = (a: number, b: number) => Math.min((a - b + 7) % 7, (b - a + 7) % 7) === 1;
  let best = { score: -Infinity, days: [] as number[], quality: -1 };
  const pick = (start: number, chosen: number[]) => {
    if (chosen.length === n) {
      const runs = [...chosen, long];
      let score = 0;
      runs.forEach((a, i) => runs.slice(i + 1).forEach((b) => { if (near(a, b)) score -= 3; }));
      chosen.forEach((d) => { if (d === (long + 1) % 7) score -= 2; if (isLegs(p.gym[d])) score -= 2; });
      const qualityScore = (q: number) => (isLegs(p.gym[q]) ? -4 : 0) + (isLegs(p.gym[(q + 6) % 7]) ? -4 : 0) + (q === (long + 5) % 7 ? -1 : 0) + (q === (long + 1) % 7 ? -5 : 0);
      const quality = chosen.reduce((a, b) => (qualityScore(b) > qualityScore(a) ? b : a), chosen[0]);
      if (score + qualityScore(quality) > best.score) best = { score: score + qualityScore(quality), days: [...chosen].sort(), quality };
      return;
    }
    for (let i = start; i < candidates.length; i++) pick(i + 1, [...chosen, candidates[i]]);
  };
  pick(0, []);
  return { days: best.days, quality: best.quality };
}

export function sessionTitle(s: PlanSession): string {
  return s.kind === 'rest' && s.gym ? `${s.gym} day` : s.label;
}

export function sessionDetail(s: PlanSession): string {
  return [s.km ? `${s.km} km` : null, s.km && s.gym ? s.gym : null].filter(Boolean).join(' + ');
}

// Planned against done for a run of days, gym and running side by side. Extra gym days count as done.
export function tally(days: AdjustedSession[]) {
  const sum = (v: number[]) => Math.round(v.reduce((a, b) => a + b, 0) * 10) / 10;
  return {
    gym: { done: days.filter((s) => s.gymDone).length, planned: days.filter((s) => s.gym).length, min: sum(days.map((s) => s.gymDone?.min ?? 0)) },
    legs: { done: days.filter((s) => isLegs(s.gymDone?.label)).length, planned: days.filter((s) => isLegs(s.gym)).length },
    runs: { done: days.filter((s) => s.actual?.km).length, planned: days.filter((s) => s.km > 0).length },
    km: { done: sum(days.map((s) => s.actual?.km ?? 0)), planned: sum(days.map((s) => s.km)) },
  };
}

type Week = { start: string; k: number; phase: Phase; down: boolean; volume: number; long: number; build: number };

// The plan from today to race day, rebuilt from what was actually run each time it is asked for.
export function buildPlan(input: PlanInput): PlanSession[] {
  const { today, profile, runs, history, paces, racePace } = input;
  const race = profile.race && profile.race.date >= today ? profile.race : null;
  const end = race?.date ?? addDays(today, 55);
  const first = weekStart(today);
  const last = weekStart(end);
  const kmIn = (from: string, to: string) => runs.filter((r) => r.date >= from && r.date <= to).reduce((a, r) => a + r.km, 0);

  // Where the athlete is now: the last 4 weeks, or last week's planned level when that week was done.
  const floor = profile.runDays * 5;
  let build = Math.max(floor, kmIn(addDays(first, -28), addDays(first, -1)) / 4);
  const lastWeek = history.filter((h) => h.date >= addDays(first, -7) && h.date < first);
  const plannedLevel = lastWeek.findLast((h) => h.buildKm != null)?.buildKm;
  const planned = lastWeek.reduce((a, h) => a + h.km, 0);
  if (plannedLevel && planned > 0 && kmIn(addDays(first, -7), addDays(first, -1)) >= 0.85 * planned) build = Math.max(build, plannedLevel);
  const recentLongest = Math.max(0, ...runs.filter((r) => r.date >= addDays(first, -21) && r.date < first).map((r) => r.km));
  let long = Math.max(8, recentLongest);

  const lastRace = history.filter((h) => h.kind === 'race' && h.date < today).at(-1);
  const recoveryEnd = lastRace ? addDays(lastRace.date, recoveryDays(lastRace.km)) : '';
  const restEnd = lastRace ? addDays(lastRace.date, Math.ceil(recoveryDays(lastRace.km) * 0.3)) : '';

  const longPace = paces ? (paces.easy[0] + paces.easy[1]) / 2 : 420;
  const longCap = Math.min(peakLong(race?.km ?? null), LONG_CAP_SEC / longPace);
  const volumeCap = peakVolume(race?.km ?? null, profile.runDays);
  const share = LONG_SHARE[profile.runDays] ?? 0.5;
  const T = race ? taperWeeks(race.km) : 0;
  let peakV = build;
  let peakL = Math.min(long, longCap);

  const weeks: Week[] = [];
  for (let start = first, i = 0; start <= last; start = addDays(start, 7), i++) {
    const k = days(start, last) / 7;
    const recovering = recoveryEnd >= addDays(start, 3);
    const phase: Phase = recovering ? 'recovery' : !race ? 'base' : k < T ? 'taper' : k < T + 3 ? 'peak' : k < T + 9 ? 'build' : 'base';
    const down = !recovering && (race ? k >= T && (k - T) % 4 === 3 : i % 4 === 3);
    let volume: number;
    let longKm: number;
    if (recovering) {
      volume = 0.6 * build;
      longKm = Math.min(8, 0.4 * volume);
    } else if (phase === 'taper') {
      volume = peakV * TAPER[T][k];
      longKm = k === 0 ? 0 : peakL * (k === T - 1 ? 0.65 : 0.45);
    } else if (down) {
      volume = 0.75 * build;
      longKm = 0.7 * long;
    } else {
      volume = Math.min(volumeCap, build + Math.max(0.1 * build, 3));
      build = volume;
      long = Math.min(longCap, share * volume, long + 2);
      longKm = phase === 'peak' && k === T + 1 ? 0.8 * long : long; // Peak block alternates big and medium long runs.
    }
    peakV = Math.max(peakV, volume);
    peakL = Math.max(peakL, longKm);
    weeks.push({ start, k, phase, down, volume, long: longKm, build });
  }

  const pattern = runPattern(profile);
  const easyText = paces ? `Easy ${pace(paces.easy[0])}–${pace(paces.easy[1])}/km, heart rate under ${Math.round(0.79 * profile.maxHr)}.` : 'Easy and conversational.';
  const rp = racePace ?? paces?.marathon ?? null;
  const rpText = rp ? `${pace(rp)}/km` : 'goal race pace';
  const out: PlanSession[] = [];

  for (const w of weeks) {
    const rest = Math.max(0, w.volume - w.long);
    const others = pattern.days.length;
    const qualityKm = round(others > 1 ? rest * (QUALITY_SHARE[profile.runDays] ?? 0.4) : rest);
    const easyKm = round(others > 1 ? (rest - qualityKm) / (others - 1) : 0);
    for (let i = 0; i < 7; i++) {
      const date = addDays(w.start, i);
      if (date < today || date > end) continue;
      const wd = weekday(date);
      const toRace = race ? days(date, race.date) : Infinity;
      let gym = profile.gym[wd] ?? null;
      if (toRace <= 3) gym = null;
      else if ((toRace <= 10 || (recoveryEnd && date <= recoveryEnd && date <= addDays(lastRace!.date, 5))) && isLegs(gym)) gym = `${gym} (light)`; // Race-damaged legs need days, not a heavy session.
      let s: Omit<PlanSession, 'date' | 'expectedLoad' | 'gym'> = { kind: 'rest', label: 'Rest', km: 0, detail: '' };

      if (race && date === race.date) {
        s = { kind: 'race', label: race.name, km: race.km, detail: rp ? `Goal pace ${rpText}. Start 5–10 s/km slower for the first 5 km, take carbs every 30–40 min.` : 'Start easy and build.' };
      } else if (restEnd && date <= restEnd) {
        s = { kind: 'rest', label: 'Rest', km: 0, detail: 'Race recovery: walk, mobility, sleep.' };
      } else if (toRace === 1) {
        s = { kind: 'rest', label: 'Rest', km: 0, detail: 'Day before the race: rest, carbs, early night.' };
      } else if (w.k === 0 && race && (wd === profile.longRunDay || pattern.days.includes(wd))) {
        s = toRace <= 2 ? { kind: 'easy', label: 'Shakeout + 4 strides', km: 3, detail: easyText }
          : { kind: 'easy', label: 'Easy + 2 km at race pace', km: Math.min(6, Math.max(4, round(w.volume / 2))), detail: `${easyText} Include 2 km at ${rpText}.` };
      } else if (wd === profile.longRunDay && w.long >= 3) {
        const km = round(w.long);
        const fast = (w.phase === 'peak' && w.k !== T + 1) ? round(km * 0.25) : w.phase === 'build' && !w.down && w.k % 2 === 0 ? round(km * 0.2) : w.phase === 'taper' && w.k === 1 ? 4 : 0;
        s = {
          kind: 'long', label: fast ? `Long run, last ${fast} km at race pace` : 'Long run', km,
          detail: `${easyText}${fast ? ` Last ${fast} km at ${rpText}.` : ''}${km * longPace > 4500 ? ' Take 30–60 g of carbs an hour after the first 45 minutes.' : ''}`,
        };
      } else if (pattern.days.includes(wd)) {
        const quality = wd === pattern.quality;
        const km = Math.max(4, quality ? qualityKm : easyKm);
        if (!quality || w.phase === 'recovery' || w.down) s = { kind: 'easy', label: 'Easy run', km, detail: easyText };
        else if (w.phase === 'base') s = { kind: 'easy', label: 'Easy run + 6 strides', km, detail: `${easyText} Finish with 6 × 20 s fast and relaxed, walk back between.` };
        else if (w.phase === 'build' || !race) {
          const reps = Math.max(2, Math.min(5, Math.round((0.08 * w.volume) / 1.6)));
          s = { kind: 'steady', label: `Threshold ${reps} × 1.6 km`, km: Math.max(km, round(reps * 1.6 + 4)), detail: `2 km easy, ${reps} × 1.6 km at ${paces ? `${pace(paces.threshold)}/km` : 'comfortably hard'} with 1 min jog, then easy.` };
        } else if (race && race.km > 30) {
          // A finish goal keeps race-pace blocks at 8 km; a time goal can go to 12.
          const mp = w.phase === 'taper' ? (w.k === T - 1 ? 5 : 4) : Math.max(4, Math.min(race.goalSec ? 12 : 8, round(km - 3)));
          s = { kind: 'steady', label: `Race pace ${mp} km`, km: Math.max(km, mp + 3), detail: `2 km easy, ${mp} km at ${rpText}, then easy. Practise your race-day carbs.` };
        } else {
          s = { kind: 'steady', label: 'Intervals 5 × 1 km', km: Math.max(km, 8), detail: `2 km easy, 5 × 1 km at ${paces ? `${pace(paces.interval)}/km` : 'hard'} with 2 min jog, then easy.` };
        }
      }
      if (w.phase === 'recovery' && recoveryEnd && date <= recoveryEnd && s.kind !== 'rest' && s.kind !== 'race') {
        s = { kind: 'easy', label: 'Easy run', km: Math.min(s.km, Math.max(4, round(0.3 * w.build))), detail: `Race recovery. ${easyText}` };
      }
      const o = input.overrides[date];
      if (o) s = { kind: o.kind, label: o.label, km: o.km, detail: s.kind === o.kind ? s.detail : '', overridden: true };
      out.push({
        date, gym, ...s, phase: w.phase, buildKm: Math.round(w.build * 10) / 10, weekKm: Math.round(w.volume * 10) / 10,
        expectedLoad: Math.round(s.km * input.loadPerKm * LOAD_FACTOR[s.kind]) + plannedGymLoad(input.gymLoad, gym),
      });
    }
  }
  return out;
}

// Plan and actual running per week, for the road chart and the plan page.
export function summarizeWeeks(plan: PlanSession[], runs: { date: string; km: number }[], today: string, raceName?: string) {
  const starts = [...new Set(plan.map((s) => weekStart(s.date)))];
  const thisWeek = weekStart(today);
  return starts.map((start) => {
    const end = addDays(start, 6);
    const days = plan.filter((s) => s.date >= start && s.date <= end);
    const race = days.find((s) => s.kind === 'race');
    return {
      start, phase: days.findLast((s) => s.phase)?.phase ?? '',
      planned: Math.round(days.reduce((a, s) => a + s.km, 0) * 10) / 10,
      done: Math.round(runs.filter((r) => r.date >= start && r.date <= end).reduce((a, r) => a + r.km, 0) * 10) / 10,
      long: Math.max(0, ...days.filter((s) => s.kind === 'long').map((s) => s.km)),
      past: end < today, current: start === thisWeek, race: race ? (race.date >= today ? raceName ?? race.label : race.label) : undefined,
    };
  });
}

// How ready the athlete is for the race, against what the plan builds to. Each check is done / target.
export function readiness(plan: PlanSession[], runs: { date: string; km: number }[], today: string) {
  const future = plan.filter((s) => s.date >= today);
  const peakLongKm = Math.max(0, ...future.filter((s) => s.kind === 'long').map((s) => s.km));
  const peakWeek = Math.max(0, ...future.map((s) => s.weekKm ?? 0));
  const recent = runs.filter((r) => r.date >= addDays(today, -56) && r.date < today);
  const lastWeekStart = addDays(weekStart(today), -7);
  const lastWeek = recent.filter((r) => r.date >= lastWeekStart && r.date < weekStart(today)).reduce((a, r) => a + r.km, 0);
  const bigLong = 0.75 * peakLongKm;
  // Planned runs and run days over the same window: the plan's past part, at most 4 weeks.
  const from = plan.find((s) => s.date >= addDays(today, -28))?.date ?? today;
  const planned = plan.filter((s) => s.date < today && s.date >= from && s.km > 0 && s.kind !== 'race');
  const runDays = new Set(runs.filter((r) => r.date >= from && r.date < today).map((r) => r.date));
  return {
    longest: { done: Math.max(0, ...recent.map((r) => r.km)), target: peakLongKm },
    volume: { done: Math.round(lastWeek * 10) / 10, target: peakWeek },
    bigLongs: { done: recent.filter((r) => r.km >= bigLong && bigLong > 0).length, target: future.filter((s) => s.kind === 'long' && s.km >= bigLong).length + recent.filter((r) => r.km >= bigLong && bigLong > 0).length, km: Math.round(bigLong) },
    // Counted, not matched by date: moving a run by a day still counts.
    consistency: { done: Math.min(runDays.size, planned.length), target: planned.length },
  };
}
