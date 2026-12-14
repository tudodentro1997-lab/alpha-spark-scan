# Pullback Long — Specialist Search Round 01

**Status:** `REJECTED_CURRENT_RULES`  
**Scope:** simulation only; no production changes.

## Baseline after portfolio controls

- Trades: 46
- Win rate: 43.48%
- Profit Factor: 0.497
- Average: -0.308R
- Total: -14.18R

## Search performed

- 180,000 randomly generated interpretable rule combinations.
- 13,533 unique masks with minimum temporal coverage were evaluated.
- Filters covered score, RSI, MACD, ADX, ATR, Bollinger width, EMA distance, VWAP distance, volume, timing, timeframe and conservative/hunter consensus.
- Calibration: January and March 2026.
- Validation: April and May 2026.
- Later holdout: June 2026.

## Calibration generalization failure

The 250 highest-ranked simple calibration rules produced:

- 0 positive validation results;
- 0 rules positive in both validation and holdout;
- 0 strong candidates.

This is the decisive result. The strongest rules selected on early data failed in April-May.

## Post-hoc exploratory family

The best interpretable post-hoc family was:

- ADX 1h <= 30;
- distance from EMA21 on 5m <= 0.25%;
- 1h volume ratio <= 1.25.

Results:

- 17 trades;
- 70.59% win rate;
- PF 1.75;
- +0.240R average;
- +4.08R total;
- PF 1.25 after an extra 0.15R cost per trade.

It is **not frozen** because:

- only two assets were positive;
- LINK remained negative;
- no ETH trades survived;
- removing SOL reduced PF to approximately 1.04;
- 0 of 150 nearby configurations passed the strict robustness criteria;
- the family was found after inspecting later periods.

## Decision

Do not create a Pullback Long production or strong-shadow candidate from the current replay.

The next valid Pullback Long study must replay rejected opportunities and add structural features not present in this executed-trade table, especially:

- swing-high/swing-low structure;
- pullback depth from impulse;
- EMA21/EMA50 touch sequence;
- contracting correction volume followed by recovery volume;
- candle rejection and reclaim;
- BTC/market context;
- distance to resistance;
- path-level entry timing.
