// Jack Daniels' running formula (Daniels & Gilbert 1979): oxygen cost of a speed, and the share of VO2 max a runner
// can hold for a race of a given length. Their ratio is VDOT, the "effective VO2 max" that sets training paces.
const oxygenCost = (metersPerMin: number) => -4.6 + 0.182258 * metersPerMin + 0.000104 * metersPerMin ** 2;
const sustainable = (minutes: number) => 0.8 + 0.1894393 * Math.exp(-0.012778 * minutes) + 0.2989558 * Math.exp(-0.1932605 * minutes);

export function vdot(meters: number, sec: number): number {
  const minutes = sec / 60;
  return oxygenCost(meters / minutes) / sustainable(minutes);
}

// Seconds per km at a share of VDOT, from the quadratic oxygen cost formula.
export function paceAt(v: number, share: number): number {
  const a = 0.000104; const b = 0.182258; const c = -4.6 - share * v;
  const metersPerMin = (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
  return 60000 / metersPerMin;
}

// Race time Daniels' tables give for a VDOT. Bisection, because time appears on both sides.
export function predictTime(v: number, meters: number): number {
  let lo = 60; let hi = 60 * 60 * 10;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (vdot(meters, mid) > v) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export const riegel = (sec: number, fromKm: number, toKm: number, exponent = 1.06) => sec * (toKm / fromKm) ** exponent;

// Daniels' zones as a share of VDOT: easy 65-74%, threshold 88%, interval 97.5%. Marathon pace is the marathon prediction.
export function trainingPaces(v: number) {
  return {
    easy: [paceAt(v, 0.74), paceAt(v, 0.65)] as [number, number],
    marathon: predictTime(v, 42195) / 42.195,
    threshold: paceAt(v, 0.88),
    interval: paceAt(v, 0.975),
  };
}
