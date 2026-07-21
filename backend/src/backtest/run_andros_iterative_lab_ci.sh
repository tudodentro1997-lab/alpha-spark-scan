#!/usr/bin/env bash
set -uo pipefail

: "${LAB_OUTPUT_DIR:?LAB_OUTPUT_DIR obrigatorio}"
mkdir -p "${LAB_OUTPUT_DIR}"

run_and_record() {
  local name="$1"
  shift
  set +e
  "$@" 2>&1 | tee "${LAB_OUTPUT_DIR}/${name}.log"
  local status=${PIPESTATUS[0]}
  printf '%s\n' "${status}" > "${LAB_OUTPUT_DIR}/${name}.status"
  set -e
  return 0
}

set -e

run_and_record focused_tests node --test \
  backend/src/tests/tradeSimulator.test.js \
  backend/src/tests/rejectedTradesAnalyzer.test.js \
  backend/src/tests/executionWatcher.test.js \
  backend/src/tests/marketRegimeEngine.test.js \
  backend/src/tests/movementLifecycleEngine.test.js \
  backend/src/tests/entryTriggerEngine.test.js \
  backend/src/tests/setupAwarePlanBuilder.test.js

python3 backend/src/backtest/prepare_andros_lab_cache.py \
  2>&1 | tee "${LAB_OUTPUT_DIR}/prepare_cache.log"

unset NEXUS_AGENTS_SHADOW_DISABLED || true
run_and_record baseline_runner \
  node --max-old-space-size=6144 backend/src/backtest/andros_iterative_engine_lab.mjs baseline

python3 backend/src/backtest/apply_andros_lab_integrity_patch.py \
  2>&1 | tee "${LAB_OUTPUT_DIR}/apply_integrity_patch.log"

git diff -- \
  backend/src/services/analysis/indicators.js \
  backend/src/backtest/liveReplayEngine.js \
  > "${LAB_OUTPUT_DIR}/research_integrity_patch.diff"

node --check backend/src/services/analysis/indicators.js
node --check backend/src/backtest/liveReplayEngine.js

node --input-type=module <<'NODE' 2>&1 | tee "${LAB_OUTPUT_DIR}/indicator_invariants.log"
import { calcRSI, calcADX } from './backend/src/services/analysis/indicators.js';

const flatRsi = calcRSI(Array(80).fill(100), 14, false);
if (flatRsi !== 50) {
  throw new Error(`FLAT_RSI_EXPECTED_50_GOT_${flatRsi}`);
}

const rising = Array.from({ length: 80 }, (_, index) => 100 + index * 0.5);
const risingRsi = calcRSI(rising, 14, false);
if (!Number.isFinite(risingRsi) || risingRsi < 99) {
  throw new Error(`RISING_RSI_EXPECTED_NEAR_100_GOT_${risingRsi}`);
}

const falling = Array.from({ length: 80 }, (_, index) => 140 - index * 0.5);
const fallingRsi = calcRSI(falling, 14, false);
if (!Number.isFinite(fallingRsi) || fallingRsi > 1) {
  throw new Error(`FALLING_RSI_EXPECTED_NEAR_0_GOT_${fallingRsi}`);
}

const candles = [];
let price = 100;
for (let i = 0; i < 140; i += 1) {
  const drift = i % 11 < 7 ? 0.85 : -0.38;
  const open = price;
  const close = price + drift;
  candles.push({
    open,
    high: Math.max(open, close) + 0.45,
    low: Math.min(open, close) - 0.35,
    close,
    volume: 1000 + i * 3,
  });
  price = close;
}
const adx = calcADX(candles, 14);
if (!adx || !Number.isFinite(adx.value) || adx.value < 0 || adx.value > 100) {
  throw new Error(`ADX_INVALID_${JSON.stringify(adx)}`);
}

console.log(JSON.stringify({ flatRsi, risingRsi, fallingRsi, adx }, null, 2));
NODE

unset NEXUS_AGENTS_SHADOW_DISABLED || true
run_and_record fixed_shadow_on_runner \
  node --max-old-space-size=6144 backend/src/backtest/andros_iterative_engine_lab.mjs fixed_shadow_on

export NEXUS_AGENTS_SHADOW_DISABLED=true
run_and_record candidate_runner \
  node --max-old-space-size=6144 backend/src/backtest/andros_iterative_engine_lab.mjs candidate

cat > "${LAB_OUTPUT_DIR}/job_metadata.json" <<EOF
{
  "symbol": "${LAB_SYMBOL:-}",
  "display": "${LAB_DISPLAY:-}",
  "split": "${LAB_SPLIT:-}",
  "endTime": "${LAB_END_TIME:-}",
  "days": ${LAB_DAYS:-0},
  "headSha": "${GITHUB_SHA:-}",
  "researchOnly": true
}
EOF

python3 - <<'PY'
import json
import os
import pathlib

root = pathlib.Path(os.environ['LAB_OUTPUT_DIR'])
statuses = {}
for file in root.glob('*.status'):
    try:
        statuses[file.stem] = int(file.read_text().strip())
    except Exception:
        statuses[file.stem] = None
(root / 'execution_statuses.json').write_text(json.dumps(statuses, indent=2), encoding='utf-8')
print(json.dumps(statuses, indent=2))
PY

exit 0
