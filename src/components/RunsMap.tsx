'use client';
import 'leaflet/dist/leaflet.css';
import type { LatLngBounds, Polyline } from 'leaflet';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

export type MapRun = { id: string; tip: string; points: [number, number][] };
const LINE = { color: '#47cf79', weight: 2, opacity: 0.55 };

export function RunsMap({ runs, areas }: { runs: MapRun[]; areas: { label: string; ids: string[] }[] }) {
  const el = useRef<HTMLDivElement>(null);
  const fit = useRef<(ids: string[]) => void>(() => {});
  const [area, setArea] = useState(0);
  const router = useRouter();
  useEffect(() => {
    let cleanup = () => {};
    let cancelled = false;
    void import('leaflet').then((L) => {
      if (cancelled || !el.current) return;
      const map = L.map(el.current, { attributionControl: true, scrollWheelZoom: false });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
      const bounds = new Map<string, LatLngBounds>();
      const tips: [Polyline, string][] = [];
      runs.forEach((r) => {
        const line = L.polyline(r.points, { ...LINE, className: 'runline', interactive: false }).addTo(map);
        // A wider invisible line on top makes thin routes easy to hover and click.
        const hit = L.polyline(r.points, { weight: 12, opacity: 0, className: 'runhit' }).addTo(map);
        hit.on('mouseover', () => line.setStyle({ weight: 4, opacity: 1 }).bringToFront());
        hit.on('mouseout', () => line.setStyle(LINE));
        hit.on('click', () => router.push(`/activity/${encodeURIComponent(r.id)}`));
        bounds.set(r.id, L.latLngBounds(r.points));
        tips.push([hit, r.tip]);
      });
      fit.current = (ids) => {
        const all = ids.flatMap((id) => bounds.get(id) ?? []);
        if (all.length) map.fitBounds(all.reduce((a, b) => L.latLngBounds(a.getSouthWest(), a.getNorthEast()).extend(b)), { padding: [18, 18] });
      };
      fit.current(areas[0]?.ids ?? []);
      // Leaflet creates line elements only once the map has a view, so tips go on after the first fit.
      tips.forEach(([hit, tip]) => hit.getElement()?.setAttribute('data-tip', tip));
      cleanup = () => map.remove();
    });
    return () => { cancelled = true; cleanup(); };
  }, [runs, areas, router]);
  return (
    <>
      {areas.length > 1 && (
        <div className="areas">
          {areas.map((a, i) => <button key={a.label} type="button" aria-pressed={area === i} onClick={() => { setArea(i); fit.current(a.ids); }}>{a.label}</button>)}
        </div>
      )}
      <div className="routemap runsmap" ref={el} role="img" aria-label="Map of all run routes" />
    </>
  );
}
