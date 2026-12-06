const TESTNET_BASE = 'https://api-testnet.gateapi.io/api/v4/futures/usdt/contracts/';

function positiveDecimal(value) {
  if (typeof value !== 'string' || value.length > 32 || !/^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const units = BigInt(whole + fraction);
  return units > 0n ? { units, scale:fraction.length } : null;
}

function compareDecimal(a, b) {
  const scale = Math.max(a.scale, b.scale);
  const left = a.units * 10n ** BigInt(scale - a.scale);
  const right = b.units * 10n ** BigInt(scale - b.scale);
  return left < right ? -1 : left > right ? 1 : 0;
}

async function readLimitedJson(response) {
  const maxBytes = 65536;
  const declared = response.headers?.get('content-length');
  if (declared && /^\d+$/.test(declared) && (declared.length > 6 || Number(declared) > maxBytes)) {
    if (response.body?.cancel) await response.body.cancel().catch(() => {});
    throw new Error('BODY_TOO_LARGE');
  }
  if (!response.body || typeof response.body.getReader !== 'function') throw new Error('BODY_UNAVAILABLE');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', {fatal:true});
  let bytes = 0, text = '';
  try {
    for (;;) {
      const {value, done} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) { await reader.cancel().catch(() => {}); throw new Error('BODY_TOO_LARGE'); }
      text += decoder.decode(value, {stream:true});
    }
    text += decoder.decode();
    return JSON.parse(text);
  } finally { reader.releaseLock(); }
}

// Public Testnet metadata only. No authentication, order methods or production fallback.
export function createGateTestnetPublic({ fetchImpl = globalThis.fetch } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('TESTNET_FETCH_UNAVAILABLE');
  return Object.freeze({
    async getContract(contract) {
      if (typeof contract !== 'string' || !/^[A-Z0-9]{2,20}_USDT$/.test(contract)) throw new Error('INVALID_TESTNET_CONTRACT');
      const target = `${TESTNET_BASE}${contract}`;
      let response;
      try {
        response = await fetchImpl(target, { method:'GET', headers:{'X-Gate-Size-Decimal':'1'}, credentials:'omit', redirect:'error', signal:AbortSignal.timeout(10000) });
      } catch { throw new Error('TESTNET_PUBLIC_REQUEST_FAILED'); }
      if (!response?.ok) throw new Error('TESTNET_PUBLIC_REQUEST_FAILED');
      if (response.url !== target) throw new Error('TESTNET_RESPONSE_ORIGIN_INVALID');
      let data;
      try { data = await readLimitedJson(response); } catch { throw new Error('INVALID_TESTNET_CONTRACT_DATA'); }
      const min = positiveDecimal(data?.order_size_min), max = positiveDecimal(data?.order_size_max);
      const multiplier = positiveDecimal(data?.quanto_multiplier), priceRound = positiveDecimal(data?.order_price_round);
      if (!data || data.name !== contract || typeof data.in_delisting !== 'boolean' || typeof data.enable_decimal !== 'boolean' ||
          !min || !max || !multiplier || !priceRound || compareDecimal(min,max) > 0 ||
          (!data.enable_decimal && (min.units % (10n ** BigInt(min.scale)) !== 0n || max.units % (10n ** BigInt(max.scale)) !== 0n))) {
        throw new Error('INVALID_TESTNET_CONTRACT_DATA');
      }
      return { name:data.name, inDelisting:data.in_delisting, supportsFractionalContracts:data.enable_decimal,
        minimumContracts:data.order_size_min, maximumContracts:data.order_size_max, quantoMultiplier:data.quanto_multiplier,
        priceIncrement:data.order_price_round, environment:'GATE_TESTNET', executionPermission:'NOT_EVALUATED' };
    }
  });
}
