'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { dur, elevationProfile, line, pace, tipText, ZONE_COLORS, ZONE_NAMES } from '@/lib/charts';
import { indexAt, metersAtTime, resample, segmentStats, type SegmentStats, type Track } from '@/lib/track';
import type { TimelinePoint } from '@/lib/types';
import { RouteMap } from './RouteMap';
import { Svg } from './Svg';
import { Timeline } from './Timeline';

type Selection = { from: number; to: number; label: string; split?: number };
const km = (m: number) => (m / 1000).toFixed(2);

export function ZoneBar({ zones }: { zones: number[] }) {
  const total = zones.reduce((a, b) => a + b, 0);
  if (!total) return <p className="note">No heart rate for this stretch.</p>;
  return (
    <>
      <div className="stages">{zones.map((z, i) => <i key={i} style={{ flex: z, background: ZONE_COLORS[i] }} data-tip={tipText(`Zone ${i + 1} · ${ZONE_NAMES[i]}`, `${dur(z)}`, `${Math.round((z / total) * 100)}%`)} />)}</div>
      <div className="zonelegend">{zones.map((z, i) => <span key={i}><i className="dot" style={{ background: ZONE_COLORS[i] }} />Z{i + 1} {Math.round((z / total) * 100)}%</span>)}</div>
    </>
  );
}

function Stats({ s }: { s: SegmentStats }) {
  const items: [string, string, string?][] = [
    ['Distance', `${km(s.meters)} km`],
    ['Time', dur(s.sec), s.elapsed - s.sec > 5 ? `${dur(s.elapsed)} with stops` : undefined],
    ['Pace', s.pace ? `${pace(s.pace)} /km` : '–'],
    ['Grade adjusted', s.gap ? `${pace(s.gap)} /km` : '–', 'Pace on flat ground for the same effort (Minetti 2002)'],
    ['Elevation', `+${Math.round(s.gain)} / −${Math.round(s.loss)} m`],
    ['Heart rate', s.avgHr ? `${s.avgHr} avg · ${s.maxHr} max` : '–'],
  ];
  return <div className="segstats">{items.map(([label, value, tip]) => <div key={label} data-tip={tip}><span>{label}</span><b className="num">{value}</b>{tip && label === 'Time' && <small>{tip}</small>}</div>)}</div>;
}

function SplitDialog({ track, sel, maxHr, gainScale, splits, onClose, onPick }: {
  track: Track; sel: Selection; maxHr: number; gainScale: number; splits: SegmentStats[]; onClose: () => void; onPick: (s: Selection) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  const stats = useMemo(() => {
    if (sel.split != null) return splits[sel.split];
    const s = segmentStats(track, sel.from, sel.to, maxHr);
    return { ...s, gain: s.gain * gainScale, loss: s.loss * gainScale };
  }, [track, sel, maxHr, gainScale, splits]);
  const route = useMemo(() => track.lat.map((lat, i): [number, number] => [lat, track.lon[i]]).filter((_, i) => i % 2 === 0), [track]);
  const highlight = useMemo(() => {
    const a = indexAt(track, sel.from); const b = indexAt(track, sel.to);
    return track.lat.slice(a, b + 1).map((lat, i): [number, number] => [lat, track.lon[a + i]]);
  }, [track, sel]);
  const whole = useMemo(() => resample(track, 0, track.d.at(-1) ?? 0, 300), [track]);
  const part = resample(track, sel.from, sel.to, 120);
  const labels: [number, string][] = [[0, `${km(sel.from)} km`], [part.length - 1, `${km(sel.to)} km`]];
  const chart = (key: 'e' | 'hr' | 'pace', label: string, color: string, format?: (v: number) => string) =>
    line(part.map((p) => ({ ...p, pace: p.pace == null ? null : -p.pace })), { label, w: 330, h: 140, pad: [8, 8, 20, 38], series: [{ key, color, width: 2 }], xLabels: labels, format,
      tip: (p) => tipText(`${km(Number(p.d))} km`, p.e != null && `Elevation ${Math.round(Number(p.e))} m`, p.hr != null && `Heart rate ${p.hr} bpm`, p.pace != null && `Pace ${pace(Math.abs(Number(p.pace)))}/km`) });
  const go = (k: number) => { if (sel.split != null && splits[k]) onPick({ from: splits[k].fromM, to: splits[k].toM, label: splitName(splits, k), split: k }); };
  return (
    <dialog ref={dialog} className="modal" aria-labelledby="seg-title" onClose={onClose}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft') go((sel.split ?? 0) - 1); if (e.key === 'ArrowRight') go((sel.split ?? -2) + 1); }}>
      <div className="modaltop">
        <div><h2 id="seg-title" className="modalhead">{sel.label}</h2><span className="sub">{km(sel.from)} to {km(sel.to)} km of {km(track.d.at(-1) ?? 0)} km</span></div>
        <div className="modalnav">
          {sel.split != null && <>
            <button type="button" className="ghost sm" disabled={sel.split === 0} onClick={() => go(sel.split! - 1)} aria-label="Previous split">←</button>
            <button type="button" className="ghost sm" disabled={sel.split === splits.length - 1} onClick={() => go(sel.split! + 1)} aria-label="Next split">→</button>
          </>}
          <button type="button" className="ghost sm" onClick={() => dialog.current?.close()} aria-label="Close">✕</button>
        </div>
      </div>
      <Stats s={stats} />
      <div className="segbody">
        <div><RouteMap points={route} highlight={highlight} className="segmap" /></div>
        <div>
          <div className="sub">Where in the run</div>
          <Svg html={elevationProfile(whole, sel.from, sel.to, 150, 440)} />
          <div className="sub" style={{ marginTop: 8 }}>Heart rate zones</div>
          <ZoneBar zones={stats.zones} />
        </div>
      </div>
      <div className="grid g3 segcharts">
        <div><div className="sub">Pace</div><Svg html={chart('pace', 'Pace', 'var(--act)', (v) => pace(Math.abs(v)))} /></div>
        <div><div className="sub">Heart rate</div><Svg html={chart('hr', 'Heart rate', 'var(--low)')} /></div>
        <div><div className="sub">Elevation</div><Svg html={chart('e', 'Elevation', 'var(--sleep)')} /></div>
      </div>
    </dialog>
  );
}

const splitName = (splits: SegmentStats[], i: number) => (splits[i].meters >= 990 ? `Kilometer ${i + 1}` : `Last ${Math.round(splits[i].meters)} m`);

export function RunAnalysis({ track, splits, maxHr, gainScale, timeline }: { track: Track; splits: SegmentStats[]; maxHr: number; gainScale: number; timeline: TimelinePoint[] }) {
  const [sel, setSel] = useState<Selection | null>(null);
  const [range, setRange] = useState({ from: '', to: '' });
  const total = track.d.at(-1) ?? 0;
  const paces = splits.filter((s) => s.meters >= 500 && s.pace).map((s) => s.pace!);
  const fastest = Math.min(...paces); const slowest = Math.max(...paces);
  const pick = (i: number) => setSel({ from: splits[i].fromM, to: splits[i].toM, label: splitName(splits, i), split: i });
  const custom = () => {
    const a = Number(range.from) * 1000; const b = Number(range.to) * 1000;
    if (Number.isFinite(a) && Number.isFinite(b) && b - a >= 100 && a >= 0 && b <= total + 1) setSel({ from: a, to: b, label: 'Your selection' });
  };
  return (
    <>
      <div className="card stack">
        <h2 className="caps"><span>Splits</span><span>Click a kilometer to analyze it</span></h2>
        <div className="splittable">
          <div className="splitrow head" aria-hidden="true"><span>Km</span><span>Pace</span><span /><span className="opt">GAP</span><span>Elev</span><span className="opt">HR</span></div>
          {splits.map((s, i) => (
            <button type="button" className="splitrow" key={i} onClick={() => pick(i)}>
              <span>{s.meters >= 990 ? i + 1 : km(s.meters)}</span>
              <b className="num">{s.pace ? pace(s.pace) : '–'}</b>
              <span className="track"><i style={{ width: `${s.pace && s.meters >= 500 ? 100 - ((s.pace - fastest) / (slowest - fastest + 1)) * 65 : 30}%`, background: s.pace === fastest ? 'var(--act)' : undefined }} /></span>
              <span className="num opt">{s.gap ? pace(s.gap) : '–'}</span>
              <span className="num">{s.gain >= 0.5 ? `+${Math.round(s.gain)}` : '0'}{s.loss >= 0.5 ? ` −${Math.round(s.loss)}` : ''}</span>
              <span className="num opt">{s.avgHr ?? '–'}</span>
            </button>
          ))}
        </div>
        <div className="rangeform">
          <span className="sub">Or pick your own stretch</span>
          <label>From km<input type="number" min="0" max={km(total)} step="0.01" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
          <label>To km<input type="number" min="0" max={km(total)} step="0.01" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
          <button type="button" className="primary" onClick={custom} disabled={!(Number(range.to) * 1000 - Number(range.from) * 1000 >= 100)}>Analyze</button>
        </div>
      </div>
      <div className="card stack">
        <h2 className="caps"><span>Timeline</span><span>Drag to analyze a stretch</span></h2>
        <Timeline points={timeline} onSelect={(a, b) => setSel({ from: metersAtTime(track, a), to: metersAtTime(track, b), label: `${dur(a)} to ${dur(b)}` })} />
      </div>
      {sel && <SplitDialog track={track} sel={sel} maxHr={maxHr} gainScale={gainScale} splits={splits} onClose={() => setSel(null)} onPick={setSel} />}
    </>
  );
}
