import Link from 'next/link';
import { RunsMap } from '@/components/RunsMap';
import { Svg } from '@/components/Svg';
import { bars, dur, hm, line, pace, RANK, routeThumb, smooth, tipText, ZONE_COLORS } from '@/lib/charts';
import { fmtDate, todayLocal } from '@/lib/dates';
import { db, getProfile } from '@/lib/db';
import { rankedEfforts } from '@/lib/efforts';
import { easyCap } from '@/lib/feedback';
import { areas, buckets, weeklyKm } from '@/lib/metrics';
import { runRoutes, runZones, runsSince } from '@/lib/queries';
import { BEST_EFFORTS, effortName } from '@/lib/track';

export const dynamic = 'force-dynamic';

const DISTANCE_EDGES = [3, 5, 8, 10, 15];
const DISTANCE_LABELS = ['<3', '3–5', '5–8', '8–10', '10–15', '15+'];
const day = (date: string) => fmtDate(date, { weekday: 'short', month: 'short', day: 'numeric' });
const runPace = (r: { km: number; activeSec: number }) => (r.km >= 1 ? r.activeSec / r.km : null);

export default function RunsPage() {
  const d = db();
  const { maxHr } = getProfile(d);
  const zones = runZones(d, maxHr);
  const runs = runsSince(d, '').reverse();
  const routes = runRoutes(d);
  const efforts = rankedEfforts(d);
  const medals = new Map<string, { meters: number; rank: number }[]>();
  efforts.filter((e) => e.rank <= 3).forEach((e) => medals.set(e.activityId, [...(medals.get(e.activityId) ?? []), e]));
  const mapped = runs.filter((r) => routes[r.id]?.length);
  const mapRuns = mapped.map((r) => {
    const p = runPace(r);
    return { id: r.id, points: routes[r.id], tip: tipText(day(r.localDate), `${r.km.toFixed(1)} km`, p != null && `Pace ${pace(p)}/km`, 'Click to open') };
  });
  const mapAreas = areas(mapped.map((r) => ({ id: r.id, lat: routes[r.id][0][0], lon: routes[r.id][0][1] })))
    .map((ids, i) => ({ label: `${i ? `Area ${i + 1}` : 'Main'} · ${ids.length} run${ids.length === 1 ? '' : 's'}`, ids }));

  const totalKm = runs.reduce((a, r) => a + r.km, 0);
  const totalSec = runs.reduce((a, r) => a + r.activeSec, 0);
  const longest = runs.reduce<(typeof runs)[number] | null>((a, r) => (!a || r.km > a.km ? r : a), null);

  const weeks = weeklyKm(runs, todayLocal()).map((w) => ({
    label: fmtDate(w.week), value: w.km, tip: tipText(`Week of ${fmtDate(w.week)}`, `${w.km} km`, `${w.runs} run${w.runs === 1 ? '' : 's'}`),
  }));
  const byDistance = buckets(runs.map((r) => r.km), DISTANCE_EDGES).map((count, i) => ({
    label: DISTANCE_LABELS[i], value: count, tip: tipText(`${DISTANCE_LABELS[i]} km`, `${count} run${count === 1 ? '' : 's'}`),
  }));
  const paces = runs.flatMap((r) => runPace(r) ?? []);
  const lo = Math.floor(Math.min(...paces) / 15) * 15;
  const edges = paces.length ? Array.from({ length: Math.floor((Math.max(...paces) - lo) / 15) }, (_, i) => lo + (i + 1) * 15) : [];
  const byPace = paces.length ? buckets(paces, edges).map((count, i) => ({
    label: pace(lo + i * 15), value: count, tip: tipText(`${pace(lo + i * 15)}–${pace(lo + (i + 1) * 15)} /km`, `${count} run${count === 1 ? '' : 's'}`),
  })) : [];

  // Efficiency factor (Friel): meters per minute for each heartbeat. Rising at the same effort means aerobic fitness is growing.
  // Only easy runs (average under 80% of max heart rate) are compared, since hard runs push the ratio around.
  const cap = easyCap(maxHr);
  const efRuns = [...runs].reverse().filter((r) => r.avgHr && r.km >= 3).map((r) => ({ r, ef: (r.km * 1000) / (r.activeSec / 60) / r.avgHr!, easy: r.avgHr! < cap }));
  const easyTrend = smooth(efRuns.map((x) => (x.easy ? x.ef : null)), 6);
  const efPoints = efRuns.map((x, i) => ({ date: x.r.localDate, easy: x.easy ? Math.round(x.ef * 1000) / 1000 : null, hard: x.easy ? null : Math.round(x.ef * 1000) / 1000, trend: easyTrend[i] == null ? null : Math.round(easyTrend[i]! * 1000) / 1000, tipRun: x.r }));

  const months = new Map<string, typeof runs>();
  runs.forEach((r) => months.set(r.localDate.slice(0, 7), [...(months.get(r.localDate.slice(0, 7)) ?? []), r]));

  return (
    <section>
      <div className="top"><div><span className="sub">Every run since {runs.length ? fmtDate(runs[runs.length - 1].localDate, { month: 'long', day: 'numeric' }) : 'you connected'}</span><h1>Runs</h1></div></div>
      <div className="grid g4">
        <div className="card tile"><span className="caps">Runs</span><span className="num">{runs.length}</span></div>
        <div className="card tile"><span className="caps">Distance</span><span className="num">{totalKm.toFixed(1)} <small>km</small></span></div>
        <div className="card tile"><span className="caps">Time</span><span className="num">{hm(totalSec / 60)}</span></div>
        <div className="card tile"><span className="caps">Longest run</span><span className="num">{longest ? longest.km.toFixed(1) : '–'} <small>km</small></span>{longest && <span className="sub">{fmtDate(longest.localDate)}</span>}</div>
      </div>
      <div className="card stack">
        <h2 className="caps"><span>Personal records</span><span>Fastest stretch of any GPS run, like Strava best efforts</span></h2>
        {!efforts.length && <p className="note">Run 400 m or more with GPS to set your first records.</p>}
        <div className="records">
          {BEST_EFFORTS.map(([meters]) => {
            const top = efforts.filter((e) => e.meters === meters && e.rank <= 3).slice(0, 3);
            if (!top.length) return null;
            return (
              <div key={meters} className="record">
                <span className="caps">{effortName(meters)}</span>
                {top.map((e) => (
                  <Link key={e.activityId} href={`/activity/${encodeURIComponent(e.activityId)}`} className="rowlink recordrow" data-tip={tipText(effortName(meters), `${dur(e.sec)} · ${pace(e.sec / (meters / 1000))}/km`, day(e.date), `Starts at ${(e.startM / 1000).toFixed(2)} km`)}>
                    <span className={`medal r${e.rank}`}>{RANK[e.rank]}</span><b className="num">{dur(e.sec)}</b><small>{fmtDate(e.date)}</small>
                  </Link>
                ))}
              </div>
            );
          })}
        </div>
      </div>
      <div className="card stack">
        <h2 className="caps"><span>Route map</span><span>{mapped.length} with GPS · click a route</span></h2>
        {mapRuns.length ? <RunsMap runs={mapRuns} areas={mapAreas} /> : <p className="note">No runs with a route yet.</p>}
      </div>
      <div className="grid g3 stack">
        <div className="card"><h2 className="caps"><span>Weekly distance</span><span>km</span></h2><Svg html={bars(weeks, 'Weekly distance')} /></div>
        <div className="card"><h2 className="caps"><span>Distance</span><span>runs</span></h2><Svg html={bars(byDistance, 'Runs by distance')} /></div>
        <div className="card"><h2 className="caps"><span>Pace</span><span>runs, /km</span></h2><Svg html={bars(byPace, 'Runs by pace', 'var(--act)')} /></div>
      </div>
      <div className="grid g53 stack">
        <div className="card">
          <h2 className="caps"><span>Aerobic efficiency</span><span>Meters per heartbeat, higher is fitter</span></h2>
          <Svg html={line(efPoints, { label: 'Efficiency factor per run', series: [{ key: 'hard', color: '#525252', width: 0, dots: true }, { key: 'easy', color: 'var(--act)', width: 0, dots: true }, { key: 'trend', color: 'var(--act)', width: 2.4 }], format: (v) => v.toFixed(2),
            xLabels: efPoints.length ? [[0, fmtDate(efPoints[0].date)], [efPoints.length - 1, fmtDate(efPoints.at(-1)!.date)]] : [],
            tip: (p) => { const r = p.tipRun as (typeof runs)[number]; return tipText(day(r.localDate), `${r.km.toFixed(1)} km at ${pace(r.activeSec / r.km)}/km`, `Heart rate ${r.avgHr}`, `Efficiency ${Number(p.easy ?? p.hard).toFixed(2)}`, p.easy == null ? 'Harder run, not in the trend' : null); } })} />
          <div className="legend"><span><i style={{ background: 'var(--act)' }} />Easy runs, under {cap} bpm</span><span><i style={{ background: '#525252' }} />Harder runs</span><span>Line: average of the last 6 easy runs</span></div>
        </div>
        <div className="card">
          <h2 className="caps"><span>By month</span></h2>
          <div className="months">
            <div className="month head"><span>Month</span><span>Runs</span><span>km</span><span>Pace</span></div>
            {[...months].map(([m, list]) => {
              const km = list.reduce((a, r) => a + r.km, 0); const sec = list.reduce((a, r) => a + r.activeSec, 0);
              return <div className="month" key={m} data-tip={tipText(fmtDate(`${m}-15`, { month: 'long', year: 'numeric' }), `${list.length} runs, ${km.toFixed(1)} km`, `Time ${hm(sec / 60)}`, `Longest ${Math.max(...list.map((r) => r.km)).toFixed(1)} km`)}><span>{fmtDate(`${m}-15`, { month: 'short', year: 'numeric' })}</span><span className="num">{list.length}</span><span className="num">{km.toFixed(1)}</span><span className="num">{km >= 1 ? pace(sec / km) : '–'}</span></div>;
            })}
          </div>
        </div>
      </div>
      <div className="card stack">
        <h2 className="caps"><span>All runs</span><span>{runs.length}</span></h2>
        <div className="runlist">
          <div className="runrow head" aria-hidden="true"><span /><span>Run</span><span>Distance</span><span className="opt">Time</span><span>Pace</span><span className="opt">Heart rate</span><span className="opt">Elevation</span><span className="opt">Zones</span></div>
          {runs.map((r) => {
            const p = runPace(r);
            const z = zones[r.id] ?? null;
            const zt = z ? z.reduce((a, b) => a + b, 0) : 0;
            return (
              <Link className="runrow rowlink" key={r.id} href={`/activity/${encodeURIComponent(r.id)}`}>
                <span className="thumb"><Svg html={routeThumb(routes[r.id] ?? [])} /></span>
                <span><b>{r.name}</b><small>{day(r.localDate)}{(medals.get(r.id) ?? []).map((m) => <em key={m.meters} className={`medal r${m.rank}`}>{RANK[m.rank]} {effortName(m.meters)}</em>)}</small></span>
                <span className="num">{r.km.toFixed(1)} <small>km</small></span>
                <span className="num opt">{dur(r.activeSec)}</span>
                <span className="num">{p ? pace(p) : '–'} <small>/km</small></span>
                <span className="num opt">{r.avgHr ?? '–'} <small>bpm</small></span>
                <span className="num opt">{Math.round(r.elevationM)} <small>m</small></span>
                <span className="opt minizones">{zt ? z!.map((s, i) => <i key={i} style={{ flex: s, background: ZONE_COLORS[i] }} />) : null}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
