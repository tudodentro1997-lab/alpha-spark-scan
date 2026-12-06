const REQUIRED = Object.freeze({
  REVERSAL: ['atr', 'rsi'],
  CONTINUATION: ['atr', 'adx', 'ema21'],
  PULLBACK: ['atr', 'adx', 'ema21'],
  BREAKOUT: ['atr', 'adx'],
  COMPRESSION: ['atr', 'adx', 'bollinger'],
  SQUEEZE: ['atr', 'adx', 'bollinger'],
  RANGE: ['atr', 'adx'],
  CHOP: ['atr', 'adx'],
  FAKEOUT_RISK: ['atr', 'adx']
});

export function assessSetupReadiness({ setupType, klines = [], values = {} } = {}) {
  const indicatorAvailability = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, {
    available: typeof value === 'number' && Number.isFinite(value), value: typeof value === 'number' && Number.isFinite(value) ? value : null
  }]));
  const supported = Object.hasOwn(REQUIRED, setupType);
  const required = REQUIRED[setupType] || [];
  const missingRequired = required.filter(key => !indicatorAvailability[key]?.available);
  const missingOptional = Object.keys(values).filter(key => !required.includes(key) && !indicatorAvailability[key].available);
  const canEvaluateSetup = supported && klines.length >= 20 && missingRequired.length === 0;
  return { version: 'setup-readiness-v1', setupType, required, missingRequired, missingOptional, indicatorAvailability,
    canEvaluateSetup, status: !supported ? 'UNSUPPORTED_SETUP' : !canEvaluateSetup ? 'NOT_READY' : missingOptional.length ? 'PARTIAL' : 'READY',
    authorization: 'SEPARATE_FINAL_EXECUTION_DECISION', note: 'Availability does not imply a filter passed; EMA200 is not globally required.' };
}
