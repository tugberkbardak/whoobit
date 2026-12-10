const HALF = 21.0975;

// Checkpoint clock times for a goal. From 10 km up, the first 3 km run 8 s/km slower than goal pace (the start is
// crowded and adrenaline lies) and the rest makes up the difference, which is close to the even pace that wins races.
export function pacingPlan(km: number, goalSec: number): { label: string; clock: number }[] {
  const startKm = km >= 10 ? 3 : 0;
  const { start, rest } = startPaces(km, goalSec);
  const marks = [5, 10, 15, 20, HALF, 25, 30, 35, 40].filter((m) => m < km - 0.5 && !(m === HALF && km < 30));
  return [...marks, km].map((m) => ({
    label: m === km ? 'Finish' : m === HALF ? 'Half' : `${m} km`,
    clock: Math.round(Math.min(m, startKm) * start + Math.max(0, m - startKm) * rest),
  }));
}

export const startPaces = (km: number, goalSec: number) => {
  const goal = goalSec / km;
  return km >= 10 ? { start: goal + 8, rest: (goalSec - 3 * (goal + 8)) / (km - 3) } : { start: goal, rest: goal };
};

// About 25 g of carbs a gel, every 35 minutes from 40 minutes in, stopping 15 minutes before the finish: around 45 g
// an hour, inside the 30–60 g most guidelines give and easy on a gut that has not trained for more.
// Races under 75 minutes need none: the body's own glycogen covers them.
export function gelPlan(km: number, goalSec: number): { min: number; km: number }[] {
  if (goalSec < 75 * 60) return [];
  const out: { min: number; km: number }[] = [];
  for (let t = 40 * 60; t <= goalSec - 15 * 60; t += 35 * 60) out.push({ min: t / 60, km: Math.round((t / goalSec) * km * 10) / 10 });
  return out;
}
