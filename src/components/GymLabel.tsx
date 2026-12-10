'use client';
import { saveGymLabel } from '@/app/actions';
import { GYM_SUGGESTIONS } from '@/lib/profile';

// One tap to fix what a session trained. Auto follows the plan, see gym.ts.
export function GymLabel({ id, label, auto }: { id: string; label: string; auto: boolean }) {
  const options = [...new Set([...GYM_SUGGESTIONS, 'Gym', ...(auto ? [] : [label])])];
  return (
    <form action={saveGymLabel} className="gymlabel">
      <input type="hidden" name="id" value={id} />
      <select className="sm" name="label" aria-label="What this session trained" defaultValue={auto ? '' : label} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
        <option value="">{label} (auto)</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </form>
  );
}
