import { addDays } from './dates';
import { isLegs } from './profile';

export const GYM_TYPES = ['STRENGTH_TRAINING', 'WEIGHTS', 'WORKOUT'];
export const GYM_SQL = GYM_TYPES.map((t) => `'${t}'`).join(', ');

const legs = (label: string | null | undefined) => isLegs(label) && !/light/i.test(label ?? '');

// Lifting keeps heart rate low, so heart rate load (active zone minutes) misses most of it. Session RPE (Foster 2001)
// scores a session as minutes times effort instead: 0.6 a minute puts an hour of upper body near a 4 km easy run, legs near 6 km.
export const gymLoad = (minutes: number, azm: number, label: string | null) => Math.max(azm, Math.round(minutes * (legs(label) ? 0.9 : 0.6)));

// The load a planned gym day adds, from the usual session's load. Leg day counts the same 1.5 times as gymLoad does.
export const plannedGymLoad = (usual: number, label: string | null) => (label ? Math.round(usual * (legs(label) ? 1.5 : 1)) : 0);

export const plainLabel = (label: string) => label.replace(/\s*\(light\)$/i, '');

type Row = { id: string; date: string };

// A watch logs strength training without saying what was trained. In order: the label you picked, the day's planned gym,
// a planned gym missed in the 2 days before (Tuesday's legs done on Wednesday), or just 'Gym'. Each missed day moves once.
export function labelSessions<T extends Row>(sessions: T[], planned: Record<string, string>, manual: Record<string, string>): (T & { label: string; auto: boolean })[] {
  const done = new Set(sessions.map((s) => s.date));
  const moved = new Set<string>();
  return [...sessions].sort((a, b) => a.date.localeCompare(b.date)).map((s) => {
    if (manual[s.id]) return { ...s, label: manual[s.id], auto: false };
    if (planned[s.date]) return { ...s, label: plainLabel(planned[s.date]), auto: true };
    const from = [addDays(s.date, -1), addDays(s.date, -2)].find((d) => planned[d] && !done.has(d) && !moved.has(d));
    if (from) moved.add(from);
    return { ...s, label: from ? plainLabel(planned[from]) : 'Gym', auto: true };
  });
}
