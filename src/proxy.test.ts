import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { proxy } from './proxy';

const call = (method: string, headers: Record<string, string>) => proxy(new NextRequest('http://localhost:3100/api/sync', { method, headers })).status;

describe('proxy', () => {
  it('only answers on its own host', () => {
    expect(call('GET', { host: 'localhost:3100' })).toBe(200);
    expect(call('GET', { host: 'evil.example:3100' })).toBe(403);
  });

  it('refuses posts from other sites and posts without an origin', () => {
    expect(call('POST', { host: 'localhost:3100', origin: 'http://localhost:3100' })).toBe(200);
    expect(call('POST', { host: 'localhost:3100', origin: 'https://evil.example' })).toBe(403);
    expect(call('POST', { host: 'localhost:3100' })).toBe(403);
  });
});
