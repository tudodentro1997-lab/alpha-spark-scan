const DEFAULT_COOLDOWN_MS = 20 * 60 * 1000;
const lastSignals = new Map();
const STAGE_RANK = {
  NEUTRAL: 0,
  WATCHING: 1,
  SETUP: 2,
  ENTRY: 3,
  EXECUTABLE: 4,
};

function keyFor(signal) {
  const symbol = String(signal?.symbol || '').toUpperCase();
  const direction = signal?.rawSignal || signal?.signal || 'NO_TRADE';
  const timeframe = String(
    signal?.decisionTimeframe ||
    signal?.analysisTimeframe ||
    signal?.executionTF ||
    signal?.timeframe ||
    '15m'
  ).toLowerCase();
  return `${symbol}:${direction}:${timeframe}`;
}

export function canPublishSignal(signal, options = {}) {
  const cooldownMs = options.cooldownMs || DEFAULT_COOLDOWN_MS;
  const minScoreDelta = options.minScoreDelta ?? 5;
  const key = keyFor(signal);
  const previous = lastSignals.get(key);
  const now = Date.now();

  if (!previous) return { allowed: true };

  const age = now - previous.timestamp;
  const score = Number(signal?.confidenceScore || 0);
  const improvedEnough = score >= Number(previous.score || 0) + minScoreDelta;
  const advancedStage = (STAGE_RANK[signal?.signalStage] || 0) > (STAGE_RANK[previous.stage] || 0);

  if (age < cooldownMs && !improvedEnough && !advancedStage) {
    return {
      allowed: false,
      reason: `Cooldown ativo para ${key} (${Math.ceil((cooldownMs - age) / 60000)} min restantes).`,
    };
  }

  return { allowed: true };
}

export function markSignalPublished(signal) {
  lastSignals.set(keyFor(signal), {
    timestamp: Date.now(),
    score: Number(signal?.confidenceScore || 0),
    stage: signal?.signalStage || null,
  });
}

export function resetSignalCooldowns() {
  lastSignals.clear();
}
