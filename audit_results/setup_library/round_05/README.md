# Round 05 — Full rejected-opportunity replay exporter

## Scope

This round changes only the research/backtest tooling on the research branch. No production engine, API route, database model or user-facing signal flow is changed.

## Objective

Export every replay decision and every rejected candidate so Breakout, Breakdown and specialist Reversal research can use an unbiased dataset instead of `topMissed` / `latestEntries` samples.

## Files

- `backend/src/backtest/fullDecisionExporter.js`
- `backend/src/backtest/fullDecisionExporter.test.js`
- `backend/scripts/liveReplayRejectedOpportunities.mjs`
- `.github/workflows/test-full-decision-exporter.yml`

## Canonical command

Run from `backend/`:

```bash
node scripts/liveReplayRejectedOpportunities.mjs \
  --days=180 \
  --warmup-days=60 \
  --decision-timeframe=15m \
  --modes=conservative,hunter \
  --market=spot \
  --end-time=<FIXED_EPOCH_MS>
```

Run the 1h decision replay separately:

```bash
node scripts/liveReplayRejectedOpportunities.mjs \
  --days=180 \
  --warmup-days=60 \
  --decision-timeframe=1h \
  --modes=conservative,hunter \
  --market=spot \
  --end-time=<SAME_FIXED_EPOCH_MS>
```

A fixed `--end-time` is required for comparison between Codex reruns, even though the CLI permits a current-time run.

## Export layout

For each timeframe and mode the runner creates:

- `*_decisions.jsonl`: every stored decision row;
- `*_opportunities.jsonl`: every LONG/SHORT candidate row;
- `*_rejected.jsonl`: every rejected candidate row;
- `*_manifest.json`: expected/exported counts, hashes and completeness status;
- the normal Markdown replay report.

The full engine JSON is deleted after successful export by default to avoid duplicating a very large dataset. Pass `--keep-engine-json` only when the raw engine payload is explicitly required.

## Completeness guards

The exporter fails when:

- `decisions.length !== decisionsCount`;
- `rejected.length !== rejectedSummary.total`;
- the replay result does not contain mode arrays;
- a requested timeframe or replay window is invalid.

The manifest also records lookahead failures and SHA-256 hashes for every JSONL dataset.

## Decision schema

Each row includes:

- timestamp, symbol, market, timeframe and mode;
- candidate setup and side;
- score and decision status;
- rejection reason and rejecting filter;
- entry timing phase;
- closed-candle timestamp and `dataUsedUntil` proof;
- full indicator audit snapshot by timeframe;
- market regime, lifecycle, early-move and BTC context;
- proposed entry, stop, targets and risk/reward;
- filters passed and blocked;
- frozen-plan outcome when available;
- lookahead status and proof hash.

## Outcome limitation

Current `evaluateFrozenPlan` labels an immediate frozen entry on subsequent 5m candles. Therefore:

- `firstTriggerTimestamp` remains null;
- `exitTimestamp` remains null;
- fees and slippage in the rejected-opportunity label remain null;
- `labelingMode` explicitly states `FROZEN_PLAN_IMMEDIATE_ENTRY_5M_PATH`.

A later path-level trigger/fill simulator must populate those fields before the dataset can validate exact execution timing.

## Tests

```bash
node --check scripts/liveReplayRejectedOpportunities.mjs
node --test src/backtest/fullDecisionExporter.test.js
```

The test suite verifies:

1. accepted and rejected rows use the same schema;
2. indicator and lookahead proof fields survive export;
3. manifest counts match source counts;
4. a compact/truncated replay is rejected.

## Status

`EXPORTER_IMPLEMENTED_NOT_YET_FULLY_EXECUTED`

The full 180-day 15m and 1h datasets still need to be generated. Until their manifests pass, Breakout, Breakdown and Reversal candidate discovery remains blocked.
