import { describe, expect, it } from 'vitest';
import { runFeedback } from './feedback';
import { trainingPaces } from './vdot';

const paces = trainingPaces(34); // easy about 6:38–7:20
const run = (km: number, paceSec: number, avgHr: number | null) => ({ km, activeSec: km * paceSec, avgHr });

describe('runFeedback', () => {
  it('flags an easy day run too hard by heart rate', () => {
    const f = runFeedback(run(6, 372, 158), { kind: 'easy', km: 6 }, paces, 190)!;
    expect(f).toMatchObject({ tone: 'warn', title: 'Easy run, run too hard' });
    expect(f.lines).toContain('Heart rate 158 bpm, easy stays under 152.');
  });

  it('accepts a fast pace when heart rate stayed easy', () => {
    expect(runFeedback(run(6, 372, 145), { kind: 'easy', km: 6 }, paces, 190)).toMatchObject({ tone: 'good', title: 'Easy run, as planned' });
  });

  it('judges by pace without heart rate, and notes a short long run', () => {
    expect(runFeedback(run(6, 372, null), { kind: 'easy', km: 6 }, paces, 190)!.tone).toBe('warn');
    expect(runFeedback(run(12, 420, 140), { kind: 'long', km: 16 }, paces, 190)).toMatchObject({ tone: 'warn', title: 'Long run, shorter than planned' });
  });

  it('says so when there is no plan, on rest days, and skips tiny runs', () => {
    expect(runFeedback(run(5, 420, 140), null, paces, 190)).toMatchObject({ tone: 'info', title: 'Easy effort', lines: [expect.stringMatching(/No plan was stored/), expect.anything(), expect.anything()] });
    expect(runFeedback(run(21, 367, 160), null, paces, 190)).toMatchObject({ tone: 'info', title: 'Hard effort' }); // A race nobody planned is not a mistake.
    expect(runFeedback(run(5, 420, 140), { kind: 'rest', km: 0 }, paces, 190)).toMatchObject({ tone: 'warn', title: 'Run on a rest day' });
    expect(runFeedback(run(0.5, 420, 140), null, paces, 190)).toBeNull();
  });
});
