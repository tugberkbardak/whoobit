'use client';
import Link from 'next/link';
import { startTransition, useActionState, useState, type FormEvent } from 'react';
import { saveSettings, type FormState } from '@/app/actions';
import { RACE_DISTANCES, WEEKDAYS, type Profile } from '@/lib/profile';

const GYM_SUGGESTIONS = ['Push', 'Pull', 'Legs', 'Upper body', 'Lower body', 'Full body', 'Core'];
const hms = (sec: number) => `${Math.floor(sec / 3600)}:${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

export function SettingsForm({ profile, highestHr, restingHr }: { profile: Profile; highestHr: number | null; restingHr: number | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveSettings, { ok: false, errors: [] });
  const race = profile.race;
  const preset = race ? RACE_DISTANCES.find(([, km]) => Math.abs(km - race.km) < 0.01)?.[1] : 42.195;
  const [distance, setDistance] = useState(String(preset ?? 'custom'));
  // Submit by hand: a form action resets every field when it finishes, even when the save was refused.
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); startTransition(() => action(f)); };
  return (
    <form onSubmit={submit} className="form">
      <div className="card">
        <h2 className="caps"><span>Goal race</span><span>Leave empty to build general fitness</span></h2>
        <div className="fields">
          <label>Name<input name="raceName" defaultValue={race?.name ?? ''} placeholder="City Marathon" maxLength={60} /></label>
          <label>Date<input name="raceDate" type="date" defaultValue={race?.date ?? ''} /></label>
          <label>Distance<select name="raceDistance" value={distance} onChange={(e) => setDistance(e.target.value)}>
            {RACE_DISTANCES.map(([name, km]) => <option key={name} value={km}>{name}</option>)}
            <option value="custom">Other</option>
          </select></label>
          {distance === 'custom' && <label>Other distance (km)<input name="raceKm" type="number" step="0.1" min="1" max="100" defaultValue={preset ? '' : race?.km} /></label>}
          <label>Goal time <small>empty means finish comfortably</small><input name="raceGoal" defaultValue={race?.goalSec ? hms(race.goalSec) : ''} placeholder="4:15:00" /></label>
        </div>
      </div>
      <div className="card stack">
        <h2 className="caps"><span>Training week</span></h2>
        <div className="fields">
          <label>Runs per week<select name="runDays" defaultValue={profile.runDays}>{[3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
          <label>Long run day<select name="longRunDay" defaultValue={profile.longRunDay}>{WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>
        </div>
        <p className="note" style={{ margin: '16px 0 10px' }}>Gym or other training on each day. The plan keeps hard runs off the day after leg work and lightens legs before a race.</p>
        <div className="gymweek">
          {WEEKDAYS.map((d, i) => <label key={d}>{d.slice(0, 3)}<input name={`gym${i}`} list="gym-options" defaultValue={profile.gym[i] ?? ''} placeholder="Rest" maxLength={40} /></label>)}
        </div>
        <datalist id="gym-options">{GYM_SUGGESTIONS.map((g) => <option key={g} value={g} />)}</datalist>
      </div>
      <div className="card stack">
        <h2 className="caps"><span>Body</span></h2>
        <div className="fields">
          <label>Max heart rate (bpm)<input name="maxHr" type="number" min="140" max="230" required defaultValue={profile.maxHr} />
            <small>{highestHr ? `Highest in your runs: ${highestHr} bpm. A lab or hill test is more accurate.` : 'From a lab or field test if you have one.'}</small></label>
          <label>Sleep goal (hours)<input name="sleepGoalH" type="number" min="5" max="11" step="0.25" required defaultValue={profile.sleepGoalMin / 60} />
            <small>Most adults need 7 to 9 hours. Athletes in heavy training often need the upper end.</small></label>
          <div className="readonly">Resting heart rate<b className="num">{restingHr ? `${Math.round(restingHr)} bpm` : '–'}</b><small>From your watch, 30-day average</small></div>
        </div>
      </div>
      {state.errors.length > 0 && <div className="warning" role="alert">{state.errors.map((e) => <div key={e}>{e}</div>)}</div>}
      {state.ok && !pending && <p className="saved" role="status">Saved. Your plan was rebuilt. <Link href="/plan">See the plan</Link></p>}
      <div className="actions"><button className="primary" disabled={pending}>{pending ? 'Saving…' : 'Save settings'}</button></div>
    </form>
  );
}
