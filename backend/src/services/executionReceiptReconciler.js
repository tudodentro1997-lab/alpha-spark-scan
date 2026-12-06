const finite = value => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number.isFinite(Number(value));
const compact = value => String(value || '').toUpperCase().split(':')[0].replace(/[/_-]/g, '');
const same = (left, right) => String(left ?? '') === String(right ?? '');
const tolerance = quantity => Math.max(1e-12, Math.abs(quantity) * 1e-8);

// Offline/read-only. Completeness of supplied receipts is not proof of their authenticity.
export function reconcileExecutionReceipts(trade = {}, receipts = {}) {
  const reasons = [];
  const fail = reason => { if (!reasons.includes(reason)) reasons.push(reason); };
  const result = () => ({ status: 'INDETERMINATE', reconciled: false, pnlQuote: null, pnlR: null,
    pnlBasis: 'UNVERIFIED_COSTS', measurementKind: 'EXECUTION_RECONCILIATION', liveAccountVerified: false, reasons });
  if (!trade || typeof trade !== 'object' || Array.isArray(trade) || !receipts || typeof receipts !== 'object' || Array.isArray(receipts)) {
    fail('INVALID_RECEIPT_ENVELOPE'); return result();
  }
  const required = ['tradeId', 'accountId', 'exchange', 'marketType', 'symbol', 'baseAsset', 'quoteAsset', 'direction'];
  if (required.some(key => typeof trade[key] !== 'string' || !trade[key])) fail('TRADE_IDENTITY_INCOMPLETE');
  if (!['spot', 'futures'].includes(trade.marketType) || !['LONG', 'SHORT'].includes(trade.direction)) fail('UNSUPPORTED_MARKET_OR_DIRECTION');
  if (trade.marketType === 'spot' && trade.direction !== 'LONG') fail('SPOT_SHORT_UNSUPPORTED');
  if (compact(trade.symbol) !== `${trade.baseAsset}${trade.quoteAsset}`) fail('SYMBOL_ASSET_MISMATCH');
  if (trade.mode !== 'REAL' || trade.physicalExecutionConfirmed !== true || trade.status !== 'CLOSED') fail('PHYSICAL_CLOSED_EXECUTION_NOT_CONFIRMED');
  if (!finite(trade.openedAt) || !finite(trade.closedAt) || Number(trade.closedAt) <= Number(trade.openedAt)) fail('INVALID_TRADE_TIMESTAMPS');
  if (receipts.evidenceType !== 'EXCHANGE_RECEIPTS' || !receipts.source) fail('RECEIPT_PROVENANCE_MISSING');
  const scopeMatches = row => ['accountId', 'exchange', 'marketType'].every(key => same(row[key], trade[key])) && compact(row.symbol) === compact(trade.symbol);
  if (!scopeMatches(receipts)) fail('RECEIPT_SCOPE_MISMATCH');
  if (receipts.coverage?.fillsComplete !== true || receipts.coverage?.feesComplete !== true) fail('FILL_OR_FEE_COVERAGE_INCOMPLETE');
  const entries = new Set(Array.isArray(trade.entryOrderIds) ? trade.entryOrderIds.map(String) : []);
  const exits = new Set(Array.isArray(trade.exitOrderIds) ? trade.exitOrderIds.map(String) : []);
  if (!entries.size || !exits.size || [...entries, ...exits].some(id => !id || id === 'undefined') || [...entries].some(id => exits.has(id))) fail('ORDER_IDENTITY_INCOMPLETE_OR_AMBIGUOUS');
  const fills = Array.isArray(receipts.fills) ? receipts.fills : [];
  const orders = Array.isArray(receipts.orders) ? receipts.orders : [];
  if (!fills.length || fills.length > 10000 || orders.length > 1000) fail('MISSING_OR_EXCESSIVE_RECEIPTS');
  if (trade.marketType === 'futures' && (trade.linear !== true || Number(trade.contractSize) !== 1 || trade.settleAsset !== trade.quoteAsset)) fail('NON_LINEAR_OR_UNKNOWN_CONTRACT');
  if (reasons.length) return result();

  let entryQty = 0, exitQty = 0, entryNotional = 0, exitNotional = 0, feesQuote = 0, baseFees = 0, inventory = 0;
  let duplicateFills = 0;
  const unique = new Map(), quantityByOrder = new Map();
  for (const fill of fills) {
    if (!fill || typeof fill !== 'object') { fail('INVALID_FILL'); continue; }
    const orderId = String(fill.orderId ?? '');
    if (!entries.has(orderId) && !exits.has(orderId)) continue;
    const role = entries.has(orderId) ? 'ENTRY' : 'EXIT';
    const expectedSide = (trade.direction === 'LONG') === (role === 'ENTRY') ? 'buy' : 'sell';
    if (!fill.id || !['amount', 'price', 'timestamp'].every(key => finite(fill[key])) || Number(fill.amount) <= 0 || Number(fill.price) <= 0) { fail('INVALID_FILL'); continue; }
    if (String(fill.side).toLowerCase() !== expectedSide) fail('FILL_SIDE_MISMATCH');
    if (Number(fill.timestamp) < Number(trade.openedAt) || Number(fill.timestamp) > Number(trade.closedAt)) fail('FILL_OUTSIDE_TRADE_WINDOW');
    if (['accountId', 'exchange', 'marketType', 'symbol'].some(key => fill[key] !== undefined &&
      (key === 'symbol' ? compact(fill[key]) !== compact(trade[key]) : !same(fill[key], trade[key])))) fail('FILL_SCOPE_MISMATCH');
    const oneWayPosition = fill.positionSide === 'BOTH' && trade.positionMode === 'ONE_WAY' && receipts.coverage?.exclusivePosition === true;
    if (fill.positionSide && fill.positionSide !== trade.direction && !oneWayPosition) fail('FILL_POSITION_SIDE_MISMATCH');
    const normalized = { ...fill, orderId, role, amount: Number(fill.amount), price: Number(fill.price), timestamp: Number(fill.timestamp) };
    const fingerprint = JSON.stringify([normalized.orderId, normalized.role, normalized.amount, normalized.price, normalized.timestamp, fill.fee]);
    const key = String(fill.id);
    if (unique.has(key)) {
      duplicateFills++;
      if (unique.get(key).fingerprint !== fingerprint) fail('CONFLICTING_FILL_RECEIPTS');
      continue;
    }
    unique.set(key, { ...normalized, fingerprint });
  }
  if (!unique.size) fail('NO_MATCHING_FILLS');
  const ordered = [...unique.values()].sort((a, b) => a.timestamp - b.timestamp || (a.role === b.role ? 0 : a.role === 'ENTRY' ? -1 : 1));
  for (const fill of ordered) {
    const fee = fill.fee;
    if (!fee || !finite(fee.cost) || !fee.currency || (Number(fee.cost) < 0 && fee.type !== 'REBATE')) {
      fail('FEE_MISSING_OR_INVALID'); continue;
    }
    const feeCost = Number(fee.cost);
    let inventoryFee = 0;
    if (trade.marketType === 'spot' && fee.currency === trade.baseAsset) {
      baseFees += feeCost;
      inventoryFee = feeCost;
    } else if (fee.currency === trade.quoteAsset) feesQuote += feeCost;
    else {
      const conversion = fee.conversion;
      if (!conversion || conversion.quoteAsset !== trade.quoteAsset || !finite(conversion.rate) || Number(conversion.rate) <= 0 ||
        Number(conversion.timestamp) !== fill.timestamp || !conversion.source) fail('FEE_CONVERSION_MISSING_OR_NON_CAUSAL');
      else feesQuote += feeCost * Number(conversion.rate);
    }
    quantityByOrder.set(fill.orderId, (quantityByOrder.get(fill.orderId) || 0) + fill.amount);
    if (fill.role === 'ENTRY') {
      entryQty += fill.amount; entryNotional += fill.price * fill.amount;
      inventory += fill.amount - inventoryFee;
    } else {
      exitQty += fill.amount; exitNotional += fill.price * fill.amount;
      inventory -= fill.amount + inventoryFee;
      if (inventory < -tolerance(entryQty)) fail('EXIT_EXCEEDS_AVAILABLE_QUANTITY');
    }
  }
  if (!(entryQty > 0) || !(exitQty > 0)) fail('MISSING_ENTRY_OR_EXIT_FILLS');
  if (Math.abs(inventory) > tolerance(entryQty)) fail('RESIDUAL_OR_UNCLOSED_QUANTITY');
  for (const orderId of [...entries, ...exits]) {
    const evidence = orders.filter(order => order && same(order.orderId, orderId));
    if (evidence.length !== 1 || evidence[0].terminal !== true || !finite(evidence[0].filledQuantity) ||
      Math.abs(Number(evidence[0].filledQuantity) - (quantityByOrder.get(orderId) || 0)) > tolerance(entryQty)) fail('ORDER_FILL_COVERAGE_NOT_PROVEN');
  }

  let fundingQuote = 0;
  if (trade.marketType === 'futures') {
    const coverage = receipts.coverage?.funding;
    if (!coverage || coverage.complete !== true || coverage.exclusiveExposure !== true ||
      Number(coverage.from) > Number(trade.openedAt) || Number(coverage.to) < Number(trade.closedAt) || !finite(coverage.from) || !finite(coverage.to) || !Array.isArray(receipts.funding)) fail('FUNDING_COVERAGE_INCOMPLETE_OR_AMBIGUOUS');
    const fundingIds = new Map();
    for (const event of Array.isArray(receipts.funding) ? receipts.funding : []) {
      if (!event || typeof event !== 'object') { fail('FUNDING_ALLOCATION_INVALID'); continue; }
      if (!event.id || !finite(event.amountQuote) || !finite(event.timestamp) || event.currency !== trade.quoteAsset ||
        !same(event.tradeId, trade.tradeId) || Number(event.timestamp) < Number(trade.openedAt) || Number(event.timestamp) > Number(trade.closedAt)) { fail('FUNDING_ALLOCATION_INVALID'); continue; }
      if (['accountId', 'exchange', 'marketType', 'symbol'].some(key => event[key] !== undefined &&
        (key === 'symbol' ? compact(event[key]) !== compact(trade[key]) : !same(event[key], trade[key])))) fail('FUNDING_SCOPE_MISMATCH');
      const signature = JSON.stringify([Number(event.amountQuote), Number(event.timestamp), event.currency]);
      if (fundingIds.has(String(event.id))) {
        if (fundingIds.get(String(event.id)) !== signature) fail('CONFLICTING_FUNDING_RECEIPTS');
        continue;
      }
      fundingIds.set(String(event.id), signature);
      fundingQuote += Number(event.amountQuote);
    }
  }
  if (reasons.length) return { ...result(), duplicateFills, matchedFills: unique.size };
  const directionSign = trade.direction === 'LONG' ? 1 : -1;
  const grossCashflowQuote = directionSign * (exitNotional - entryNotional);
  const pnlQuote = grossCashflowQuote - feesQuote + fundingQuote;
  if (!Number.isFinite(pnlQuote)) { fail('NON_FINITE_PNL'); return result(); }
  return { status: 'RECONCILED_FROM_PROVIDED_RECEIPTS', reconciled: true, measurementKind: 'EXECUTION_RECONCILIATION',
    liveAccountVerified: false, pnlBasis: 'NET_RECEIPT_RECONSTRUCTION', pnlUnit: trade.quoteAsset, pnlQuote,
    pnlR: finite(trade.initialRiskQuote) && Number(trade.initialRiskQuote) > 0 ? pnlQuote / Number(trade.initialRiskQuote) : null,
    grossCashflowQuote, feesQuote, baseFees, fundingQuote, entryQty, exitQty, remainingQty: inventory,
    entryVwap: entryNotional / entryQty, exitVwap: exitNotional / exitQty,
    matchedFills: unique.size, duplicateFills, reasons: [],
    notes: ['Supplied receipt completeness, not live account verification.', 'Spot base-asset fees reduce inventory/cashflow; never subtract them twice.'] };
}
