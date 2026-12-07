export type Split = { km: number; sec: number };

export type Activity = {
  id: string; startUtc: string; endUtc: string; localDate: string; type: string; name: string;
  km: number; activeSec: number; avgHr: number | null; azm: number; elevationM: number;
  calories: number | null; steps: number | null; hasGps: boolean; splits: Split[];
  zones: Record<string, number>; duplicate: boolean;
};

export type RoutePoint = { tUtc: string; lat: number; lon: number; ele: number | null; dist: number };
export type HrSample = { tUtc: string; bpm: number };
export type TimelinePoint = { t: number; pace: number | null; hr: number | null; ele: number | null };

export type SleepStage = 'AWAKE' | 'LIGHT' | 'DEEP' | 'REM';
// s and e are minutes from the start of the night.
export type SleepSegment = { s: number; e: number; stage: SleepStage };
export type SleepNight = {
  date: string; bedHour: number; wakeHour: number; minutes: number; stages: Record<string, number>;
  startUtc?: string; endUtc?: string; inBedMin?: number | null; awakeMin?: number | null; awakenings?: number | null;
  segments?: SleepSegment[]; hrLow?: number | null; hrAvg?: number | null; hr?: [number, number][];
};

export type DailyMetric = {
  date: string; rhr?: number; hrv?: number; vo2?: number; spo2?: number; tempDelta?: number;
};

export type DayView = {
  date: string; hrv: number | null; rhr: number | null; vo2: number | null; spo2: number | null; tempDelta?: number | null;
  sleep: SleepNight | null; recovery: number | null;
};

export type PlanKind = 'rest' | 'easy' | 'steady' | 'long' | 'race';
export type Phase = 'recovery' | 'base' | 'build' | 'peak' | 'taper';
export type PlanSession = {
  date: string; kind: PlanKind; label: string; km: number; expectedLoad: number; gym: string | null;
  detail?: string; phase?: Phase | ''; buildKm?: number | null; weekKm?: number; overridden?: boolean;
};
export type DayLog = { km: number; load: number; workouts: string; gymMin: number; gym: string | null };
export type GymDone = { label: string; min: number };
export type AdjustedSession = PlanSession & { changed: boolean; reason: string; actual: DayLog | null; past: boolean; gymDone: GymDone | null };
export type FitnessPoint = { date: string; ctl: number; atl: number; form: number; future: boolean };
