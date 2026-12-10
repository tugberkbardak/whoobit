import { PlanDay } from '@/components/PlanDay';
import { PHASE_COLORS, PHASE_NAMES, pace } from '@/lib/charts';
import { addDays, fmtDate, todayLocal } from '@/lib/dates';
import { db } from '@/lib/db';
import { adaptPlan, weekStart } from '@/lib/metrics';
import { planContext } from '@/lib/plan';
import { summarizeWeeks, tally } from '@/lib/planner';
import { dailyLog, dayViews, runsSince } from '@/lib/queries';
import { effortName } from '@/lib/track';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export default function PlanPage() {
  const d = db();
  const today = todayLocal();
  const day = dayViews(d, 1, today)[0];
  const ctx = planContext(d, today, { recovery: day.recovery, sleepMinutes: day.sleep?.minutes ?? null });
  const { race, paces, effort } = ctx;
  const plan = adaptPlan(ctx.plan, today, dailyLog(d, ctx.plan[0]?.date ?? today), day.recovery, day.sleep?.minutes ?? null, ctx.loadPerKm, ctx.gymLoad, ctx.pain);
  const runs = runsSince(d, addDays(today, -60)).map((r) => ({ date: r.localDate, km: r.km }));
  const summary = new Map(summarizeWeeks(plan, runs, today, race?.name).map((w) => [w.start, w]));
  const weeks = new Map<string, typeof plan>();
  plan.forEach((s) => weeks.set(weekStart(s.date), [...(weeks.get(weekStart(s.date)) ?? []), s]));
  const changes = plan.filter((s) => s.changed);
  return (
    <section>
      <div className="top">
        <div><span className="sub">{race ? `${fmtDate(race.date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · ${race.km} km${race.goalSec ? '' : ' · finish comfortably'}` : 'No goal race set, so this is a general fitness block'}</span><h1>{race ? `Road to ${race.name}` : 'Training plan'}</h1></div>
        <div style={{ display: 'flex', gap: 8 }}>{race && <Link className="toplink" href="/race">Race day plan</Link>}<Link className="toplink" href="/settings">Change goal or week</Link></div>
      </div>
      <div className="grid g4">
        <div className="card tile" data-tip="Daniels easy pace, 65-74% of VDOT. Most of your running belongs here."><span className="caps">Easy</span><span className="num">{paces ? `${pace(paces.easy[0])}–${pace(paces.easy[1])}` : '–'} <small>/km</small></span></div>
        <div className="card tile" data-tip="Comfortably hard, about one hour race effort. Used for threshold intervals."><span className="caps">Threshold</span><span className="num">{paces ? pace(paces.threshold) : '–'} <small>/km</small></span></div>
        <div className="card tile" data-tip={race?.goalSec ? 'From your goal time.' : 'The slow end of your finish estimate, so race-pace work stays comfortable.'}><span className="caps">Race pace</span><span className="num">{ctx.racePace ? pace(ctx.racePace) : '–'} <small>/km</small></span></div>
        <div className="card tile"><span className="caps">Paces from</span><span className="num" style={{ fontSize: 20 }}>{effort ? `${effortName(effort.meters)}` : 'No effort yet'}</span><span className="sub">{effort ? `${fmtDate(effort.date)} · VDOT ${effort.vdot.toFixed(1)}` : 'Run 5 km or more with GPS'}</span></div>
      </div>
      {changes.map((s) => <p key={s.date} className="warning stack">{fmtDate(s.date, { weekday: 'long', month: 'short', day: 'numeric' })}: {s.reason}</p>)}
      <div className="grid stack">
        {[...weeks].map(([monday, week]) => {
          const w = summary.get(monday);
          const t = tally(week);
          return (
            <div className="card" key={monday}>
              <h2 className="caps">
                <span>{fmtDate(monday)} to {fmtDate(addDays(monday, 6))} {w?.phase && <span className="chip" style={{ color: PHASE_COLORS[w.phase] }}>{PHASE_NAMES[w.phase]}</span>}</span>
                <span>{w && (w.past || w.current) ? `${w.done.toFixed(1)} of ` : ''}{w?.planned.toFixed(1)} km{t.gym.planned || t.gym.done ? ` · ${w && (w.past || w.current) ? `${t.gym.done} of ` : ''}${t.gym.planned} gym` : ''}</span>
              </h2>
              <div className="week">{Array.from({ length: 7 }, (_, i) => { const date = addDays(monday, i); const s = week.find((x) => x.date === date); return s ? <PlanDay key={date} s={s} today={today} editable /> : <div key={date} className="pad" />; })}</div>
            </div>
          );
        })}
      </div>
      <div className="card stack rules">
        <h2 className="caps"><span>How this plan works</span></h2>
        <ul>
          <li>It is rebuilt every day from what you actually ran. Missed runs are not added back; the next weeks start from where you are.</li>
          <li>After a race you get easy days first: about 10 after a half marathon, 3 weeks after a marathon.</li>
          <li>Weekly distance grows by at most 10% or 3 km, and every 4th week is lighter.</li>
          <li>The long run grows by up to 2 km a week and stays under 3 h 15 min. The biggest one is 3 weeks before the race.</li>
          <li>{race && race.km > 30 ? 'Three weeks of taper before a marathon, two before a half.' : 'One to two weeks of taper before the race.'} Distance drops, pace work stays.</li>
          <li>Today gets easier when recovery is low or you slept under 6.5 hours.</li>
          <li>Gym days come from your gym week in Settings. Workouts stay off leg day and the day after, legs go light 10 days before a race, and the last 3 days have no gym.</li>
          <li>Gym counts by minutes, leg day 1.5 times, so a heavy gym week shows in your load and recovery. Heart rate alone misses most lifting.</li>
          <li>Click any day from today on to change it. If pain changes your stride, skip the session and see a professional.</li>
        </ul>
      </div>
    </section>
  );
}
