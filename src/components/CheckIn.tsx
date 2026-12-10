import { saveGymLabel, saveRunFeel } from '@/app/actions';
import { FEELS, GYM_SUGGESTIONS, PAIN_AREAS } from '@/lib/profile';
import type { Feedback } from '@/lib/feedback';
import type { GymSession, RunFeel } from '@/lib/queries';

// Questions only you can answer, asked once on Today: the watch cannot tell what you trained.
export function GymAsk({ g, today }: { g: GymSession; today: string }) {
  return (
    <form action={saveGymLabel} className="ask">
      <input type="hidden" name="id" value={g.id} />
      <p><b>{g.date === today ? 'Today' : 'Yesterday'}: gym, {Math.round(g.minutes)} min.</b> What did you train?{GYM_SUGGESTIONS.includes(g.label) ? ` The plan says ${g.label}.` : ''}</p>
      <div className="choices">{GYM_SUGGESTIONS.map((o) => <button key={o} className="ghost sm" name="label" value={o} aria-pressed={o === g.label}>{o}</button>)}</div>
    </form>
  );
}

export function RunVerdict({ f }: { f: Feedback }) {
  return <div className={`verdict ${f.tone}`}><b>{f.title}</b>{f.lines.map((l) => <p key={l}>{l}</p>)}</div>;
}

export function FeelForm({ id, feel }: { id: string; feel: RunFeel | null }) {
  return (
    <form action={saveRunFeel} className="feelform">
      <input type="hidden" name="id" value={id} />
      <div className="field">How did it feel?
        <div className="segmented" role="radiogroup" aria-label="How did it feel">{FEELS.map((f, i) => <label key={f}><input type="radio" name="feel" value={i + 1} required defaultChecked={feel?.feel === i + 1} /><span>{f}</span></label>)}</div>
      </div>
      <div className="field">Anything hurting?
        <div className="choices">{PAIN_AREAS.map((p) => <label key={p} className="chip-toggle"><input type="checkbox" name="pain" value={p} defaultChecked={feel?.pain.includes(p)} /><span>{p}</span></label>)}</div>
      </div>
      <div className="feelsave"><button className="ghost sm">{feel ? 'Update' : 'Save'}</button><small>Pain keeps hard runs off the plan for 3 days.</small></div>
    </form>
  );
}
