# Bearish Continuation — Specialist Search Round 02

**Status:** `REJECTED_CURRENT_RULES`  
**Scope:** simulation only; no production changes.

## Baseline after portfolio controls

- Trades: 36
- Win rate: 33.33%
- Profit Factor: 0.396
- Average: -0.464R
- Total: -16.72R
- Maximum drawdown: 17.01R

## Search performed

- 180,000 interpretable rule combinations generated.
- 9,835 unique masks with minimum temporal coverage evaluated.
- Calibration: January-March 2026.
- Validation: April-May 2026.
- Holdout: June 2026.
- Search dimensions: score, ADX, RSI, MACD, ATR, Bollinger width, EMA distance, VWAP distance, volume, timing, timeframe and mode consensus.

## Result

- 0 strong candidates.
- 0 candidates were positive in calibration, validation and holdout simultaneously.
- Of the top 250 calibration-ranked rules:
  - 12 were positive in validation;
  - 1 was positive in holdout;
  - 0 were positive in both validation and holdout.

The strongest early-period filters consistently failed in June.

## Decision

Do not freeze a Bearish Continuation candidate from the current rules.

A new study should not merely adjust thresholds. It must add structural short-continuation labels such as:

- confirmed lower-high sequence;
- breakdown and retest quality;
- distance below EMA21/EMA50 after the retest;
- support room before entry;
- declining correction volume and expansion on rejection;
- BTC/market breadth alignment;
- funding/open-interest context for derivatives;
- candle-path confirmation after the retest.
