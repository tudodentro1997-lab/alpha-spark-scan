const PUBLISHABLE_STAGES = new Set(['SETUP', 'ENTRY', 'EXECUTABLE']);

export function shouldPublishScannerSetup(analysis = {}) {
  return PUBLISHABLE_STAGES.has(String(analysis.signalStage || '').toUpperCase()) &&
    analysis.rawSignal !== 'NO_TRADE';
}

export function canBypassScannerCooldown() {
  return false;
}
