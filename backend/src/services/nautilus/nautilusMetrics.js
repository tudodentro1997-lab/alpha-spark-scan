const counters = new Map([
  ['nautilus_requests_total', 0],
  ['nautilus_request_duration_seconds', 0],
  ['nautilus_contracts_received_total', 0],
  ['nautilus_contracts_rejected_total', 0],
  ['nautilus_shadow_trades_total', 0],
  ['nautilus_shadow_errors_total', 0],
  ['nautilus_result_mismatches_total', 0],
  ['nautilus_queue_depth', 0],
  ['nautilus_heartbeat_age_seconds', -1],
  ['nautilus_circuit_breaker_state', 0]
]);

export function incrementNautilusMetric(name, amount = 1) {
  if (!counters.has(name)) return;
  counters.set(name, Number(counters.get(name)) + Number(amount || 0));
}

export function setNautilusMetric(name, value) {
  if (counters.has(name) && Number.isFinite(Number(value))) counters.set(name, Number(value));
}

export function getNautilusMetricsSnapshot() {
  return Object.fromEntries(counters);
}

export function resetNautilusMetrics() {
  for (const name of counters.keys()) counters.set(name, name === 'nautilus_heartbeat_age_seconds' ? -1 : 0);
}
