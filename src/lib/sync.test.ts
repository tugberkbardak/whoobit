import { describe, expect, it, vi } from 'vitest';
import { getKv, openDb, setKv } from './db';
import type { HealthClient } from './google';
import { syncAll } from './sync';

const run = (id: string, minutes: number) => ({
  dataPointName: `users/me/dataTypes/exercise/dataPoints/${id}`,
  exercise: {
    exerciseType: 'RUNNING', displayName: 'Run', activeDuration: `${minutes * 60}s`,
    interval: { startTime: '2026-11-06T17:00:00Z', startUtcOffset: '3600s', endTime: `2026-11-06T17:${minutes}:00Z` },
    exerciseMetadata: { hasGps: true }, metricsSummary: { distanceMillimeters: 5000000, activeZoneMinutes: '30' },
  },
});

function client(overrides: Partial<HealthClient> = {}): HealthClient & { filters: string[] } {
  const filters: string[] = [];
  return {
    filters,
    list: vi.fn(async (type: string, filter: string) => {
      filters.push(filter);
      if (type === 'exercise') return [run('long', 30), run('short', 20)];
      if (type === 'heart-rate') return [{ heartRate: { sampleTime: { physicalTime: '2026-11-06T17:00:02Z' }, beatsPerMinute: '140' } }];
      if (type === 'sleep') return [{ sleep: { interval: { startTime: '2026-11-06T23:50:00Z', startUtcOffset: '3600s', endTime: '2026-11-07T07:50:00Z', endUtcOffset: '3600s' }, summary: { minutesAsleep: '480' }, metadata: { mainSleep: true } } }];
      if (type === 'daily-resting-heart-rate') return [{ dailyRestingHeartRate: { date: { year: 2026, month: 11, day: 7 }, beatsPerMinute: '55' } }];
      return [];
    }),
    tcx: vi.fn(async () => '<Trackpoint><Time>2026-11-06T18:00:00.000+01:00</Time><LatitudeDegrees>1</LatitudeDegrees><LongitudeDegrees>2</LongitudeDegrees><DistanceMeters>3</DistanceMeters></Trackpoint>'),
    ...overrides,
  };
}

const count = (d: ReturnType<typeof openDb>, table: string) => (d.prepare(`SELECT COUNT(*) n FROM ${table}`).get() as { n: number }).n;

describe('syncAll', () => {
  it('stores data and hides duplicate runs', async () => {
    const d = openDb(':memory:');
    const c = client();
    await expect(syncAll(d, c, '2026-11-07')).resolves.toEqual({ activities: 2, runsWithRoutes: 1, workoutsWithHeartRate: 1, nightsWithHeartRate: 1, failed: 0 });
    expect(count(d, 'activities')).toBe(2);
    expect(d.prepare('SELECT id FROM activities WHERE duplicate = 1').pluck().all()).toEqual(['short']);
    expect(count(d, 'route_points')).toBe(1);
    expect(count(d, 'hr_samples')).toBe(1);
    expect(count(d, 'sleep_nights')).toBe(1);
    expect(d.prepare('SELECT rhr FROM daily_metrics').pluck().get()).toBe(55);
    expect(getKv(d, 'last_sync_date')).toBe('2026-11-07');
    expect(c.filters[0]).toContain('2025-11-07');
  });

  it('asks again for overnight heart rate the watch has not uploaded yet', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-11-07T10:00:00Z'));
      const d = openDb(':memory:');
      const base = client();
      const c = client({ list: vi.fn(async (type: string, filter: string) => (filter.includes('2026-11-06T23:50') ? [] : base.list(type, filter))) });
      await syncAll(d, c, '2026-11-07');
      expect(count(d, 'sleep_hr_checked')).toBe(0);
      vi.setSystemTime(new Date('2026-11-09T10:00:00Z'));
      await syncAll(d, c, '2026-11-09');
      expect(count(d, 'sleep_hr_checked')).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('syncs from three days before the last success and does not refetch routes', async () => {
    const d = openDb(':memory:');
    await syncAll(d, client(), '2026-11-07');
    const c = client();
    await syncAll(d, c, '2026-11-08');
    expect(c.filters[0]).toContain('2026-11-04');
    expect(c.tcx).not.toHaveBeenCalled();
  });

  it('keeps the old sync date when a step fails', async () => {
    const d = openDb(':memory:');
    setKv(d, 'last_sync_date', '2026-11-01');
    const c = client({ list: vi.fn(async () => { throw new Error('boom'); }) });
    await expect(syncAll(d, c, '2026-11-07')).rejects.toThrow('boom');
    expect(getKv(d, 'last_sync_date')).toBe('2026-11-01');
  });
});

describe('syncAll with a failing request', () => {
  it('keeps going past one failed heart rate request and still saves sleep and daily metrics', async () => {
    const d = openDb(':memory:');
    const base = client();
    const c = client({ list: vi.fn(async (type: string, filter: string) => {
      if (type === 'heart-rate' && filter.includes('2026-11-06T17')) throw new Error('503 from Google');
      return base.list(type, filter);
    }) });
    const result = await syncAll(d, c, '2026-11-07');
    expect(result.failed).toBe(1);
    expect(count(d, 'sleep_nights')).toBe(1);
    expect(d.prepare('SELECT rhr FROM daily_metrics').pluck().get()).toBe(55);
    expect(getKv(d, 'last_sync_date')).toBe('2026-11-07');
  });
});
