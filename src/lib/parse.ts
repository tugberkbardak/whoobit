import type { Activity, DailyMetric, HrSample, RoutePoint, SleepNight, TimelinePoint } from './types';

// API responses are external JSON, so each parser reads only the fields it needs.
type Json = Record<string, any>;

const seconds = (value: unknown) => parseFloat(String(value ?? '0')) || 0;
const utcMs = (stamp: string) => Date.parse(stamp.replace(/\.(\d{3})\d+/, '.$1'));
const iso = (stamp: string) => new Date(utcMs(stamp)).toISOString();
const localDate = (stamp: string, offset: unknown) => new Date(utcMs(stamp) + seconds(offset) * 1000).toISOString().slice(0, 10);
const ymd = ({ year, month, day }: Json) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

function localHour(stamp: string, offset: unknown): number {
  const t = new Date(utcMs(stamp) + seconds(offset) * 1000);
  return t.getUTCHours() + t.getUTCMinutes() / 60;
}

export function pointId(point: Json): string {
  return String(point.dataPointName ?? point.name).split('/').pop() as string;
}

export function parseExercise(point: Json): Activity {
  const ex = point.exercise;
  const s = ex.metricsSummary ?? {};
  const zones = Object.fromEntries(
    Object.entries(s.heartRateZoneDurations ?? {}).map(([key, value]) => [key.replace('Time', ''), seconds(value)]),
  );
  return {
    id: pointId(point),
    startUtc: iso(ex.interval.startTime),
    endUtc: iso(ex.interval.endTime),
    localDate: localDate(ex.interval.startTime, ex.interval.startUtcOffset),
    type: ex.exerciseType ?? 'OTHER',
    name: ex.displayName ?? 'Activity',
    km: Math.round((s.distanceMillimeters ?? 0) / 1e4) / 100,
    activeSec: seconds(ex.activeDuration),
    avgHr: s.averageHeartRateBeatsPerMinute ? Number(s.averageHeartRateBeatsPerMinute) : null,
    azm: Number(s.activeZoneMinutes ?? 0),
    elevationM: Math.round((s.elevationGainMillimeters ?? 0) / 1000),
    calories: s.caloriesKcal ?? null,
    steps: s.steps ? Number(s.steps) : null,
    hasGps: Boolean(ex.exerciseMetadata?.hasGps),
    splits: (ex.splits ?? []).map((split: Json) => ({
      km: Math.round((split.metricsSummary?.distanceMillimeters ?? 0) / 1e4) / 100,
      sec: Math.round(seconds(split.activeDuration)),
    })),
    zones,
    duplicate: false,
  };
}

export function parseSleep(point: Json): SleepNight | null {
  const s = point.sleep;
  if (s.metadata?.mainSleep === false) return null;
  const { startTime, startUtcOffset, endTime, endUtcOffset } = s.interval;
  const awake = (s.summary?.stagesSummary ?? []).find((x: Json) => x.type === 'AWAKE');
  return {
    date: localDate(endTime, endUtcOffset),
    bedHour: localHour(startTime, startUtcOffset),
    wakeHour: localHour(endTime, endUtcOffset),
    minutes: Number(s.summary?.minutesAsleep ?? 0),
    stages: Object.fromEntries((s.summary?.stagesSummary ?? []).map((x: Json) => [x.type, Number(x.minutes)])),
    startUtc: iso(startTime), endUtc: iso(endTime),
    inBedMin: s.summary?.minutesInSleepPeriod != null ? Number(s.summary.minutesInSleepPeriod) : null,
    awakeMin: s.summary?.minutesAwake != null ? Number(s.summary.minutesAwake) : null,
    awakenings: awake?.count != null ? Number(awake.count) : null,
    segments: (s.stages ?? []).map((x: Json) => ({
      s: Math.round((utcMs(x.startTime) - utcMs(startTime)) / 60000), e: Math.round((utcMs(x.endTime) - utcMs(startTime)) / 60000), stage: x.type,
    })),
  };
}

export function parseDaily(dataType: string, point: Json): DailyMetric {
  switch (dataType) {
    case 'daily-resting-heart-rate': {
      const x = point.dailyRestingHeartRate;
      return { date: ymd(x.date), rhr: Number(x.beatsPerMinute) };
    }
    case 'daily-heart-rate-variability': {
      const x = point.dailyHeartRateVariability;
      return { date: ymd(x.date), hrv: x.averageHeartRateVariabilityMilliseconds };
    }
    case 'daily-vo2-max': {
      const x = point.dailyVo2Max;
      return { date: ymd(x.date), vo2: x.vo2Max };
    }
    case 'daily-oxygen-saturation': {
      const x = point.dailyOxygenSaturation;
      return { date: ymd(x.date), spo2: x.averagePercentage };
    }
    case 'daily-sleep-temperature-derivations': {
      const x = point.dailySleepTemperatureDerivations;
      return { date: ymd(x.date), tempDelta: x.nightlyTemperatureCelsius - x.baselineTemperatureCelsius };
    }
    default:
      throw new Error(`Unknown daily type: ${dataType}`);
  }
}

export function parseHeartRate(point: Json): HrSample {
  return { tUtc: iso(point.heartRate.sampleTime.physicalTime), bpm: Number(point.heartRate.beatsPerMinute) };
}

export function parseTcx(xml: string): RoutePoint[] {
  const read = (block: string, tag: string) => block.match(new RegExp(`<${tag}>([^<]+)</${tag}>`))?.[1];
  const points: RoutePoint[] = [];
  for (const [, block] of xml.matchAll(/<Trackpoint>([\s\S]*?)<\/Trackpoint>/g)) {
    const time = read(block, 'Time');
    const lat = read(block, 'LatitudeDegrees');
    const lon = read(block, 'LongitudeDegrees');
    const dist = read(block, 'DistanceMeters');
    if (!time || !lat || !lon || !dist) continue;
    const ele = read(block, 'AltitudeMeters');
    points.push({ tUtc: new Date(time).toISOString(), lat: Number(lat), lon: Number(lon), ele: ele ? Number(ele) : null, dist: Number(dist) });
  }
  return points;
}

export function buildTimeline(points: RoutePoint[], samples: HrSample[]): TimelinePoint[] {
  const start = points.length ? Date.parse(points[0].tUtc) : 0;
  const hr = samples.map((s) => [Date.parse(s.tUtc), s.bpm] as const).sort((x, y) => x[0] - y[0]);
  const line: TimelinePoint[] = [];
  let lo = 0; // Points move forward in time, so the ±8 s heart rate window only slides forward.
  for (let i = 30; i < points.length; i += 10) {
    const a = points[i - 30];
    const b = points[i];
    const when = Date.parse(b.tUtc);
    const moved = b.dist - a.dist;
    const pace = moved > 25 ? Math.round((30 / moved) * 1000) : 0;
    while (lo < hr.length && hr[lo][0] < when - 8000) lo++;
    let sum = 0, n = 0;
    for (let k = lo; k < hr.length && hr[k][0] <= when + 8000; k++) { sum += hr[k][1]; n++; }
    line.push({
      t: (when - start) / 1000,
      pace: pace >= 210 && pace <= 540 ? pace : null, // Outside 3:30 to 9:00/km is GPS noise or walking.
      hr: n ? Math.round(sum / n) : null,
      ele: b.ele,
    });
  }
  return line;
}
