import type { DayView, SleepNight } from './types';
import { fmtDate } from './dates';

// Pure SVG strings ported from spike/mockup.template.html. Text is always escaped.
export const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
export const pace = (s: number) => {
  const whole = Math.round(s);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};
export const dur = (s: number) => {
  const x = Math.round(s);
  const h = Math.floor(x / 3600);
  const m = Math.floor((x % 3600) / 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}` : `${m}:${String(x % 60).padStart(2, '0')}`;
};
export const hm = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;
export const clock = (h: number) => {
  const x = ((h % 24) + 24) % 24;
  const minutes = Math.round(x * 60);
  return `${Math.floor(minutes / 60) % 24}:${String(minutes % 60).padStart(2, '0')}`;
};
export const bandColor = (v: number | null) => (v == null ? 'var(--gap)' : v >= 67 ? 'var(--high)' : v >= 34 ? 'var(--mid)' : 'var(--low)');

const GRID = 'stroke="rgba(255,255,255,.12)" stroke-dasharray="3 4"';

// First line is the tooltip title. ChartTooltip reads this from data-tip.
export const tipText = (...lines: (string | null | undefined | false)[]) => lines.filter(Boolean).join('\n');
const hit = (x: number, y: number, width: number, height: number, text: string) =>
  `<rect class="hit" x="${x}" y="${y}" width="${width}" height="${height}" data-tip="${esc(text)}"/>`;

export function smooth(values: (number | null)[], size = 7): (number | null)[] {
  return values.map((_, i) => {
    const week = values.slice(Math.max(0, i - size + 1), i + 1).filter((v): v is number => v != null);
    return week.length >= 3 ? Math.round((week.reduce((a, b) => a + b, 0) / week.length) * 10) / 10 : null;
  });
}

function roundedAxis(min: number, max: number): number[] {
  for (const step of [1, 2, 5, 10, 20, 25, 50, 100]) {
    const lo = Math.floor(min / step) * step;
    const hi = Math.ceil(max / step) * step;
    if ((hi - lo) / step <= 4) return Array.from({ length: (hi - lo) / step + 1 }, (_, i) => lo + i * step);
  }
  return [min, max];
}

export function ring(value: number | null, max: number, color: string, label: string, suffix = ''): string {
  const r = 44;
  const c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, (value ?? 0) / max));
  return `<div><div class="ring"><svg viewBox="0 0 100 100" role="img" aria-label="${esc(label)}: ${value ?? 'no data'}${esc(suffix)}"><circle cx="50" cy="50" r="${r}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="6"/><circle cx="50" cy="50" r="${r}" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${c * f} ${c}"/></svg><div class="val num"><span>${value ?? '–'}<small>${value == null ? '' : esc(suffix)}</small></span></div></div><div class="ringlabel">${esc(label)}</div></div>`;
}

type Series = { key: string; color: string; width?: number; dots?: boolean };
type LineOptions = {
  label: string; series: Series[]; w?: number; h?: number; yMin?: number; yMax?: number;
  xLabels?: [number, string][]; dash?: number; pad?: [number, number, number, number];
  format?: (value: number) => string;
  tip?: (point: Record<string, unknown>, index: number) => string;
};

export function line(points: Record<string, unknown>[], o: LineOptions): string {
  const { w = 900, h = 210, series, xLabels = [], dash, pad = [12, 26, 24, 34], format = (v: number) => String(Math.round(v)) } = o;
  const [pt, pr, pb, pl] = pad;
  const vals = series.flatMap((s) => points.map((p) => p[s.key])).filter((v): v is number => typeof v === 'number');
  if (!vals.length) return `<p class="note">Not enough data yet.</p>`;
  const lo = o.yMin ?? Math.min(...vals);
  const hi = o.yMax ?? Math.max(...vals);
  const span = hi - lo || 1;
  const x = (i: number) => pl + (i / (points.length - 1 || 1)) * (w - pl - pr);
  const y = (v: number) => pt + (1 - (v - lo) / span) * (h - pt - pb);
  let out = `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(o.label)}">`;
  [lo, lo + span / 2, hi].forEach((v) => { out += `<line x1="${pl}" x2="${w - pr}" y1="${y(v)}" y2="${y(v)}" ${GRID}/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${esc(format(v))}</text>`; });
  if (dash != null) out += `<line x1="${x(dash)}" x2="${x(dash)}" y1="${pt}" y2="${h - pb}" stroke="var(--act)" stroke-dasharray="3 5"/><text x="${x(dash) + 5}" y="${pt + 11}" style="fill:var(--act)">Today</text>`;
  series.forEach((s) => {
    let d = '';
    let on = false;
    points.forEach((p, i) => {
      const v = p[s.key];
      if (typeof v !== 'number') { on = false; return; }
      d += `${on ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
      on = true;
    });
    out += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width ?? 2}" stroke-linejoin="round" stroke-linecap="round"/>`;
    if (s.dots) points.forEach((p, i) => { const v = p[s.key]; if (typeof v === 'number') out += `<circle cx="${x(i)}" cy="${y(v)}" r="3.5" fill="${s.color}"/>`; });
  });
  // Labels at either end hug the plot edge instead of spilling past the viewBox.
  xLabels.forEach(([i, t]) => { const anchor = x(i) - pl < 24 ? 'start' : w - pr - x(i) < 24 ? 'end' : 'middle'; out += `<text x="${x(i)}" y="${h - 5}" text-anchor="${anchor}">${esc(t)}</text>`; });
  if (o.tip) {
    const band = (w - pl - pr) / (points.length - 1 || 1);
    points.forEach((p, i) => { out += hit(x(i) - band / 2, pt, band, h - pt - pb, o.tip!(p, i)); });
  }
  return `${out}</svg>`;
}

export function recoveryBars(days: DayView[]): string {
  const w = 980; const h = 250; const pl = 40; const pb = 26; const pt = 8;
  const step = (w - pl) / days.length; const bw = step * 0.78;
  const y = (v: number) => pt + (1 - v / 100) * (h - pt - pb);
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="Daily recovery">`;
  [0, 33, 67, 100].forEach((v) => { s += `<line x1="${pl}" x2="${w}" y1="${y(v)}" y2="${y(v)}" ${GRID}/><text x="${pl - 8}" y="${y(v) + 4}" text-anchor="end">${v}%</text>`; });
  days.forEach((d, i) => {
    const X = pl + i * step + (step - bw) / 2;
    const v = d.recovery;
    s += v == null
      ? `<rect x="${X}" y="${y(100)}" width="${bw}" height="${y(0) - y(100)}" fill="var(--gap)" opacity=".5"/>`
      : `<rect x="${X}" y="${y(v)}" width="${bw}" height="${y(0) - y(v)}" rx="1" fill="${bandColor(v)}"/>`;
    if ((days.length - 1 - i) % 14 === 0) s += `<text x="${i === days.length - 1 ? w : X + bw / 2}" y="${h - 6}" text-anchor="${i === days.length - 1 ? 'end' : 'middle'}">${esc(fmtDate(d.date))}</text>`;
    s += hit(pl + i * step, pt, step, h - pt - pb, tipText(
      fmtDate(d.date, { weekday: 'short', month: 'short', day: 'numeric' }),
      v == null ? 'Not enough data' : `Recovery ${v}%`,
      d.hrv != null && `HRV ${Math.round(d.hrv)} ms`,
      d.rhr != null && `Resting HR ${d.rhr} bpm`,
      d.sleep && `Sleep ${hm(d.sleep.minutes)}`,
    ));
  });
  return `${s}</svg>`;
}

export function trend(days: { date: string; raw: number | null }[], label: string, unit: string, size: [number, number] = [460, 250]): string {
  const raws = days.flatMap((d) => (d.raw == null ? [] : [d.raw]));
  if (!raws.length) return `<p class="note">Not enough data yet.</p>`;
  const avg = smooth(days.map((d) => d.raw));
  const [w, h] = size; const pl = 34; const pr = 16; const pt = 8; const pb = 26;
  const ticks = roundedAxis(Math.min(...raws), Math.max(...raws));
  const x = (i: number) => pl + (i / (days.length - 1 || 1)) * (w - pl - pr);
  const y = (v: number) => pt + (1 - (v - ticks[0]) / (ticks[ticks.length - 1] - ticks[0] || 1)) * (h - pt - pb);
  const path = (values: (number | null)[]) => {
    let d = '';
    let on = false;
    values.forEach((v, i) => {
      if (v == null) { on = false; return; }
      d += `${on ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
      on = true;
    });
    return d;
  };
  const baseline = raws.reduce((a, b) => a + b, 0) / raws.length;
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(label)}">`;
  ticks.forEach((v) => { s += `<line x1="${pl}" x2="${w - pr}" y1="${y(v)}" y2="${y(v)}" ${GRID}/><text x="${pl - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`; });
  s += `<line x1="${pl}" x2="${w - pr}" y1="${y(baseline)}" y2="${y(baseline)}" stroke="rgba(255,255,255,.4)" stroke-dasharray="6 5"/>`;
  s += `<path d="${path(days.map((d) => d.raw))}" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="1"/>`;
  s += `<path d="${path(avg)}" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
  const last = avg.findLastIndex((v) => v != null);
  if (last >= 0) {
    const value = avg[last] as number;
    s += `<circle cx="${x(last)}" cy="${y(value)}" r="8" fill="#fff" opacity=".2"/><circle cx="${x(last)}" cy="${y(value)}" r="4.5" fill="#fff"/>`;
    s += `<text x="${x(last) - 12}" y="${y(value) - 10}" text-anchor="end" style="fill:var(--text);paint-order:stroke;stroke:var(--card);stroke-width:4px">${Math.round(value)} ${esc(unit)}</text>`;
  }
  days.forEach((d, i) => { if ((days.length - 1 - i) % 30 === 0) s += `<text x="${x(i)}" y="${h - 6}" text-anchor="${i === days.length - 1 ? 'end' : 'middle'}">${esc(fmtDate(d.date))}</text>`; });
  const band = (w - pl - pr) / (days.length - 1 || 1);
  days.forEach((d, i) => {
    s += hit(x(i) - band / 2, pt, band, h - pt - pb, tipText(
      fmtDate(d.date, { weekday: 'short', month: 'short', day: 'numeric' }),
      d.raw == null ? 'No reading' : `${label} ${Math.round(d.raw)} ${unit}`,
      avg[i] != null && `7-day average ${Math.round(avg[i] as number)} ${unit}`,
    ));
  });
  return `${s}</svg>`;
}

export function sleepBars(days: DayView[]): string {
  const w = 900; const h = 250; const pl = 44; const pb = 24; const pt = 8; const top = -3; const bot = 11;
  const step = (w - pl) / days.length; const bw = step * 0.42;
  const y = (v: number) => pt + ((v - top) / (bot - top)) * (h - pt - pb);
  const before = (v: number) => (v > 14 ? v - 24 : v);
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="Bedtime and wake-up">`;
  [-2, 0, 2, 4, 6, 8, 10].forEach((v) => { s += `<line x1="${pl}" x2="${w}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(255,255,255,.06)"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${clock(v)}</text>`; });
  // Dashed lines at your usual (median) bedtime and wake-up, so drift stands out.
  const med = (v: number[]) => { const s2 = [...v].sort((a, b) => a - b); return s2[Math.floor(s2.length / 2)]; };
  const slept = days.flatMap((d) => (d.sleep ? [d.sleep] : []));
  const usual = slept.length ? [[med(slept.map((n) => before(n.bedHour))), 'Usual bedtime'], [med(slept.map((n) => n.wakeHour)), 'Usual wake-up']] as [number, string][] : [];
  usual.forEach(([v]) => { s += `<line x1="${pl}" x2="${w}" y1="${y(v)}" y2="${y(v)}" stroke="var(--sleep)" stroke-dasharray="4 5"/>`; });
  days.forEach((d, i) => {
    const X = pl + i * step + (step - bw) / 2;
    if (d.sleep) {
      const bed = y(before(d.sleep.bedHour));
      s += `<rect x="${X}" y="${bed}" width="${bw}" height="${y(d.sleep.wakeHour) - bed}" rx="${bw / 2}" fill="var(--sleep)"/>`;
      if (days.length <= 14) s += `<text x="${X + bw / 2}" y="${y(d.sleep.wakeHour) + 15}" text-anchor="middle">${esc(hm(d.sleep.minutes))}</text>`;
    } else {
      s += `<rect x="${X}" y="${y(-1)}" width="${bw}" height="${y(8) - y(-1)}" rx="${bw / 2}" fill="none" stroke="var(--dim)" stroke-dasharray="3 4"/>`;
    }
    if (i % Math.ceil(days.length / 9) === 0) s += `<text x="${X + bw / 2}" y="${h - 6}" text-anchor="middle">${esc(fmtDate(d.date))}</text>`;
    s += hit(pl + i * step, pt, step, h - pt - pb, tipText(
      fmtDate(d.date, { weekday: 'short', month: 'short', day: 'numeric' }),
      ...(d.sleep ? [`Bedtime ${clock(d.sleep.bedHour)}`, `Wake-up ${clock(d.sleep.wakeHour)}`, `Asleep ${hm(d.sleep.minutes)}`] : ['No sleep data']),
    ));
  });
  // Labels last with a card-colored outline, so the bars never cover them.
  usual.forEach(([v, t]) => { s += `<text x="${w - 4}" y="${y(v) - 5}" text-anchor="end" style="fill:var(--sleep);pointer-events:none" stroke="var(--card)" stroke-width="4" paint-order="stroke">${esc(t)} ${clock(v)}</text>`; });
  return `${s}</svg>`;
}

const BLUE = ['#10304a', '#155687', '#1e85d4', '#7cc0f0'];
export const ORANGE = ['#3a2416', '#7a4426', '#f0915a', '#f8c3a0'];

// GitHub-style year of days; shades[i] is used below steps[i], the last shade above them all.
export function heatmap(days: { date: string; value: number; lines: (string | null | undefined)[] }[], shades = BLUE, steps = [20, 45, 80], label = 'Activity heatmap'): string {
  const offset = (new Date(`${days[0].date}T12:00:00`).getDay() + 6) % 7;
  const size = 15; const gap = 3;
  const color = (v: number) => (v === 0 ? 'var(--gap)' : shades[steps.findIndex((t) => v < t)] ?? shades.at(-1));
  const weeks = Math.ceil((days.length + offset) / 7);
  const W = 26 + weeks * (size + gap); const H = 7 * (size + gap) + 18;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(label)}">`;
  ['Mon', 'Wed', 'Fri'].forEach((t, i) => { s += `<text x="0" y="${16 + i * 2 * (size + gap) + 11}" style="font-size:9px">${t}</text>`; });
  let month = '';
  days.forEach((d, i) => {
    const p = i + offset; const c = Math.floor(p / 7); const r = p % 7;
    const x = 26 + c * (size + gap); const y = 16 + r * (size + gap);
    const m = fmtDate(d.date, { month: 'short' });
    if (m !== month && r < 3) { s += `<text x="${x}" y="9" style="font-size:9px">${m}</text>`; month = m; }
    s += `<rect class="heat" x="${x}" y="${y}" width="${size}" height="${size}" rx="3.5" fill="${color(d.value)}" data-tip="${esc(tipText(fmtDate(d.date, { weekday: 'short', month: 'short', day: 'numeric' }), ...d.lines))}"/>`;
  });
  return `${s}</svg>`;
}

export function bars(items: { label: string; value: number; tip: string }[], label: string, color = 'var(--load)'): string {
  return stackedBars(items.map((i) => ({ ...i, values: [i.value] })), [color], label);
}

// Each item's values stack bottom up in the order of colors.
export function stackedBars(items: { label: string; values: number[]; tip: string; mark?: number | null }[], colors: string[], label: string, w = 460, h = 220): string {
  if (!items.length) return `<p class="note">Not enough data yet.</p>`; const pl = 30; const pt = 8; const pb = 26;
  const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  const ticks = roundedAxis(0, Math.max(1, ...items.map((i) => Math.max(sum(i.values), i.mark ?? 0))));
  const top = ticks[ticks.length - 1];
  const step = (w - pl) / items.length; const bw = Math.max(2, step * 0.7);
  const y = (v: number) => pt + (1 - v / top) * (h - pt - pb);
  const every = Math.ceil(items.length / 7);
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(label)}">`;
  ticks.forEach((v) => { s += `<line x1="${pl}" x2="${w}" y1="${y(v)}" y2="${y(v)}" ${GRID}/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`; });
  items.forEach((item, i) => {
    const X = pl + i * step + (step - bw) / 2;
    let base = 0;
    item.values.forEach((v, k) => {
      if (v > 0) s += `<rect x="${X}" y="${y(base + v)}" width="${bw}" height="${y(base) - y(base + v)}" rx="${colors.length > 1 ? 1 : 2}" fill="${colors[k]}"/>`;
      base += v;
    });
    if (item.mark != null) s += `<line x1="${X - 2}" x2="${X + bw + 2}" y1="${y(item.mark)}" y2="${y(item.mark)}" stroke="var(--text)" stroke-width="2" stroke-linecap="round"/>`;
    if (i % every === 0) s += `<text x="${X + bw / 2}" y="${h - 6}" text-anchor="middle">${esc(item.label)}</text>`;
    s += hit(pl + i * step, pt, step, h - pt - pb, item.tip);
  });
  return `${s}</svg>`;
}

// Small route outline, like a run list thumbnail. Longitude is scaled by cos(latitude) so shapes keep their proportions.
export function routeThumb(points: [number, number][], size = 44): string {
  if (points.length < 2) return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"></svg>`;
  const k = Math.cos((points[0][0] * Math.PI) / 180);
  const xs = points.map(([, lon]) => lon * k);
  const ys = points.map(([lat]) => -lat);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const pad = 4;
  const scale = (size - 2 * pad) / Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0, 1e-9);
  const ox = (size - (Math.max(...xs) - x0) * scale) / 2;
  const oy = (size - (Math.max(...ys) - y0) * scale) / 2;
  const d = xs.map((x, i) => `${i ? 'L' : 'M'}${(ox + (x - x0) * scale).toFixed(1)} ${(oy + (ys[i] - y0) * scale).toFixed(1)}`).join('');
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"><path d="${d}" fill="none" stroke="var(--act)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

export const PHASE_COLORS: Record<string, string> = { recovery: '#737373', base: 'var(--load)', build: 'var(--act)', peak: 'var(--mid)', taper: 'var(--sleep)', '': '#404040' };
export const PHASE_NAMES: Record<string, string> = { recovery: 'Recovery', base: 'Base', build: 'Build', peak: 'Peak', taper: 'Taper', '': 'Before plan' };
export type RoadWeek = { start: string; phase: string; planned: number; done: number; long: number; past: boolean; current: boolean; race?: string };

// Weekly volume on the road to a race: outlined bars are the plan, filled bars what was run, the strip below is the phase.
export function roadChart(weeks: RoadWeek[]): string {
  if (!weeks.length) return `<p class="note">No plan yet.</p>`;
  const w = 980; const h = 250; const pl = 34; const pt = 10; const pb = 52;
  const ticks = roundedAxis(0, Math.max(10, ...weeks.map((x) => Math.max(x.planned, x.done))));
  const top = ticks[ticks.length - 1];
  const step = (w - pl) / weeks.length; const bw = Math.max(4, step * 0.62);
  const y = (v: number) => pt + (1 - v / top) * (h - pt - pb);
  const base = y(0);
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="Weekly distance, planned and done, with training phases">`;
  ticks.forEach((v) => { s += `<line x1="${pl}" x2="${w}" y1="${y(v)}" y2="${y(v)}" ${GRID}/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`; });
  let month = '';
  weeks.forEach((wk, i) => {
    const X = pl + i * step + (step - bw) / 2;
    const color = PHASE_COLORS[wk.phase] ?? PHASE_COLORS[''];
    if (wk.current) s += `<rect x="${pl + i * step}" y="${pt}" width="${step}" height="${base - pt}" fill="rgba(255,255,255,.04)"/>`;
    if (wk.planned > 0 && !wk.past) s += `<rect x="${X + 0.75}" y="${y(wk.planned) + 0.75}" width="${bw - 1.5}" height="${Math.max(0, base - y(wk.planned) - 1.5)}" rx="3" fill="${color}" fill-opacity=".14" stroke="${color}" stroke-width="1.5" stroke-dasharray="4 3"/>`;
    if (wk.done > 0) s += `<rect x="${X}" y="${y(wk.done)}" width="${bw}" height="${base - y(wk.done)}" rx="3" fill="${color}"/>`;
    const edge = i === weeks.length - 1 ? ['end', X + bw] : i === 0 ? ['start', X] : ['middle', X + bw / 2];
    if (wk.race) s += `<text x="${edge[1]}" y="${y(Math.max(wk.planned, wk.done)) - 6}" text-anchor="${edge[0]}" style="fill:var(--text);font-weight:600">${esc(wk.race)}</text>`;
    s += `<rect x="${pl + i * step}" y="${base + 8}" width="${step - 1}" height="7" fill="${color}"/>`;
    const m = fmtDate(wk.start, { month: 'short' });
    if (m !== month) { s += `<text x="${pl + i * step}" y="${h - 6}">${esc(m)}</text>`; month = m; }
    if (wk.current) s += `<text x="${pl + i * step + step / 2}" y="${pt + 12}" text-anchor="middle" style="fill:var(--text)">Now</text>`;
    s += hit(pl + i * step, pt, step, h - pt - 16, tipText(
      `Week of ${fmtDate(wk.start)}`, PHASE_NAMES[wk.phase] ?? '',
      !wk.past && wk.planned ? `Planned ${wk.planned.toFixed(1)} km` : null,
      wk.past || wk.current ? `Run ${wk.done.toFixed(1)} km` : null,
      wk.long ? `Long run ${wk.long} km` : null, wk.race ? `Race: ${wk.race}` : null,
    ));
  });
  // Phase names sit over the middle of each run of weeks with the same phase.
  for (let i = 0; i < weeks.length;) {
    let j = i;
    while (j + 1 < weeks.length && weeks[j + 1].phase === weeks[i].phase) j++;
    if ((j - i + 1) * step > 46) s += `<text x="${pl + ((i + j + 1) / 2) * step}" y="${base + 30}" text-anchor="middle" style="font-size:10px">${esc(PHASE_NAMES[weeks[i].phase] ?? '')}</text>`;
    i = j + 1;
  }
  return `${s}</svg>`;
}

// Elevation along the whole run by distance, with the selected stretch shaded. Points are evenly spaced in distance.
export function elevationProfile(points: { d: number; e: number | null }[], from?: number, to?: number, h = 120, w = 900): string {
  const vals = points.flatMap((p) => (p.e == null ? [] : [p.e]));
  if (vals.length < 2) return `<p class="note">No elevation data.</p>`;
  const pl = 34; const pr = 8; const pt = 8; const pb = 20;
  const lo = Math.floor(Math.min(...vals) - 2); const hi = Math.ceil(Math.max(...vals) + 2);
  const total = points.at(-1)!.d || 1;
  const x = (d: number) => pl + (d / total) * (w - pl - pr);
  const y = (v: number) => pt + (1 - (v - lo) / (hi - lo || 1)) * (h - pt - pb);
  const line = points.filter((p) => p.e != null).map((p, i) => `${i ? 'L' : 'M'}${x(p.d).toFixed(1)} ${y(p.e!).toFixed(1)}`).join('');
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="Elevation profile">`;
  if (from != null && to != null) s += `<rect x="${x(from)}" y="${pt}" width="${Math.max(2, x(to) - x(from))}" height="${h - pt - pb}" fill="rgba(71,207,121,.16)"/><line x1="${x(from)}" x2="${x(from)}" y1="${pt}" y2="${h - pb}" stroke="var(--act)"/><line x1="${x(to)}" x2="${x(to)}" y1="${pt}" y2="${h - pb}" stroke="var(--act)"/>`;
  [lo, hi].forEach((v) => { s += `<text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`; });
  s += `<path d="${line}L${x(total)} ${h - pb}L${pl} ${h - pb}Z" fill="var(--sleep)" fill-opacity=".22"/><path d="${line}" fill="none" stroke="var(--sleep)" stroke-width="1.6"/>`;
  for (let km = 0; km <= total / 1000; km += total > 15000 ? 5 : total > 6000 ? 2 : 1) s += `<text x="${x(km * 1000)}" y="${h - 5}" text-anchor="middle">${km} km</text>`;
  return `${s}</svg>`;
}

// Heart rate zones 1 to 5 and best-effort ranks, shared by the run pages and the split dialog.
export const ZONE_COLORS = ['var(--rec)', 'var(--load)', 'var(--act)', 'var(--mid)', 'var(--low)'];
export const ZONE_NAMES = ['Warm up', 'Easy', 'Aerobic', 'Threshold', 'Maximum'];
export const RANK = ['', 'PR', '2nd', '3rd'];

export const STAGE_COLORS: Record<string, string> = { AWAKE: '#f28c6b', REM: '#a78bfa', LIGHT: '#6ea8fe', DEEP: '#3b5bdb' };
export const STAGE_NAMES: Record<string, string> = { AWAKE: 'Awake', REM: 'REM', LIGHT: 'Light', DEEP: 'Deep' };
const LANES = ['AWAKE', 'REM', 'LIGHT', 'DEEP'];

// Sleep stages through the night as lanes (a hypnogram), with overnight heart rate below on the same clock.
export function hypnogram(night: SleepNight, rhr: number | null): string {
  const segs = night.segments ?? [];
  if (!segs.length) return `<p class="note">No stage timeline for this night.</p>`;
  const hr = night.hr ?? [];
  const w = 980; const pl = 52; const pr = 10; const laneH = 34; const top = 6;
  const hrH = hr.length ? 96 : 0; const gap = hr.length ? 18 : 0; const axis = 22;
  const h = top + laneH * 4 + gap + hrH + axis;
  const total = Math.max(...segs.map((x) => x.e), night.inBedMin ?? 0) || 1;
  const x = (m: number) => pl + (m / total) * (w - pl - pr);
  const laneY = (stage: string) => top + LANES.indexOf(stage) * laneH;
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="Sleep stages through the night">`;
  LANES.forEach((st) => { s += `<rect x="${pl}" y="${laneY(st)}" width="${w - pl - pr}" height="${laneH}" fill="rgba(255,255,255,${LANES.indexOf(st) % 2 ? '.02' : '.035'})"/><text x="${pl - 8}" y="${laneY(st) + laneH / 2 + 4}" text-anchor="end">${STAGE_NAMES[st]}</text>`; });
  segs.forEach((seg, i) => {
    const prev = segs[i - 1];
    if (prev && LANES.includes(prev.stage) && LANES.includes(seg.stage)) s += `<line x1="${x(seg.s)}" x2="${x(seg.s)}" y1="${laneY(prev.stage) + laneH / 2}" y2="${laneY(seg.stage) + laneH / 2}" stroke="rgba(255,255,255,.22)"/>`;
  });
  segs.forEach((seg) => {
    if (!LANES.includes(seg.stage)) return;
    const X = x(seg.s); const W = Math.max(1.5, x(seg.e) - X);
    s += `<rect x="${X}" y="${laneY(seg.stage) + 7}" width="${W}" height="${laneH - 14}" rx="3" fill="${STAGE_COLORS[seg.stage]}" data-tip="${esc(tipText(STAGE_NAMES[seg.stage], `${clock(night.bedHour + seg.s / 60)} to ${clock(night.bedHour + seg.e / 60)}`, `${seg.e - seg.s} min`))}" class="seg"/>`;
  });
  if (hr.length) {
    const y0 = top + laneH * 4 + gap;
    const vals = hr.map(([, v]) => v);
    const lo = Math.floor(Math.min(...vals, rhr ?? Infinity) - 2); const hi = Math.ceil(Math.max(...vals) + 2);
    const y = (v: number) => y0 + (1 - (v - lo) / (hi - lo || 1)) * hrH;
    s += `<text x="${pl - 8}" y="${y0 + 10}" text-anchor="end">${hi}</text><text x="${pl - 8}" y="${y0 + hrH}" text-anchor="end">${lo}</text><text x="${pl - 8}" y="${y0 + hrH / 2 + 4}" text-anchor="end" style="fill:var(--low)">bpm</text>`;
    if (rhr != null) s += `<line x1="${pl}" x2="${w - pr}" y1="${y(rhr)}" y2="${y(rhr)}" stroke="rgba(255,255,255,.35)" stroke-dasharray="4 5"/><text x="${w - pr}" y="${y(rhr) - 5}" text-anchor="end">Resting ${Math.round(rhr)}</text>`;
    s += `<path d="${hr.map(([m, v], i) => `${i ? 'L' : 'M'}${x(m + 2.5).toFixed(1)} ${y(v).toFixed(1)}`).join('')}" fill="none" stroke="var(--low)" stroke-width="1.8" stroke-linejoin="round"/>`;
    const [lm, lv] = hr.reduce((a, b) => (b[1] < a[1] ? b : a));
    s += `<circle cx="${x(lm + 2.5)}" cy="${y(lv)}" r="4" fill="var(--low)"/><text x="${x(lm + 2.5)}" y="${y(lv) + 16}" text-anchor="middle" style="fill:var(--text)">Low ${Math.round(lv)} at ${clock(night.bedHour + lm / 60)}</text>`;
    const band = (w - pl - pr) / hr.length;
    hr.forEach(([m, v]) => { s += hit(x(m + 2.5) - band / 2, y0, band, hrH, tipText(clock(night.bedHour + m / 60), `Heart rate ${Math.round(v)} bpm`)); });
  }
  const first = Math.ceil(night.bedHour) - night.bedHour;
  for (let hour = first; hour * 60 <= total; hour += 1) s += `<text x="${x(hour * 60)}" y="${h - 6}" text-anchor="middle">${clock(night.bedHour + hour)}</text>`;
  return `${s}</svg>`;
}
