'use client';
import { startTransition, useActionState, useState, type FormEvent } from 'react';
import { saveGoogleClient, type FormState } from '@/app/actions';

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  return <button type="button" className="sync" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>;
}

export function GoogleClientForm({ saved }: { saved: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveGoogleClient, { ok: false, errors: [] });
  // Submit by hand: a form action resets every field when it finishes, even when the save was refused.
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); startTransition(() => action(f)); };
  return (
    <form onSubmit={submit} className="form">
      <div className="fields">
        <label>Client ID<input name="clientId" required autoComplete="off" spellCheck={false} placeholder="1234-abcd.apps.googleusercontent.com" /></label>
        <label>Client secret<input name="clientSecret" type="password" required autoComplete="off" spellCheck={false} placeholder="GOCSPX-…" /></label>
      </div>
      {state.errors.length > 0 && <div className="warning stack" role="alert">{state.errors.map((e) => <div key={e}>{e}</div>)}</div>}
      {state.ok && !pending && <p className="saved stack" role="status">Saved. Now connect your account in step 3.</p>}
      <div className="actions"><button className="primary" disabled={pending} aria-busy={pending}>{pending ? 'Saving…' : saved ? 'Replace key' : 'Save key'}</button></div>
    </form>
  );
}
