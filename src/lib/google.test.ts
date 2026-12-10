import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getKv, openDb, setKv } from './db';
import { accessToken, clientConfig, clientFromForm, hasClient, ReconnectError, saveClient, signInEndsAt } from './google';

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

describe('Google client from the setup page', () => {
  const form = (clientId: string, clientSecret: string) => { const f = new FormData(); f.set('clientId', clientId); f.set('clientSecret', clientSecret); return f; };

  it('accepts what Google shows and trims pasted spaces', () => {
    expect(clientFromForm(form(' 123-abc.apps.googleusercontent.com ', ' GOCSPX-abcdefghij_123 '))).toEqual({
      client: { client_id: '123-abc.apps.googleusercontent.com', client_secret: 'GOCSPX-abcdefghij_123' }, errors: [],
    });
  });

  it('rejects an empty or swapped pair', () => {
    expect(clientFromForm(form('', '')).errors).toHaveLength(2);
    expect(clientFromForm(form('GOCSPX-abcdefghij', '123-abc.apps.googleusercontent.com')).errors).toHaveLength(2);
  });

  it('saves a file only the user can read and reads it back', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'client-')), 'data', 'client_secret.json');
    expect(hasClient(file)).toBe(false);
    saveClient({ client_id: 'id.apps.googleusercontent.com', client_secret: 'secret-1234' }, file);
    expect(hasClient(file)).toBe(true);
    expect(clientConfig(file)).toEqual({ client_id: 'id.apps.googleusercontent.com', client_secret: 'secret-1234' });
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    fs.rmSync(path.dirname(path.dirname(file)), { recursive: true });
  });
});

describe('signInEndsAt', () => {
  it('is 7 days after connecting, unknown for older sign-ins', () => {
    const d = openDb(':memory:');
    setKv(d, 'google_tokens', JSON.stringify({ access: 'a', refresh: 'r', expires: 0 }));
    expect(signInEndsAt(d)).toBeNull();
    setKv(d, 'google_tokens', JSON.stringify({ access: 'a', refresh: 'r', expires: 0, connectedAt: 1000 }));
    expect(signInEndsAt(d)).toBe(1000 + 7 * 86400000);
  });
});
