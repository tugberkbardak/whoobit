'use client';
import 'leaflet/dist/leaflet.css';
import type { Map as LeafletMap, LayerGroup } from 'leaflet';
import { useEffect, useRef } from 'react';

// A run's route. With a highlight, the whole route turns gray and the highlighted stretch is drawn on top with its ends marked.
export function RouteMap({ points, highlight, className = '' }: { points: [number, number][]; highlight?: [number, number][]; className?: string }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<{ map: LeafletMap; layer: LayerGroup; L: typeof import('leaflet') } | null>(null);
  const latest = useRef(highlight);
  latest.current = highlight;

  const draw = () => {
    const m = map.current;
    if (!m) return;
    m.layer.clearLayers();
    const h = latest.current;
    if (!h || h.length < 2) return;
    m.L.polyline(h, { color: '#47cf79', weight: 5 }).addTo(m.layer);
    m.L.circleMarker(h[0], { radius: 6, color: '#fafafa', weight: 2, fillColor: '#47cf79', fillOpacity: 1 }).addTo(m.layer);
    m.L.circleMarker(h[h.length - 1], { radius: 6, color: '#fafafa', weight: 2, fillColor: '#f75c61', fillOpacity: 1 }).addTo(m.layer);
    m.map.fitBounds(m.L.latLngBounds(h), { padding: [28, 28], maxZoom: 17 });
  };

  useEffect(() => {
    let cleanup = () => {};
    let cancelled = false;
    void import('leaflet').then((L) => {
      if (cancelled || !el.current) return;
      const m = L.map(el.current, { attributionControl: true, scrollWheelZoom: false });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(m);
      const route = L.polyline(points, { color: latest.current ? '#737373' : '#47cf79', weight: 3 }).addTo(m);
      m.fitBounds(route.getBounds(), { padding: [18, 18] });
      map.current = { map: m, layer: L.layerGroup().addTo(m), L };
      draw();
      // Inside a dialog the map is created before it is visible, so it measures itself again once it has a size.
      const resize = new ResizeObserver(() => { m.invalidateSize(); draw(); });
      resize.observe(el.current);
      cleanup = () => { resize.disconnect(); m.remove(); map.current = null; };
    });
    return () => { cancelled = true; cleanup(); };
  }, [points]);

  useEffect(draw, [highlight]);
  return <div className={`routemap ${className}`} ref={el} role="img" aria-label={highlight ? 'Route with the selected stretch highlighted' : 'Run route map'} />;
}
