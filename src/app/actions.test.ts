import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openDb } from '@/lib/db';
import { planOverrides } from '@/lib/plan';

const state = vi.hoisted(() => ({ d: null as unknown }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/dates', async (original) => ({ ...(await original<typeof import('@/lib/dates')>()), todayLocal: () => '2026-12-01' }));
vi.mock('@/lib/db', async (original) => ({ ...(await original<typeof import('@/lib/db')>()), db: () => state.d }));

const { savePlanDay } = await import('./actions');
const form = (values: Record<string, string>) => { const f = new FormData(); Object.entries(values).forEach(([k, v]) => f.set(k, v)); return f; };
const empty = { ok: false, errors: [] };

describe('savePlanDay', () => {
  beforeEach(() => { state.d = openDb(':memory:'); });
  const d = () => state.d as ReturnType<typeof openDb>;

  it('rejects past days, unknown types, bad distances and runs without one', async () => {
    expect((await savePlanDay(empty, form({ date: '2026-11-30', kind: 'easy', km: '5' }))).errors).toEqual(['Only today and later days can be changed.']);
    expect((await savePlanDay(empty, form({ date: 'x', kind: 'easy', km: '5' }))).ok).toBe(false);
    expect((await savePlanDay(empty, form({ date: '2026-12-02', kind: 'sprint', km: '99' }))).errors).toHaveLength(2);
    expect((await savePlanDay(empty, form({ date: '2026-12-02', kind: 'easy', km: '0' }))).errors).toEqual(['A run needs a distance.']);
    expect(planOverrides(d())).toEqual({});
  });

  it('saves with a default name per type and resets back to the plan', async () => {
    expect(await savePlanDay(empty, form({ date: '2026-12-02', kind: 'steady', km: '8', label: '' }))).toEqual({ ok: true, errors: [] });
    expect(planOverrides(d())['2026-12-02']).toEqual({ kind: 'steady', label: 'Workout', km: 8 });
    await savePlanDay(empty, form({ date: '2026-12-02', intent: 'reset' }));
    expect(planOverrides(d())).toEqual({});
  });
});
