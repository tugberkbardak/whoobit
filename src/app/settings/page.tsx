import { SettingsForm } from '@/components/SettingsForm';
import { addDays, todayLocal } from '@/lib/dates';
import { db, getProfile } from '@/lib/db';
import { profileWarnings } from '@/lib/profile';
import { highestRunHeartRate, restingHeartRate } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export default function SettingsPage() {
  const d = db();
  const today = todayLocal();
  const stored = getProfile(d);
  // A race that is over is not offered back, so saving other settings never trips the future-date check.
  const profile = { ...stored, race: stored.race && stored.race.date >= today ? stored.race : null };
  return (
    <section>
      <div className="top"><div><span className="sub">{profile.configured ? 'Changes rebuild your plan from today on' : 'Set up your goal and training week to get a plan'}</span><h1>Settings</h1></div></div>
      {profileWarnings(profile).map((w) => <p key={w} className="warning">{w}</p>)}
      <SettingsForm profile={profile} highestHr={highestRunHeartRate(d)} restingHr={restingHeartRate(d, addDays(today, -30))} />
    </section>
  );
}
