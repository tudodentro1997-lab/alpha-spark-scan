# Bearish Continuation — Experimental Candidate V1

**Status:** `EXPERIMENTAL_CANDIDATE`  
**Scope:** simulation only. No production code changed.

## Frozen rule

- Distance from EMA21 on 5m between -0.75% and +0.75%.
- 5m volume ratio between 1.0 and 2.5.

## Rationale

The entry must occur near the 5m EMA21 after a retest. Volume must confirm activity but cannot be climactic. The upper volume cap removes entries after an already-expanded move.

## Portfolio result

- Trades: 10
- Win rate: 70.00%
- Profit Factor: 2.20
- Average: +0.422R
- Total: +4.22R
- Maximum drawdown: 1.18R

Temporal blocks:

- January–March: 5 trades, +0.504R average.
- April–May: 2 trades, +0.521R average.
- June: 3 trades, +0.219R average.

## Robustness

- 15 of 300 nearby EMA/volume variants passed the provisional criteria.
- Positive after removing any individual month.
- Positive after removing any individual asset.
- Extra 0.15R cost: PF 1.69, average +0.272R.
- Period-matched random control p-value for average R: 0.0010.

## Statistical warning

The trade bootstrap 95% average-R interval is -0.317R to 1.171R and still includes zero. This candidate is weaker than Pullback Long V1 and much weaker than Pullback Short Core.

## Limitations

- Only ten trades.
- LINK remains negative.
- The stable neighborhood is narrow.
- The rule was discovered post hoc.
- It must remain experimental and cannot be added to V2 or production yet.

## Decision

Freeze separately as `BEARISH_CONTINUATION_EXPERIMENTAL_V1` for forward validation.
