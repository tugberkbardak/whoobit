import { afterEach, describe, expect, it, vi } from 'vitest';
import { getKv, openDb, setKv } from './db';
import { accessToken, ReconnectError } from './google';

afterEach(() => vi.unstubAllGlobals());

describe('accessToken', () => {
  it('reuses a valid token', async () => {
    const d = openDb(':memory:');
    setKv(d, 'google_tokens', JSON.stringify({ access: 'ok', refresh: 'r', expires: Date.now() + 120000 }));
    await expect(accessToken(d, { client_id: 'i', client_secret: 's' })).resolves.toBe('ok');
  });

  it('clears tokens and asks to reconnect when refresh is rejected', async () => {
    const d = openDb(':memory:');
    setKv(d, 'google_tokens', JSON.stringify({ access: 'old', refresh: 'r', expires: 0 }));
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"invalid_grant"}', { status: 400 })));
    await expect(accessToken(d, { client_id: 'i', client_secret: 's' })).rejects.toBeInstanceOf(ReconnectError);
    expect(getKv(d, 'google_tokens')).toBeNull();
  });
});
