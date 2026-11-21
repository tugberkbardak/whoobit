'use client';
import { useMemo, useRef, useState, type PointerEvent } from 'react';
import { dur, line, pace } from '@/lib/charts';
import type { TimelinePoint } from '@/lib/types';
import { Svg } from './Svg';

const PAD: [number, number, number, number] = [8, 6, 4, 34];

// Pace, heart rate and elevation over time. Drag across it to pick a stretch; onSelect gets elapsed seconds.
export function Timeline({ points, onSelect }: { points: TimelinePoint[]; onSelect?: (fromSec: number, toSec: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState<{ x: number; point: TimelinePoint } | null>(null);
  const [drag, setDrag] = useState<{ a: number; b: number; done: boolean } | null>(null);
  // The three charts depend only on the points, so moving the cursor does not redraw them.
  const svgs = useMemo(() => {
    const paced = points.map((p) => ({ ...p, invertedPace: p.pace == null ? null : -p.pace }));
    const charts: [string, Record<string, unknown>[], string, string, ((v: number) => string)?][] = [
      ['Pace', paced, 'invertedPace', 'var(--act)', (v) => pace(Math.abs(v))],
      ['Heart rate', points, 'hr', 'var(--low)'],
      ['Elevation', points, 'ele', 'var(--sleep)'],
    ];
    return charts.map(([label, data, key, color, format]) => [label, line(data, { label, w: 980, h: 92, pad: PAD, series: [{ key, color }], format })] as const);
  }, [points]);
  if (points.length < 2) return <p className="note">No timeline data for this activity.</p>;
  const frame = () => {
    const r = box.current!.getBoundingClientRect();
    const left = (r.width * 34) / 980;
    return { r, left, inner: r.width - left - (r.width * 6) / 980 };
  };
  const fraction = (clientX: number) => { const { r, left, inner } = frame(); return Math.max(0, Math.min(1, (clientX - r.left - left) / inner)); };
  const at = (f: number) => points[Math.round(f * (points.length - 1))];
  const xOf = (f: number) => { const { left, inner } = frame(); return left + f * inner; };

  function move(e: PointerEvent<HTMLDivElement>) {
    const f = fraction(e.clientX);
    setCursor({ x: xOf(f), point: at(f) });
    if (drag && !drag.done) setDrag({ ...drag, b: f });
  }
  function up(e: PointerEvent<HTMLDivElement>) {
    if (!drag || drag.done) return;
    const b = fraction(e.clientX);
    if (Math.abs(b - drag.a) < 0.01) setDrag(null);
    else setDrag({ a: Math.min(drag.a, b), b: Math.max(drag.a, b), done: true });
  }
  const sel = drag && { x: xOf(Math.min(drag.a, drag.b)), w: Math.abs(xOf(drag.b) - xOf(drag.a)) };
  return (
    <>
      {onSelect && (
        <div className="selectbar">
          {drag?.done ? <>
            <span>{dur(at(drag.a).t)} to {dur(at(drag.b).t)}</span>
            <button type="button" className="primary" onClick={() => onSelect(at(drag.a).t, at(drag.b).t)}>Analyze selection</button>
            <button type="button" className="ghost" onClick={() => setDrag(null)}>Clear</button>
          </> : <span>Drag across the charts to analyze any stretch.</span>}
        </div>
      )}
      <div className="timeline" ref={box} style={{ touchAction: onSelect ? 'pan-y' : undefined, cursor: onSelect ? 'col-resize' : undefined }}
        onPointerMove={move} onPointerLeave={() => setCursor(null)} onPointerUp={up}
        onPointerDown={(e) => { if (onSelect) { e.currentTarget.setPointerCapture(e.pointerId); const f = fraction(e.clientX); setDrag({ a: f, b: f, done: false }); } }}>
        {sel && <div className="brush" style={{ left: sel.x, width: sel.w }} />}
        {cursor && <>
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: cursor.x, width: 1, background: 'rgba(255,255,255,.35)', pointerEvents: 'none' }} />
          <div className="hoverbox" style={{ display: 'block', top: 24, left: Math.max(0, cursor.x - 80) }}>{dur(cursor.point.t)} · {cursor.point.pace ? `${pace(cursor.point.pace)}/km` : 'No pace'} · {cursor.point.hr ?? '–'} bpm</div>
        </>}
        {svgs.map(([label, html]) => <div key={label}><div className="sub" style={{ marginTop: 6 }}>{label}</div><Svg html={html} /></div>)}
      </div>
    </>
  );
}
