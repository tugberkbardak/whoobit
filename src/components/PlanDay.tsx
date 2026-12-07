import { tipText } from '@/lib/charts';
import { fmtDate } from '@/lib/dates';
import { sessionTitle } from '@/lib/planner';
import type { AdjustedSession } from '@/lib/types';
import { EditDay } from './EditDay';

// A plan tile with two lanes, running and gym: what was done on past days, the adapted session on the rest. Editable tiles open a form.
export function PlanDay({ s, today, editable = false }: { s: AdjustedSession; today: string; editable?: boolean }) {
  const a = s.actual;
  const g = s.gymDone;
  const ran = a?.km ? a.km : 0;
  const run = ran && s.km ? `${ran.toFixed(1)} of ${s.km} km` : ran ? `${ran.toFixed(1)} km` : s.past && s.km ? 'Missed' : s.km ? `${s.km} km` : ' ';
  const gymMissed = s.past && s.gym && !g;
  const tip = tipText(sessionTitle(s), fmtDate(s.date, { weekday: 'long', month: 'long', day: 'numeric' }), s.km ? `${s.km} km planned` : null,
    s.gym ? `Gym: ${s.gym}` : null, g ? `Gym done: ${g.label}, ${g.min} min` : gymMissed ? 'Gym missed' : null,
    a ? `Logged: ${a.workouts}` : null, a ? `Load ${a.load} of ${s.expectedLoad} planned` : s.expectedLoad ? `Expected load ${s.expectedLoad}` : null, s.detail, s.reason, s.overridden ? 'Changed by you' : null);
  const className = `day ${s.date === today ? 'now' : s.changed ? 'changed' : ''} ${s.overridden ? 'mine' : ''}`;
  const inner = (
    <>
      <b>{fmtDate(s.date, { weekday: 'short', day: 'numeric' })}</b>
      <strong className={s.kind === 'rest' ? 'rest' : ''}>{s.kind === 'rest' ? 'Rest' : s.label}</strong>
      <i className={ran ? 'done' : s.past && s.km ? 'missed' : ''}>{ran ? '✓ ' : ''}{run}</i>
      {(s.gym || g) && <em className={`gymline ${g ? 'done' : gymMissed ? 'missed' : ''}`}>{g ? `✓ ${g.label} · ${g.min} min` : gymMissed ? `${s.gym} · Missed` : s.gym}</em>}
      <span className={`kind ${s.kind}`} />
    </>
  );
  if (editable && !s.past && !a) return <EditDay s={{ date: s.date, kind: s.kind, label: s.label, km: s.km, detail: s.detail ?? '', overridden: Boolean(s.overridden) }} className={className} tip={tip}>{inner}</EditDay>;
  return <div className={className} data-tip={tip}>{inner}</div>;
}
