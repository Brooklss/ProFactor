# AI calorie estimation: results

56 meals · prompt version `163a1870b5` · 2026-12-20

## Photo only (n = 56)

| Model | MAPE (95% CI) | Within ±20% | Bias | MAE kcal |
|---|---|---|---|---|
| gemini-flash-lite-latest ★ | 38.3% [29.3, 49.8] | 34% | -5.4% | 101 |

## Photo + description (n = 56)

| Model | MAPE (95% CI) | Within ±20% | Bias | MAE kcal |
|---|---|---|---|---|
| gemini-flash-lite-latest ★ | 39.1% [31.3, 48.1] | 27% | -0.3% | 105 |

## Effect of adding a description

| Model | Photo only | + description | Change (95% CI) | p |
|---|---|---|---|---|
| gemini-4-hydrogen | 48.2% | 36.7% | -11.5 pp [-38.0, 11.1] | 0.295 |
| gemini-3.8-flash | 44.4% | 33.0% | -11.4 pp [-34.8, 13.1] | 0.447 |
| gemini-3.5-flash | 27.9% | 40.1% | +12.2 pp [0.2, 23.9] | 0.069 |
| gemini-flash-lite-latest | 38.3% | 39.1% | +0.8 pp [-9.4, 9.5] | 0.531 |
