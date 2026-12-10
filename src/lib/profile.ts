// Pure profile rules, safe to import from client components. Storage lives in db.ts.
export type Race = { name: string; date: string; km: number; goalSec: number | null };
// Weekdays are Monday first (0) to Sunday (6), the same as weekStart.
export type Profile = {
  configured: boolean; maxHr: number; sleepGoalMin: number; runDays: number; longRunDay: number;
  gym: (string | null)[]; race: Race | null;
};

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const FEELS = ['Awful', 'Hard', 'OK', 'Good', 'Great'];
export const PAIN_AREAS = ['Knee', 'Shin', 'Calf', 'Achilles', 'Foot', 'Hip', 'Back'];
export const GYM_SUGGESTIONS = ['Push', 'Pull', 'Legs', 'Upper body', 'Lower body', 'Full body', 'Core'];
export const RACE_DISTANCES: [string, number][] = [['5K', 5], ['10K', 10], ['Half marathon', 21.0975], ['Marathon', 42.195]];

export const DEFAULT_PROFILE: Profile = {
  configured: false, maxHr: 190, sleepGoalMin: 480, runDays: 3, longRunDay: 6, gym: Array(7).fill(null), race: null,
};

// Names for each session type, shared by the edit dialog and the server action's default label.
export const KIND_NAMES: Record<'rest' | 'easy' | 'steady' | 'long' | 'race', string> = { rest: 'Rest', easy: 'Easy run', steady: 'Workout', long: 'Long run', race: 'Race' };

export const weekday =(date: string) => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
export const isLegs = (gym: string | null | undefined) => /leg|lower/i.test(gym ?? '');

// "4:30", "4:30:00" or "45:00" to seconds. Two parts read as h:mm for a marathon-length goal and m:ss otherwise.
export function parseDuration(text: string, km: number): number | null {
  const parts = text.trim().split(':').map((x) => Number(x));
  if (!text.trim() || parts.some((x) => !Number.isInteger(x) || x < 0) || parts.slice(1).some((x) => x >= 60)) return null;
  const sec = parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2]
    : parts.length === 2 ? (km > 15 ? parts[0] * 3600 + parts[1] * 60 : parts[0] * 60 + parts[1]) : 0;
  return sec > 0 ? sec : null;
}

// Settings arrive as form data, so every field is checked here before it is stored.
export function profileFromForm(form: FormData, today: string): { profile: Profile; errors: string[] } {
  const errors: string[] = [];
  const num = (key: string, label: string, lo: number, hi: number) => {
    const v = Number(form.get(key));
    if (!Number.isFinite(v) || v < lo || v > hi) { errors.push(`${label} must be between ${lo} and ${hi}.`); return lo; }
    return v;
  };
  const maxHr = Math.round(num('maxHr', 'Max heart rate', 140, 230));
  const sleepGoalMin = Math.round(num('sleepGoalH', 'Sleep goal', 5, 11) * 60);
  const runDays = Math.round(num('runDays', 'Runs per week', 3, 5));
  const longRunDay = Math.round(num('longRunDay', 'Long run day', 0, 6));
  const gym = WEEKDAYS.map((_, i) => String(form.get(`gym${i}`) ?? '').trim().slice(0, 40) || null);
  let race: Race | null = null;
  const name = String(form.get('raceName') ?? '').trim().slice(0, 60);
  const date = String(form.get('raceDate') ?? '');
  if (name || date) {
    const preset = String(form.get('raceDistance') ?? '');
    const km = preset === 'custom' ? Number(form.get('raceKm')) : Number(preset);
    const goalText = String(form.get('raceGoal') ?? '');
    const goalSec = goalText.trim() ? parseDuration(goalText, km) : null;
    // Round trip, because Date.parse rolls 2027-02-31 over to March.
    const t = Date.parse(`${date}T12:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== date) errors.push('Race date is not a valid date.');
    else if (date < today) errors.push('Race date can not be in the past.');
    if (!Number.isFinite(km) || km < 1 || km > 100) errors.push('Race distance must be between 1 and 100 km.');
    if (goalText.trim() && goalSec == null) errors.push('Goal time must look like 4:15:00 or 45:00.');
    race = { name: name || 'Race', date, km, goalSec };
  }
  return { profile: { configured: true, maxHr, sleepGoalMin, runDays, longRunDay, gym, race }, errors };
}

// Advice, not errors: the plan still works, but these choices cost recovery.
export function profileWarnings(p: Profile): string[] {
  const out: string[] = [];
  const before = (p.longRunDay + 6) % 7;
  if (isLegs(p.gym[before])) out.push(`Leg day falls on ${WEEKDAYS[before]}, the day before your long run. Move it at least two days earlier.`);
  if (isLegs(p.gym[p.longRunDay])) out.push('Leg day is on your long run day. Your legs will be tired for the run.');
  if (p.race && p.race.km > 30 && p.runDays < 4) out.push('Three runs a week can get you to a marathon finish, but four makes the long runs easier to absorb.');
  return out;
}
