# AI calorie estimation: results

55 meals · prompt version `163a1870b5` · 2026-12-18

## Photo only (n = 52)

| Model | MAPE (95% CI) | Within ±20% | Bias | MAE kcal |
|---|---|---|---|---|
| gemini-flash-lite-latest ★ | 38.9% [29.5, 50.2] | 33% | -3.5% | 103 |

## Photo + description (n = 50)

| Model | MAPE (95% CI) | Within ±20% | Bias | MAE kcal |
|---|---|---|---|---|
| gemini-flash-lite-latest ★ | 38.7% [30.9, 48.4] | 30% | +0.8% | 102 |

## Effect of adding a description

| Model | Photo only | + description | Change (95% CI) | p |
|---|---|---|---|---|
| gemini-4-hydrogen | 48.2% | 36.7% | -11.5 pp [-38.0, 11.1] | 0.295 |
| gemini-3.8-flash | 71.6% | 43.5% | -28.1 pp [-74.1, 11.6] | – |
| gemini-flash-lite-latest | 37.9% | 38.4% | +0.5 pp [-10.4, 10.2] | 0.682 |
