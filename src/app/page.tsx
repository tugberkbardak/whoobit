import Link from 'next/link';
import { FeelForm, GymAsk, RunVerdict } from '@/components/CheckIn';
import { PlanDay } from '@/components/PlanDay';
import { Svg } from '@/components/Svg';
import { bandColor, dur, hm, line, PHASE_COLORS, PHASE_NAMES, ring, roadChart, tipText } from '@/lib/charts';
import { addDays, fmtDate, todayLocal } from '@/lib/dates';
import { db, getKv } from '@/lib/db';
import { isConnected } from '@/lib/google';
import { adaptPlan, fitnessSeries, peakWeekLoad, sevenDayLoad, vo2Estimate, weekStart } from '@/lib/metrics';
import { runFeedback } from '@/lib/feedback';
import { planContext, plannedOn } from '@/lib/plan';
import { readiness, sessionDetail, sessionTitle, summarizeWeeks, tally } from '@/lib/planner';
import { dailyLoad, dailyLog, dayViews, gymSessions, hrSamples, runFeel, restingHeartRate, routePoints, runsSince } from '@/lib/queries';
import { nightMetrics } from '@/lib/sleep';
import { effortName } from '@/lib/track';

export const dynamic = 'force-dynamic';

const finish = (sec: number) => dur(sec).slice(0, -3);

function Check({ label, done, target, unit, tip, color = 'var(--load)' }: { label: string; done: number; target: number; unit: string; tip: string; color?: string }) {
  const f = target ? Math.min(1, done / target) : 0;
  return (
    <div className="check" data-tip={tip}>
      <span>{label}</span>
      <b className="num">{Math.round(done * 10) / 10}<small> / {Math.round(target * 10) / 10} {unit}</small></b>
      <div className="track"><i style={{ width: `${f * 100}%`, background: f >= 1 ? 'var(--act)' : color }} /></div>
    </div>
  );
}

export default function TodayPage() {
  const d = db();
  const today = todayLocal();
  const recent7 = dayViews(d, 8, today);
  const day = recent7.at(-1)!;
  const load = dailyLoad(d);
  const ctx = planContext(d, today, { recovery: day.recovery, sleepMinutes: day.sleep?.minutes ?? null });
  const { profile, race } = ctx;
  const plan = adaptPlan(ctx.plan, today, dailyLog(d, ctx.plan[0]?.date ?? today), day.recovery, day.sleep?.minutes ?? null, ctx.loadPerKm, ctx.gymLoad, ctx.pain);
  const index = plan.findIndex((p) => p.date === today);
  const week = index >= 0 ? plan.slice(index, index + 7) : [];
  const session = index >= 0 ? plan[index] : null;
  const monday = weekStart(today);
  const thisWeek = tally(plan.filter((p) => p.date >= monday && p.date <= addDays(monday, 6)));
  const next = index >= 0 ? plan.slice(index + 1).find((p) => p.km > 0) : undefined;
  const end = race?.date ?? plan.at(-1)?.date ?? today;
  const fitness = fitnessSeries(load, plan, today, end);
  const todayIndex = fitness.findIndex((f) => f.date === today);
  const allRuns = runsSince(d, addDays(today, -120));
  const runs = allRuns.map((r) => ({ date: r.localDate, km: r.km }));
  const recent = allRuns.filter((r) => r.localDate >= addDays(today, -27));
  const weekly = recent.reduce((sum, r) => sum + r.km, 0) / 4;
  const longest = Math.max(0, ...recent.map((r) => r.km));
  const weeks = summarizeWeeks(plan, runs, today, race?.name);
  const current = weeks.findIndex((w) => w.current);
  const planWeeks = weeks.filter((w) => w.phase);
  const ready = race ? readiness(plan, runs, today) : null;
  const rhr = restingHeartRate(d, addDays(today, -30));
  const vo2Runs = allRuns.filter((r) => r.hasGps && r.localDate >= addDays(today, -60)).slice(-5).map((r) => ({ points: routePoints(d, r.id), samples: hrSamples(d, r.id) }));
  const vo2 = rhr ? vo2Estimate(vo2Runs, rhr, profile.maxHr) : null;
  const daysToRace = race ? Math.round((Date.parse(race.date) - Date.parse(today)) / 86400000) : null;
  const raceForm = race ? fitness.at(-2) : null;
  const phase = session?.phase ?? weeks[current]?.phase ?? '';
  const nights = new Map(recent7.flatMap((x) => (x.sleep ? [[x.date, x.sleep] as const] : [])));
  const gymAsk = gymSessions(d, addDays(today, -1)).filter((g) => g.auto).at(-1);
  const lastRun = allRuns.filter((r) => r.localDate >= addDays(today, -1)).at(-1);
  const verdict = lastRun ? runFeedback(lastRun, plannedOn(d, lastRun.localDate), ctx.paces, profile.maxHr) : null;
  // Empty rings are the most common morning sight: say what is missing and when it usually arrives.
  const missing = [!day.sleep && "last night's sleep", day.hrv == null && 'HRV', day.rhr == null && 'resting heart rate'].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1');
  const lastSync = getKv(d, 'last_sync_at');
  const ringNote = day.recovery != null ? null : `${missing ? `Waiting for ${missing}. ${new Date().getHours() < 12 ? 'Google usually has them a few hours after you wake up, so sync again later.' : 'Still missing this late usually means the watch has not synced: open the Fitbit app on your phone, then sync here.'}` : 'Recovery needs 7 days of HRV and resting heart rate history.'}${lastSync ? ` Last sync ${new Date(lastSync).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.` : ''}`;
  const sleep = day.sleep ? nightMetrics(day.sleep, nights, profile.sleepGoalMin, load, day.rhr ?? rhr) : null;
  return (
    <section>
      <div className="top">
        <div><span className="sub">{fmtDate(today, { weekday: 'long', month: 'long', day: 'numeric' })}</span><h1>Today</h1></div>
        {race && daysToRace != null && <Link className="sub racelink" href="/race" data-tip="Pacing, fuel and the race-week checklist"><b className="num" style={{ fontSize: 22, color: 'var(--text)' }}>{daysToRace}</b> days to {race.name} →</Link>}
      </div>
      {!profile.configured && (
        <div className="card setup">
          <h2 className="caps"><span>Set up</span></h2>
          <ol>
            <li className={isConnected(d) ? 'done' : ''}><Link href="/setup">Connect your Google account</Link>. It takes about 10 minutes, once. Your watch data stays on this computer.</li>
            <li><Link href="/settings">Add your goal race, training week and max heart rate</Link>. The plan is built from these.</li>
            <li>Sync. The first sync reads up to a year of runs, sleep and recovery.</li>
          </ol>
        </div>
      )}
      <div className="hero">
        <div className="card" data-tip={sleep ? tipText('Sleep score', `Asleep ${Math.floor(sleep.minutes / 60)}h ${sleep.minutes % 60}m of ${Math.floor(sleep.need / 60)}h ${sleep.need % 60}m needed`, 'Details on the Sleep page') : undefined}><Svg html={`<div class="rings">${ring(sleep?.score ?? null, 100, 'var(--sleep)', 'Sleep')}${ring(day.recovery, 100, bandColor(day.recovery), 'Recovery', '%')}${ring(sevenDayLoad(load, today), peakWeekLoad(load, today), 'var(--load)', '7-day load')}</div>`} />{ringNote && <p className="note ringnote">{ringNote}</p>}</div>
        <div className="card session">
          <div>
            <span className="pill">{session?.actual ? 'Done' : session?.changed ? 'Plan changed' : session?.overridden ? 'Your change' : 'Plan'}</span>
            {phase && <span className="pill phase" style={{ color: PHASE_COLORS[phase], background: 'rgba(255,255,255,.06)' }}>{PHASE_NAMES[phase]}</span>}
            <p className="big">{session ? sessionTitle(session) : 'No session planned'}</p>
            {session?.actual?.km ? <p className="note"><b className="num" style={{ fontSize: 22, color: 'var(--act)' }}>{session.actual.km.toFixed(1)} km</b>{session.km ? ` of ${session.km} km planned` : ''}</p>
              : session && sessionDetail(session) && <p className="note">{sessionDetail(session)}</p>}
            {session?.actual && <p className="note">Logged: {session.actual.workouts}</p>}
            {!session?.actual && session?.detail && <p className="note detail">{session.detail}</p>}
            <p className="note">{session?.actual ? '' : session?.reason}{next ? ` Next: ${sessionTitle(next)} on ${fmtDate(next.date, { weekday: 'long' })}${sessionDetail(next) ? `, ${sessionDetail(next)}` : ''}.` : ''}</p>
          </div>
          <div>
            <div className="statline"><span>HRV</span><b className="num">{day.hrv == null ? <small className="pending">Not in yet</small> : `${Math.round(day.hrv)} ms`}</b></div>
            <div className="statline"><span>Resting HR</span><b className="num">{day.rhr == null ? <small className="pending">Not in yet</small> : `${day.rhr} bpm`}</b></div>
          </div>
        </div>
      </div>
      {(gymAsk || verdict) && (
        <div className="card stack checkin">
          <h2 className="caps"><span>Check-in</span><span>Answers shape the plan</span></h2>
          {lastRun && verdict && <div className="ask"><Link className="rowlink" href={`/activity/${encodeURIComponent(lastRun.id)}`}><small>{lastRun.localDate === today ? 'Today' : 'Yesterday'}, {lastRun.km.toFixed(1)} km</small></Link><RunVerdict f={verdict} />{!runFeel(d, lastRun.id) && <FeelForm id={lastRun.id} feel={null} />}</div>}
          {gymAsk && <GymAsk g={gymAsk} today={today} />}
        </div>
      )}
      <div className="grid g4 stack">
        <div className="card tile"><span className="caps">Longest run</span><span className="num">{longest.toFixed(1)} <small>km</small></span><div className="sub">Last 4 weeks</div></div>
        <div className="card tile"><span className="caps">Run volume</span><span className="num">{weekly.toFixed(1)} <small>km/week</small></span><div className="sub">Last 4 weeks</div></div>
        <div className="card tile" data-tip={tipText('VO2 max', 'Pace and heart rate estimate: oxygen cost of your running speed divided by your share of heart rate reserve, median of your last 5 GPS runs. This is how Garmin (Firstbeat) does it.', `Max HR ${profile.maxHr} bpm, resting ${rhr ? Math.round(rhr) : '–'} bpm`, ctx.effort && `Race fitness (VDOT) ${ctx.effort.vdot.toFixed(1)}`)}><span className="caps">VO2 max</span><div className="vo2"><span className="num">{vo2?.toFixed(1) ?? '–'}<small>Pace + HR</small></span><span className="num">{day.vo2?.toFixed(1) ?? '–'}<small>Google</small></span></div></div>
        <div className="card tile" data-tip={tipText('Finish estimate', 'Fast end: Daniels VDOT tables. Slow end: Riegel with exponent 1.10, since runners on low mileage slow down more over long races.', ctx.effort && `From your best ${effortName(ctx.effort.meters)}: ${dur(ctx.effort.sec)} on ${fmtDate(ctx.effort.date)}`)}>
          <span className="caps">{race ? `${race.name} estimate` : 'Finish estimate'}</span>
          <span className="num">{ctx.estimate ? `${finish(ctx.estimate[0])}–${finish(ctx.estimate[1])}` : '–'}</span>
          <div className="sub">{ctx.estimate ? 'From your best recent effort' : race ? 'Needs a GPS run of 5 km or more' : 'Set a goal race'}</div>
        </div>
      </div>
      <div className="card stack">
        <h2 className="caps"><span>This week</span><span>{fmtDate(monday)} to {fmtDate(addDays(monday, 6))}</span></h2>
        <div className="checks" style={{ marginTop: 6 }}>
          <Check label={`Gym · ${hm(thisWeek.gym.min)}`} done={thisWeek.gym.done} target={thisWeek.gym.planned} unit="sessions" color="var(--gym)" tip={tipText('Gym', 'Days with a gym session this week, against your gym week in Settings. A session on an unplanned day counts too.')} />
          <Check label="Leg days" done={thisWeek.legs.done} target={thisWeek.legs.planned} unit="" color="var(--gym)" tip={tipText('Leg days', 'Leg sessions this week. Hard runs stay off the day after.')} />
          <Check label="Runs" done={thisWeek.runs.done} target={thisWeek.runs.planned} unit="" tip={tipText('Runs', 'Planned runs this week that you ran.')} />
          <Check label="Run distance" done={thisWeek.km.done} target={thisWeek.km.planned} unit="km" tip={tipText('Run distance', 'Kilometers run this week, against the plan.')} />
        </div>
      </div>
      <div className="card stack">
        <h2 className="caps"><span>Next 7 days</span><Link className="toplink" href="/plan">Full plan</Link></h2>
        <div className="week">{week.map((p) => <PlanDay key={p.date} s={p} today={today} />)}</div>
        {week.filter((p) => p.changed && p.date !== today).map((p) => <p key={p.date} className="note" style={{ marginTop: 10 }}>{fmtDate(p.date, { weekday: 'long' })}: {p.reason}</p>)}
      </div>
      <div className="card stack">
        <h2 className="caps"><span>{race ? `Road to ${race.name}` : 'Next 8 weeks'}</span><span>{current >= 0 && planWeeks.length ? `Week ${planWeeks.indexOf(weeks[current]) + 1} of ${planWeeks.length} · ${PHASE_NAMES[weeks[current].phase]}` : ''}</span></h2>
        <div className="widechart"><Svg html={roadChart(weeks)} /></div>
        <div className="legend"><span><i style={{ background: 'var(--text)' }} />Run</span><span><i style={{ border: '1.5px dashed var(--muted)' }} />Planned</span>{['recovery', 'base', 'build', 'peak', 'taper'].filter((p) => weeks.some((w) => w.phase === p)).map((p) => <span key={p}><i style={{ background: PHASE_COLORS[p] }} />{PHASE_NAMES[p]}</span>)}</div>
        {ready && (
          <div className="checks">
            <Check label="Longest run" done={ready.longest.done} target={ready.longest.target} unit="km" tip={tipText('Longest run', 'Your longest run in the last 8 weeks, against the longest run the plan builds to.')} />
            <Check label="Last week" done={ready.volume.done} target={ready.volume.target} unit="km" tip={tipText('Weekly distance', 'Last full week, against the plan\'s biggest week.')} />
            <Check label={`Long runs ≥ ${ready.bigLongs.km} km`} done={ready.bigLongs.done} target={ready.bigLongs.target} unit="" tip={tipText('Big long runs', 'Runs of at least 75% of the peak long run. These build the endurance a race this long needs.')} />
            <Check label="Planned runs done" done={ready.consistency.done} target={ready.consistency.target} unit="" tip={tipText('Consistency', 'Planned runs in the recent weeks of the plan (up to 4) that you ran. Consistency matters more than any single session.')} />
          </div>
        )}
        <h2 className="caps" style={{ marginTop: 22 }}><span>Fitness, fatigue and form</span>{raceForm && <span>Form {raceForm.form > 0 ? '+' : ''}{Math.round(raceForm.form)} the day before the race</span>}</h2>
        <Svg html={line(fitness, { label: 'Fitness, fatigue and form', dash: todayIndex, series: [{ key: 'atl', color: 'var(--low)', width: 1.4 }, { key: 'ctl', color: 'var(--load)', width: 2.8 }, { key: 'form', color: 'var(--mid)', width: 1.4 }], xLabels: [[0, fmtDate(fitness[0].date)], [fitness.length - 1, race ? 'Race' : fmtDate(end)]], tip: (p) => tipText(`${fmtDate(String(p.date))}${p.future ? ' (planned)' : ''}`, `Fitness ${p.ctl}`, `Fatigue ${p.atl}`, `Form ${p.form}`) })} />
        <div className="legend"><span><i style={{ background: 'var(--load)' }} />Fitness (42 days)</span><span><i style={{ background: 'var(--low)' }} />Fatigue (7 days)</span><span><i style={{ background: 'var(--mid)' }} />Form</span><span>After today follows the plan. Positive form on race day means you start fresh.</span></div>
      </div>
    </section>
  );
}
