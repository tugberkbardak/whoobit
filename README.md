# Whoobit

A private training app that runs on your own computer. It reads your watch data from the Google Health API
and gives you run analysis, sleep and recovery scores, and a training plan that adapts to what you actually run.
Your data stays in a SQLite file on your machine.

![Half marathon analysis](docs/half-marathon.png)

## What it does

- **Today:** sleep, recovery and load; today's session with paces and why it changed; the road to your race
  with training phases, weekly volume planned against run, readiness checks and a finish estimate.
- **Plan:** built from your goal race and training week, and rebuilt every day from what you ran. Click a day to change it.
- **Runs:** best efforts from 400 m to the marathon inside any run, a map of all routes,
  aerobic efficiency trend and monthly totals.
- **Run analysis:** splits with grade adjusted pace, elevation and heart rate. Click a split, type a range,
  or drag across the timeline to analyze any stretch on its own.
- **Sleep:** hypnogram with overnight heart rate, need, performance, efficiency, consistency, debt, and trends
  for HRV, lowest heart rate, skin temperature and blood oxygen.
- **Training** and **Recovery:** five heart rate zones, every workout, HRV and resting heart rate against your baseline.

All scores are this app's own. Each method is written next to the code that computes it, with its source:
`src/lib/planner.ts`, `src/lib/sleep.ts`, `src/lib/track.ts` and `src/lib/vdot.ts`.

![10K race analysis](docs/10k.png)

## Set up

Tested with a Fitbit Air. Other watches that sync to Google Health should work but have not been tried.

1. Install Node 22 and run `npm install`.
2. In Google Cloud Console, create a project, enable the **Google Health API**, and set the OAuth consent screen
   to *Testing* with your own Google account as a test user. Use the account your watch syncs to.
3. Create an OAuth client of type *Web application* with the redirect URI `http://localhost:3100/api/auth/callback`.
   Download its JSON and save it as `data/client_secret.json`.
4. Run `npm run app` and open http://localhost:3100.
5. Click **Connect Google**, then open **Settings** and enter your goal race, training week and max heart rate.
   The first sync reads up to a year of data and can take a few minutes.

Google ends sign-ins of apps in *Testing* after 7 days, so the app asks you to connect again about once a week.

To use another port, start with `PORT=3200 npm run app` and register `http://localhost:3200/api/auth/callback` instead.

## Privacy

- `data/` holds your Google client file, sign-in tokens, routes and health data. It is in `.gitignore`; never share it.
- The app only answers on `localhost`, and it refuses requests from other websites.
- It talks only to Google (your data) and OpenStreetMap (map tiles).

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
