import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FeelForm, RunVerdict } from '@/components/CheckIn';
import { RouteMap } from '@/components/RouteMap';
import { RunAnalysis, ZoneBar } from '@/components/RunAnalysis';
import { Timeline } from '@/components/Timeline';
import { dur, pace, RANK, tipText } from '@/lib/charts';
import { fmtDate, todayLocal } from '@/lib/dates';
import { db, getProfile } from '@/lib/db';
import { rankedEfforts } from '@/lib/efforts';
import { runFeedback } from '@/lib/feedback';
import { zoneSeconds } from '@/lib/metrics';
import { currentPaces, plannedOn } from '@/lib/plan';
import { buildTimeline } from '@/lib/parse';
import { activityById, hrSamples, routePoints, runFeel } from '@/lib/queries';
import { buildTrack, climb, effortName, kmSplits, segmentStats, thinTrack } from '@/lib/track';

export const dynamic = 'force-dynamic';


export default async function ActivityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = db();
  const activity = activityById(d, decodeURIComponent(id));
  if (!activity) notFound();
  const { maxHr } = getProfile(d);
  const route = routePoints(d, activity.id);
  const samples = hrSamples(d, activity.id);
  const timeline = buildTimeline(route, samples);
  const track = route.length > 1 ? buildTrack(route, samples) : null;
  const rawGain = track ? climb(track.e).gain : 0;
  const gainScale = rawGain > 0 ? activity.elevationM / rawGain : 1;
  const splits = track ? kmSplits(track, maxHr, activity.elevationM) : [];
  const whole = track ? segmentStats(track, 0, track.d.at(-1)!, maxHr) : null;
  const zones = whole?.zones ?? zoneSeconds(samples, maxHr);
  const maxBpm = samples.length ? Math.max(...samples.map((s) => s.bpm)) : null;
  const efforts = rankedEfforts(d).filter((e) => e.activityId === activity.id);
  const coords = route.filter((_, i) => i % 5 === 0).map((p): [number, number] => [p.lat, p.lon]);
  const cadence = activity.steps && activity.activeSec ? Math.round(activity.steps / (activity.activeSec / 60)) : null;
  const isRun = activity.type === 'RUNNING';
  const gpsKm = track ? track.d.at(-1)! / 1000 : 0;
  // Google's distance and the GPS track can disagree; splits and the analysis use the GPS track, so say so.
  const gpsNote = gpsKm && Math.abs(gpsKm - activity.km) > activity.km * 0.01 ? `GPS track ${gpsKm.toFixed(1)} km` : undefined;
  const runTiles: [string, string, string?, string?][] = [
    ['Distance', activity.km.toFixed(1), 'km', gpsNote],
    ['Moving time', dur(whole?.sec ?? activity.activeSec), undefined, whole && whole.elapsed - whole.sec > 10 ? `${dur(whole.elapsed)} elapsed` : undefined],
    ['Avg pace', activity.km ? pace(activity.activeSec / activity.km) : '–', '/km'],
    ['Grade adjusted', whole?.gap ? pace(whole.gap) : '–', '/km', 'Pace on flat ground for the same effort'],
    ['Heart rate', `${activity.avgHr ?? '–'}`, 'bpm', maxBpm ? `Max ${maxBpm}` : undefined],
    ['Elevation', `+${activity.elevationM}`, 'm', whole ? `−${Math.round(whole.loss * gainScale)} m down` : undefined],
    ['Cadence', cadence ? `${cadence}` : '–', 'spm', cadence ? 'Steps per minute, from the watch' : undefined],
    ['Load', `${activity.azm}`, 'AZM', activity.calories ? `${Math.round(activity.calories)} kcal` : undefined],
  ];
  // Gym, walks and rides: only what applies to them.
  const otherTiles: [string, string, string?, string?][] = [
    ['Duration', dur(activity.activeSec)],
    ...(activity.km ? [['Distance', activity.km.toFixed(1), 'km'] as [string, string, string]] : []),
    ['Heart rate', `${activity.avgHr ?? '–'}`, 'bpm', maxBpm ? `Max ${maxBpm}` : undefined],
    ['Load', `${activity.azm}`, 'AZM', activity.calories ? `${Math.round(activity.calories)} kcal` : undefined],
  ];
  const tiles = isRun ? runTiles : otherTiles;
  const feedback = isRun ? runFeedback(activity, plannedOn(d, activity.localDate), currentPaces(d, todayLocal()), maxHr) : null;
  return (
    <section>
      {isRun ? <Link className="back" href="/runs">← Runs</Link> : <Link className="back" href="/training">← Training</Link>}
      <div className="top"><div><span className="sub">{fmtDate(activity.localDate, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</span><h1>{activity.name}</h1></div>
        {efforts.some((e) => e.rank <= 3) && <div className="medals">{efforts.filter((e) => e.rank <= 3).map((e) => <span key={e.meters} className={`medal r${e.rank}`}>{RANK[e.rank]} {effortName(e.meters)}</span>)}</div>}
      </div>
      <div className="grid g4">
        {tiles.map(([label, value, unit, sub]) => <div className="card tile" key={label}><span className="caps">{label}</span><span className="num">{value} {unit && <small>{unit}</small>}</span>{sub && <div className="sub">{sub}</div>}</div>)}
      </div>
      {isRun && <div className="card stack verdictcard">{feedback && <RunVerdict f={feedback} />}<FeelForm id={activity.id} feel={runFeel(d, activity.id)} /></div>}
      <div className={`grid stack${coords.length ? ' g53' : ''}`}>
        {coords.length > 0 && <div className="card"><h2 className="caps"><span>Route</span></h2><RouteMap points={coords} /></div>}
        <div className="card">
          <h2 className="caps"><span>Heart rate zones</span><span>% of max {maxHr}</span></h2>
          <ZoneBar zones={zones} />
          {efforts.length > 0 && <>
            <h2 className="caps" style={{ marginTop: 20 }}><span>Best efforts</span><span>All-time rank</span></h2>
            <div className="efforts">{efforts.map((e) => <div key={e.meters} className="effort" data-tip={tipText(effortName(e.meters), `${dur(e.sec)} · ${pace(e.sec / (e.meters / 1000))}/km`, `Starts at ${(e.startM / 1000).toFixed(2)} km`, `Rank ${e.rank} of all your runs`)}>
              <span>{effortName(e.meters)}</span><b className="num">{dur(e.sec)}</b><span className={`medal r${Math.min(e.rank, 4)}`}>{e.rank <= 3 ? RANK[e.rank] : `#${e.rank}`}</span>
            </div>)}</div>
          </>}
        </div>
      </div>
      {track ? <RunAnalysis track={thinTrack(track)} splits={splits} maxHr={maxHr} gainScale={gainScale} timeline={timeline} />
        : timeline.length > 1 && <div className="card stack"><h2 className="caps"><span>Timeline</span></h2><Timeline points={timeline} /></div>}
    </section>
  );
}
