'use client';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

const ONE_HOUR = 3600000;

export function SyncButton({ connected, lastSync, endsAt }: { connected: boolean; lastSync: string | null; endsAt: number | null }) {
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'running' | 'reconnect' | 'error'>('idle');
  const started = useRef(false);

  const sync = useCallback(async () => {
    setState('running');
    const res = await fetch('/api/sync', { method: 'POST' }).catch(() => null);
    if (res?.status === 401) return setState('reconnect');
    if (!res?.ok && res?.status !== 409) return setState('error');
    setState('idle');
    router.refresh();
  }, [router]);

  useEffect(() => {
    if (started.current || !connected) return;
    started.current = true;
    if (!lastSync || Date.now() - Date.parse(lastSync) > ONE_HOUR) void sync();
  }, [connected, lastSync, sync]);

  if (!connected || state === 'reconnect') return <a className="sync" href="/api/auth/start">Connect Google</a>;
  return (
    <div className="syncwrap">
      {state === 'error' && <span role="alert">Sync failed</span>}
      {/* Reconnecting early resets Google's 7-day clock, so a sync never fails on the morning it matters. */}
      {endsAt && endsAt - Date.now() < 36 * ONE_HOUR && <a className="signin" href="/api/auth/start" data-tip="Google signs you out 7 days after connecting while your Google app is in testing. Reconnect now to reset the clock.">Sign-in ends {endsAt < Date.now() + 12 * ONE_HOUR ? 'today' : 'tomorrow'} · Reconnect</a>}
      <button className="sync" disabled={state === 'running'} aria-busy={state === 'running'} onClick={sync}>{state === 'running' ? 'Syncing…' : 'Sync'}</button>
    </div>
  );
}
