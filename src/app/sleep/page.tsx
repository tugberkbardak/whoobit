import Link from 'next/link';
import { Svg } from '@/components/Svg';
import { bandColor, clock, hm, hypnogram, line, ring, sleepBars, STAGE_COLORS, STAGE_NAMES, stackedBars, tipText, trend } from '@/lib/charts';
import { addDays, fmtDate, todayLocal } from '@/lib/dates';
import { db, getProfile } from '@/lib/db';
import { dailyLoad, dayViews, restingHeartRate } from '@/lib/queries';
import { nightMetrics, personalRange, TYPICAL } from '@/lib/sleep';

export const dynamic = 'force-dynamic';

const STAGES = ['DEEP', 'REM', 'LIGHT', 'AWAKE'];
const pct = (v: number | null | undefined) => (v == null ? '–' : `${Math.round(v * 100)}%`);
const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

export default async function SleepPage({ searchParams }: { searchParams: Promise<{ night?: string }> }) {
  const { night: picked } = await searchParams;
  const d = db();
  const today = todayLocal();
  const { sleepGoalMin: goal } = getProfile(d);
  const days = dayViews(d, 60, today);
  const nights = new Map(days.flatMap((x) => (x.sleep ? [[x.date, x.sleep] as const] : [])));
  const load = dailyLoad(d);
  const rhrAvg = restingHeartRate(d, addDays(today, -30));
  const metrics = new Map(days.flatMap((x) => (x.sleep ? [[x.date, nightMetrics(x.sleep, nights, goal, load, x.rhr ?? rhrAvg)] as const] : [])));
  const month = days.slice(-30);
  const picker = days.slice(-14);
  const day = days.find((x) => x.date === picked && x.sleep) ?? [...days].reverse().find((x) => x.sleep);
  if (!day?.sleep) return <section><div className="top"><div><h1>Sleep</h1></div></div><p className="note">No sleep data yet. Sync after a night with your watch on.</p></section>;
  const night = day.sleep;
  const m = metrics.get(day.date)!;
  const rhr = day.rhr ?? rhrAvg;

  // Personal usual share of each stage over the last 30 nights, next to the textbook range.
  const monthNights = month.flatMap((x) => (x.sleep && x.sleep.minutes ? [x.sleep] : []));
  const ranges = Object.fromEntries(STAGES.map((st) => [st, personalRange(monthNights.map((n) => (n.stages[st] ?? 0) / n.minutes))]));

  const stageChart = stackedBars(month.map((x) => {
    const n = x.sleep; const mm = metrics.get(x.date);
    return {
      label: fmtDate(x.date), values: STAGES.map((st) => (n?.stages[st] ?? 0) / 60), mark: mm ? mm.need / 60 : null,
      tip: n && mm ? tipText(fmtDate(x.date, { weekday: 'short', month: 'short', day: 'numeric' }), `Asleep ${hm(n.minutes)} of ${hm(mm.need)} needed`, ...STAGES.map((st) => `${STAGE_NAMES[st]} ${hm(n.stages[st] ?? 0)}`), `Score ${mm.score}`) : tipText(fmtDate(x.date), 'No sleep data'),
    };
  }), STAGES.map((st) => STAGE_COLORS[st]), 'Sleep stages per night with sleep need', 980, 230);
  const debt = month.map((x) => ({ date: x.date, debt: metrics.get(x.date) ? Math.round(metrics.get(x.date)!.debt / 6) / 10 : null, score: metrics.get(x.date)?.score ?? null }));

  // Simple, checkable sentences from the last two weeks.
  const lastWeek = days.slice(-7).flatMap((x) => (x.sleep ? [x.sleep] : []));
  const weekBefore = days.slice(-14, -7).flatMap((x) => (x.sleep ? [x.sleep] : []));
  const bed = (n: typeof lastWeek) => mean(n.map((x) => (x.bedHour > 14 ? x.bedHour - 24 : x.bedHour)));
  const insights: string[] = [];
  const b1 = bed(lastWeek); const b0 = bed(weekBefore);
  if (b1 != null) insights.push(`Last 7 nights you fell asleep around ${clock(b1)} on average${b0 != null && Math.abs(b1 - b0) >= 0.25 ? `, ${Math.round(Math.abs(b1 - b0) * 60)} min ${b1 > b0 ? 'later' : 'earlier'} than the week before` : ''}.`);
  const avgMin = mean(lastWeek.map((x) => x.minutes));
  if (avgMin != null) insights.push(`You averaged ${hm(avgMin)} asleep, ${Math.abs(Math.round(avgMin - goal))} min ${avgMin >= goal ? 'over' : 'under'} your ${hm(goal)} goal.`);
  const avgLoad = mean(Object.values(load));
  const after = (hard: boolean) => mean(days.flatMap((x) => {
    const l = load[addDays(x.date, -1)] ?? 0;
    return x.sleep && avgLoad != null && (hard ? l > avgLoad * 1.5 : l === 0) ? [x.sleep.minutes] : [];
  }));
  const hardNights = after(true); const restNights = after(false);
  if (hardNights != null && restNights != null) insights.push(`After big training days you sleep ${hm(hardNights)}, after rest days ${hm(restNights)}. ${hardNights < restNights ? 'Hard days cost you sleep: aim for an earlier night after long runs.' : 'You sleep more after hard days, which is what recovery needs.'}`);
  if (m.consistency != null && m.consistency < 70) insights.push(`Consistency is ${m.consistency}%: your sleep window moved a lot. Regular times help deep sleep and next-day heart rate variability.`);

  const stat = (label: string, value: string, tip: string, sub?: string) => <div className="sleepstat" data-tip={tip}><span>{label}</span><b className="num">{value}</b>{sub && <small>{sub}</small>}</div>;
  return (
    <section>
      <div className="top">
        <div><span className="sub">{fmtDate(day.date, { weekday: 'long', month: 'long', day: 'numeric' })} · {clock(night.bedHour)} to {clock(night.wakeHour)}</span><h1>Sleep</h1></div>
      </div>
      <nav className="nights" aria-label="Nights">
        {picker.map((x) => {
          const s = metrics.get(x.date)?.score;
          const body = <><small>{fmtDate(x.date, { weekday: 'short' })}</small><span>{fmtDate(x.date, { day: 'numeric' })}</span><i style={s == null ? undefined : ({ '--c': bandColor(s) } as React.CSSProperties)} /><b className="num" style={s == null ? undefined : { color: bandColor(s) }}>{s ?? '–'}</b></>;
          return s == null || !x.sleep
            ? <span key={x.date} data-tip={tipText(fmtDate(x.date, { weekday: 'long', month: 'short', day: 'numeric' }), 'No sleep data')}>{body}</span>
            : <Link key={x.date} href={`/sleep?night=${x.date}`} aria-current={x.date === day.date ? 'page' : undefined} data-tip={tipText(fmtDate(x.date, { weekday: 'long', month: 'short', day: 'numeric' }), `Score ${s}`, `Asleep ${hm(x.sleep.minutes)}`)}>{body}</Link>;
        })}
      </nav>
      <div className="sleephero">
        <div className="card scorecard">
          <Svg html={ring(m.score, 100, bandColor(m.score), 'Sleep score')} />
          <div className="parts">
            {([['Duration', m.parts.duration, 50, `Asleep ${hm(m.minutes)} of ${hm(m.need)} needed`], ['Deep + REM', m.parts.quality, 25, `${hm(m.restorative)}, ${pct(m.restorativePct)} of the night. Around 40% is a full score.`], ['Restoration', m.parts.restoration, 25, `Efficiency ${pct(m.efficiency)}${night.hrLow != null && rhr != null ? `, lowest heart rate ${Math.round(night.hrLow)} vs resting ${Math.round(rhr)}` : ''}`]] as const).map(([label, v, max, tip]) => (
              <div key={label} className="part" data-tip={tipText(label, `${Math.round(v)} of ${max}`, tip)}><span>{label}</span><b className="num">{Math.round(v)}<small>/{max}</small></b><div className="track"><i style={{ width: `${(v / max) * 100}%`, background: 'var(--sleep)' }} /></div></div>
            ))}
          </div>
        </div>
        <div className="card sleepstats">
          {stat('Asleep', hm(m.minutes), 'Time asleep, without awake time.', `Need ${hm(m.need)}`)}
          {stat('Performance', pct(Math.min(1, m.performance)), 'Asleep against need. Need is your goal plus a quarter of the last 7 nights of debt (up to 60 min) plus extra after a hard training day (up to 45 min).', m.strain ? `+${m.strain} min for training` : undefined)}
          {stat('Efficiency', pct(m.efficiency), 'Asleep against time in bed. Over 85% is good.', night.inBedMin ? `${hm(night.inBedMin)} in bed` : undefined)}
          {stat('Consistency', m.consistency == null ? '–' : `${m.consistency}%`, 'How much this sleep window overlaps the 3 nights before. Above 80% is steady.')}
          {stat('Awake', night.awakeMin != null ? `${night.awakeMin} min` : '–', 'Time awake after first falling asleep.', night.awakenings != null ? `${night.awakenings} times` : undefined)}
          {stat('Lowest heart rate', night.hrLow != null ? `${Math.round(night.hrLow)} bpm` : '–', 'Lowest 5-minute average overnight. Below your resting heart rate means good recovery.', rhr != null ? `Resting ${Math.round(rhr)}` : undefined)}
          {stat('HRV', day.hrv != null ? `${Math.round(day.hrv)} ms` : '–', 'Heart rate variability from your watch for this night.')}
          {stat('Blood oxygen', day.spo2 != null ? `${Math.round(day.spo2 * 10) / 10}%` : '–', 'Average overnight SpO2. 95-100% is normal.')}
          {stat('Skin temperature', day.tempDelta != null ? `${day.tempDelta >= 0 ? '+' : '−'}${Math.abs(day.tempDelta).toFixed(1)} °C` : '–', 'Against your baseline. Over +0.5 °C for a few nights can mean illness coming or poor recovery.')}
        </div>
      </div>
      <div className="card stack">
        <h2 className="caps"><span>Stages through the night</span><span>{night.hr?.length ? 'With overnight heart rate' : 'Heart rate appears after the next sync'}</span></h2>
        <Svg html={hypnogram(night, rhr)} />
        <div className="stagesum">
          {STAGES.map((st) => {
            const min = night.stages[st] ?? 0; const share = night.minutes ? min / night.minutes : 0;
            const r = ranges[st]; const t = TYPICAL[st];
            return (
              <div key={st}>
                <span><i className="dot" style={{ background: STAGE_COLORS[st] }} />{STAGE_NAMES[st]}</span>
                <b className="num">{hm(min)}</b>
                <small>{st === 'AWAKE' ? `${night.awakenings ?? '–'} times` : `${pct(share)} of sleep`}</small>
                {st !== 'AWAKE' && <small>{r ? `Your usual ${pct(r[0])}–${pct(r[1])}` : ''}{t ? ` · typical ${pct(t[0])}–${pct(t[1])}` : ''}</small>}
              </div>
            );
          })}
        </div>
      </div>
      {insights.length > 0 && <div className="card stack insights"><h2 className="caps"><span>What stands out</span></h2><ul>{insights.map((t) => <li key={t}>{t}</li>)}</ul></div>}
      <div className="card stack">
        <h2 className="caps"><span>Last 30 nights</span><span>Hours by stage · white line is sleep need</span></h2>
        <Svg html={stageChart} />
        <div className="legend">{STAGES.map((st) => <span key={st}><i style={{ background: STAGE_COLORS[st] }} />{STAGE_NAMES[st]}</span>)}</div>
      </div>
      <div className="card stack"><h2 className="caps"><span>Bedtime and wake-up</span><span>Dashed: your usual times</span></h2><Svg html={sleepBars(month)} /></div>
      <div className="grid g2 stack">
        <div className="card"><h2 className="caps"><span>Sleep debt</span><span>Hours short of goal over the 7 nights before</span></h2><Svg html={line(debt, { label: 'Sleep debt', w: 460, h: 250, series: [{ key: 'debt', color: 'var(--mid)', dots: true }], yMin: 0, format: (v) => `${Math.round(v * 10) / 10}h`, xLabels: [[0, fmtDate(debt[0].date)], [debt.length - 1, fmtDate(debt.at(-1)!.date)]], tip: (p) => tipText(fmtDate(String(p.date), { weekday: 'short', month: 'short', day: 'numeric' }), p.debt == null ? 'No data' : `Debt ${p.debt} h`, p.score != null && `Score ${p.score}`) })} /></div>
        <div className="card"><h2 className="caps"><span>Lowest overnight heart rate</span><span>60 days</span></h2><Svg html={trend(days.map((x) => ({ date: x.date, raw: x.sleep?.hrLow ?? null })), 'Lowest HR', 'bpm')} /></div>
      </div>
      <div className="grid g3 stack">
        <div className="card"><h2 className="caps"><span>HRV</span><span>60 days</span></h2><Svg html={trend(days.map((x) => ({ date: x.date, raw: x.hrv })), 'HRV', 'ms', [300, 220])} /></div>
        <div className="card"><h2 className="caps"><span>Skin temperature</span><span>°C from baseline</span></h2><Svg html={trend(days.map((x) => ({ date: x.date, raw: x.tempDelta == null ? null : Math.round(x.tempDelta * 100) / 100 })), 'Skin temperature', '°C', [300, 220])} /></div>
        <div className="card"><h2 className="caps"><span>Blood oxygen</span><span>%</span></h2><Svg html={trend(days.map((x) => ({ date: x.date, raw: x.spo2 })), 'Blood oxygen', '%', [300, 220])} /></div>
      </div>
      <p className="note stack">Scores here are this app&apos;s own, built from Fitbit&apos;s stage data. They follow the structure Whoop, Garmin and Fitbit use but are not their numbers. Not medical advice.</p>
    </section>
  );
}
