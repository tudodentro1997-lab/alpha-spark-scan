# Andros Setup Library — Methodology

This package is simulation-only.

## Fixed workflow

1. Isolate one setup type.
2. Search broad, interpretable filter families.
3. Rank candidates on calibration periods.
4. Test on later validation periods.
5. Preserve a later holdout whenever the sample permits.
6. Test parameter neighborhoods, costs, assets and portfolio constraints.
7. Freeze only candidates that survive the predeclared criteria.
8. Save rejected and insufficient-sample results instead of forcing a winner.

## Status meanings

- `STRONG_CANDIDATE`: survived temporal, asset, sensitivity and cost checks.
- `EXPERIMENTAL_FROZEN_CANDIDATE`: promising and frozen for later validation, but missing one required evidence layer.
- `REJECTED_CURRENT_RULES`: current tested families did not produce a robust out-of-sample edge.
- `INSUFFICIENT_SAMPLE`: the replay does not contain enough executed examples.
- `NEXT_TO_TEST`: queued for the next specialist round.

No file in this package authorizes production use.
