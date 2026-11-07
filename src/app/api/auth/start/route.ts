import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { db, setKv } from '@/lib/db';
import { authUrl } from '@/lib/google';

export function GET() {
  const state = randomUUID();
  setKv(db(), 'oauth_state', state);
  return NextResponse.redirect(authUrl(state));
}
