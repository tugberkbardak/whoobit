import { describe, expect, it } from 'vitest';
import { bestEfforts, buildTrack, climb, kmSplits, minetti, segmentStats, thinTrack } from './track';
import type { HrSample, RoutePoint } from './types';

const T0 = Date.parse('2026-11-29T07:00:00Z');
// A run at 3 m/s with 1 s points, a 20 m hill over the 2nd km, a 60 s stop at 1500 m, and heart rate every 2 s.
function run(meters: number, opts: { jumpAt?: number; fastFrom?: number } = {}): { points: RoutePoint[]; samples: HrSample[] } {
  const points: RoutePoint[] = []; const samples: HrSample[] = [];
  let d = 0; let t = 0;
  while (d <= meters) {
    const ele = d > 1000 && d <= 2000 ? 100 + ((d - 1000) / 1000) * 20 : d > 2000 ? 120 : 100;
    points.push({ tUtc: new Date(T0 + t * 1000).toISOString(), lat: 45 + d / 111000, lon: 7, ele, dist: d });
    if (t % 2 === 0) samples.push({ tUtc: new Date(T0 + t * 1000).toISOString(), bpm: 150 });
    t += 1;
    if (Math.abs(d - 1500) < 1.5 && !points.some((p) => p.dist === d && p !== points.at(-1))) {
      for (let s = 0; s < 60; s++) { points.push({ tUtc: new Date(T0 + t * 1000).toISOString(), lat: 45, lon: 7, ele, dist: d }); if (t % 2 === 0) samples.push({ tUtc: new Date(T0 + t * 1000).toISOString(), bpm: 150 }); t += 1; }
    }
    d += opts.jumpAt != null && Math.abs(d - opts.jumpAt) < 1.5 ? 300 : opts.fastFrom != null && d >= opts.fastFrom && d < opts.fastFrom + 400 ? 5 : 3;
  }
  return { points, samples };
}

describe('track', () => {
  const { points, samples } = run(3000);
  const track = buildTrack(points, samples);

  it('leaves stops out of moving time and fills heart rate between samples', () => {
    expect(track.t.at(-1)! - track.m.at(-1)!).toBeCloseTo(60, 0);
    expect(track.hr.every((v) => v === 150)).toBe(true);
  });

  it('splits by kilometer with time, climb and heart rate', () => {
    const splits = kmSplits(track, 200);
    expect(splits).toHaveLength(3);
    expect(splits[0].sec).toBeCloseTo(1000 / 3, 0);
    expect(splits[1].sec).toBeCloseTo(1000 / 3, 0); // The stop is not counted.
    expect(splits[1].elapsed).toBeCloseTo(1000 / 3 + 60, 0);
    // Hysteresis drops the last climb under 2 m, so a 20 m hill reads 18 to 20.
    expect(splits[1].gain).toBeGreaterThan(18);
    expect(splits[1].gain).toBeLessThanOrEqual(20);
    expect(splits[0].gain).toBe(0);
    expect(splits[1].gap!).toBeLessThan(splits[1].pace!); // Uphill effort is worth a faster flat pace.
    expect(splits[0].avgHr).toBe(150);
    expect(splits[0].zones[2]).toBeGreaterThan(300); // 150 of 200 is zone 3.
    expect(kmSplits(track, 200, 10).reduce((a, s) => a + s.gain, 0)).toBeCloseTo(10, 5);
  });

  it('measures any stretch the user picks', () => {
    const s = segmentStats(track, 500, 2500, 200);
    expect(s.meters).toBe(2000);
    expect(s.sec).toBeCloseTo(2000 / 3, 0);
    expect(s.pace).toBeCloseTo(1000 / 3, 0);
  });

  it('ignores elevation noise under 2 m and uses the Minetti cost curve', () => {
    expect(climb([100, 101, 100, 101.5, 100, 103, 101])).toEqual({ gain: 3, loss: 2 });
    expect(minetti(0)).toBe(3.6);
    expect(minetti(0.1)).toBeGreaterThan(minetti(0));
  });

  it('finds the fastest window for each distance and does not let GPS jumps fake speed', () => {
    const fast = buildTrack(...Object.values(run(3000, { fastFrom: 2000 })) as [RoutePoint[], HrSample[]]);
    const best = bestEfforts(fast, 180); // 150 of 180 is a hard effort, so the fast window counts.
    expect(best.map((b) => b.meters)).toEqual([400, 1000, 1609]);
    expect(best[0].sec).toBeCloseTo(80, 0); // 400 m at 5 m/s.
    expect(best[0].startM).toBeGreaterThanOrEqual(1990);
    const jumped = bestEfforts(buildTrack(...Object.values(run(3000, { jumpAt: 600 })) as [RoutePoint[], HrSample[]]));
    expect(jumped[0].sec).toBeGreaterThan(125); // Not the ~33 s the raw 300 m jump would give.
  });

  it('thins long tracks and keeps the end', () => {
    const thin = thinTrack(track, 500);
    expect(thin.d.length).toBeLessThanOrEqual(501);
    expect(thin.d.at(-1)).toBe(Math.round(track.d.at(-1)! * 10) / 10);
  });
});

it('rejects a fast window on an easy heart rate as GPS wander, keeps real hard efforts', () => {
  // 3 km at 1.5 m/s (a walk) with 400 m of "6 m/s" GPS drift in the middle, heart rate 110.
  const points: RoutePoint[] = []; const samples: HrSample[] = [];
  let d = 0;
  for (let t = 0; d < 3000; t++) {
    points.push({ tUtc: new Date(T0 + t * 1000).toISOString(), lat: 45, lon: 7, ele: 100, dist: d });
    samples.push({ tUtc: new Date(T0 + t * 1000).toISOString(), bpm: 110 });
    d += d > 1000 && d < 1400 ? 6 : 1.5;
  }
  const walk = buildTrack(points, samples);
  expect(bestEfforts(walk, 190)[0].sec).toBeGreaterThan(150); // The drift alone would give 67 s.
  const hard = buildTrack(points, samples.map((s) => ({ ...s, bpm: 170 })));
  expect(bestEfforts(hard, 190)[0].sec).toBeLessThan(80);
});

it('skips windows that fall in a GPS signal gap', () => {
  // 1 s points at 3 m/s, except a stretch at 600-1000 m where only every 20th point arrives, 25% too fast.
  const points: RoutePoint[] = [];
  let d = 0;
  for (let t = 0; d < 2000; t++) {
    if (!(d > 600 && d < 1000 && t % 20)) points.push({ tUtc: new Date(T0 + t * 1000).toISOString(), lat: 45, lon: 7, ele: 100, dist: d });
    d += d > 600 && d < 1000 ? 3.75 : 3;
  }
  expect(bestEfforts(buildTrack(points, []))[0].sec).toBeGreaterThan(115); // Inside the gap it would read 107 s.
});
