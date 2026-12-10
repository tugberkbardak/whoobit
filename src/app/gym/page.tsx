import Link from 'next/link';
import { GymLabel } from '@/components/GymLabel';
import { SportIcon } from '@/components/SportIcon';
import { Svg } from '@/components/Svg';
import { bars, heatmap, hm, ORANGE, stackedBars, tipText, ZONE_COLORS } from '@/lib/charts';
import { addDays, fmtDate, todayLocal } from '@/lib/dates';
import { db, getProfile } from '@/lib/db';
import { GYM_SQL, plainLabel } from '@/lib/gym';
import { weekStart } from '@/lib/metrics';
import { planHistory } from '@/lib/plan';
import { isLegs, weekday, WEEKDAYS } from '@/lib/profile';
import { gymSessions, runsSince, runZones } from '@/lib/queries';

export const dynamic = 'force-dynamic';

const day = (date: string) => fmtDate(date, { weekday: 'short', month: 'short', day: 'numeric' });
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
const short = (label: string) => label.split(' ')[0].slice(0, 5);

export default function GymPage() {
  const d = db();
  const today = todayLocal();
  const profile = getProfile(d);
  const monday = weekStart(today);
  const sessions = gymSessions(d);
  const zones = runZones(d, profile.maxHr, GYM_SQL);
  const history = new Map(planHistory(d, addDays(monday, -49)).map((h) => [h.date, h.gym ? plainLabel(h.gym) : null]));
  // Days the app was not opened have no stored plan; this week falls back to the gym week in Settings.
  const plannedOn = (date: string) => (history.has(date) ? history.get(date)! : date >= monday ? profile.gym[weekday(date)] : null);
  const between = (from: string, to: string) => sessions.filter((s) => s.date >= from && s.date <= to);

  const thisWeek = between(monday, addDays(monday, 6));
  const weekDates = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const plannedThisWeek = weekDates.filter(plannedOn).length;
  const eight = between(addDays(monday, -56), addDays(monday, -1));
  const month = between(addDays(today, -27), today);
  const runMin = sum(runsSince(d, addDays(today, -27)).map((r) => r.activeSec / 60));
  const gymMin = sum(month.map((s) => s.minutes));
  const withHr = sessions.filter((s) => s.avgHr);

  const first = addDays(monday, -77);
  const runs = runsSince(d, first);
  const weekly = Array.from({ length: 12 }, (_, i) => {
    const start = addDays(first, i * 7); const end = addDays(start, 6);
    const g = between(start, end); const r = runs.filter((x) => x.localDate >= start && x.localDate <= end);
    const gm = Math.round(sum(g.map((s) => s.minutes))); const rm = Math.round(sum(r.map((x) => x.activeSec / 60)));
    return { label: fmtDate(start), values: [gm, rm], tip: tipText(`Week of ${fmtDate(start)}`, `Gym ${hm(gm)}, ${g.length} session${g.length === 1 ? '' : 's'}`, `Running ${hm(rm)}, ${sum(r.map((x) => x.km)).toFixed(1)} km`) };
  });

  const gridWeeks = Array.from({ length: 8 }, (_, i) => addDays(monday, -i * 7));
  const byDate = new Map<string, typeof sessions>();
  sessions.forEach((s) => byDate.set(s.date, [...(byDate.get(s.date) ?? []), s]));
  const year = Array.from({ length: 365 }, (_, i) => {
    const date = addDays(today, i - 364); const done = byDate.get(date) ?? []; const min = sum(done.map((s) => s.minutes));
    return { date, value: Math.round(min), lines: done.length ? [done.map((s) => s.label).join(' + '), hm(min)] : ['No gym'] };
  });

  const list = between(first, today).reverse();
  const recent = between(addDays(today, -55), today);
  const split = new Map<string, number>();
  recent.forEach((s) => split.set(s.label, (split.get(s.label) ?? 0) + s.minutes));
  const splitBars = [...split].sort((a, b) => b[1] - a[1]).map(([label, min]) => ({ label, value: Math.round(min), tip: tipText(label, hm(min), `${recent.filter((s) => s.label === label).length} sessions`) }));
  const legsPlanned = [...history].filter(([date, g]) => date >= addDays(today, -55) && date < today && isLegs(g)).length;
  const legsDone = new Set(recent.filter((s) => isLegs(s.label)).map((s) => s.date)).size;

  return (
    <section>
      <div className="top">
        <div><span className="sub">{sessions.length ? `Every session since ${fmtDate(sessions[0].date, { month: 'long', day: 'numeric', year: 'numeric' })}` : 'Strength training from your watch'}</span><h1>Gym</h1></div>
        <Link className="toplink" href="/settings">Change gym week</Link>
      </div>
      {!sessions.length && <div className="card"><p className="note">No gym sessions yet. Log strength training on your watch, and set your gym week in Settings.</p></div>}
      <div className="grid g4">
        <div className="card tile"><span className="caps">This week</span><span className="num">{new Set(thisWeek.map((s) => s.date)).size} <small>of {plannedThisWeek} sessions</small></span><span className="sub">{hm(sum(thisWeek.map((s) => s.minutes)))}</span></div>
        <div className="card tile" data-tip="The 8 full weeks before this one."><span className="caps">Average week</span><span className="num">{(eight.length / 8).toFixed(1)} <small>sessions</small></span><span className="sub">{hm(sum(eight.map((s) => s.minutes)) / 8)} a week</span></div>
        <div className="card tile"><span className="caps">Average session</span><span className="num">{sessions.length ? Math.round(sum(sessions.map((s) => s.minutes)) / sessions.length) : '–'} <small>min</small></span><span className="sub">{withHr.length ? `${Math.round(sum(withHr.map((s) => s.avgHr!)) / withHr.length)} bpm average` : ' '}</span></div>
        <div className="card tile" data-tip={tipText('Gym share', `Last 4 weeks: gym ${hm(gymMin)}, running ${hm(runMin)}.`)}><span className="caps">Gym share of training</span><span className="num">{gymMin + runMin ? Math.round((gymMin / (gymMin + runMin)) * 100) : '–'}<small>%</small></span><span className="sub">Gym and running time, 4 weeks</span></div>
      </div>
      <div className="card stack"><h2 className="caps"><span>Every day</span><span>Gym minutes, last 12 months</span></h2><Svg html={heatmap(year, ORANGE, [30, 50, 75], 'Gym days heatmap')} /></div>
      <div className="card stack">
        <h2 className="caps"><span>Gym and running, minutes per week</span><span>Last 12 weeks</span></h2>
        <div className="widechart"><Svg html={stackedBars(weekly, ['var(--gym)', 'var(--load)'], 'Gym and running minutes per week', 900, 220)} /></div>
        <div className="legend"><span><i style={{ background: 'var(--gym)' }} />Gym</span><span><i style={{ background: 'var(--load)' }} />Running</span></div>
      </div>
      <div className="grid g53 stack">
        <div className="card">
          <h2 className="caps"><span>Planned and done</span><span>Last 8 weeks</span></h2>
          <div className="gymgrid" role="table" aria-label="Gym days planned and done">
            <span />{WEEKDAYS.map((w) => <span key={w} className="hd">{w.slice(0, 3)}</span>)}<span className="hd">Done</span>
            {gridWeeks.map((start) => {
              const dates = Array.from({ length: 7 }, (_, i) => addDays(start, i));
              const planned = dates.filter(plannedOn).length;
              const doneDays = dates.filter((x) => byDate.has(x)).length;
              const met = planned > 0 && dates.every((x) => !plannedOn(x) || byDate.has(x));
              return [
                <span key={`w${start}`} className="wk">{start === monday ? 'This week' : fmtDate(start)}</span>,
                ...dates.map((date) => {
                  const done = byDate.get(date);
                  const plan = plannedOn(date);
                  const state = done ? 'done' : plan ? (date < today ? 'missed' : 'planned') : '';
                  const label = done ? done.map((s) => s.label).join(' + ') : plan;
                  const tip = tipText(day(date), done ? `${label}, ${hm(sum(done.map((s) => s.minutes)))}` : plan ? `${plan} planned${date < today ? ', missed' : ''}` : 'No gym', done && !plan ? 'Not on the plan' : null);
                  return <span key={date} className={`gc ${state} ${date === today ? 'today' : ''}`} data-tip={tip}>{label ? short(label) : ''}</span>;
                }),
                <span key={`s${start}`} className={`score num ${met ? 'met' : ''}`} data-tip={tipText(`Week of ${fmtDate(start)}`, `${doneDays} gym day${doneDays === 1 ? '' : 's'}, ${planned} planned`)}>{doneDays}{planned > 0 && <small>/{planned}</small>}{met ? ' ✓' : ''}</span>,
              ];
            })}
          </div>
          <div className="legend"><span><i style={{ background: 'var(--gym)' }} />Done</span><span><i style={{ boxShadow: 'inset 0 0 0 1.5px var(--low)' }} />Missed</span><span><i style={{ outline: '1.5px dashed var(--muted)', outlineOffset: -1.5 }} />Planned</span></div>
        </div>
        <div className="card">
          <h2 className="caps"><span>Split</span><span>Minutes, last 8 weeks</span></h2>
          <Svg html={bars(splitBars, 'Gym minutes by session type', 'var(--gym)')} />
          <p className="note" style={{ marginTop: 10 }}><b className="num" style={{ fontSize: 18, color: 'var(--text)' }}>{legsDone}</b> leg day{legsDone === 1 ? '' : 's'} done{legsPlanned ? ` of ${legsPlanned} planned` : ''}</p>
        </div>
      </div>
      <div className="card stack">
        <h2 className="caps"><span>Sessions, last 12 weeks</span><span>{list.length} of {sessions.length} in all</span></h2>
        <p className="note">Your watch does not say what you trained. The label follows your plan, or a planned day you missed just before. Pick another if it is wrong.</p>
        <div className="runlist">
          <div className="runrow gymrow head" aria-hidden="true"><span className="icocol" /><span>Session</span><span>Trained</span><span>Time</span><span className="opt">Heart rate</span><span className="opt">Calories</span><span>Load</span><span className="opt">Zones</span></div>
          {list.map((s) => {
            const z = zones[s.id] ?? null;
            const zt = z ? sum(z) : 0;
            return (
              <div className="runrow gymrow" key={s.id}>
                <span className="ico icocol"><SportIcon type="STRENGTH_TRAINING" /></span>
                <Link className="rowlink" href={`/activity/${encodeURIComponent(s.id)}`}><b>{day(s.date)}</b></Link>
                <GymLabel key={`${s.id}-${s.label}-${s.auto}`} id={s.id} label={s.label} auto={s.auto} />
                <span className="num">{Math.round(s.minutes)} <small>min</small></span>
                <span className="num opt">{s.avgHr ?? '–'} <small>bpm</small></span>
                <span className="num opt">{s.calories ? Math.round(s.calories) : '–'} <small>kcal</small></span>
                <span className="num" data-tip={tipText('Load', `${s.load} from ${Math.round(s.minutes)} minutes${isLegs(s.label) ? ', leg day' : ''}`, `Heart rate alone: ${s.azm}`)}>{s.load}</span>
                <span className="opt minizones">{zt ? z!.map((sec, i) => <i key={i} style={{ flex: sec, background: ZONE_COLORS[i] }} />) : null}</span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
