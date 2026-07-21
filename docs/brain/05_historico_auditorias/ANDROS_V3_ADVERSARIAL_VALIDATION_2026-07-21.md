# Andros — V3 Adversarial Validation

**Date:** 21 July 2026  
**Scope:** simulation and research only. No production file was changed.

## Version separation

- V1 remains the setup-specific filter.
- V2 remains frozen as the momentum 2-of-3 candidate.
- V3 does not silently replace V2. It is an adversarial validation package designed to try to break V2.
- All V3 files are stored separately and include a manifest and a reproducibility script.

## Frozen candidate results

| Candidate | Trades | Win rate | PF | Average | Total |
|---|---:|---:|---:|---:|---:|
| V1 setup-specific | 27 | 88.89% | 8.16 | +0.872R | +23.56R |
| V2 momentum 2/3 | 24 | 95.83% | 23.16 | +1.019R | +24.45R |
| Pullback Short Core | 15 | 93.33% | 15.26 | +1.049R | +15.74R |

## 1. Momentum ablation

The 2-of-3 rule was compared with ADX only, RSI only, MACD only, any one confirmation and all three confirmations.

- All-three confirmation raised selectivity but reduced the sample.
- ADX alone remained strong.
- The frozen 2-of-3 rule preserved 24 trades and the best balance between sample size and quality.
- Across 28 ADX/RSI threshold combinations using 2-of-3, 27 passed the predeclared robustness rule.
- The only failure was the most restrictive area, ADX 30 and RSI 55, because it fell below the required sample size.

## 2. Global parameter landscape

A total of **12,000 wide randomized configurations** were tested.

- Robust configurations: **1170**
- Robust rate: **9.75%**
- 1-of-3 momentum robust rate: **25.91%**
- 2-of-3 momentum robust rate: **6.60%**
- 3-of-3 momentum robust rate: **0%** under the minimum-trade requirement.

A second test perturbed **5,000 configurations near V2**:

- Robust configurations: **1720**
- Robust rate: **34.40%**

Interpretation: the edge is not present everywhere, but V2 sits inside a positive neighborhood rather than on a single magic coordinate.

## 3. Probability of backtest overfitting

Combinatorially symmetric temporal validation used eight chronological blocks and 67 valid train/test partitions.

- Probability that the training champion ranked below the test median: **44.78%**
- Median test percentile: **60.53%**
- Selected configuration remained positive in test: **100.00%**
- Worst selected test result: **+3.30R**

This is the most important V3 warning:

> The strategy family remained positive, but the exact ranking of the “best” parameter combination was unstable.

Therefore V2 should remain simple and frozen. Selecting a new champion after every test would increase overfitting.

## 4. Weekly block bootstrap

The weekly bootstrap resampled one-, two- and four-week blocks, preserving clustered trade periods and weeks without trades.

For V2 with four-week blocks:

- 2.5% lower bound of average return: **+0.611R**
- 2.5% lower bound of PF: **5.52**
- Probability of non-positive total: **0% within the resampled historical blocks**

Limitation: bootstrap cannot invent a future market regime absent from the six-month history.

## 5. Bayesian sample-size stress

Under a skeptical Beta(5,5) prior for the V2 win rate:

- 95% lower bound: **68.10%**
- posterior median: **82.99%**
- probability of remaining above the estimated break-even win rate: **99.997%**
- probability of the true win rate exceeding 90%: only **10.61%**

Therefore the historical 95.83% must not be advertised as the true future win rate. The evidence supports an edge, not a guaranteed 95% rate.

## 6. Risk Monte Carlo

One hundred-trade sequences were simulated under empirical, skeptical and harsh degradation scenarios.

### Skeptical scenario at 1% risk

- 5th-percentile terminal return: **+26.49%**
- median terminal return: **+81.63%**
- 95th-percentile maximum drawdown: **8.48%**
- probability of terminal loss: **0.51%**

### Harsh scenario at 1% risk

Assumptions: 70% win rate, winners reduced by 0.20R and losses increased to 1.50R.

- 5th-percentile terminal return: **-3.79%**
- median terminal return: **+19.36%**
- 95th-percentile maximum drawdown: **15.87%**
- probability of terminal loss: **8.72%**

At 2% risk, the harsh 95th-percentile drawdown rose to approximately **29.50%**. The evidence supports keeping risk at 1% or lower.

## 7. Portfolio rule stress

The V2 raw candidate was retested with:

- one, two, three and five simultaneous positions;
- one, three, five and ten trades per day;
- zero-, four-, twelve- and twenty-four-hour cooldowns.

Every tested portfolio combination remained positive.

- Maximum one open position: 15 trades, PF 16.15, +1.114R average.
- Maximum two positions: 23 trades, PF 22.87, +1.049R average.
- Maximum three positions: 24 trades, PF 23.16, +1.019R average.

The result is not dependent on allowing three simultaneous positions.

## 8. Alternative filters attempted

Six hundred nearby configurations were tested with additional gates.

The frozen V2 had the highest robustness repetition rate. The following changes reduced repeatability:

- excluding `PRE_EXPLOSION`;
- excluding `SLIGHTLY_LATE_REDUCED_SIZE`;
- requiring volume above 0.75 on 5m or 15m;
- requiring only `EARLY_EXPANSION`;
- adding another Bollinger ceiling;
- rejecting every `regimeAction=INVALID`.

No extra gate earned promotion to V3.

## 9. Market-regime and calendar dependence

- Removing every Sunday trade still produced PF **12.50** and +0.906R average.
- Weekdays alone remained positive.
- The result is therefore not solely a Sunday effect.
- The 15m timeframe supplied 21 of 24 V2 trades.
- The 1h timeframe supplied only three trades and remains statistically under-sampled.

## 10. Score calibration

The raw engine score was not monotonically related to outcome.

For consensus Pullback Short trades, the Spearman correlation between score and resultR was approximately **0.08**, with no statistical significance.

Higher score should be treated as a minimum gate, not as a calibrated probability of winning. A score of 80 must not be shown to users as “80% chance”.

## 11. Trade-management hypothesis

Maximum favorable excursion showed:

- 23/24 trades reached 1R;
- 20/24 reached 1.5R;
- 17/24 reached 2R;
- 11/24 reached 2.5R;
- 9/24 reached 3R.

This creates a legitimate hypothesis for a separate fixed-2R or simplified-partial replay. It is **not validated yet**, because full candle-path execution and unresolved exits must be replayed under the alternative management rule.

## Final decision

### Keep frozen

- V2 momentum 2-of-3.
- Pullback Short Core as the strongest independent setup.
- One-percent maximum research risk.

### Do not promote

- No new V3 filter.
- No claim of a true 95% future win rate.
- No score-as-probability display.
- No fixed-2R management without path-level replay.
- No BTC execution.
- No Bullish Continuation standalone promotion until it produces a real later-period sample.

V3 strengthens the case that the family contains an edge, while also proving that repeatedly selecting the highest-PF configuration would be overfitting.
