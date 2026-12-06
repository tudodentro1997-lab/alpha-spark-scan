// Phase 1 has no runtime override: changing this requires a separate review.
export function isObservationOnly() { return true; }

export function observationOrderRefusal() {
  return { success: false, error: 'OBSERVATION_ONLY', message: 'Execucao indisponivel no modo de observacao.' };
}

function isTradingMutation(name) {
  const key = String(name).toLowerCase();
  return ['request', 'fetch2', 'fetch'].includes(key)
    || /^(create|edit|cancel).*(order|orders)/.test(key)
    || /^(close|reduce).*position/.test(key)
    || /^(private|fapi|dapi|sapi|papi|eapi).*(post|put|patch|delete)/.test(key)
    || /^set(leverage|margin|position|trading|stop|takeprofit)/.test(key);
}

export function protectObservationClient(client) {
  if (!client || typeof client !== 'object') throw new TypeError('EXCHANGE_CLIENT_REQUIRED');
  return new Proxy(client, {
    get(target, property) {
      const value = Reflect.get(target, property, target);
      if (typeof value !== 'function') return value;
      if (isTradingMutation(property)) return async () => {
        const error = new Error('Real execution is disabled in observation mode');
        error.code = 'OBSERVATION_ONLY';
        throw error;
      };
      return value.bind(target);
    }
  });
}
