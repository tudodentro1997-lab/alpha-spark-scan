const DEFAULT_COOLDOWN_MS = 20 * 60 * 1000;
const lastSignals = new Map();

function keyFor(signal) {
  const symbol = String(signal?.symbol || '').toUpperCase();
  const direction = signal?.rawSignal || signal?.signal || 'NO_TRADE';
  return `${symbol}:${direction}`;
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

  if (age < cooldownMs && !improvedEnough) {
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
