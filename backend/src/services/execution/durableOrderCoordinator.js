import { createHash, randomUUID } from 'node:crypto';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const isTerminalOrder = order => ['closed', 'canceled', 'cancelled', 'expired', 'rejected', 'filled'].includes(String(order?.status || order?.info?.status || '').toLowerCase());
export const executionScopeKey = ({ exchange = 'binance', marketType = 'futures', mode = 'REAL', executionScope = 'LEGACY_GLOBAL', userId = null, exchangeAccountId = null } = {}) =>
  digest([String(exchange).toLowerCase(), marketType, mode, executionScope,
    executionScope === 'LEGACY_GLOBAL' ? '' : String(userId || ''), String(exchangeAccountId || '')]);
export const stableClientOrderId = (scope, kind, identity) => {
  if (!scope || !kind || !identity) throw new Error('EXECUTION_IDENTITY_REQUIRED');
  return `NX${digest([scope, kind, identity]).slice(0, 30)}`;
};
export function signalExecutionIdentity(signal = {}, manual = false) {
  const id = signal.signalId || signal.snapshotId || signal.executionRequestId;
  if (id) return String(id);
  const raw = signal.timestamp ?? signal.time ?? signal.klines?.at(-1)?.[0];
  const time = typeof raw === 'number' || /^\d+$/.test(String(raw)) ? Number(raw) : Date.parse(raw);
  if (Number.isFinite(time) && time > 0) return `${signal.opportunityId || ''}:${time}`;
  if (manual) return randomUUID();
  throw new Error('EXECUTION_IDENTITY_REQUIRED');
}

// Missing orders (including an exchange's history retention limit) never authorize a resend.
export async function lookupOrderByClientId(client, symbol, clientOrderId, kind = 'ENTRY') {
  const exchange = String(client?.id || '').toLowerCase();
  let orders;
  if (exchange === 'binance') {
    orders = [await client.fetchOrder(undefined, symbol, { clientOrderId, ...(kind === 'STOP' || kind === 'TP' ? { trigger: true } : {}) })];
  } else if (exchange === 'bybit') {
    const params = { orderLinkId: clientOrderId };
    orders = await client.fetchOrders(symbol, undefined, 1, params);
    if (Array.isArray(orders) && orders.length === 0) orders = await client.fetchClosedOrders(symbol, undefined, 1, params);
  } else {
    throw new Error('CLIENT_ID_LOOKUP_UNSUPPORTED');
  }
  if (!Array.isArray(orders)) throw new Error('INVALID_ORDER_LOOKUP');
  return orders.find(order => order?.id &&
    String(order.clientOrderId || order.info?.clientOrderId || order.info?.clientAlgoId || order.info?.orderLinkId || '') === clientOrderId) || null;
}

export class DurableOrderCoordinator {
  constructor(store) { this.store = store; }

  async isLaneAvailable(scope, lane) {
    const stored = await this.store.findOne({ _id: `lock:${digest([scope, lane])}` });
    return !stored || (stored.recordType === 'LOCK' && stored.state === 'RELEASED');
  }

  async acquire(scope, lane) {
    const _id = `lock:${digest([scope, lane])}`, owner = randomUUID();
    try { await this.store.create({ _id, recordType: 'LOCK', state: 'HELD', owner }); }
    catch (error) {
      if (error.code !== 11000) throw error;
      const result = await this.store.updateOne({ _id, state: { $in: ['RELEASED', 'RECOVERY'] } }, { $set: { state: 'HELD', owner } });
      if (result.modifiedCount !== 1) return null;
    }
    return { _id, owner };
  }

  async release(lock) {
    if (!lock) return false;
    const result = await this.store.updateOne({ _id: lock._id, owner: lock.owner, state: 'HELD' }, { $set: { state: 'RELEASED' } });
    return result.modifiedCount === 1;
  }

  async park(lock) {
    if (!lock) return false;
    const result = await this.store.updateOne({ _id: lock._id, owner: lock.owner, state: 'HELD' }, { $set: { state: 'RECOVERY' } });
    return result.modifiedCount === 1;
  }

  async submit({ scope, kind, identity, request, send, lookup, beforeSend = async () => {} }) {
    if (!request || !['buy', 'sell'].includes(request.side) || !request.symbol ||
      !(request.amount > 0) || !Number.isFinite(request.amount) ||
      (request.price !== undefined && (!(request.price > 0) || !Number.isFinite(request.price)))) throw new Error('INVALID_ORDER_INTENT');
    const clientOrderId = stableClientOrderId(scope, kind, identity);
    const _id = `order:${clientOrderId}`;
    const fingerprint = digest([request.symbol, request.side, request.amount, request.price ?? null, request.reduceOnly === true]);
    let fresh = false;
    try {
      await this.store.create({ _id, recordType: 'ORDER', state: 'RESERVED', clientOrderId, fingerprint, kind });
      fresh = true;
    } catch (error) {
      if (error.code !== 11000) throw error;
      const stored = await this.store.findOne({ _id });
      if (!stored || stored.fingerprint !== fingerprint) return { success: false, ambiguous: true, error: 'EXECUTION_INTENT_MISMATCH', clientOrderId };
    }
    if (fresh) {
      // The trade/exit record must be durable too, before any exchange call.
      await beforeSend(clientOrderId);
      const result = await this.store.updateOne({ _id, state: 'RESERVED' }, { $set: { state: 'DISPATCHING' } });
      if (result.modifiedCount !== 1) throw new Error('EXECUTION_RESERVATION_LOST');
      try {
        const response = await send(clientOrderId);
        if (response?.success && (response.orderId || response.raw?.id)) {
          // Never interrupt physical protection because acknowledgement persistence failed.
          let receiptPersisted = true;
          try {
            const acknowledgement = await this.store.updateOne({ _id, state: 'DISPATCHING' }, { $set: { state: 'ACKNOWLEDGED', orderId: String(response.orderId || response.raw.id) } });
            receiptPersisted = acknowledgement.modifiedCount === 1;
          }
          catch { receiptPersisted = false; }
          return { ...response, clientOrderId, receiptPersisted };
        }
      } catch { /* The exchange may have accepted the request before a timeout. */ }
    }
    try {
      const order = await lookup(clientOrderId);
      if (order?.id && String(order.clientOrderId || order.info?.clientOrderId || order.info?.clientAlgoId || order.info?.orderLinkId || '') === clientOrderId) {
        return { success: true, orderId: order.id, clientOrderId, filled: order.filled, price: order.average || order.price, status: order.status, raw: order, recovered: true };
      }
    } catch { /* Query failure is uncertainty, not proof that no order exists. */ }
    return { success: false, ambiguous: true, error: 'EXECUTION_STATUS_UNKNOWN', clientOrderId };
  }
}
