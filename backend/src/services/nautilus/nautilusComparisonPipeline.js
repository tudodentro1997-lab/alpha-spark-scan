import { runBacktestRemotely } from './nautilusClient.js';
import { adaptNautilusResult } from './nautilusResultAdapter.js';
import { compareAndrosNautilus } from './nautilusComparisonService.js';
import { notifyNautilusComparisonResult } from './nautilusTelegramAlerts.js';

export async function runNautilusComparison({ contract, candles, executionModel = 'REALISTIC', androsResult = {}, signal }, options = {}) {
  const response = await (options.runBacktest || runBacktestRemotely)({ contract, candles, executionModel }, options.clientOptions);
  if (!response?.ok) return { ok: false, reason: response?.reason || 'NAUTILUS_UNAVAILABLE' };
  const result = adaptNautilusResult(response.data?.result);
  const comparison = compareAndrosNautilus(androsResult, result);
  if (signal) {
    await (options.notifyResult || notifyNautilusComparisonResult)(signal, result, comparison, options.telegramOptions);
  }
  return { ok: true, result, comparison, executionModel: response.data?.executionModel, latencyMs: response.data?.latencyMs };
}
