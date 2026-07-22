# Round 05 validation evidence

## Local validation

The exporter and replay runner were copied into an isolated Node 22-compatible test directory and validated with:

```bash
node --check backend/scripts/liveReplayRejectedOpportunities.mjs
node --test backend/src/backtest/fullDecisionExporter.test.js
```

Result:

- 3 tests passed;
- 0 tests failed;
- syntax check passed.

Covered cases:

1. accepted and rejected decisions share the same schema;
2. indicators, rejection reason, risk/reward and lookahead proof survive export;
3. manifest expected/exported counts match;
4. compact/truncated decisions cause a hard failure.

## Validation against actual historical artifacts

The exporter was run against the previous successful 180-day replay JSON files.

Expected and observed failures:

```text
15m: FULL_EXPORT_DECISIONS_TRUNCATED:conservative:0/172800
1h:  FULL_EXPORT_DECISIONS_TRUNCATED:conservative:0/43200
```

This confirms that the old compact artifacts cannot be accidentally reused as a complete rejected-opportunity dataset.

## GitHub Actions status

Workflow: `Test Full Decision Exporter`

The first run and one retry failed before any workflow step was created. GitHub returned `steps: null` and no job logs, matching the repository's previous Actions infrastructure failure.

Therefore:

- the GitHub-hosted test did not execute;
- this is not evidence of a code assertion failure;
- local unit and syntax tests are the only completed execution evidence for round 05.

## Full replay status

The 180-day full decision replay has **not** been executed yet.

Reason:

- it requires market downloads and the full engine dependency environment;
- the available GitHub Actions runner failed before steps started;
- the local artifact environment contains only the previous compact replay output.

Breakout, Breakdown and Reversal research must remain blocked until both 15m and 1h run manifests report:

```text
completenessPass = true
lookaheadFailures = 0
decisionsExpected = decisionsExported
rejectedExpected = source rejected total
```
