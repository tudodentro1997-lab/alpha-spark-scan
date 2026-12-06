import { createHash, createHmac } from 'node:crypto';
import { parseGateTestnetJson } from './gateTestnetJson.js';

const HOST = 'https://api-testnet.gateapi.io';
const LIMIT = 131072;
const QUERIES = [
  ['/api/v4/futures/usdt/positions', 'holding=true'],
  ['/api/v4/futures/usdt/orders', 'status=open&limit=100'],
  ['/api/v4/futures/usdt/price_orders', 'status=open&limit=100']
];

async function readJson(response) {
  if (!response.body || typeof response.body.getReader !== 'function') throw new Error('TESTNET_INVALID_RESPONSE');
  const declared = response.headers?.get('content-length');
  if (declared && /^\d+$/.test(declared) && (declared.length > 6 || Number(declared) > LIMIT)) {
    await response.body.cancel().catch(() => {});
    throw new Error('TESTNET_INVALID_RESPONSE');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal:true });
  let size = 0, body = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > LIMIT) {
        await reader.cancel().catch(() => {});
        throw new Error('TESTNET_INVALID_RESPONSE');
      }
      body += decoder.decode(value, { stream:true });
    }
    body += decoder.decode();
    return parseGateTestnetJson(body);
  } catch {
    throw new Error('TESTNET_INVALID_RESPONSE');
  } finally {
    reader.releaseLock();
  }
}

// This isolated diagnostic cannot authorize or send an order.
export function createGateTestnetReadOnly({ apiKey, apiSecret, fetchImpl = globalThis.fetch, now = Date.now } = {}) {
  if (typeof apiKey !== 'string' || !apiKey.trim() || typeof apiSecret !== 'string' || !apiSecret.trim()) throw new Error('TESTNET_CREDENTIALS_REQUIRED');
  if (typeof fetchImpl !== 'function' || typeof now !== 'function') throw new Error('TESTNET_INVALID_CONFIGURATION');

  async function query(path, queryString) {
    const timestamp = Math.floor(now() / 1000);
    if (!Number.isSafeInteger(timestamp) || timestamp <= 0) throw new Error('TESTNET_INVALID_TIME');
    const digest = createHash('sha512').update('').digest('hex');
    const message = ['GET', path, queryString, digest, String(timestamp)].join('\n');
    const sign = createHmac('sha512', apiSecret).update(message).digest('hex');
    const url = `${HOST}${path}${queryString ? `?${queryString}` : ''}`;
    let response;
    try {
      response = await fetchImpl(url, {
        method:'GET', redirect:'error', credentials:'omit', signal:AbortSignal.timeout(15000),
        headers:{ KEY:apiKey, SIGN:sign, Timestamp:String(timestamp), Accept:'application/json', 'X-Gate-Size-Decimal':'1' }
      });
    } catch {
      throw new Error('TESTNET_READ_FAILED');
    }
    if (!response?.ok) throw new Error('TESTNET_READ_FAILED');
    if (response.url !== url) throw new Error('TESTNET_RESPONSE_ORIGIN_INVALID');
    return readJson(response);
  }

  async function queryArray(path, queryString) {
    const result = await query(path, queryString);
    if (!Array.isArray(result) || result.some(item => !item || typeof item !== 'object' || Array.isArray(item))) throw new Error('TESTNET_INVALID_RESPONSE');
    return result;
  }

  return Object.freeze({
    async inspectExposure() {
      const [positionsPath, ordersPath, conditionalPath] = QUERIES;
      const positions = await queryArray(...positionsPath);
      const orders = await queryArray(...ordersPath);
      const conditionalOrders = await queryArray(...conditionalPath);
      return { environment:'GATE_TESTNET', positions:positions.length, orders:orders.length,
        conditionalOrders:conditionalOrders.length, paginationComplete:orders.length < 100 && conditionalOrders.length < 100,
        atomicSnapshot:false, executionPermission:'NOT_EVALUATED' };
    },
    async findOrderByText({ text, contract }) {
      if (typeof text !== 'string' || !/^t-[a-f0-9]{28}$/.test(text) || typeof contract !== 'string' || !/^[A-Z0-9]{2,20}_USDT$/.test(contract)) throw new Error('TESTNET_ORDER_ID_INVALID');
      let result;
      try { result = await query(`/api/v4/futures/usdt/orders/${text}`, ''); }
      catch { return { state:'UNKNOWN', reason:'ORDER_NOT_CONFIRMED' }; }
      const id = typeof result?.id_string === 'string' && /^[1-9][0-9]*$/.test(result.id_string) ? result.id_string
        : typeof result?.id === 'string' && /^[1-9][0-9]*$/.test(result.id) ? result.id
          : Number.isSafeInteger(result?.id) && result.id > 0 ? String(result.id) : null;
      if (!result || result.text !== text || result.contract !== contract || !id || !['open','finished'].includes(result.status)) {
        return { state:'UNKNOWN', reason:'ORDER_RESPONSE_INCONSISTENT' };
      }
      return { state:'FOUND', id, text, contract, orderStatus:result.status, executionPermission:'NOT_EVALUATED' };
    },
    async findFillsByOrder({orderId}) {
      if(typeof orderId!=='string'||!/^[1-9][0-9]{0,30}$/.test(orderId)) throw new Error('TESTNET_ORDER_ID_INVALID');
      return queryArray('/api/v4/futures/usdt/my_trades',`contract=BTC_USDT&order=${orderId}&limit=100`);
    },
    async findRecentBtcFills() {
      return queryArray('/api/v4/futures/usdt/my_trades','contract=BTC_USDT&limit=100');
    },
    async readAccountHistory({from,to} = {}) {
      const current=Math.floor(now()/1000);
      if(!Number.isSafeInteger(current)||!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||
         from<=0||to<from||to>current||to-from>8*86400) throw new Error('TESTNET_HISTORY_RANGE_INVALID');
      const records=await queryArray('/api/v4/futures/usdt/account_book',`from=${from}&to=${to}&limit=100&offset=0`);
      if(records.length>100)throw new Error('TESTNET_INVALID_RESPONSE');
      return {records,paginationComplete:records.length<100,executionPermission:'NOT_EVALUATED'};
    }
  });
}
