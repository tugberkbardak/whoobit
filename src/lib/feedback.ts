import { pace } from './charts';
import type { Paces } from './planner';
import type { PlanKind } from './types';

export type Feedback = { tone: 'good' | 'warn' | 'info'; title: string; lines: string[] };

// Easy running stays under 80% of max heart rate; the Runs page uses the same line.
export const easyCap = (maxHr: number) => Math.round(maxHr * 0.8);

// One plain verdict per run against what the plan asked for that day. Easy days are judged by heart rate first:
// a fast pace with an easy heart rate means you got fitter, not that you ran too hard. Without heart rate, by pace.
export function runFeedback(run: { km: number; activeSec: number; avgHr: number | null }, planned: { kind: PlanKind; km: number } | null, paces: Paces | null, maxHr: number): Feedback | null {
  if (run.km < 1) return null;
  const p = run.activeSec / run.km;
  const cap = easyCap(maxHr);
  const of = planned?.km ? `${run.km.toFixed(1)} of ${planned.km} km planned.` : null;
  const short = planned?.km ? run.km < planned.km * 0.85 : false;
  if (planned?.kind === 'steady') return { tone: short ? 'warn' : 'good', title: short ? 'Workout, cut short' : 'Workout done', lines: [of, run.avgHr ? `Average heart rate ${run.avgHr} bpm. The splits below show how the hard parts went.` : null].filter((l): l is string => !!l) };
  if (planned?.kind === 'race') return { tone: 'good', title: 'Race day', lines: [`${run.km.toFixed(1)} km at ${pace(p)}/km.`] };

  const hot = run.avgHr != null && run.avgHr > cap;
  const fast = paces != null && p < paces.easy[0] - 5;
  const tooHard = run.avgHr != null ? hot : fast;
  const what = planned?.kind === 'long' ? 'Long run' : 'Easy run';
  const lines = [
    planned?.kind === 'rest' ? 'This was a rest day on the plan. Rest is where the training turns into fitness.' : null,
    !planned ? 'No plan was stored for this day, so this compares it with easy running.' : null,
    paces ? `Pace ${pace(p)}/km, easy is ${pace(paces.easy[0])}–${pace(paces.easy[1])}.` : null,
    run.avgHr != null ? `Heart rate ${run.avgHr} bpm, easy stays under ${cap}.` : null,
    of,
    tooHard ? `${planned ? 'Most runs' : 'If it was meant to be easy: most runs'} should feel like you could talk in full sentences. Slow down on easy days so the hard days count.`
      : fast ? 'Quick pace with an easy heart rate: your fitness is ahead of your paces.' : null,
  ].filter((l): l is string => !!l);
  // Without a plan the intent is unknown (a race, a test), so the verdict stays neutral.
  if (!planned) return { tone: 'info', title: tooHard ? 'Hard effort' : 'Easy effort', lines };
  const title = planned.kind === 'rest' ? 'Run on a rest day' : tooHard ? `${what}, run too hard` : short ? `${what}, shorter than planned` : `${what}, as planned`;
  return { tone: tooHard || short || planned.kind === 'rest' ? 'warn' : 'good', title, lines };
}
