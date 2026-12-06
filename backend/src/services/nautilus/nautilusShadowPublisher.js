import { contractIdempotencyKey, validateNautilusContract } from './nautilusContractBuilder.js';
import { getNautilusConfig } from './nautilusConfig.js';
import { validateContractRemotely } from './nautilusClient.js';
import { incrementNautilusMetric } from './nautilusMetrics.js';

const accepted = new Set();

export async function publishNautilusShadowContract(contract, options = {}) {
  const config = options.config || getNautilusConfig();
  if (!config.enabled || config.mode !== 'shadow') return { published: false, reason: 'NAUTILUS_SHADOW_DISABLED' };
  const validation = validateNautilusContract(contract);
  incrementNautilusMetric('nautilus_contracts_received_total');
  if (!validation.success) {
    incrementNautilusMetric('nautilus_contracts_rejected_total');
    return { published: false, reason: 'NAUTILUS_CONTRACT_INVALID', issues: validation.error.issues };
  }
  const shadowMarkets = Array.isArray(config.shadowMarkets) ? config.shadowMarkets : ['crypto'];
  if (!shadowMarkets.includes(contract.market)) return { published: false, reason: 'NAUTILUS_MARKET_DISABLED' };
  if (contract.marketType === 'spot' && !config.allowSpot) return { published: false, reason: 'NAUTILUS_SPOT_DISABLED' };
  if (contract.marketType === 'futures' && !config.allowFutures) return { published: false, reason: 'NAUTILUS_FUTURES_DISABLED' };
  const key = contractIdempotencyKey(contract);
  if (accepted.has(key)) return { published: false, duplicate: true, reason: 'NAUTILUS_DUPLICATE_CONTRACT' };
  const response = await validateContractRemotely(contract, { config, fetchImpl: options.fetchImpl });
  if (!response.ok) {
    incrementNautilusMetric('nautilus_shadow_errors_total');
    return { published: false, reason: response.reason, fallbackUsed: true };
  }
  accepted.add(key);
  return { published: true, key, response: response.data };
}

export function resetNautilusPublisherState() { accepted.clear(); }
