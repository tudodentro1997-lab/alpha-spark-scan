// Pure checks: missing or contradictory exchange data is not proof of safety.
const ACTIVE = new Set(['OPEN', 'NEW', 'ACCEPTED', 'PARTIALLY_FILLED']);
const TERMINAL = new Set(['CLOSED', 'FILLED', 'CANCELED', 'CANCELLED', 'EXPIRED', 'REJECTED']);
const normalizedSymbol = value => String(value || '').split(':')[0].replace('/', '').toUpperCase();

export function futuresSymbolAliases(symbol) {
  const pair = String(symbol || '').split(':')[0];
  const quote = pair.split('/')[1];
  return [...new Set([symbol, pair, ...(quote ? [`${pair}:${quote}`] : [])])];
}

export function isActiveStopOrder(order, closingSide) {
  if (!order || String(order.side || order.info?.side || '').toLowerCase() !== closingSide) return false;
  const type = String(order.info?.orderType || order.info?.type || order.type || '').toUpperCase();
  const statuses = [order.status, order.info?.status, order.info?.algoStatus].filter(value => value != null);
  if (!statuses.length || !statuses.every(value => ACTIVE.has(String(value).toUpperCase()))) return false;
  const closeAll = order.closePosition ?? order.info?.closePosition;
  const reduceOnly = order.reduceOnly ?? order.info?.reduceOnly;
  const positionSide = String(order.info?.positionSide || order.positionSide || 'BOTH').toUpperCase();
  if (positionSide !== 'BOTH' && positionSide !== (closingSide === 'sell' ? 'LONG' : 'SHORT')) return false;
  const isReducing = value => value === true || value === 'true';
  return type.includes('STOP') && !type.includes('TAKE_PROFIT') &&
    (isReducing(closeAll) || isReducing(reduceOnly));
}

export function readPositionSnapshot(positions, symbol) {
  if (!Array.isArray(positions) || positions.some(position => !position || typeof position !== 'object' ||
    !(position.symbol || position.info?.symbol))) return { reliable: false, amount: null };
  const matching = positions.filter(position => normalizedSymbol(position.symbol || position.info?.symbol) === normalizedSymbol(symbol));
  if (positions.length > 0 && matching.length === 0) return { reliable: false, amount: null };
  const active = [];
  let amount = 0;
  for (const position of matching) {
    const raw = position.contracts ?? position.size ?? position.info?.positionAmt;
    if (raw == null || String(raw).trim() === '' || !Number.isFinite(Number(raw))) return { reliable: false, amount: null };
    const quantity = Math.abs(Number(raw));
    amount += quantity;
    if (!Number.isFinite(amount)) return { reliable: false, amount: null };
    if (quantity > 0) active.push(position);
  }
  return { reliable: true, amount, active, position: active.length === 1 ? active[0] : null };
}

export function confirmedExitFill(order, requestedAmount) {
  const status = String(order?.status || '').toUpperCase();
  const filled = order?.filled;
  if (!TERMINAL.has(status) || filled == null || String(filled).trim() === '' || !Number.isFinite(Number(filled))) return null;
  const amount = Number(filled);
  return amount >= 0 && amount <= requestedAmount * (1 + 1e-8) ? amount : null;
}

export function activeExposureFilter() {
  return { $or: [
    { status: { $in: ['PENDING', 'OPEN'] } },
    { status: 'ERROR', mode: 'REAL', orderState: 'DESYNC_REQUIRES_ATTENTION' }
  ] };
}

export function needsExposureRecovery(trade) {
  return trade.status === 'PENDING' || (trade.status === 'ERROR' && trade.mode === 'REAL' &&
    trade.orderState === 'DESYNC_REQUIRES_ATTENTION');
}
