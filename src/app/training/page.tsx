import Link from 'next/link';
import { SportIcon, sportName } from '@/components/SportIcon';
import { Svg } from '@/components/Svg';
import { heatmap, stackedBars, tipText } from '@/lib/charts';
import { addDays, fmtDate, todayLocal } from '@/lib/dates';
import { db, getProfile } from '@/lib/db';
import { weekStart, zoneSeconds } from '@/lib/metrics';
import { dailyLoad, dailyWorkouts, recentActivities, sportTotals, workoutSamples } from '@/lib/queries';

export const dynamic = 'force-dynamic';

// Garmin's zone names and colors.
const ZONES = [['z1', 'Zone 1 · Warm up', 'var(--rec)'], ['z2', 'Zone 2 · Easy', 'var(--load)'], ['z3', 'Zone 3 · Aerobic', 'var(--act)'], ['z4', 'Zone 4 · Threshold', 'var(--mid)'], ['z5', 'Zone 5 · Maximum', 'var(--low)']] as const;
const short = (sec: number) => { const m = Math.round(sec / 60); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };

function dayLabel(date: string, today: string): string {
  if (date === today) return 'Today';
  if (date === addDays(today, -1)) return 'Yesterday';
  return date > addDays(today, -7) ? fmtDate(date, { weekday: 'long' }) : fmtDate(date, { weekday: 'short', month: 'short', day: 'numeric' });
}

export default function TrainingPage() {
  const d = db();
  const today = todayLocal();
  const load = dailyLoad(d);
  const workouts = dailyWorkouts(d);
  const days = Array.from({ length: 365 }, (_, i) => { const date = addDays(today, i - 364); const azm = load[date] ?? 0; return { date, value: azm, lines: [`Training load ${azm}`, workouts[date]] }; });
  const sports = sportTotals(d, addDays(today, -364));
  const max = sports[0]?.hours ?? 1;
  const activities = recentActivities(d, 30);
  const groups = new Map<string, typeof activities>();
  activities.forEach((a) => groups.set(a.localDate, [...(groups.get(a.localDate) ?? []), a]));

  const first = addDays(weekStart(today), -77);
  const hrMax = getProfile(d).maxHr;
  const weeks = Array.from({ length: 12 }, (_, i) => ({ week: addDays(first, i * 7), sec: [0, 0, 0, 0, 0] }));
  workoutSamples(d, first).forEach((w) => {
    const week = weeks[Math.floor((Date.parse(w.date) - Date.parse(first)) / 604800000)];
    if (!week) return; // A workout dated after today's week (time zones) has no column.
    zoneSeconds(w.samples, hrMax).forEach((sec, k) => { week.sec[k] += sec; });
  });
  const totals = ZONES.map((_, k) => weeks.reduce((sum, w) => sum + w.sec[k], 0));
  const all = Math.max(1, totals.reduce((a, b) => a + b, 0));
  const zoneChart = stackedBars(weeks.map((w) => ({
    label: fmtDate(w.week, { month: 'short', day: 'numeric' }),
    values: w.sec.map((s) => Math.round(s / 60)),
    tip: tipText(`Week of ${fmtDate(w.week)}`, ...ZONES.map(([, name], k) => `${name.split(' · ')[0]} ${short(w.sec[k])}`), `Total ${short(w.sec.reduce((a, b) => a + b, 0))}`),
  })), ZONES.map(([, , color]) => color), 'Weekly heart rate zone minutes');

  return (
    <section>
      <div className="top"><div><span className="sub">Last 12 months</span><h1>Training</h1></div></div>
      <div className="card"><h2 className="caps"><span>Every day</span><span>Training load</span></h2><Svg html={heatmap(days)} /></div>
      <div className="card stack">
        <h2 className="caps"><span>Heart rate zones</span><span>Workout minutes per week, last 12 weeks</span></h2>
        <div className="grid g53" style={{ alignItems: 'center' }}>
          <Svg html={zoneChart} />
          <div>
            <div className="stages">{ZONES.map(([key, , color], k) => <i key={key} style={{ flex: totals[k], background: color }} />)}</div>
            <div className="stagegrid zones">{ZONES.map(([key, name, color], k) => <div key={key}><span><i className="dot" style={{ background: color }} />{name.split(' · ')[0]}</span><b>{short(totals[k])}</b>{Math.round((totals[k] / all) * 100)}% · {name.split(' · ')[1]}</div>)}</div>
            <p className="note" style={{ marginTop: 14 }}>Total {short(all)} across workouts, walks left out. Zones are 50, 60, 70, 80 and 90% of your max heart rate, {hrMax} bpm, set in Settings.</p>
          </div>
        </div>
      </div>
      <div className="grid g2 stack" style={{ alignItems: 'start' }}>
        <div className="card">
          <h2 className="caps"><span>By sport</span></h2>
          <div className="scroll">
            {sports.map((s) => <div className="sport" key={s.type}><span className="ico"><SportIcon type={s.type} /></span><span>{sportName(s.type)} <small className="badge">{s.type === 'RUNNING' || s.type === 'BIKING' ? `${Math.round(s.km)} km` : `${s.count} session${s.count === 1 ? '' : 's'}`}</small></span><b className="num">{s.hours < 10 ? s.hours.toFixed(1) : Math.round(s.hours)} h</b><div className="track"><i style={{ width: `${(s.hours / max) * 100}%` }} /></div></div>)}
          </div>
        </div>
        <div className="card">
          <h2 className="caps"><span>Recent activities</span><span>Active zone minutes</span></h2>
          <div className="tl scroll">
            {[...groups].map(([date, list]) => (
              <div key={date}>
                <div className="tlday"><i />{dayLabel(date, today)}</div>
                {list.map((a) => (
                  <Link className="rowlink tlrow" key={a.id} href={`/activity/${encodeURIComponent(a.id)}`}>
                    <span className="ico"><SportIcon type={a.type} /></span>
                    <div><b>{a.name}</b><small>{[short(a.activeSec), a.km >= 0.1 ? `${a.km.toFixed(1)} km` : null, a.avgHr ? `${a.avgHr} bpm` : null].filter(Boolean).join(' · ')}</small></div>
                    <div className="track"><i style={{ width: `${Math.min(100, a.azm / 2)}%` }} /></div>
                    <b className="num" style={{ textAlign: 'right' }}>{a.azm}</b>
                  </Link>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
