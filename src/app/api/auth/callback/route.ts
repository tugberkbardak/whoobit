import { NextResponse, type NextRequest } from 'next/server';
import { db, deleteKv, getKv } from '@/lib/db';
import { exchangeCode } from '@/lib/google';

export async function GET(request: NextRequest) {
  const d = db();
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const expected = getKv(d, 'oauth_state');
  deleteKv(d, 'oauth_state');
  if (!code || !state || state !== expected) return new NextResponse('Sign-in could not be verified. Try again.', { status: 400 });
  await exchangeCode(d, code);
  return NextResponse.redirect(`${origin}/`);
}
