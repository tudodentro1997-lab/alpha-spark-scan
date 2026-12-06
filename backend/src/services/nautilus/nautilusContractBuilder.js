import crypto from 'node:crypto';
import { z } from 'zod';

export const NAUTILUS_CONTRACT_VERSION = 'andros-nautilus-v1';

const utcTimestamp = z.string().datetime({ offset: true }).refine(value => value.endsWith('Z'), 'timestamp must be UTC (Z)');
const positiveFinite = z.number().finite().positive();
const nonNegativeFinite = z.number().finite().nonnegative();
const hash = z.string().regex(/^[a-f0-9]{64}$/i);

const entrySchema = z.object({
  type: z.enum(['MARKET', 'LIMIT', 'STOP_LIMIT']),
  idealPrice: positiveFinite,
  zoneLow: positiveFinite,
  zoneHigh: positiveFinite
}).strict().superRefine((entry, ctx) => {
  if (entry.zoneLow > entry.idealPrice || entry.idealPrice > entry.zoneHigh) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'idealPrice must be inside entry zone' });
  }
});

const takeProfitSchema = z.object({
  level: z.number().int().min(1).max(3),
  price: positiveFinite,
  closePercentage: positiveFinite.max(100)
}).strict();

export const androsNautilusContractSchema = z.object({
  contractVersion: z.literal(NAUTILUS_CONTRACT_VERSION),
  signalId: z.string().min(1).max(160),
  correlationId: z.string().min(1).max(160),
  source: z.enum(['AUTO_SIGNAL', 'RADAR', 'MANUAL', 'REPLAY']),
  mode: z.enum(['BACKTEST', 'SHADOW']),
  createdAt: utcTimestamp,
  decisionTimestamp: utcTimestamp,
  market: z.literal('crypto'),
  marketType: z.enum(['spot', 'futures']),
  venue: z.enum(['BINANCE', 'BYBIT']),
  symbol: z.string().regex(/^[A-Z0-9]+\/[A-Z0-9]+$/),
  instrumentId: z.string().regex(/^[A-Z0-9]+\.(BINANCE|BYBIT)$/),
  baseAsset: z.string().regex(/^[A-Z0-9]+$/),
  quoteAsset: z.string().regex(/^[A-Z0-9]+$/),
  pricePrecision: z.number().int().min(0).max(18),
  quantityPrecision: z.number().int().min(0).max(18),
  minQuantity: positiveFinite,
  minNotional: positiveFinite,
  timeframe: z.string().regex(/^\d+(m|h|d)$/i),
  direction: z.enum(['LONG', 'SHORT']),
  signalStage: z.enum(['ENTRY', 'EXECUTABLE']),
  setupType: z.string().min(1).max(120),
  regime: z.string().min(1).max(120),
  score: z.number().finite().min(0).max(100),
  entry: entrySchema,
  stopLoss: positiveFinite,
  takeProfits: z.array(takeProfitSchema).min(1).max(3),
  moveStopToBreakevenAfter: z.literal('TP1'),
  risk: z.object({
    capital: positiveFinite,
    riskPercentage: positiveFinite.max(100),
    maxLoss: positiveFinite
  }).strict(),
  costModel: z.object({
    makerFee: nonNegativeFinite.max(1),
    takerFee: nonNegativeFinite.max(1),
    estimatedSlippageBps: nonNegativeFinite.max(10_000)
  }).strict(),
  dataSnapshot: z.object({
    lastClosedCandleTimestamp: utcTimestamp,
    dataHash: hash,
    candlesHash: hash
  }).strict(),
  guards: z.array(z.string().max(160)).max(100),
  blockers: z.array(z.string().max(160)).max(100),
  metadata: z.record(z.string(), z.unknown())
}).strict().superRefine((contract, ctx) => {
  if (new Date(contract.dataSnapshot.lastClosedCandleTimestamp) > new Date(contract.decisionTimestamp)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['dataSnapshot', 'lastClosedCandleTimestamp'], message: 'closed candle cannot be after decision' });
  }
  if (contract.blockers.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['blockers'], message: 'blocked signal cannot be simulated' });
  }
  const partialSum = contract.takeProfits.reduce((sum, tp) => sum + tp.closePercentage, 0);
  if (Math.abs(partialSum - 100) > 1e-8) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['takeProfits'], message: 'close percentages must sum to 100' });
  }
  const prices = contract.takeProfits.map(tp => tp.price);
  if (new Set(contract.takeProfits.map(tp => tp.level)).size !== contract.takeProfits.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['takeProfits'], message: 'TP levels must be unique' });
  }
  if (contract.direction === 'LONG') {
    if (contract.stopLoss >= contract.entry.zoneLow) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['stopLoss'], message: 'LONG stop must be below entry zone' });
    if (prices.some((price, index) => price <= contract.entry.zoneHigh || (index > 0 && price <= prices[index - 1]))) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['takeProfits'], message: 'LONG TPs must be increasing above entry zone' });
  } else {
    if (contract.stopLoss <= contract.entry.zoneHigh) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['stopLoss'], message: 'SHORT stop must be above entry zone' });
    if (prices.some((price, index) => price >= contract.entry.zoneLow || (index > 0 && price >= prices[index - 1]))) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['takeProfits'], message: 'SHORT TPs must be decreasing below entry zone' });
  }
  const decimals = value => (String(value).split('.')[1] || '').length;
  for (const [path, value] of [['entry.idealPrice', contract.entry.idealPrice], ['entry.zoneLow', contract.entry.zoneLow], ['entry.zoneHigh', contract.entry.zoneHigh], ['stopLoss', contract.stopLoss], ...contract.takeProfits.map((tp, i) => [`takeProfits.${i}.price`, tp.price])]) {
    if (decimals(value) > contract.pricePrecision) ctx.addIssue({ code: z.ZodIssueCode.custom, path: path.split('.'), message: 'price exceeds instrument precision' });
  }
});

export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

export function sha256(value) {
  return crypto.createHash('sha256').update(typeof value === 'string' ? value : canonicalJson(value)).digest('hex');
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  Object.values(value).forEach(deepFreeze);
  return value;
}

export function validateNautilusContract(contract) {
  return androsNautilusContractSchema.safeParse(contract);
}

export function buildNautilusContract(input) {
  const parsed = androsNautilusContractSchema.parse({ ...input, contractVersion: NAUTILUS_CONTRACT_VERSION });
  return deepFreeze(structuredClone(parsed));
}

export function buildNautilusContractFromAutoSignal(autoSignalContract, context = {}) {
  if (autoSignalContract?.allowed !== true || !autoSignalContract?.signal) {
    throw new Error('AUTO_SIGNAL_CONTRACT_REQUIRED');
  }
  const signal = autoSignalContract.signal;
  const symbol = String(signal.symbol || context.symbol || '').toUpperCase();
  const [baseAsset, quoteAsset] = symbol.split('/');
  const prices = [signal.takeProfit1, signal.takeProfit2, signal.takeProfit3].filter(value => Number(value) > 0).map(Number);
  const closePercentages = context.closePercentages;
  if (!Array.isArray(closePercentages) || closePercentages.length !== prices.length) {
    throw new Error('CLOSE_PERCENTAGES_REQUIRED_FOR_EACH_TP');
  }
  const createdAt = context.createdAt || new Date().toISOString();
  return buildNautilusContract({
    signalId: String(context.signalId || signal.executionContract?.feedId || ''),
    correlationId: String(context.correlationId || ''),
    source: context.source || 'AUTO_SIGNAL', mode: context.mode || 'SHADOW',
    createdAt, decisionTimestamp: context.decisionTimestamp,
    market: 'crypto', marketType: String(signal.marketType || context.marketType || '').toLowerCase(),
    venue: String(context.venue || '').toUpperCase(), symbol,
    instrumentId: context.instrumentId, baseAsset, quoteAsset,
    pricePrecision: context.pricePrecision, quantityPrecision: context.quantityPrecision,
    minQuantity: context.minQuantity, minNotional: context.minNotional,
    timeframe: String(signal.timeframe || signal.executionTF || context.timeframe || '').toLowerCase(),
    direction: String(signal.direction || signal.rawSignal || '').toUpperCase(),
    signalStage: String(signal.signalStage || '').toUpperCase(),
    setupType: String(signal.setupType || signal.setup?.name || context.setupType || ''),
    regime: String(signal.marketRegime?.dominantRegime || signal.dominantRegime || context.regime || ''),
    score: Number(signal.confidenceScore ?? signal.score100 ?? signal.score),
    entry: {
      type: context.entryType,
      idealPrice: Number(signal.entryPrice ?? signal.entry),
      zoneLow: Number(signal.entryLow ?? signal.entryRange?.low),
      zoneHigh: Number(signal.entryHigh ?? signal.entryRange?.high)
    },
    stopLoss: Number(signal.stopLoss),
    takeProfits: prices.map((price, index) => ({ level: index + 1, price, closePercentage: closePercentages[index] })),
    moveStopToBreakevenAfter: 'TP1', risk: context.risk, costModel: context.costModel,
    dataSnapshot: context.dataSnapshot,
    guards: Array.isArray(context.guards) ? context.guards : [],
    blockers: Array.isArray(signal.executionBlockers) ? signal.executionBlockers : [],
    metadata: context.metadata || {}
  });
}

export function contractIdempotencyKey(contract) {
  return `${contract.signalId}:${contract.contractVersion}`;
}
