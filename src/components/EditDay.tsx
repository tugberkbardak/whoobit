'use client';
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { savePlanDay, type FormState } from '@/app/actions';
import { fmtDate } from '@/lib/dates';
import { KIND_NAMES } from '@/lib/profile';
import type { PlanKind } from '@/lib/types';

const KINDS = Object.entries(KIND_NAMES) as [PlanKind, string][];
type Day = { date: string; kind: PlanKind; label: string; km: number; detail: string; overridden: boolean };

export function EditDay({ s, className, tip, children }: { s: Day; className: string; tip: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState<FormState, FormData>(savePlanDay, { ok: false, errors: [] });
  const [tried, setTried] = useState(false); // Errors belong to this opening of the dialog, not an earlier one.
  useEffect(() => { if (state.ok) dialog.current?.close(); }, [state]);
  // Submit by hand so a refused save keeps what was typed; the submitter carries intent=save or reset.
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    setTried(true);
    startTransition(() => action(f));
  };
  return (
    <>
      <button type="button" className={className} data-tip={tip} onClick={() => { setTried(false); dialog.current?.showModal(); }} aria-haspopup="dialog">{children}</button>
      <dialog ref={dialog} className="modal narrow" aria-labelledby={`edit-${s.date}`} onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
        <form onSubmit={submit} className="form">
          <h2 id={`edit-${s.date}`} className="modalhead">Change {fmtDate(s.date, { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
          {s.detail && <p className="note">{s.detail}</p>}
          <input type="hidden" name="date" value={s.date} />
          <div className="fields">
            <label>Session<select name="kind" defaultValue={s.kind}>{KINDS.map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select></label>
            <label>Distance (km)<input name="km" type="number" min="0" max="60" step="0.5" defaultValue={s.km} /></label>
          </div>
          <label style={{ marginTop: 12 }}>Name<input name="label" defaultValue={s.label} maxLength={60} /></label>
          {tried && state.errors.length > 0 && <div className="warning" role="alert" style={{ marginTop: 12 }}>{state.errors.join(' ')}</div>}
          <p className="note" style={{ marginTop: 12 }}>A changed day stays as you set it. The rest of the plan still adapts around it.</p>
          <div className="actions">
            {/* Save comes first in the DOM so Enter saves; order keeps it on the right. */}
            <button className="primary" name="intent" value="save" disabled={pending} style={{ order: 3 }}>{pending ? 'Saving…' : 'Save'}</button>
            {s.overridden && <button className="ghost" name="intent" value="reset" disabled={pending} style={{ order: 1 }}>Back to the plan</button>}
            <button type="button" className="ghost" onClick={() => dialog.current?.close()} style={{ order: 2 }}>Cancel</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
