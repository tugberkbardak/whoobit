import fs from 'node:fs';
import path from 'node:path';
import { deleteKv, getKv, setKv, type DB } from './db';
import { HOST } from './host';

const API = 'https://health.googleapis.com/v4/users/me/dataTypes';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const REDIRECT_URI = `http://${HOST}/api/auth/callback`;
const SCOPES = ['activity_and_fitness', 'location', 'sleep', 'health_metrics_and_measurements']
  .map((s) => `https://www.googleapis.com/auth/googlehealth.${s}.readonly`).join(' ');

export type Client = { client_id: string; client_secret: string };
type Tokens = { access: string; refresh: string; expires: number; connectedAt?: number };
export type HealthClient = {
  list(dataType: string, filter: string, reconcile?: boolean, pageSize?: number): Promise<Record<string, any>[]>;
  tcx(id: string): Promise<string>;
};

export class ReconnectError extends Error {}

const CLIENT_FILE = path.join(process.cwd(), 'data', 'client_secret.json');

// Same shape as the JSON Google lets you download, so a downloaded file works too.
export function clientConfig(file = CLIENT_FILE): Client {
  return JSON.parse(fs.readFileSync(file, 'utf8')).web as Client;
}

export function hasClient(file = CLIENT_FILE): boolean {
  try { return Boolean(clientConfig(file).client_id); } catch { return false; }
}

// The setup form arrives as form data, so both values are checked before they are stored.
export function clientFromForm(form: FormData): { client: Client; errors: string[] } {
  const client = { client_id: String(form.get('clientId') ?? '').trim(), client_secret: String(form.get('clientSecret') ?? '').trim() };
  const errors = [
    !/^[\w-]+\.apps\.googleusercontent\.com$/.test(client.client_id) && 'The client ID should end with .apps.googleusercontent.com.',
    !/^[\w-]{10,100}$/.test(client.client_secret) && 'The client secret looks wrong. Copy it again from Google.',
  ].filter((e): e is string => Boolean(e));
  return { client, errors };
}

export function saveClient(client: Client, file = CLIENT_FILE): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, JSON.stringify({ web: client }), { mode: 0o600 });
}

export function authUrl(state: string, client = clientConfig()): string {
  const params = new URLSearchParams({
    client_id: client.client_id, redirect_uri: REDIRECT_URI, response_type: 'code', scope: SCOPES,
    access_type: 'offline', prompt: 'consent select_account', state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

async function tokenRequest(body: Record<string, string>): Promise<Response> {
  return fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
}

export async function exchangeCode(d: DB, code: string, client = clientConfig()): Promise<void> {
  const res = await tokenRequest({ code, client_id: client.client_id, client_secret: client.client_secret, redirect_uri: REDIRECT_URI, grant_type: 'authorization_code' });
  if (!res.ok) throw new Error(`Google sign-in failed with HTTP ${res.status}`);
  const t = await res.json();
  if (!t.refresh_token) throw new Error('Google did not return a refresh token');
  setKv(d, 'google_tokens', JSON.stringify({ access: t.access_token, refresh: t.refresh_token, expires: Date.now() + t.expires_in * 1000, connectedAt: Date.now() } satisfies Tokens));
}

// A Google app in testing mode signs you out 7 days after you connect. Unknown for sign-ins made before this was stored.
export function signInEndsAt(d: DB): number | null {
  const at = (JSON.parse(getKv(d, 'google_tokens') ?? '{}') as Partial<Tokens>).connectedAt;
  return at ? at + 7 * 86400000 : null;
}

export function isConnected(d: DB): boolean {
  return getKv(d, 'google_tokens') !== null;
}

export async function accessToken(d: DB, client = clientConfig()): Promise<string> {
  const stored = getKv(d, 'google_tokens');
  if (!stored) throw new ReconnectError('Not connected');
  const tokens = JSON.parse(stored) as Tokens;
  if (tokens.expires > Date.now() + 60000) return tokens.access;
  const res = await tokenRequest({ refresh_token: tokens.refresh, client_id: client.client_id, client_secret: client.client_secret, grant_type: 'refresh_token' });
  if (res.status === 400 || res.status === 401) {
    deleteKv(d, 'google_tokens');
    throw new ReconnectError('Sign-in expired');
  }
  if (!res.ok) throw new Error(`Token refresh failed with HTTP ${res.status}`);
  const t = await res.json();
  const next = { ...tokens, access: t.access_token as string, expires: Date.now() + t.expires_in * 1000 };
  setKv(d, 'google_tokens', JSON.stringify(next));
  return next.access;
}

export function googleClient(d: DB): HealthClient {
  async function get(url: string): Promise<Response> {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${await accessToken(d)}` } });
    if (res.status === 401) throw new ReconnectError('Google rejected the sign-in');
    if (!res.ok) throw new Error(`${url.split('?')[0]} returned HTTP ${res.status}`);
    return res;
  }
  return {
    async list(dataType, filter, reconcile = false, pageSize) {
      const points: Record<string, any>[] = [];
      let pageToken = '';
      do {
        const params = new URLSearchParams({ filter });
        if (pageSize) params.set('pageSize', String(pageSize));
        if (pageToken) params.set('pageToken', pageToken);
        const page = await (await get(`${API}/${dataType}/dataPoints${reconcile ? ':reconcile' : ''}?${params}`)).json();
        points.push(...(page.dataPoints ?? []));
        pageToken = page.nextPageToken ?? '';
      } while (pageToken);
      return points;
    },
    async tcx(id) {
      return (await get(`${API}/exercise/dataPoints/${encodeURIComponent(id)}:exportExerciseTcx?alt=media`)).text();
    },
  };
}
