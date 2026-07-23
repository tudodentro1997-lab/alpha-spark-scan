export const WALK_FORWARD_POLICY = Object.freeze({
  calibrationPct: 0.60,
  validationPct: 0.20,
  blindTestPct: 0.20,
  labels: Object.freeze({
    calibration: 'CALIBRATION_60',
    validation: 'VALIDATION_20',
    blindTest: 'BLIND_TEST_20'
  })
});

function num(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function buildWalkForwardBoundaries({ startTime, endTime } = {}) {
  const start = num(startTime);
  const end = num(endTime);
  if (start == null || end == null || end <= start) throw new Error('WALK_FORWARD_WINDOW_INVALID');
  const duration = end - start;
  const calibrationEnd = start + duration * WALK_FORWARD_POLICY.calibrationPct;
  const validationEnd = calibrationEnd + duration * WALK_FORWARD_POLICY.validationPct;
  return {
    startTime: start,
    calibrationEnd,
    validationEnd,
    endTime: end,
    policy: WALK_FORWARD_POLICY
  };
}

export function assignWalkForwardBlock(timestampMs, boundaries) {
  const timestamp = num(timestampMs);
  if (timestamp == null) return 'OUTSIDE_WINDOW';
  if (timestamp < boundaries.startTime || timestamp > boundaries.endTime) return 'OUTSIDE_WINDOW';
  if (timestamp < boundaries.calibrationEnd) return WALK_FORWARD_POLICY.labels.calibration;
  if (timestamp < boundaries.validationEnd) return WALK_FORWARD_POLICY.labels.validation;
  return WALK_FORWARD_POLICY.labels.blindTest;
}

export function annotateWalkForward(rows = [], options = {}) {
  const timestamps = rows.map(row => num(row.timestampMs)).filter(value => value != null);
  const startTime = num(options.startTime) ?? (timestamps.length ? Math.min(...timestamps) : null);
  const endTime = num(options.endTime) ?? (timestamps.length ? Math.max(...timestamps) : null);
  const boundaries = buildWalkForwardBoundaries({ startTime, endTime });
  return {
    boundaries,
    rows: rows.map(row => ({
      ...row,
      walkForwardBlock: assignWalkForwardBlock(row.timestampMs, boundaries),
      parameterSelectionAllowed: assignWalkForwardBlock(row.timestampMs, boundaries) === WALK_FORWARD_POLICY.labels.calibration,
      blindTest: assignWalkForwardBlock(row.timestampMs, boundaries) === WALK_FORWARD_POLICY.labels.blindTest
    }))
  };
}

export function assertNoBlindTestOptimization(records = []) {
  const violations = records.filter(record =>
    record.walkForwardBlock === WALK_FORWARD_POLICY.labels.blindTest &&
    (record.usedForParameterSelection === true || record.optimizedOnThisBlock === true)
  );
  return {
    pass: violations.length === 0,
    violations: violations.map(record => record.eventId || record.timestampMs)
  };
}
