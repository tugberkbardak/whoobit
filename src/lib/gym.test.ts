import { describe, expect, it } from 'vitest';
import { openDb, setKv } from './db';
import { gymLoad, labelSessions, plannedGymLoad } from './gym';
import { dailyLoad, dailyLog, gymSessions, setGymLabel } from './queries';

describe('gym load', () => {
  it('counts by duration when heart rate stays low, legs heavier', () => {
    expect(gymLoad(60, 0, 'Push')).toBe(36);
    expect(gymLoad(60, 0, 'Legs')).toBe(54);
    expect(gymLoad(60, 0, 'Legs (light)')).toBe(36);
    expect(gymLoad(30, 50, 'Push')).toBe(50); // A hard circuit keeps its heart rate load.
  });

  it('plans leg day 1.5 times a usual session', () => {
    expect([plannedGymLoad(36, null), plannedGymLoad(36, 'Pull'), plannedGymLoad(36, 'Lower body')]).toEqual([0, 36, 54]);
  });
});

describe('labelSessions', () => {
  const s = (id: string, date: string) => ({ id, date });
  it('uses your label, then the plan, then a missed day moved forward, then Gym', () => {
    const planned = { '2026-03-02': 'Push', '2026-03-03': 'Legs (light)', '2026-03-06': 'Pull' };
    const out = labelSessions([s('a', '2026-03-02'), s('b', '2026-03-04'), s('c', '2026-03-05'), s('d', '2026-03-06')], planned, { d: 'Arms' });
    expect(out.map((x) => [x.id, x.label, x.auto])).toEqual([['a', 'Push', true], ['b', 'Legs', true], ['c', 'Gym', true], ['d', 'Arms', false]]);
  });

  it('moves a missed day only once and only 2 days', () => {
    const out = labelSessions([s('a', '2026-03-04'), s('b', '2026-03-05')], { '2026-03-03': 'Legs', '2026-03-01': 'Pull' }, {});
    expect(out.map((x) => x.label)).toEqual(['Legs', 'Gym']);
  });
});

describe('gym in the database', () => {
  const setup = () => {
    const d = openDb(':memory:');
    const insert = d.prepare(`INSERT INTO activities VALUES (?, ?, 'e', ?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, 0, '[]', '{}', 0)`);
    insert.run('lift', '2026-03-03T17:00:00Z', '2026-03-03', 'STRENGTH_TRAINING', 'Strength training', 0, 3600, 100, 0);
    insert.run('run', '2026-03-03T07:00:00Z', '2026-03-03', 'RUNNING', 'Run', 6, 2100, 150, 40);
    d.prepare(`INSERT INTO plan_history (date, kind, label, km, expected_load, gym) VALUES ('2026-03-03', 'easy', 'Easy run', 6, 80, 'Legs')`).run();
    return d;
  };

  it('labels sessions from the plan and counts their load by duration', () => {
    const d = setup();
    expect(gymSessions(d)).toMatchObject([{ id: 'lift', label: 'Legs', minutes: 60, load: 54 }]);
    expect(dailyLoad(d)).toEqual({ '2026-03-03': 40 + 54 });
    expect(dailyLog(d, '2026-03-01')['2026-03-03']).toMatchObject({ km: 6, load: 94, gymMin: 60, gym: 'Legs' });
  });

  it('keeps a label you pick until you reset it', () => {
    const d = setup();
    setGymLabel(d, 'lift', 'Push');
    expect(gymSessions(d)[0]).toMatchObject({ label: 'Push', auto: false, load: 36 });
    setGymLabel(d, 'lift', null);
    expect(gymSessions(d)[0]).toMatchObject({ label: 'Legs', auto: true });
  });

  it('uses the gym week in Settings for days before the plan was stored', () => {
    const d = setup();
    setKv(d, 'profile', JSON.stringify({ gym: ['Push', 'Pull', null, null, null, null, null] }));
    d.prepare(`INSERT INTO activities VALUES ('mon', '2026-03-02T17:00:00Z', 'e', '2026-03-02', 'STRENGTH_TRAINING', 'Strength training', 0, 3600, 100, 0, 0, NULL, NULL, 0, '[]', '{}', 0)`).run();
    expect(gymSessions(d).map((s) => [s.id, s.label])).toEqual([['mon', 'Push'], ['lift', 'Legs']]);
  });
});
