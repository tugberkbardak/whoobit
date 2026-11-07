import { expect, it } from 'vitest';
import { bars, clock, dur, hm, line, pace, recoveryBars, ring, routeThumb, smooth, tipText, trend } from './charts';
import type { DayView } from './types';

it('formats values', () => {
  expect(pace(369)).toBe('6:09');
  expect(dur(2217)).toBe('36:57');
  expect(dur(3700)).toBe('1:01:40');
  expect(hm(495)).toBe('8h 15m');
  expect(clock(1.25)).toBe('1:15');
});

it('renders gaps instead of zero', () => {
  const svg = line([{ v: 1 }, { v: null }, { v: 3 }], { label: 'Test', series: [{ key: 'v', color: 'red' }] });
  expect((svg.match(/M/g) ?? []).length).toBeGreaterThanOrEqual(2);
  expect(svg).not.toContain('NaN');
  expect(ring(null, 100, 'red', 'Recovery')).toContain('no data');
});

it('smooths over missing days and leaves gaps in thin weeks', () => {
  expect(smooth([10, 20, null, 30], 4)).toEqual([null, null, null, 20]);
  expect(smooth([null, null, null, null, 1], 3)).toEqual([null, null, null, null, null]);
});

it('escapes tooltip text', () => {
  const svg = line([{ v: 1 }, { v: 2 }], { label: 'Test', series: [{ key: 'v', color: 'red' }], tip: () => tipText('<a>', '"b"', null) });
  expect(svg).toContain('data-tip="&lt;a&gt;\n&quot;b&quot;"');
});

it('keeps missing recovery days out of the score columns', () => {
  const day = { date: '2026-11-07', hrv: null, rhr: null, vo2: null, spo2: null, sleep: null, recovery: null } as DayView;
  const svg = recoveryBars([day, { ...day, recovery: 80, hrv: 72.5 }]);
  expect(svg).toContain('Not enough data');
  expect(svg).toContain('Recovery 80%');
  expect(svg).toContain('HRV 73 ms');
  expect(svg).not.toContain('NaN');
});

it('draws a rounded trend axis and a latest label', () => {
  const svg = trend(Array.from({ length: 10 }, (_, i) => ({ date: `2026-10-1${i}`, raw: 80 + i })), 'HRV', 'ms');
  expect(svg).toContain('>86 ms<');
  expect(svg).not.toContain('NaN');
});

it('draws bars with escaped tips and skips empty bars', () => {
  const svg = bars([{ label: 'a', value: 0, tip: '<x>' }, { label: 'b', value: 7, tip: 'Week\n7 km' }], 'Weekly');
  expect(svg).toContain('data-tip="&lt;x&gt;"');
  expect((svg.match(/<rect x/g) ?? []).length).toBe(1);
  expect(svg).not.toContain('NaN');
  expect(bars([], 'Weekly')).toContain('Not enough data');
});

it('fits a route thumbnail in its box and keeps the aspect', () => {
  // About 1 km east and 0.5 km north at 45 degrees latitude.
  const svg = routeThumb([[45, 7], [45, 7 + 1 / (111 * Math.cos(Math.PI / 4))], [45 + 0.5 / 111, 7]], 44);
  const nums = [...svg.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  nums.forEach(([x, y]) => { expect(x).toBeGreaterThanOrEqual(4); expect(x).toBeLessThanOrEqual(40); expect(y).toBeGreaterThanOrEqual(4); expect(y).toBeLessThanOrEqual(40); });
  const width = Math.max(...nums.map((n) => n[0])) - Math.min(...nums.map((n) => n[0]));
  const height = Math.max(...nums.map((n) => n[1])) - Math.min(...nums.map((n) => n[1]));
  expect(width / height).toBeCloseTo(2, 1);
  expect(routeThumb([])).not.toContain('<path');
});
