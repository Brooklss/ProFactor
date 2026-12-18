# How accurate is AI calorie estimation from a meal photo?

ProFactor lets you log a meal by taking a photo: a vision-language model (Gemini) names each food, estimates its
weight and returns calories and macros. This folder is a small, reproducible study of **how accurate that actually
is**, measured against meals whose every component was weighed.

## Research questions

1. **Accuracy:** how far are the AI's calorie and macro estimates from weighed ground truth?
2. **Model choice:** is the strongest available model measurably better than the faster ones the app falls back to?
3. **Context:** does adding a short description ("injera, shiro, gomen", without amounts) reduce the error compared with the photo alone?
4. **Bias:** do models systematically under- or overestimate, and is accuracy different for Ethiopian home cooking than for the Western cafeteria meals in public benchmarks?

## Design

| | |
|---|---|
| System under test | The production prompt, JSON schema and post-processing, imported from [`lib/food-ai.js`](../lib/food-ai.js), so the study measures exactly what the app ships. A hash of the prompt (the *prompt version*) is stored with every answer. |
| Models | `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.5-flash`, `gemini-flash-lite-latest` (change with `--models`). Each is called **alone**: the app's fallback racing is disabled. The model version Google actually served is recorded. |
| Conditions | **photo**, **photo+text** (photo plus the food names, no amounts), **text** (names only). |
| Data | (a) A stratified sample of the [Nutrition5k](https://github.com/google-research-datasets/Nutrition5k) test split (Thames et al., CVPR 2021, CC BY 4.0): overhead cafeteria photos with every ingredient weighed. (b) `my-meals`: home meals I weighed myself, including Ethiopian dishes that public benchmarks don't cover. |
| Metrics | MAPE, median APE, MAE (kcal), signed bias, share within ±20%, Pearson r, macro MAE (g), portion-weight error, consistency across repeats (CV), latency, success rate on the free tier. |
| Statistics | 95% percentile bootstrap CIs (2,000 resamples, seeded); paired comparisons on the same meals with the two-sided Wilcoxon signed-rank test. Models are only compared on meals that every model answered. |

## Running it

```bash
npm run study:fetch                 # download ~60 Nutrition5k dishes (~25 MB) into study/data/nutrition5k
npm run study:run                   # call the models; safe to stop and re-run (answers are cached)
npm run study:analyze               # write results/report.html, summary.md, summary.json
npm test                            # unit tests for the statistics
```

Useful options for `run.mjs`: `--sets nutrition5k,my-meals`, `--models a,b`, `--conditions photo,photo+text`,
`--reps 3` (repeat each call to measure consistency), `--limit 10` (a quick pilot), `--gap 2500` (ms between calls),
`--timeout 60 --retries 1` (give up on an overloaded model sooner; failed calls are retried on the next run).
Keys come from `GEMINI_API_KEY`, `GEMINI_API_KEY_2`, … in `.env`; when every key hits a daily limit the run stops
and simply continues next time.

## Adding your own weighed meals (`study/data/my-meals`)

This is the part that makes the study yours: public benchmarks contain almost no Ethiopian food.

1. **Weigh** each component separately on a kitchen scale before eating (tare the plate, add injera, note grams, add each wat, …).
2. **Photograph** the plate from a normal phone angle, as you would in the app. Save it as `photos/<id>.jpg`.
3. **Compute ground truth:** grams × nutrients per 100 g from [USDA FoodData Central](https://fdc.nal.usda.gov/) or the Ethiopian food composition table (EHNRI). Sum the components.
4. **Add a row** to `meals.csv` (see `EXAMPLE.csv`): `description` names the foods *without amounts*; `group` lets the report compare e.g. `ethiopian home` with `cafeteria (Nutrition5k)`.

Aim for 30+ meals across different dishes and sizes; more meals means narrower confidence intervals.
Photos stay on your computer (they are git-ignored); only the numbers are committed.

## Files

| File | Purpose |
|---|---|
| `run.mjs` | Builds every meal × model × condition × repeat job, calls Gemini, caches answers in `results/cache/<prompt version>/` |
| `analyze.mjs` | Metrics, CIs, significance tests and the HTML report (charts are hand-written SVG, no dependencies) |
| `fetch-nutrition5k.mjs` | Reproducible stratified sample of the benchmark (fixed seed) |
| `lib/stats.mjs` | Bootstrap, Wilcoxon signed-rank, error metrics (tested in `stats.test.mjs`) |
| `lib/gemini.mjs` | Single-model client with key rotation and backoff |

## Limitations

- Benchmark photos are top-down cafeteria shots in fixed lighting; real phone photos are harder.
- `latest` and preview model names change over time; the served version is recorded in every answer.
- Ground truth computed from food-composition tables has its own error (often around ±10%).
- Free-tier limits cap how many meals and repeats are practical per day.
