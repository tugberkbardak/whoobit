import { randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { db, setKv } from '@/lib/db';
import { authUrl, hasClient } from '@/lib/google';

export function GET(request: NextRequest) {
  if (!hasClient()) return NextResponse.redirect(new URL('/setup', request.url));
  const state = randomUUID();
  setKv(db(), 'oauth_state', state);
  return NextResponse.redirect(authUrl(state));
}
