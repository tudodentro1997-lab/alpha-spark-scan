const PUBLISHABLE_STAGES = new Set(['SETUP', 'ENTRY', 'EXECUTABLE']);

function hasDirectionalSignal(analysis = {}) {
  const rawSignal = String(analysis.rawSignal || '').toUpperCase();
  if (rawSignal.includes('LONG') || rawSignal.includes('SHORT')) return true;

  const fallback = String(
    analysis.direction ||
    analysis.signal ||
    analysis.executionPlan?.direction ||
    ''
  ).toUpperCase();
  return fallback.includes('LONG') || fallback.includes('SHORT');
}

export function shouldPublishScannerSetup(analysis = {}) {
  return PUBLISHABLE_STAGES.has(String(analysis.signalStage || '').toUpperCase()) &&
    hasDirectionalSignal(analysis);
}

export function canBypassScannerCooldown() {
  return false;
}
