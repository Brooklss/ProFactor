# ProFactor

A personal nutrition coach + VO2 max trainer + friend challenges, built as an installable web app (PWA) for iPhone.

## Features

**Nutrition coaching**
- Adaptive expenditure: estimates your real daily burn from logged intake and trend-weight change (14-day window, updated daily)
- Weekly check-ins that recalculate calorie and macro targets for your goal rate (% of body weight per week)
- Nine goal types: cut and keep muscle (deficit capped, strength watched), cut, mini cut, recomp, maintain, maingain, lean bulk, bulk and dirty bulk, each with its own pace and protein
- Coached or manual programs, 5 diet styles, 4 protein levels, calorie shifting (eat more on chosen days), per-weekday manual macros
- Trend weight (smoothed) vs scale weight, goal projection date, data-quality score
- Mark days complete/incomplete so partial logging doesn't skew the coach

**Food logging**
- Search: 170+ built-in foods including 60+ Ethiopian/Eritrean dishes (injera, shiro, misir, doro wat, tibs, kitfo… searchable by Amharic/Tigrinya names), instant/offline, + USDA FoodData Central + Open Food Facts
- Barcode scanning with the camera (needs HTTPS) or typed barcode
- Quick add, AI meal estimate from a photo with optional notes (free with a Gemini key), or copy a prompt into any AI app and paste its JSON reply back, favorites, recents
- Recipes (servings + cooked weight), custom foods, saved meals, copy meals/days, move meals, custom meal names
- 30+ nutrients with daily/averaged nutrient report vs reference goals

**Strength training**
- Live workout logger: routines, sets × reps × weight, warm-up/drop/failure sets, previous-session values, rest timer with beep
- Progressive overload aimed at muscle growth: every set gets its own target from that same set last time, reps first, then weight, 1–2 reps short of failure; when stuck it checks weekly sets before suggesting a lighter week
- Starting weights for exercises you have never done, estimated from your related lifts and corrected by your first set
- Drop sets and partials: a drop counts as half a set and a partial as half a rep, and both come back as a target next session
- A different sound for everything you’d otherwise look at the screen for: 10 seconds left, rest over, a drop, the next exercise, a PR, splits, intervals. On iPhone they play over your music, or also on silent and with the phone locked. Outside the app a notification tells you
- Specialization blocks: 4, 6 or 8 weeks of rising sets for one or two lagging muscles (the log points them out), the rest held at about half, then an easy week and a before/after result
- Injury mode: mark what hurts and workouts offer a swap, a lighter weight or a skip; a 0–10 pain check guides the next set; the gym streak pauses; after healing, weights build back up over a few weeks
- Personal records (est. 1RM, heaviest weight, best set volume, most reps) flagged live and in history; rep-max table per exercise
- 180+ exercise library with muscle groups, custom exercises, and a checked photo for each movement, plus 700+ more exercises with photos and how-to steps ([credits](public/ex/CREDITS.md)), 8 starter templates (Push/Pull/Legs, Upper/Lower, Full Body, 5×5)
- Stats: consistency heatmap, weekly volume and frequency, muscle split, weekly sets per muscle, strength-progress sparklines
- CSV import: Hevy, Strong, Fitbod, generic workout logs, MyFitnessPal / generic nutrition, weight logs (re-importing updates, never duplicates)

**VO2 max training**
- 17 workouts: Norwegian 4×4 (3/4/5 reps), 30/30s, 10×1 min, Tabata, 10-20-30, pyramid, 5×5, sprint intervals, threshold, hills, bodyweight HIIT circuit, Zone 2 (30/45/60), Cooper test
- Outdoor runs, walks and hikes: GPS route drawn live over a street map, smoothed distance and climb, splits, and a finish card with distance, time and elevation gain. Map data © OpenStreetMap contributors, tiles from OpenFreeMap / OpenMapTiles
- 5 multi-week programs (VO2 Max Builder, Norwegian 4×4, HIIT Starter, Time-Crunched, Polarized Base) with schedule + progress
- Full-screen interval timer: a different sound for hard and easy parts, zone-colored screen, target heart-rate range, keeps screen awake, and carries on if you leave the app or it gets closed
- VO2 max tests: Cooper 12-min, 1.5-mile, Rockport walk, race result (VDOT), resting HR, watch/lab value
- VO2 max chart, fitness category, fitness age, HR zones (max HR or Karvonen), weekly zone-intensity mix and calories burned

**Friends**
- Accounts with multi-device sync
- Challenges with invite codes: points, logging streak, protein days, calorie adherence, weight loss %, weight gain %, steps, water, strength workouts, lifting volume, HIIT sessions, cardio minutes, VO2 max gain
- Leaderboards, streaks, chat and cheers. Only daily summaries are shared, never food diaries

**Calories from activity**: each cardio session raises that day's target, and with Apple Health or Google Health connected so do steps above your usual (slow days even out the next day). Usual cardio and walking are already in the learned burn, a run's steps count as cardio only, and a session recorded by both the watch and ProFactor counts once.

**Also**: water, steps, body measurements, body fat, progress photos (stay on device), fasting timer, badges, dark/light theme, JSON backup/import, CSV export, works offline.

## Research: how accurate is the photo AI?

[`study/`](study/README.md) is a reproducible evaluation of the photo logging against weighed meals
(the Nutrition5k benchmark plus self-weighed Ethiopian home meals): calorie and macro error with bootstrap
confidence intervals, paired Wilcoxon tests between models and input types, consistency and reliability.
It imports the app's production prompt from `lib/food-ai.js`, so it measures exactly what ships.

## Run locally

Requires Node 22.13+ (uses built-in `node:sqlite`).

```
npm install
npm start
```

Open http://localhost:3000.

## Put it on your iPhone (and share with friends)

The phone needs to reach the server over **HTTPS** (required for camera barcode scanning and home-screen install). Pick one:

**A. Free hosting, no card (recommended)**: Render runs the app, Turso keeps the data.
1. **Turso** (turso.tech, sign in with GitHub): create a database, then copy its URL (`libsql://…`) and create a token.
2. **Render** (render.com, sign in with GitHub): New → Blueprint → pick this repo (it reads `render.yaml`). Paste `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` and `GEMINI_API_KEY` when asked.
3. **Keep it awake** (Render's free plan sleeps after 15 min, which would delay reminders): at cron-job.org (free) add a job that opens `https://<your-app>.onrender.com/api/config` every 10 minutes.
4. Open the `onrender.com` address in Safari → Share → **Add to Home Screen**.
5. Updates: every push to `master` redeploys automatically (Render's GitHub app must have access to the repo). Close and reopen the app on the phone to load them.

To move existing data, put the two `TURSO_…` lines in this PC's `.env` and run `npm start` once: the local database is uploaded to the empty Turso database. After that Turso is the source of truth.

**Other hosts**: any Docker host with a volume mounted at `/data` works too (Dockerfile included).

**B. Quick test from this PC**: run `npm start`, then `cloudflared tunnel --url http://localhost:3000` and open the printed https URL on your phone. The URL changes each time and the PC must stay on.

## The Android app

[Download ProFactor.apk](https://github.com/Brooklss/ProFactor/releases/latest/download/ProFactor.apk) (Android 8 or newer).

The app in `android/` opens the live website in a window of its own and adds what a web page can't do: GPS with the phone locked, rest and interval timers that ring on time, reminders, a share menu and saving files. A change to the website is in the app straight away, so a new version is only needed when something in `android/` changes.

GitHub builds it and tries it on two virtual phones (`.github/workflows/android.yml`): a run with the phone locked and the app closed, a timer, a reminder, the camera. To publish a version, raise `versionCode` and `versionName` in `android/app/build.gradle` and `NEWEST` in `public/js/native.js`, then run that workflow with *publish* on. The signing key is in the repository's Actions secrets, `ANDROID_KEYSTORE` and `ANDROID_KEYSTORE_PASSWORD`. Keep a copy of it: an app signed with another key can't update this one.

## Android steps

A website can't read the steps on an Android phone. Google keeps them in the person's own account through its free Google Health app (formerly Fitbit), from a watch, the phone itself or apps like Samsung Health, and ProFactor asks Google for each day's total (`lib/ghealth.js`). Steps then count like the ones from Apple Health. Each person taps Connect once, in Settings › Steps from your phone.

The person who runs the server sets this up once, in the [Google Cloud](https://console.cloud.google.com) project that has the web client for "Sign in with Google":
1. **Enable** the [Google Health API](https://console.cloud.google.com/apis/library/health.googleapis.com).
2. **Data Access** ([open](https://console.cloud.google.com/auth/scopes)): Add or remove scopes, tick `.../auth/googlehealth.activity_and_fitness.readonly`, Update, Save.
3. **Audience** ([open](https://console.cloud.google.com/auth/audience)): user type External, publishing status **In production**. While it says Testing, Google ends each connection after 7 days.
4. **Clients** ([open](https://console.cloud.google.com/auth/clients)): open the web client. Its redirect addresses must include `https://<your-app>/api/auth/google` (sign-in uses the same one). Copy the client secret, or add one.
5. Put it in the server's environment as `GOOGLE_CLIENT_SECRET` and restart. Until then nobody sees the option.

Google shows a warning before connecting, because the project isn't verified, and allows 100 people in total. More need Google's review. The privacy page Google asks for is at `/privacy`.

## Environment variables

| Var | Purpose |
|---|---|
| `PORT` | default 3000 |
| `DATA_DIR` | where the SQLite DB is stored (default `./data`) |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | optional: mirror the database to Turso so it survives restarts on free hosts |
| `ANTHROPIC_API_KEY` | turns on AI meal estimates |
| `AI_MODEL` | default `claude-opus-5-5` |
| `GOOGLE_CLIENT_SECRET` | turns on steps from Google Health (see Android steps) |
| `FDC_API_KEY` | USDA FoodData Central key (default `DEMO_KEY`) |
