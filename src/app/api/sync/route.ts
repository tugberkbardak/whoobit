import { NextResponse } from 'next/server';
import { todayLocal } from '@/lib/dates';
import { db } from '@/lib/db';
import { googleClient, hasClient, ReconnectError } from '@/lib/google';
import { syncAll } from '@/lib/sync';

let running = false;

export async function POST() {
  if (!hasClient()) return NextResponse.json({ status: 'reconnect' }, { status: 401 });
  if (running) return NextResponse.json({ status: 'running' }, { status: 409 });
  running = true;
  try {
    const d = db();
    return NextResponse.json({ status: 'ok', ...(await syncAll(d, googleClient(d), todayLocal())) });
  } catch (error) {
    if (error instanceof ReconnectError) return NextResponse.json({ status: 'reconnect' }, { status: 401 });
    return NextResponse.json({ status: 'error', message: error instanceof Error ? error.message : 'Sync failed' }, { status: 500 });
  } finally {
    running = false;
  }
}
