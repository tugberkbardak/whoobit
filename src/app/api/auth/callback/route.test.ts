import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getKv, openDb, setKv } from '@/lib/db';

const state = vi.hoisted(() => ({ d: null as unknown, exchange: vi.fn() }));
vi.mock('@/lib/db', async (original) => ({ ...(await original<typeof import('@/lib/db')>()), db: () => state.d }));
vi.mock('@/lib/google', async (original) => ({ ...(await original<typeof import('@/lib/google')>()), hasClient: () => true, exchangeCode: state.exchange }));

const { GET } = await import('./route');
const call = (query: string) => GET(new NextRequest(`http://localhost:3100/api/auth/callback?${query}`));
const d = () => state.d as ReturnType<typeof openDb>;

describe('auth callback', () => {
  beforeEach(() => { state.d = openDb(':memory:'); setKv(d(), 'oauth_state', 'good'); state.exchange.mockReset(); });

  it('keeps the sign-in going when another page opens it with a wrong or missing state', async () => {
    expect((await call('')).status).toBe(400);
    expect((await call('code=c&state=bad')).status).toBe(400);
    expect(getKv(d(), 'oauth_state')).toBe('good');
    expect(state.exchange).not.toHaveBeenCalled();
  });

  it('uses the state once and signs in', async () => {
    const res = await call('code=c&state=good');
    expect(res.status).toBe(307);
    expect(state.exchange).toHaveBeenCalledWith(d(), 'c');
    expect(getKv(d(), 'oauth_state')).toBeNull();
  });

  it('explains a failed sign-in with a way back to setup', async () => {
    state.exchange.mockRejectedValue(new Error('Google did not return a refresh token'));
    const res = await call('code=c&state=good');
    expect(res.status).toBe(502);
    expect(await res.text()).toContain('Google did not return a refresh token</p><p><a href="/setup">');
    expect(await (await call('error=access_denied')).text()).toContain('cancelled');
  });
});
