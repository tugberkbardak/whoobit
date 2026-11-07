import { describe, expect, it } from 'vitest';
import { deleteKv, getKv, getProfile, openDb, saveProfile, setKv } from './db';
import { parseDuration, profileFromForm, profileWarnings } from './profile';

describe('db', () => {
  it('stores and clears settings', () => {
    const d = openDb(':memory:');
    setKv(d, 'a', '1');
    expect(getKv(d, 'a')).toBe('1');
    deleteKv(d, 'a');
    expect(getKv(d, 'a')).toBeNull();
  });
});

describe('profile', () => {
  const form = (values: Record<string, string>) => {
    const f = new FormData();
    Object.entries({ maxHr: '190', sleepGoalH: '8', runDays: '3', longRunDay: '6', gym1: 'Legs', ...values }).forEach(([k, v]) => f.set(k, v));
    return f;
  };

  it('starts unconfigured and round-trips through the database', () => {
    const d = openDb(':memory:');
    expect(getProfile(d).configured).toBe(false);
    const { profile, errors } = profileFromForm(form({ raceName: 'Spring Marathon', raceDate: '2027-04-11', raceDistance: '42.195', raceGoal: '' }), '2026-12-01');
    expect(errors).toEqual([]);
    saveProfile(d, profile);
    expect(getProfile(d)).toMatchObject({ configured: true, maxHr: 190, sleepGoalMin: 480, gym: [null, 'Legs', null, null, null, null, null], race: { name: 'Spring Marathon', km: 42.195, goalSec: null } });
  });

  it('rejects values out of range and race dates in the past', () => {
    const { errors } = profileFromForm(form({ maxHr: '400', runDays: '9', raceDate: '2026-11-01', raceDistance: 'custom', raceKm: '0', raceGoal: 'soon' }), '2026-12-01');
    expect(errors).toHaveLength(5);
  });

  it('reads goal times and warns about leg day before the long run', () => {
    expect(parseDuration('4:15', 42.195)).toBe(15300);
    expect(parseDuration('45:00', 10)).toBe(2700);
    expect(parseDuration('1:55:30', 21.1)).toBe(6930);
    expect(parseDuration('x', 10)).toBeNull();
    expect(parseDuration('0:00', 10)).toBeNull();
    expect(parseDuration('4:75', 42.195)).toBeNull();
    expect(profileFromForm(form({ raceName: 'R', raceDate: '2027-02-31', raceDistance: '10' }), '2026-12-01').errors).toEqual(['Race date is not a valid date.']);
    expect(profileFromForm(form({ raceName: 'R', raceDate: '2026-12-01', raceDistance: '10' }), '2026-12-01').errors).toEqual([]);
    const { profile } = profileFromForm(form({ gym1: '', gym5: 'Legs' }), '2026-12-01');
    expect(profileWarnings(profile)[0]).toMatch(/Saturday, the day before your long run/);
  });
});
