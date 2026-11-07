import { describe, expect, it } from 'vitest';
import { buildTimeline, parseDaily, parseExercise, parseHeartRate, parseSleep, parseTcx, pointId } from './parse';

const exercise = {
  dataPointName: 'users/me/dataTypes/exercise/dataPoints/run-1',
  exercise: {
    exerciseType: 'RUNNING', displayName: 'Run', activeDuration: '1830s',
    interval: { startTime: '2026-11-06T23:30:00Z', startUtcOffset: '3600s', endTime: '2026-11-07T00:01:00Z' },
    exerciseMetadata: { hasGps: true },
    splits: [{ activeDuration: '300.4s', metricsSummary: { distanceMillimeters: 1000000 } }],
    metricsSummary: {
      distanceMillimeters: 5012300, averageHeartRateBeatsPerMinute: '152', activeZoneMinutes: '41',
      elevationGainMillimeters: 12034, caloriesKcal: 420, steps: '5100',
      heartRateZoneDurations: { lightTime: '300s', vigorousTime: '1500s' },
    },
  },
};

describe('parse', () => {
  it('reads ids from reconcile and list responses', () => {
    expect(pointId({ dataPointName: 'a/b/c' })).toBe('c');
    expect(pointId({ name: 'x/y' })).toBe('y');
  });

  it('parses an exercise and uses its local date', () => {
    const a = parseExercise(exercise);
    expect(a).toMatchObject({ id: 'run-1', localDate: '2026-11-07', km: 5.01, activeSec: 1830, avgHr: 152, azm: 41, elevationM: 12, hasGps: true });
    expect(a.splits).toEqual([{ km: 1, sec: 300 }]);
    expect(a.zones).toEqual({ light: 300, vigorous: 1500 });
  });

  it('parses main sleep and ignores naps', () => {
    const night = {
      interval: { startTime: '2026-11-06T23:50:00Z', startUtcOffset: '3600s', endTime: '2026-11-07T07:50:00Z', endUtcOffset: '3600s' },
      summary: { minutesAsleep: '480', stagesSummary: [{ type: 'DEEP', minutes: '80' }] },
      metadata: { mainSleep: true },
    };
    expect(parseSleep({ sleep: night })).toMatchObject({ date: '2026-11-07', bedHour: 50 / 60, wakeHour: 8 + 50 / 60, minutes: 480, stages: { DEEP: 80 }, segments: [] });
    expect(parseSleep({ sleep: { ...night, metadata: { mainSleep: false } } })).toBeNull();
  });

  it('parses daily metrics', () => {
    expect(parseDaily('daily-resting-heart-rate', { dailyRestingHeartRate: { date: { year: 2026, month: 11, day: 7 }, beatsPerMinute: '55' } })).toEqual({ date: '2026-11-07', rhr: 55 });
    expect(parseDaily('daily-heart-rate-variability', { dailyHeartRateVariability: { date: { year: 2026, month: 1, day: 2 }, averageHeartRateVariabilityMilliseconds: 72.5 } })).toEqual({ date: '2026-01-02', hrv: 72.5 });
  });

  it('parses TCX with local offsets into UTC', () => {
    const xml = `<Trackpoint><Time>2026-10-06T08:41:58.000+01:00</Time><Position><LatitudeDegrees>50.1</LatitudeDegrees><LongitudeDegrees>10.2</LongitudeDegrees></Position><AltitudeMeters>120.5</AltitudeMeters><DistanceMeters>12.5</DistanceMeters></Trackpoint><Trackpoint><Time>2026-10-06T08:42:00.000+01:00</Time></Trackpoint>`;
    expect(parseTcx(xml)).toEqual([{ tUtc: '2026-10-06T07:41:58.000Z', lat: 50.1, lon: 10.2, ele: 120.5, dist: 12.5 }]);
  });

  it('builds a timeline, joins heart rate and removes pace glitches', () => {
    const start = Date.parse('2026-11-06T17:00:00Z');
    const points = Array.from({ length: 61 }, (_, i) => ({ tUtc: new Date(start + i * 1000).toISOString(), lat: 0, lon: 0, ele: 100, dist: i * 3 }));
    const samples = [{ tUtc: new Date(start + 60000).toISOString(), bpm: 150 }];
    const line = buildTimeline(points, samples);
    expect(line.at(-1)).toEqual({ t: 60, pace: 333, hr: 150, ele: 100 });
    const fast = points.map((p, i) => ({ ...p, dist: i * 10 }));
    expect(buildTimeline(fast, []).at(-1)?.pace).toBeNull();
  });

  it('parses heart rate', () => {
    expect(parseHeartRate({ heartRate: { sampleTime: { physicalTime: '2026-10-06T07:12:54Z' }, beatsPerMinute: '96' } })).toEqual({ tUtc: '2026-10-06T07:12:54.000Z', bpm: 96 });
  });
});
