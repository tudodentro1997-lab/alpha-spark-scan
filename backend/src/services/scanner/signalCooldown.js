const DEFAULT_COOLDOWN_MS = 20 * 60 * 1000;
const lastSignals = new Map();
import { buildSignalCooldownKey } from '../marketIdentity.js';
const STAGE_RANK = {
  NEUTRAL: 0,
  WATCHING: 1,
  SETUP: 2,
  ENTRY: 3,
  EXECUTABLE: 4,
};

function keyFor(signal) {
  const direction = signal?.rawSignal || signal?.signal || 'NO_TRADE';
  return buildSignalCooldownKey({
    exchange: signal?.exchange || signal?.source || 'binance',
    marketType: signal?.marketType || 'spot',
    symbol: signal?.symbol,
    direction,
    timeframe: signal?.timeframe,
    mode: signal?.mode,
  });
}

export { keyFor as buildCooldownKey };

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
