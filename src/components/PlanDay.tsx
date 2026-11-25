import { tipText } from '@/lib/charts';
import { fmtDate } from '@/lib/dates';
import { sessionDetail, sessionTitle } from '@/lib/planner';
import type { AdjustedSession } from '@/lib/types';
import { EditDay } from './EditDay';

// A plan tile: what was done on past days, the adapted session on the rest. Editable tiles open a form.
export function PlanDay({ s, today, editable = false }: { s: AdjustedSession; today: string; editable?: boolean }) {
  const a = s.actual;
  const detail = a?.km && s.km ? `${a.km.toFixed(1)} of ${s.km} km` : a?.km ? `${a.km.toFixed(1)} km` : a ? 'Done' : s.past && s.km ? 'Missed' : sessionDetail(s) || ' ';
  const tip = tipText(sessionTitle(s), fmtDate(s.date, { weekday: 'long', month: 'long', day: 'numeric' }), s.km ? `${s.km} km planned` : null, s.gym ? `Gym: ${s.gym}` : null,
    a ? `Logged: ${a.workouts}` : null, a ? `Load ${a.load} of ${s.expectedLoad} planned` : s.expectedLoad ? `Expected load ${s.expectedLoad}` : null, s.detail, s.reason, s.overridden ? 'Changed by you' : null);
  const className = `day ${s.date === today ? 'now' : s.changed ? 'changed' : ''} ${s.overridden ? 'mine' : ''}`;
  const inner = (
    <>
      <b>{fmtDate(s.date, { weekday: 'short', day: 'numeric' })}</b>
      <strong>{sessionTitle(s)}</strong>
      <i className={a ? 'done' : s.past && s.km ? 'missed' : ''}>{a ? '✓ ' : ''}{detail}</i>
      <span className={`kind ${s.kind}`} />
    </>
  );
  if (editable && !s.past && !a) return <EditDay s={{ date: s.date, kind: s.kind, label: s.label, km: s.km, detail: s.detail ?? '', overridden: Boolean(s.overridden) }} className={className} tip={tip}>{inner}</EditDay>;
  return <div className={className} data-tip={tip}>{inner}</div>;
}
