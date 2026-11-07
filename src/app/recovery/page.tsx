import { Svg } from '@/components/Svg';
import { recoveryBars, trend } from '@/lib/charts';
import { todayLocal } from '@/lib/dates';
import { db } from '@/lib/db';
import { band } from '@/lib/metrics';
import { dayViews } from '@/lib/queries';

export const dynamic = 'force-dynamic';

const latest = (values: (number | null)[]) => values.findLast((v) => v != null);

export default function RecoveryPage() {
  const days = dayViews(db(), 180, todayLocal());
  const recent = days.slice(-90);
  const count = (level: string) => recent.filter((d) => band(d.recovery) === level).length;
  const hrv = latest(days.map((d) => d.hrv));
  const rhr = latest(days.map((d) => d.rhr));
  return (
    <section>
      <div className="top"><div><span className="sub">Last 90 days</span><h1>Recovery</h1></div></div>
      <div className="card">
        <h2 className="caps">
          <span>Daily recovery</span>
          <span className="counts">
            <span><i style={{ background: 'var(--high)' }} />{count('high')}</span>
            <span><i style={{ background: 'var(--mid)' }} />{count('mid')}</span>
            <span><i style={{ background: 'var(--low)' }} />{count('low')}</span>
            <span>in 90 days</span>
          </span>
        </h2>
        <Svg html={recoveryBars(recent)} />
      </div>
      <div className="grid g2 stack">
        <div className="card"><h2 className="caps"><span>HRV</span><span>{hrv == null ? '–' : `${Math.round(hrv)} ms`}</span></h2><Svg html={trend(days.map((d) => ({ date: d.date, raw: d.hrv })), 'HRV', 'ms')} /></div>
        <div className="card"><h2 className="caps"><span>Resting heart rate</span><span>{rhr == null ? '–' : `${rhr} bpm`}</span></h2><Svg html={trend(days.map((d) => ({ date: d.date, raw: d.rhr })), 'Resting HR', 'bpm')} /></div>
      </div>
      <p className="note stack">Recovery starts at 60 and changes with HRV and resting heart rate against your 28-day baseline, plus last night&apos;s sleep. It needs at least 7 earlier days. Gray columns mean not enough data.</p>
    </section>
  );
}
