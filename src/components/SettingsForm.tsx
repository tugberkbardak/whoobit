'use client';
import Link from 'next/link';
import { startTransition, useActionState, useState, type FormEvent } from 'react';
import { saveSettings, type FormState } from '@/app/actions';
import { GYM_SUGGESTIONS, RACE_DISTANCES, WEEKDAYS, type Profile } from '@/lib/profile';

const hms = (sec: number) => `${Math.floor(sec / 3600)}:${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

export function SettingsForm({ profile, highestHr, restingHr }: { profile: Profile; highestHr: number | null; restingHr: number | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveSettings, { ok: false, errors: [] });
  const race = profile.race;
  const preset = race ? RACE_DISTANCES.find(([, km]) => Math.abs(km - race.km) < 0.01)?.[1] : 42.195;
  const [distance, setDistance] = useState(String(preset ?? 'custom'));
  // Submit by hand: a form action resets every field when it finishes, even when the save was refused.
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); startTransition(() => action(f)); };
  const seg = (name: string, label: string, options: [string | number, string][], checked: string | number, onChange?: (v: string) => void) => (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => <label key={v}><input type="radio" name={name} value={v} defaultChecked={onChange ? undefined : String(v) === String(checked)} checked={onChange ? String(v) === String(checked) : undefined} onChange={onChange && ((e) => onChange(e.target.value))} /><span>{text}</span></label>)}
    </div>
  );
  return (
    <form onSubmit={submit} className="form">
      <div className="card">
        <h2 className="caps"><span>Goal race</span><span>Leave empty to build general fitness</span></h2>
        <div className="fields three">
          <label>Name<input name="raceName" defaultValue={race?.name ?? ''} placeholder="City Marathon" maxLength={60} /></label>
          <label>Date<input name="raceDate" type="date" defaultValue={race?.date ?? ''} /></label>
          <label>Goal time<input name="raceGoal" defaultValue={race?.goalSec ? hms(race.goalSec) : ''} placeholder="4:15:00" /><small>Empty means finish comfortably</small></label>
          <div className="field full">Distance
            <div className="distance">
              {seg('raceDistance', 'Distance', [...RACE_DISTANCES.map(([name, km]): [number, string] => [km, name === 'Half marathon' ? 'Half' : name]), ['custom', 'Other']], distance, setDistance)}
              {distance === 'custom' && <span className="unit" data-unit="km"><input name="raceKm" type="number" step="0.1" min="1" max="100" aria-label="Other distance in km" defaultValue={preset ? '' : race?.km} /></span>}
            </div>
          </div>
        </div>
      </div>
      <div className="card stack">
        <h2 className="caps"><span>Training week</span></h2>
        <div className="fields">
          <div className="field">Runs per week{seg('runDays', 'Runs per week', [3, 4, 5].map((n) => [n, String(n)]), profile.runDays)}</div>
          <div className="field">Long run day{seg('longRunDay', 'Long run day', WEEKDAYS.map((d, i) => [i, d.slice(0, 3)]), profile.longRunDay)}</div>
        </div>
        <div className="field stack">Gym week
          <div className="gymweek">
            {WEEKDAYS.map((d, i) => {
              const v = profile.gym[i] ?? '';
              return <label key={d}>{d.slice(0, 3)}<select name={`gym${i}`} defaultValue={v}><option value="">Rest</option>{[...new Set([...GYM_SUGGESTIONS, ...(v ? [v] : [])])].map((g) => <option key={g} value={g}>{g}</option>)}</select></label>;
            })}
          </div>
          <small>The plan keeps hard runs off the day after leg work and lightens legs before a race.</small>
        </div>
      </div>
      <div className="card stack">
        <h2 className="caps"><span>Body</span></h2>
        <div className="fields">
          <label>Max heart rate<span className="unit" data-unit="bpm"><input name="maxHr" type="number" min="140" max="230" required defaultValue={profile.maxHr} /></span>
            <small>{highestHr ? `Highest in your runs: ${highestHr} bpm. A lab or hill test is more accurate.` : 'From a lab or field test if you have one.'}</small></label>
          <label>Sleep goal<span className="unit" data-unit="hours"><input name="sleepGoalH" type="number" min="5" max="11" step="0.25" required defaultValue={profile.sleepGoalMin / 60} /></span>
            <small>Most adults need 7 to 9 hours. Athletes in heavy training often need the upper end.</small></label>
          <div className="readonly">Resting heart rate<b className="num">{restingHr ? `${Math.round(restingHr)} bpm` : '–'}</b><small>From your watch, 30-day average</small></div>
        </div>
      </div>
      <div className="savebar">
        {state.errors.length > 0 && <span className="status err" role="alert">{state.errors.join(' ')}</span>}
        {state.ok && !pending && <span className="status ok" role="status">Saved, your plan was rebuilt. <Link href="/plan">See the plan</Link></span>}
        <button className="primary" disabled={pending} aria-busy={pending}>{pending ? 'Saving…' : 'Save settings'}</button>
      </div>
    </form>
  );
}
