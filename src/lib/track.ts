import type { HrSample, RoutePoint } from './types';

// A run as columns, one entry per GPS point. Pure and small, so the browser can analyse any stretch of it.
// d: meters, t: seconds since start, m: moving seconds (stops left out, as Strava does), e: elevation, hr: interpolated bpm.
export type Track = { d: number[]; t: number[]; m: number[]; e: (number | null)[]; hr: (number | null)[]; lat: number[]; lon: number[] };

export const BEST_EFFORTS: [number, string][] = [
  [400, '400 m'], [1000, '1K'], [1609, '1 mile'], [5000, '5K'], [10000, '10K'], [15000, '15K'],
  [16093, '10 mile'], [21097, 'Half marathon'], [30000, '30K'], [42195, 'Marathon'],
];
export const effortName = (meters: number) => BEST_EFFORTS.find(([m]) => Math.abs(m - meters) < 5)?.[1] ?? `${(meters / 1000).toFixed(1)} km`;

const MOVING = 0.5; // m/s. Slower than this between two points counts as stopped.
const TELEPORT = 10; // m/s. Faster than this between two points is a GPS jump, not running (world record pace is 10.4 m/s for 100 m).
const CLIMB = 2; // m. Elevation must move this far before it counts; matches Google's totals on these runs.

export function buildTrack(points: RoutePoint[], samples: HrSample[]): Track {
  const start = points.length ? Date.parse(points[0].tUtc) : 0;
  const hrT = samples.map((s) => (Date.parse(s.tUtc) - start) / 1000);
  const track: Track = { d: [], t: [], m: [], e: [], hr: [], lat: [], lon: [] };
  let moving = 0;
  let k = 0;
  points.forEach((p, i) => {
    const t = (Date.parse(p.tUtc) - start) / 1000;
    if (i) {
      const dt = t - track.t[i - 1];
      if (dt > 0 && (p.dist - track.d[i - 1]) / dt >= MOVING) moving += dt;
    }
    while (k + 1 < hrT.length && hrT[k + 1] <= t) k++;
    let hr: number | null = null;
    if (samples.length && hrT[k] <= t && k + 1 < hrT.length && hrT[k + 1] - hrT[k] <= 15) {
      hr = samples[k].bpm + ((samples[k + 1].bpm - samples[k].bpm) * (t - hrT[k])) / (hrT[k + 1] - hrT[k]);
    } else if (samples.length && Math.abs(hrT[k] - t) <= 8) hr = samples[k].bpm;
    track.d.push(p.dist); track.t.push(t); track.m.push(moving); track.e.push(p.ele);
    track.hr.push(hr == null ? null : Math.round(hr)); track.lat.push(p.lat); track.lon.push(p.lon);
  });
  return track;
}

// Keeps every k-th point and the last one, rounded, so a long run stays a few hundred kilobytes in the page.
export function thinTrack(track: Track, max = 4000): Track {
  const step = Math.max(1, Math.ceil(track.d.length / max));
  const keep = track.d.map((_, i) => i).filter((i) => i % step === 0 || i === track.d.length - 1);
  const r = (v: number, n: number) => Math.round(v * n) / n;
  return {
    d: keep.map((i) => r(track.d[i], 10)), t: keep.map((i) => r(track.t[i], 1)), m: keep.map((i) => r(track.m[i], 1)),
    e: keep.map((i) => (track.e[i] == null ? null : r(track.e[i]!, 10))), hr: keep.map((i) => track.hr[i]),
    lat: keep.map((i) => r(track.lat[i], 1e5)), lon: keep.map((i) => r(track.lon[i], 1e5)),
  };
}

// First index with d >= meters.
export function indexAt(track: Track, meters: number): number {
  let lo = 0; let hi = track.d.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (track.d[mid] < meters) lo = mid + 1; else hi = mid; }
  return lo;
}

// Value of a column at an exact distance, interpolated between the two points around it.
function valueAt(track: Track, column: number[], meters: number): number {
  const j = indexAt(track, meters);
  if (j === 0 || track.d[j] === track.d[j - 1]) return column[j];
  const f = (meters - track.d[j - 1]) / (track.d[j] - track.d[j - 1]);
  return column[j - 1] + f * (column[j] - column[j - 1]);
}

export function climb(e: (number | null)[], from = 0, to = e.length - 1): { gain: number; loss: number } {
  let gain = 0; let loss = 0; let ref: number | null = null;
  for (let i = from; i <= to; i++) {
    const v = e[i];
    if (v == null) continue;
    if (ref == null) { ref = v; continue; }
    if (v - ref >= CLIMB) { gain += v - ref; ref = v; } else if (ref - v >= CLIMB) { loss += ref - v; ref = v; }
  }
  return { gain, loss };
}

// Minetti et al. 2002: energy cost of running on a slope, J/kg/m. 3.6 on the flat.
export const minetti = (g: number) => 155.4 * g ** 5 - 30.4 * g ** 4 - 43.3 * g ** 3 + 46.3 * g ** 2 + 19.5 * g + 3.6;

// Flat-equivalent meters: each stretch of at least 20 m is weighted by the cost of its slope.
function flatMeters(track: Track, from: number, to: number): number {
  let total = 0; let a = from;
  for (let i = from + 1; i <= to; i++) {
    const run = track.d[i] - track.d[a];
    if (run < 20 && i < to) continue;
    const ea = track.e[a]; const eb = track.e[i];
    const grade = ea != null && eb != null && run > 0 ? Math.max(-0.45, Math.min(0.45, (eb - ea) / run)) : 0;
    total += run * (minetti(grade) / 3.6);
    a = i;
  }
  return total;
}

export type SegmentStats = {
  fromM: number; toM: number; meters: number; sec: number; elapsed: number; pace: number | null; gap: number | null;
  gain: number; loss: number; avgHr: number | null; maxHr: number | null; zones: number[];
};

// Garmin's default zones: 50-60, 60-70, 70-80, 80-90 and 90+ % of max heart rate, same as metrics.zoneSeconds.
export function segmentStats(track: Track, fromM: number, toM: number, maxHr: number): SegmentStats {
  const total = track.d.at(-1) ?? 0;
  const a = Math.max(0, Math.min(fromM, total)); const b = Math.max(a, Math.min(toM, total));
  const i = indexAt(track, a); const j = indexAt(track, b);
  const sec = valueAt(track, track.m, b) - valueAt(track, track.m, a);
  const elapsed = valueAt(track, track.t, b) - valueAt(track, track.t, a);
  const meters = b - a;
  let hrSum = 0; let hrTime = 0; let hrMax: number | null = null;
  const zones = [0, 0, 0, 0, 0];
  for (let k = i + 1; k <= j; k++) {
    const bpm = track.hr[k];
    const dt = Math.min(15, track.t[k] - track.t[k - 1]);
    if (bpm == null || dt <= 0) continue;
    hrSum += bpm * dt; hrTime += dt; hrMax = Math.max(hrMax ?? 0, bpm);
    const zone = Math.min(4, Math.floor((bpm / maxHr) * 10) - 5);
    if (zone >= 0) zones[zone] += dt;
  }
  const { gain, loss } = climb(track.e, i, j);
  const flat = j > i ? flatMeters(track, i, j) : 0;
  return {
    fromM: a, toM: b, meters, sec, elapsed, pace: meters >= 50 ? sec / (meters / 1000) : null,
    gap: meters >= 50 && flat > 0 ? sec / (flat / 1000) : null, gain, loss,
    avgHr: hrTime ? Math.round(hrSum / hrTime) : null, maxHr: hrMax, zones,
  };
}

// Kilometer splits plus a final partial one. Gains are scaled so they add up to the activity's elevation total,
// because GPS altitude noise makes any per-point sum disagree with the watch.
export function kmSplits(track: Track, maxHr: number, totalGain?: number): SegmentStats[] {
  const total = track.d.at(-1) ?? 0;
  const splits: SegmentStats[] = [];
  for (let from = 0; from < total - 50; from += 1000) splits.push(segmentStats(track, from, Math.min(from + 1000, total), maxHr));
  const raw = splits.reduce((a, s) => a + s.gain, 0);
  const rawLoss = splits.reduce((a, s) => a + s.loss, 0);
  if (totalGain != null && raw > 0) {
    const f = totalGain / raw;
    splits.forEach((s) => { s.gain *= f; s.loss *= rawLoss > 0 ? f : 1; });
  }
  return splits;
}

// Fastest time over each standard distance, by elapsed time like Strava. Three guards against GPS noise:
// - After a dropout the phone often jumps 100+ m in one second; such steps count at most 10 m/s.
// - A window with far fewer GPS points than the rest of the run sits in a signal gap, so its time is a guess.
// - A window much faster than the run's typical speed with an easy heart rate is GPS wander (a walk read as sprints),
//   not an effort. Real intervals pass because the heart rate is high.
export function bestEfforts(track: Track, maxHr?: number): { meters: number; sec: number; startM: number }[] {
  const n = track.d.length;
  const d = [0]; const hrSum = [0]; const hrTime = [0];
  for (let k = 1; k < n; k++) {
    const dt = Math.max(0, track.t[k] - track.t[k - 1]);
    d.push(d[k - 1] + Math.min(track.d[k] - track.d[k - 1], TELEPORT * dt));
    const bpm = track.hr[k];
    hrSum.push(hrSum[k - 1] + (bpm != null && dt <= 15 ? bpm * dt : 0));
    hrTime.push(hrTime[k - 1] + (bpm != null && dt <= 15 ? dt : 0));
  }
  const speeds: number[] = [];
  for (let k = 30; k < n; k += 10) {
    const v = (d[k] - d[k - 30]) / (track.t[k] - track.t[k - 30] || 1);
    if (v >= MOVING) speeds.push(v);
  }
  speeds.sort((x, y) => x - y);
  const typical = speeds[Math.floor(speeds.length / 2)] ?? 0;
  const density = (n - 1) / (track.t[n - 1] - track.t[0] || 1);
  const plausible = (i: number, j: number, speed: number) => {
    if ((j - i) / (track.t[j] - track.t[i] || 1) < 0.6 * density) return false;
    if (!typical || speed <= typical * 1.35) return true;
    const time = hrTime[j] - hrTime[i];
    if (time < 0.5 * (track.t[j] - track.t[i]) || !maxHr) return speed <= typical * 1.6;
    return (hrSum[j] - hrSum[i]) / time >= 0.75 * maxHr;
  };
  const out: { meters: number; sec: number; startM: number }[] = [];
  for (const [meters] of BEST_EFFORTS) {
    if ((d.at(-1) ?? 0) < meters) break;
    let best: { sec: number; startM: number } | null = null;
    let j = 0;
    for (let i = 0; i < n; i++) {
      const target = d[i] + meters;
      while (j < n && d[j] < target) j++;
      if (j >= n) break;
      const f = d[j] === d[j - 1] ? 0 : (target - d[j - 1]) / (d[j] - d[j - 1]);
      const sec = track.t[j - 1] + f * (track.t[j] - track.t[j - 1]) - track.t[i];
      if ((!best || sec < best.sec) && sec > 0 && plausible(i, j, meters / sec)) best = { sec, startM: track.d[i] };
    }
    if (best) out.push({ meters, sec: Math.round(best.sec * 10) / 10, startM: Math.round(best.startM) });
  }
  return out;
}

// n points evenly spaced in distance between from and to. Pace uses a window of at least 100 m, wider on long stretches,
// so single GPS points do not spike it.
export function resample(track: Track, from: number, to: number, n = 120): { d: number; e: number | null; hr: number | null; pace: number | null }[] {
  const total = track.d.at(-1) ?? 0;
  return Array.from({ length: n }, (_, k) => {
    const d = from + ((to - from) * k) / (n - 1 || 1);
    const j = indexAt(track, d);
    const half = Math.max(50, (to - from) / 50);
    const a = Math.max(0, d - half); const b = Math.min(total, d + half);
    const sec = valueAt(track, track.m, b) - valueAt(track, track.m, a);
    const pace = b - a > 20 && sec > 0 ? sec / ((b - a) / 1000) : null;
    return { d, e: track.e[j], hr: track.hr[j], pace: pace != null && pace >= 150 && pace <= 900 ? pace : null };
  });
}

// Distance covered at an elapsed time, for turning a time selection on the timeline into meters.
export function metersAtTime(track: Track, sec: number): number {
  let lo = 0; let hi = track.t.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (track.t[mid] < sec) lo = mid + 1; else hi = mid; }
  return track.d[lo] ?? 0;
}
