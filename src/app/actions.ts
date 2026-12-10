'use server';
import { revalidatePath } from 'next/cache';
import { todayLocal } from '@/lib/dates';
import { db, deleteKv, saveProfile } from '@/lib/db';
import { refreshBestEfforts } from '@/lib/efforts';
import { clientFromForm, saveClient } from '@/lib/google';
import { PLAN_KINDS, setOverride } from '@/lib/plan';
import { KIND_NAMES, PAIN_AREAS, profileFromForm } from '@/lib/profile';
import { isGymActivity, isRunActivity, setGymLabel, setRunFeel } from '@/lib/queries';
import type { PlanKind } from '@/lib/types';

// Server actions are plain POST endpoints, so every field is validated here. proxy.ts limits callers to localhost.
export type FormState = { ok: boolean; errors: string[] };

export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  const { profile, errors } = profileFromForm(form, todayLocal());
  if (errors.length) return { ok: false, errors };
  saveProfile(db(), profile);
  refreshBestEfforts(db(), profile.maxHr); // The GPS-noise check in best efforts depends on max heart rate.
  revalidatePath('/', 'layout');
  return { ok: true, errors: [] };
}

export async function savePlanDay(_: FormState, form: FormData): Promise<FormState> {
  const date = String(form.get('date') ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < todayLocal()) return { ok: false, errors: ['Only today and later days can be changed.'] };
  if (form.get('intent') === 'reset') {
    setOverride(db(), date, null);
  } else {
    const kind = String(form.get('kind')) as PlanKind;
    const km = kind === 'rest' ? 0 : Number(form.get('km'));
    const label = String(form.get('label') ?? '').trim().slice(0, 60);
    const errors = [
      !PLAN_KINDS.includes(kind) && 'Pick a session type.',
      (!Number.isFinite(km) || km < 0 || km > 60) && 'Distance must be between 0 and 60 km.',
      kind !== 'rest' && km === 0 && 'A run needs a distance.',
    ].filter((e): e is string => Boolean(e));
    if (errors.length) return { ok: false, errors };
    setOverride(db(), date, { kind, km, label: label || KIND_NAMES[kind] });
  }
  revalidatePath('/', 'layout');
  return { ok: true, errors: [] };
}

// An empty label goes back to the automatic one.
export async function saveGymLabel(form: FormData): Promise<void> {
  const id = String(form.get('id') ?? '');
  const label = String(form.get('label') ?? '').trim().slice(0, 40);
  if (!isGymActivity(db(), id)) return;
  setGymLabel(db(), id, label || null);
  revalidatePath('/', 'layout');
}

export async function saveGoogleClient(_: FormState, form: FormData): Promise<FormState> {
  const { client, errors } = clientFromForm(form);
  if (errors.length) return { ok: false, errors };
  saveClient(client);
  deleteKv(db(), 'google_tokens'); // A sign-in belongs to the old client, so connect again with the new one.
  revalidatePath('/', 'layout');
  return { ok: true, errors: [] };
}

// How a run felt and where it hurt. Pain in the last 3 days turns hard runs easy (metrics.adjustSession).
export async function saveRunFeel(form: FormData): Promise<void> {
  const id = String(form.get('id') ?? '');
  const feel = Number(form.get('feel'));
  const date = isRunActivity(db(), id);
  if (!date || !Number.isInteger(feel) || feel < 1 || feel > 5) return;
  const pain = form.getAll('pain').map(String).filter((p) => PAIN_AREAS.includes(p));
  setRunFeel(db(), id, date, { feel, pain });
  revalidatePath('/', 'layout');
}
