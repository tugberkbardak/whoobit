import { describe, expect, it } from 'vitest';
import { gelPlan, pacingPlan } from './race';

describe('pacingPlan', () => {
  it('starts a marathon slower and still finishes on goal', () => {
    const p = pacingPlan(42.195, 4 * 3600 + 15 * 60);
    expect(p.map((c) => c.label)).toEqual(['5 km', '10 km', '15 km', '20 km', 'Half', '25 km', '30 km', '35 km', '40 km', 'Finish']);
    expect(p.at(-1)!.clock).toBe(15300);
    expect(p[0].clock).toBeGreaterThan((15300 / 42.195) * 5); // Behind even pace at 5 km.
  });

  it('runs a 5K even, with no half checkpoint for a half', () => {
    expect(pacingPlan(5, 1500)).toEqual([{ label: 'Finish', clock: 1500 }]);
    expect(pacingPlan(21.0975, 7200).map((c) => c.label)).toEqual(['5 km', '10 km', '15 km', '20 km', 'Finish']);
  });
});

describe('gelPlan', () => {
  it('spaces gels 35 minutes apart from 40 minutes, none for short races', () => {
    expect(gelPlan(10, 3000)).toEqual([]);
    const g = gelPlan(42.195, 15300);
    expect(g.map((x) => x.min)).toEqual([40, 75, 110, 145, 180, 215]); // 250 is past 4:15 minus 15 minutes.
    expect(g[0].km).toBeCloseTo(6.6, 1);
  });
});
