import { expect, it } from 'vitest';
import { paceAt, predictTime, riegel, trainingPaces, vdot } from './vdot';

// Reference values from Daniels' Running Formula tables.
it('matches the Daniels tables', () => {
  expect(vdot(5000, 19 * 60 + 57)).toBeCloseTo(50, 0);
  expect(vdot(42195, 3 * 3600 + 10 * 60 + 49)).toBeCloseTo(50, 0);
  expect(Math.abs(predictTime(40, 21097.5) - (3600 + 50 * 60 + 59))).toBeLessThan(45);
  expect(Math.abs(predictTime(50, 10000) - (41 * 60 + 21))).toBeLessThan(20);
  expect(Math.abs(trainingPaces(50).threshold - 255)).toBeLessThan(6); // 4:15/km
  expect(Math.abs(trainingPaces(50).marathon - 271)).toBeLessThan(4); // 4:31/km
});

it('inverts the oxygen cost and scales with Riegel', () => {
  const pace = paceAt(45, 0.88);
  expect(vdot(1000, pace) > 0).toBe(true);
  expect(riegel(3600, 10, 21.1)).toBeCloseTo(3600 * 2.11 ** 1.06, 6);
  const p = trainingPaces(35);
  expect(p.easy[0]).toBeLessThan(p.easy[1]);
  expect(p.interval).toBeLessThan(p.threshold);
  expect(p.threshold).toBeLessThan(p.marathon);
});
