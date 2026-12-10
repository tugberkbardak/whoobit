import { NextResponse, type NextRequest } from 'next/server';
import { esc } from '@/lib/charts';
import { db, deleteKv, getKv } from '@/lib/db';
import { exchangeCode, hasClient } from '@/lib/google';

const page = (message: string, status: number) =>
  new NextResponse(`<!doctype html><title>Sign-in</title><p>${esc(message)}</p><p><a href="/setup">Back to setup</a></p>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

export async function GET(request: NextRequest) {
  const d = db();
  const { searchParams, origin } = request.nextUrl;
  if (searchParams.get('error')) return page('Google sign-in was cancelled. Try again from the setup page.', 400);
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  // Only the matching state uses it up, so another website opening this address cannot cancel a sign-in in progress.
  if (!code || !state || state !== getKv(d, 'oauth_state')) return page('Sign-in could not be verified. Try again.', 400);
  deleteKv(d, 'oauth_state');
  if (!hasClient()) return page('Add your Google key on the setup page first.', 400);
  try {
    await exchangeCode(d, code);
  } catch (error) {
    return page(error instanceof Error ? error.message : 'Google sign-in failed.', 502);
  }
  return NextResponse.redirect(`${origin}/`);
}
