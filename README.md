# ProFactor

A personal nutrition coach + VO2 max trainer + friend challenges, built as an installable web app (PWA) for iPhone.

## Features

**Nutrition coaching**
- Adaptive expenditure: estimates your real daily burn from logged intake and trend-weight change (14-day window, updated daily)
- Weekly check-ins that recalculate calorie and macro targets for your goal rate (% of body weight per week)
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
- Progressive overload: double-progression suggestions (add weight once every set hits the top of the rep range), plateau/deload detection
- Personal records (est. 1RM, heaviest weight, best set volume, most reps) flagged live and in history; rep-max table per exercise
- 100+ exercise library with muscle groups, custom exercises, 8 starter templates (Push/Pull/Legs, Upper/Lower, Full Body, 5×5)
- Stats: consistency heatmap, weekly volume and frequency, muscle split, weekly sets per muscle, strength-progress sparklines
- CSV import: Hevy, Strong, Fitbod, generic workout logs, MyFitnessPal / generic nutrition, weight logs (re-importing updates, never duplicates)

**VO2 max training**
- 17 workouts: Norwegian 4×4 (3/4/5 reps), 30/30s, 10×1 min, Tabata, 10-20-30, pyramid, 5×5, sprint intervals, threshold, hills, bodyweight HIIT circuit, Zone 2 (30/45/60), Cooper test
- 5 multi-week programs (VO2 Max Builder, Norwegian 4×4, HIIT Starter, Time-Crunched, Polarized Base) with schedule + progress
- Full-screen interval timer: voice cues, beeps, zone-colored screen, target heart-rate range, keeps screen awake
- VO2 max tests: Cooper 12-min, 1.5-mile, Rockport walk, race result (VDOT), resting HR, watch/lab value
- VO2 max chart, fitness category, fitness age, HR zones (max HR or Karvonen), weekly zone-intensity mix and calories burned

**Friends**
- Accounts with multi-device sync
- Challenges with invite codes: points, logging streak, protein days, calorie adherence, weight loss %, weight gain %, steps, water, strength workouts, lifting volume, HIIT sessions, cardio minutes, VO2 max gain
- Leaderboards, streaks, chat and cheers. Only daily summaries are shared, never food diaries

**Also**: water, steps, body measurements, body fat, progress photos (stay on device), fasting timer, badges, dark/light theme, JSON backup/import, CSV export, works offline.

## Run locally

Requires Node 22.13+ (uses built-in `node:sqlite`).

```
npm install
npm start
```

Open http://localhost:3000.

## Put it on your iPhone (and share with friends)

The phone needs to reach the server over **HTTPS** (required for camera barcode scanning and home-screen install). Pick one:

**A. Host it (recommended for friends)**: any Docker host with a persistent volume, e.g. Railway or Fly.io.
1. Push this folder to a GitHub repo.
2. Create a service from the repo (it uses the `Dockerfile`).
3. Attach a volume mounted at `/data` (your database lives there; without it data is lost on redeploy).
4. Optional settings go in a `.env` file next to `server.js` (copy `.env.example`): `GEMINI_API_KEY` (free Photo AI meal logging; `ANTHROPIC_API_KEY` also works), `FDC_API_KEY` (free key from api.data.gov; the default demo key is rate-limited).
5. Open the HTTPS URL in Safari → Share → **Add to Home Screen**.

**B. Quick test from this PC**: run `npm start`, then `cloudflared tunnel --url http://localhost:3000` and open the printed https URL on your phone. The URL changes each time and the PC must stay on.

## Environment variables

| Var | Purpose |
|---|---|
| `PORT` | default 3000 |
| `DATA_DIR` | where the SQLite DB is stored (default `./data`) |
| `ANTHROPIC_API_KEY` | turns on AI meal estimates |
| `AI_MODEL` | default `claude-opus-5-5` |
| `FDC_API_KEY` | USDA FoodData Central key (default `DEMO_KEY`) |
