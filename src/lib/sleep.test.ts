import { describe, expect, it } from 'vitest';
import { nightMetrics, overlap, personalRange } from './sleep';
import type { SleepNight } from './types';

const n = (date: string, minutes: number, bedHour = 23, wakeHour = 7, extra: Partial<SleepNight> = {}): SleepNight => ({
  date, bedHour, wakeHour, minutes, stages: { DEEP: minutes * 0.2, REM: minutes * 0.2, LIGHT: minutes * 0.6 }, inBedMin: minutes + 20, ...extra,
});
const map = (list: SleepNight[]) => new Map(list.map((x) => [x.date, x]));

describe('nightMetrics', () => {
  it('scores a full, efficient, regular night near 100', () => {
    const nights = map([n('2026-11-27', 480), n('2026-11-28', 480), n('2026-11-29', 480), n('2026-11-30', 480, 23, 7, { hrLow: 50 })]);
    const m = nightMetrics(nights.get('2026-11-30')!, nights, 480, {}, 55);
    expect(m).toMatchObject({ need: 480, debt: 0, performance: 1, consistency: 100 });
    expect(m.score).toBe(100);
  });

  it('adds debt and a hard training day to the need', () => {
    const nights = map([n('2026-11-28', 360), n('2026-11-29', 400), n('2026-11-30', 420)]);
    const m = nightMetrics(nights.get('2026-11-30')!, nights, 480, { '2026-11-29': 300 }, null);
    expect(m.debt).toBe(200);
    expect(m.need).toBe(480 + 50 + 45);
    expect(m.performance).toBeCloseTo(420 / 575, 3);
  });

  it('drops consistency when the sleep window moves', () => {
    const nights = map([n('2026-11-28', 480), n('2026-11-29', 480), n('2026-11-30', 480, 2, 10)]);
    const m = nightMetrics(nights.get('2026-11-30')!, nights, 480, {}, null);
    expect(m.consistency).toBe(45); // 5 of 11 hours shared.
  });

  it('handles bedtimes after midnight and before', () => {
    expect(overlap([0, 60], [30, 90])).toBeCloseTo(1 / 3, 5);
    expect(personalRange([1, 2, 3, 4, 5, 6, 7, 8])).toEqual([3, 7]);
    expect(personalRange([1, 2])).toBeNull();
  });
});
