# Bullish Continuation — Specialist Validation Round 01

**Status:** `EXPERIMENTAL_FROZEN_CANDIDATE`  
**Version:** `BULLISH_CONTINUATION_EXP_V1`  
**Scope:** simulation only; no production changes.

## Frozen experimental rule

- Conservative signal.
- Same opportunity also present in Hunter mode.
- Score >= 68.
- ATR 5m <= 0.24% **OR** Bollinger bandwidth 5m <= 1.20%.
- At least two of:
  - ADX 15m >= 20;
  - RSI 1h >= 50;
  - MACD histogram 1h >= 0.
- One position per asset, maximum three simultaneous positions and five entries per day.

## Results

- Trades: 10
- Wins: 10
- Losses: 0
- Win rate: 100.00%
- Profit Factor: no losses in the selected sample
- Average: 1.001R
- Total: 10.01R
- Positive assets: 4 of 4
- January-March: positive
- April-May: positive

## Local sensitivity

- 960 nearby parameter combinations tested.
- 781 passed the pre-holdout robustness requirements.
- Local pass rate: 81.35%.

## Why this is not a strong candidate yet

The candidate generated **zero trades in June 2026**.

The raw setup had only two June examples, one loss and one small win, both score 58 and therefore rejected by the candidate. This means June cannot confirm or invalidate the frozen rule.

The candidate is frozen so future data can evaluate it without changing thresholds.

## Statistical caution

Ten historical wins do not prove a true 100% future win rate. The exact 95% lower confidence bound for a 10/10 win sample is approximately 69.15%.

## Decision

Keep this candidate separated and unchanged in shadow research. Do not merge it with Pullback Short statistics and do not promote it until it produces a later-period sample.
