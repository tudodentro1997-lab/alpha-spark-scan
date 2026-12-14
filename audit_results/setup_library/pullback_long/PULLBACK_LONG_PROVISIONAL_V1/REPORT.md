# Pullback Long — Provisional Candidate V1

**Status:** `PROVISIONAL_CANDIDATE`  
**Scope:** simulation only. No production code changed.

## Frozen rule

- Reject `SLIGHTLY_LATE_REDUCED_SIZE`.
- Require ADX 1h to be falling: current ADX 1h <= previous ADX 1h.

## Rationale

The long pullback is accepted only after the correction loses directional strength. This is not the same filter used by Pullback Short.

## Portfolio result

- Trades: 9
- Win rate: 88.89%
- Profit Factor: 6.00
- Average: +0.596R
- Total: +5.36R
- Maximum drawdown: 1.07R

Temporal blocks:

- January–March: 4 trades, +0.232R average.
- April–May: 3 trades, +0.637R average.
- June: 2 trades, +1.262R average.

## Robustness

- 62 of 132 nearby timing/ADX/RSI variants passed the provisional criteria.
- Positive after removing any individual month.
- Positive after removing any individual asset.
- Removing SOL still leaves PF approximately 2.01.
- Extra 0.15R cost: PF 4.28, average +0.446R.
- Bootstrap 95% average-R interval: 0.063R to 1.128R.
- Period-matched random control p-value for average R: 0.0029.

## Limitations

- Only nine portfolio trades.
- One LINK trade was negative.
- The rule was discovered after earlier failed searches, so it is not an untouched out-of-sample proof.
- It must remain separately logged in shadow until new forward trades exist.

## Decision

Freeze as `PULLBACK_LONG_PROVISIONAL_V1`, not as a strong or production candidate.
