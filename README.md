# Whoobit

A private training app for people who run and lift. It runs on your own computer, reads your watch data
from the Google Health API, and gives you run analysis, gym tracking, sleep and recovery scores, and one plan
for both that adapts to what you actually did. Your data stays in a SQLite file on your machine.

![Today: sleep, recovery, load, the day's session and the road to the race](docs/screenshots/today.png)

## What it does

- **Today:** sleep, recovery and load; today's session with paces and why it changed; this week's gym sessions,
  leg days, runs and distance against the plan; the road to your race with readiness checks and a finish estimate.
- **Plan:** built from your goal race, run days and gym week, and rebuilt every day from what you did.
  Each day shows the run and the gym session, done or missed. Workouts stay off leg day and the day after,
  legs go light before a race, and the last 3 days have no gym. Click a day to change it.
- **Gym:** weekly gym and running minutes side by side, planned and done gym days for 8 weeks, your split,
  and every session. Watches only log time and heart rate, so each session takes its label from your plan;
  fix it in one tap when it is wrong. Gym counts by minutes in your load, leg day 1.5 times, since heart rate misses most lifting.
- **Runs:** best efforts from 400 m to the marathon inside any run, a map of all routes,
  aerobic efficiency trend and monthly totals.
- **Run analysis:** splits with grade adjusted pace, elevation and heart rate. Click a split, type a range,
  or drag across the timeline to analyze any stretch on its own. Each run gets a short verdict against the plan,
  and you can note how it felt and anything that hurt.
- **Race day:** a checklist for the weeks before your race, split times every 5 km and when to take gels.
- **Sleep:** hypnogram with overnight heart rate, need, performance, efficiency, consistency, debt, and trends
  for HRV, lowest heart rate, skin temperature and blood oxygen.
- **Training** and **Recovery:** five heart rate zones, every workout, HRV and resting heart rate against your baseline.
- **Check-ins:** after a gym session the app asks what you trained, and after a run how it felt.

All scores are this app's own. Each method is written next to the code that computes it, with its source:
`src/lib/planner.ts`, `src/lib/gym.ts`, `src/lib/sleep.ts`, `src/lib/track.ts` and `src/lib/vdot.ts`.

| Plan | Gym |
| --- | --- |
| ![Plan](docs/screenshots/plan.png) | ![Gym](docs/screenshots/gym.png) |
| **Sleep** | **Run analysis** |
| ![Sleep](docs/screenshots/sleep.png) | ![10K run](docs/screenshots/10k.png) |

![Half marathon analysis](docs/screenshots/half-marathon.png)

Screenshots use made-up data. Only the two runs are real: their route, date, distance and pace, with heart rate hidden.

## Set up

You need a Mac, Windows or Linux computer and the Google account your watch syncs to.
Tested with a Fitbit Air. Other watches that sync to Google Health should work but have not been tried.

1. Install **Node.js 22.12** or later from [nodejs.org](https://nodejs.org), and [Git](https://git-scm.com/downloads).
2. Open a terminal and run:
   ```bash
   git clone https://github.com/tugberkbardak/whoobit.git
   cd whoobit
   npm install
   npm run app
   ```
3. Open **http://localhost:3100/setup** and follow the four steps. They take about 10 minutes, once,
   and walk you through making your own free Google key.

To open the app another day, run `npm start` in the `whoobit` folder and go to http://localhost:3100.
To update, run `git pull`, `npm install` and `npm run app` there. Your data in `data/` is kept.

While your Google app is in testing, Google signs you out every 7 days. Click **Connect Google** at the top right when it appears.

To use another port, start with `npm run app -- -p 3200`. The setup page then shows the matching address for Google.

## Privacy

- `data/` holds your Google key, sign-in tokens, routes and health data. On Mac and Linux only your user account can read it. It is in `.gitignore`; never share it.
- The app only answers on `localhost`, and it refuses requests from other websites. Other accounts on the same
  computer can still open it, so use it on a computer only you use.
- It talks only to Google (your data, and fonts while it builds) and OpenStreetMap (map tiles).
- Next.js sends anonymous build statistics to Vercel. Run `npx next telemetry disable` once to turn it off.

## Develop

```bash
npm run dev        # http://localhost:3100 with live reload
npm test
npm run typecheck
```

## Disclaimer

Not medical advice. Check with a doctor or coach before changing how you train, and stop if something hurts.
Not affiliated with Google, Fitbit, WHOOP or Strava.

## License

MIT
