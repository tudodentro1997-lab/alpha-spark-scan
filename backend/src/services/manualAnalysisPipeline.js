const DEFAULT_OPTIONAL_TIMEOUT_MS = 8_000;

export function createSharedLoader(loader) {
  let pending = null;
  return () => {
    if (!pending) pending = Promise.resolve().then(loader);
    return pending;
  };
}

export async function runWithTimeout(loader, {
  timeoutMs = DEFAULT_OPTIONAL_TIMEOUT_MS,
  label = 'optional task'
} = {}) {
  let timeoutId;
  try {
    return await Promise.race([
      Promise.resolve().then(loader),
      new Promise((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
      })
    ]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

async function resolveOptional(label, loader, timeoutMs) {
  try {
    return {
      value: await runWithTimeout(loader, { timeoutMs, label }),
      error: null
    };
  } catch (error) {
    return {
      value: null,
      error: `${label}: ${error.message}`
    };
  }
}

export async function loadManualSharedEnrichments({
  loadBacktest,
  loadSentiment,
  loadFundamentals,
  timeoutMs = DEFAULT_OPTIONAL_TIMEOUT_MS
}) {
  const [backtest, sentiment, fundamentals] = await Promise.all([
    resolveOptional('backtest', loadBacktest, timeoutMs),
    resolveOptional('sentiment', loadSentiment, timeoutMs),
    resolveOptional('fundamentals', loadFundamentals, timeoutMs)
  ]);

  return {
    backtestStats: backtest.value,
    socialSentiment: sentiment.value,
    fundamentals: fundamentals.value,
    warnings: [backtest.error, sentiment.error, fundamentals.error].filter(Boolean)
  };
}
