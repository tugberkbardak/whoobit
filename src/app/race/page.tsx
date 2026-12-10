import Link from 'next/link';
import { RaceChecklist, type Step } from '@/components/RaceChecklist';
import { dur, pace } from '@/lib/charts';
import { addDays, fmtDate, todayLocal } from '@/lib/dates';
import { db, getProfile } from '@/lib/db';
import { finishRange, fitnessEffort, planHistory } from '@/lib/plan';
import { sessionDetail, sessionTitle } from '@/lib/planner';
import { gelPlan, pacingPlan, startPaces } from '@/lib/race';

export const dynamic = 'force-dynamic';

const day = (date: string) => fmtDate(date, { weekday: 'short', month: 'short', day: 'numeric' });

export default function RacePage() {
  const d = db();
  const today = todayLocal();
  const race = getProfile(d).race;
  if (!race || race.date < today) {
    return <section><div className="top"><div><h1>Race day</h1></div></div><div className="card"><p className="note">No upcoming goal race. <Link className="toplink" href="/settings">Add one in Settings</Link></p></div></section>;
  }
  const effort = fitnessEffort(d, today, race.km);
  const estimate = effort ? finishRange(effort, race.km) : null;
  // No goal: plan on the slow end of the estimate. Starting too fast costs far more than starting a little slow.
  const target = race.goalSec ?? estimate?.[1] ?? null;
  const daysTo = Math.round((Date.parse(race.date) - Date.parse(today)) / 86400000);
  const long = race.km >= 30;
  const half = race.km >= 15;
  const before = (n: number) => day(addDays(race.date, -n));
  const steps: Step[] = [
    { when: 'Two weeks out', date: before(14), items: ['Do a long run in your race shoes and kit: nothing new on race day', ...(half ? ['Take a gel on that run to test your stomach'] : []), 'Check the course map, start time and aid stations'] },
    { when: 'Race week', date: before(7), items: ['Plan the trip to the start and when to leave', 'Trim toenails', 'Keep runs short and easy; the plan already cuts them'] },
    { when: 'Two days before', date: before(2), items: [long ? 'Start carb loading: rice, pasta, bread, about 8–10 g of carbs per kg body weight a day' : 'Eat normally, with a carb-rich dinner the night before', 'Sleep well tonight: the night before a race is often restless, and that is fine'] },
    { when: 'Day before', date: before(1), items: ['Pin your bib and lay out everything you will wear', 'Charge the watch and phone', '15–20 minutes of very easy jogging', ...(half ? ['Pack your gels'] : [])] },
    { when: 'Race morning', date: day(race.date), items: ['Breakfast 3 hours before: about 1–2 g of carbs per kg, something you have eaten before long runs', 'Be at the start 45–60 minutes early', 'Start slower than feels right'] },
  ];
  const taper = planHistory(d, addDays(race.date, -13)).filter((s) => s.date <= race.date);
  const p = target ? startPaces(race.km, target) : null;
  return (
    <section>
      <div className="top">
        <div><span className="sub">{fmtDate(race.date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · {race.km} km · {daysTo === 0 ? 'today' : `${daysTo} days to go`}</span><h1>{race.name}</h1></div>
        <Link className="toplink" href="/plan">Full plan</Link>
      </div>
      <div className="grid g4">
        <div className="card tile"><span className="caps">{race.goalSec ? 'Goal' : 'Plan for'}</span><span className="num">{target ? dur(target) : '–'}</span><span className="sub">{race.goalSec ? 'Your goal time' : estimate ? 'Slow end of your estimate' : 'Needs a GPS run of 5 km or more'}</span></div>
        <div className="card tile"><span className="caps">Estimate</span><span className="num">{estimate ? `${dur(estimate[0]).slice(0, -3)}–${dur(estimate[1]).slice(0, -3)}` : '–'}</span><span className="sub">From your best recent effort</span></div>
        <div className="card tile"><span className="caps">Start at</span><span className="num">{p ? pace(p.start) : '–'} <small>/km</small></span><span className="sub">{race.km >= 10 ? 'The first 3 km' : 'The whole way'}</span></div>
        <div className="card tile"><span className="caps">Then</span><span className="num">{p ? pace(p.rest) : '–'} <small>/km</small></span><span className="sub">{race.km >= 10 ? 'Steady to the finish' : 'Even pace'}</span></div>
      </div>
      <div className="grid g2 stack" style={{ alignItems: 'start' }}>
        <div className="card">
          <h2 className="caps"><span>Pacing</span><span>Clock time at each point</span></h2>
          {target ? (
            <div className="months">
              <div className="month head"><span>Point</span><span /><span /><span>Clock</span></div>
              {pacingPlan(race.km, target).map((c) => <div className="month" key={c.label}><span>{c.label}</span><span /><span /><b className="num">{dur(c.clock)}</b></div>)}
            </div>
          ) : <p className="note">Set a goal time in Settings, or run 5 km or more with GPS for an estimate.</p>}
          <p className="note stack">Behind at 5 km is the plan, not a problem. Most people who blow up a race do it in the first 5 km.</p>
        </div>
        <div className="card">
          <h2 className="caps"><span>Fuel</span><span>{target && gelPlan(race.km, target).length ? 'One gel, about 25 g of carbs, each' : 'Short race'}</span></h2>
          {target && gelPlan(race.km, target).length ? (
            <div className="months">
              <div className="month head"><span>Gel</span><span /><span>Time</span><span>Around</span></div>
              {gelPlan(race.km, target).map((g, i) => <div className="month" key={g.min}><span>Gel {i + 1}</span><span /><span className="num">{Math.floor(g.min / 60)}:{String(g.min % 60).padStart(2, '0')}</span><span className="num">{g.km} km</span></div>)}
            </div>
          ) : <p className="note">Under about 75 minutes your stored glycogen covers the race. Water at the aid stations if it is warm.</p>}
          <p className="note stack">Take each gel with a few sips of water at an aid station. Use the brand you trained with.</p>
        </div>
      </div>
      <div className="grid g53 stack" style={{ alignItems: 'start' }}>
        <div className="card">
          <h2 className="caps"><span>Checklist</span><span>Ticks stay in this browser</span></h2>
          <RaceChecklist raceDate={race.date} steps={steps} />
        </div>
        <div className="card">
          <h2 className="caps"><span>Last two weeks</span><span>From the plan</span></h2>
          {taper.length ? (
            <div className="months">
              {taper.map((s) => <div className="month" key={s.date} style={{ gridTemplateColumns: '92px minmax(0,1fr)' }}><span className="sub">{day(s.date)}</span><span style={{ textAlign: 'left' }}>{sessionTitle(s)}{sessionDetail(s) ? <small className="sub"> · {sessionDetail(s)}</small> : null}</span></div>)}
            </div>
          ) : <p className="note">Open Plan once to fill this in.</p>}
        </div>
      </div>
    </section>
  );
}
