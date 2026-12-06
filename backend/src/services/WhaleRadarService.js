import crypto from 'crypto';
import { WhaleWallet } from '../models/WhaleWallet.js';
import { WhaleEvent } from '../models/WhaleEvent.js';
import { NexusRadarDetection } from '../models/NexusRadarDetection.js';
import { exchange } from './exchange.js';
import { webSocketService } from './websocket/index.js';
import logger from '../utils/logger.js';

export const WHALE_THRESHOLDS = Object.freeze({ whale: 5_000_000, largeWhale: 20_000_000, extreme: 50_000_000, critical: 100_000_000 });
const HYPERLIQUID_URL = 'https://api.hyperliquid.xyz/info';
const POSITION_TTL_MS = Math.max(5_000, Number(process.env.WHALE_RADAR_POSITION_TTL_MS) || 10_000);
const CONTEXT_TTL_MS = Math.max(15_000, Number(process.env.WHALE_RADAR_CONTEXT_TTL_MS) || 30_000);
const POLL_MS = Math.max(5_000, Number(process.env.WHALE_RADAR_POLL_MS) || 15_000);
const REQUEST_TIMEOUT_MS = 8_000;

const numberOrNull = value => { const n = Number(value); return Number.isFinite(n) ? n : null; };
const round = (value, digits = 4) => Number.isFinite(value) ? Number(value.toFixed(digits)) : null;
const symbolKey = symbol => String(symbol || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export function classifyWhaleSize(value) {
  const n = Number(value) || 0;
  if (n >= WHALE_THRESHOLDS.critical) return 'CRITICAL';
  if (n >= WHALE_THRESHOLDS.extreme) return 'EXTREME';
  if (n >= WHALE_THRESHOLDS.largeWhale) return 'LARGE_WHALE';
  if (n >= WHALE_THRESHOLDS.whale) return 'WHALE';
  return 'NOTABLE';
}

export function classifyLiquidationRisk(distance) {
  if (!Number.isFinite(distance)) return 'UNKNOWN';
  if (distance < 1) return 'CRITICAL';
  if (distance < 2) return 'VERY_HIGH';
  if (distance < 5) return 'HIGH';
  if (distance <= 10) return 'ATTENTION';
  return 'NORMAL';
}

export function calculateLiquidationDistance(markPrice, liquidationPrice) {
  const mark = numberOrNull(markPrice), liquidation = numberOrNull(liquidationPrice);
  return mark && mark > 0 && liquidation && liquidation > 0 ? round(Math.abs(liquidation - mark) / mark * 100) : null;
}

export function normalizeHyperliquidPosition(raw, wallet, walletAlias = '', detectedAt = Date.now()) {
  const position = raw?.position || raw || {};
  const sizeCoin = numberOrNull(position.szi);
  const entryPrice = numberOrNull(position.entryPx);
  const markPrice = numberOrNull(position.markPx || position.oraclePx);
  if (!sizeCoin || !entryPrice || !markPrice) return null;
  const liquidationPrice = numberOrNull(position.liquidationPx);
  const value = Math.abs(sizeCoin) * markPrice;
  return {
    wallet: String(wallet).toLowerCase(), walletAlias, exchange: 'hyperliquid', symbol: String(position.coin || '').toUpperCase(),
    side: sizeCoin > 0 ? 'LONG' : 'SHORT', sizeCoin: Math.abs(sizeCoin), positionValueUsd: round(value, 2),
    leverage: numberOrNull(position.leverage?.value ?? position.leverage), entryPrice, markPrice, liquidationPrice,
    liquidationDistancePct: calculateLiquidationDistance(markPrice, liquidationPrice), unrealizedPnlUsd: numberOrNull(position.unrealizedPnl),
    marginUsedUsd: numberOrNull(position.marginUsed), openedAt: null, detectedAt, updatedAt: detectedAt, source: 'hyperliquid', isReal: true
  };
}

export function detectWhalePositionChange(previous, current) {
  if (!previous && current) return 'NEW_POSITION';
  if (previous && !current) return 'CLOSE_POSITION';
  if (!previous || !current) return null;
  if (previous.side !== current.side) return 'FLIP_POSITION';
  const prior = Number(previous.positionValueUsd) || 0;
  const delta = prior > 0 ? (current.positionValueUsd - prior) / prior * 100 : 0;
  if (delta >= 10) return 'INCREASE_POSITION';
  if (delta <= -10) return 'DECREASE_POSITION';
  if (classifyLiquidationRisk(previous.liquidationDistancePct) !== classifyLiquidationRisk(current.liquidationDistancePct)) return 'LIQUIDATION_RISK';
  return null;
}

export function calculateWhalePressure(position, context = {}) {
  let score = 0; const drivers = [];
  const size = classifyWhaleSize(position.positionValueUsd);
  const sizePoints = { NOTABLE: 5, WHALE: 20, LARGE_WHALE: 35, EXTREME: 48, CRITICAL: 60 }[size]; score += sizePoints;
  if (sizePoints >= 35) drivers.push(`posição ${size === 'CRITICAL' ? 'acima de US$ 100M' : 'de grande porte'}`);
  const leverage = Number(position.leverage) || 0; if (leverage >= 20) { score += 12; drivers.push(`alavancagem ${leverage}x`); } else if (leverage >= 10) score += 6;
  const risk = classifyLiquidationRisk(position.liquidationDistancePct); const riskPoints = { CRITICAL: 20, VERY_HIGH: 16, HIGH: 10, ATTENTION: 4, NORMAL: 0, UNKNOWN: 0 }[risk]; score += riskPoints;
  if (riskPoints >= 10) drivers.push(`liquidação a ${position.liquidationDistancePct}%`);
  if (Number(context.openInterestUsd) > 0) score += 4;
  if (Math.abs(Number(context.oiChangePct)) >= 5) { score += 5; drivers.push('OI em variação relevante'); }
  if (Math.abs(Number(context.fundingRate)) >= 0.0005) score += 4;
  const finalScore = Math.min(100, Math.round(score));
  return { score: finalScore, level: finalScore >= 80 ? 'VERY_HIGH' : finalScore >= 60 ? 'HIGH' : finalScore >= 35 ? 'MODERATE' : 'LOW', drivers };
}

export class WhaleRadarService {
  constructor({ fetchImpl = globalThis.fetch, eventModel = WhaleEvent, walletModel = WhaleWallet, websocket = webSocketService } = {}) {
    this.fetch = fetchImpl; this.eventModel = eventModel; this.walletModel = walletModel; this.websocket = websocket;
    this.positionCache = new Map(); this.contextCache = new Map(); this.snapshots = new Map(); this.timer = null; this.running = false;
  }
  async requestWallet(address) {
    const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await this.fetch(HYPERLIQUID_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'clearinghouseState', user: address }), signal: controller.signal });
      if (!response.ok) throw new Error(`HYPERLIQUID_HTTP_${response.status}`);
      return await response.json();
    } finally { clearTimeout(timeout); }
  }
  async getWalletPositions(wallet) {
    const address = String(wallet.address || wallet).toLowerCase(); const cached = this.positionCache.get(address);
    if (cached && Date.now() - cached.updatedAt < POSITION_TTL_MS) return cached;
    try {
      const data = await this.requestWallet(address); const now = Date.now();
      const positions = (data?.assetPositions || []).map(raw => normalizeHyperliquidPosition(raw, address, wallet.alias || '', now)).filter(Boolean);
      const payload = { data: positions, source: 'hyperliquid', isReal: true, stale: false, updatedAt: now };
      this.positionCache.set(address, payload); return payload;
    } catch (error) {
      const stale = this.positionCache.get(address);
      if (stale) return { ...stale, stale: true, error: error.message };
      throw error;
    }
  }
  async getMarketContext(symbol) {
    const key = symbolKey(symbol), cached = this.contextCache.get(key);
    if (cached && Date.now() - cached.updatedAt < CONTEXT_TTL_MS) return cached;
    let derivatives = {};
    try { derivatives = await exchange.fetchDerivatives(`${key}/USDT`, 'binance', 'futures'); } catch { /* context is optional */ }
    const payload = { fundingRate: numberOrNull(derivatives?.fundingRate), openInterestUsd: numberOrNull(derivatives?.openInterestUsd), oiChangePct: numberOrNull(derivatives?.oiChangePct), source: derivatives?.available ? 'exchange' : null, isReal: Boolean(derivatives?.available), updatedAt: Date.now() };
    this.contextCache.set(key, payload); return payload;
  }
  async findNexusMatch(symbol, detectedAt) {
    const since = new Date(detectedAt - 6 * 60 * 60 * 1000);
    const hit = await NexusRadarDetection.findOne({ normalizedSymbol: symbolKey(symbol), detectedAt: { $gte: since, $lte: new Date(detectedAt) } }).sort({ detectedAt: -1 }).lean();
    return hit ? { nexusMatch: true, detectedBeforeWhaleEvent: true, minutesBefore: Math.floor((detectedAt - new Date(hit.detectedAt).getTime()) / 60000), direction: hit.direction, score: hit.score } : { nexusMatch: false };
  }
  buildEvent(position, eventType, context, nexusMatch) {
    const pressure = calculateWhalePressure(position, context); const risk = classifyLiquidationRisk(position.liquidationDistancePct);
    const severity = position.positionValueUsd >= WHALE_THRESHOLDS.critical || pressure.score >= 80 || (position.liquidationDistancePct !== null && position.liquidationDistancePct <= 2) ? 'CRITICAL' : position.positionValueUsd >= WHALE_THRESHOLDS.extreme || risk === 'HIGH' ? 'HIGH' : position.positionValueUsd >= WHALE_THRESHOLDS.largeWhale ? 'WATCH' : 'INFO';
    const fingerprint = [position.wallet, position.symbol, position.side, eventType, classifyWhaleSize(position.positionValueUsd), risk].join(':');
    return { eventId: crypto.randomUUID(), fingerprint, ...position, eventType, pressureScore: pressure.score, pressureLevel: pressure.level, severity, marketContext: context, nexusMatch, squeezeContext: { type: 'NEUTRAL', score: 0, source: 'andros_estimate', isReal: false } };
  }
  async persistAndBroadcast(event) {
    const latest = await this.eventModel.findOne({ fingerprint: event.fingerprint }).sort({ detectedAt: -1 }).lean();
    if (latest && Date.now() - new Date(latest.detectedAt).getTime() < 60_000) return null;
    const saved = await this.eventModel.create(event); const payload = { eventId: saved.eventId, symbol: saved.symbol, side: saved.side, positionValueUsd: saved.positionValueUsd, leverage: saved.leverage, entryPrice: saved.entryPrice, markPrice: saved.markPrice, liquidationPrice: saved.liquidationPrice, liquidationDistancePct: saved.liquidationDistancePct, pressureScore: saved.pressureScore, detectedAt: saved.detectedAt, source: saved.source, isReal: saved.isReal };
    const type = event.severity === 'CRITICAL' ? 'whale:critical-event' : `whale:${event.eventType.toLowerCase().replace(/_/g, '-')}`;
    this.websocket.broadcast(type, payload, 'whales'); return saved.toObject();
  }
  async pollWallet(wallet) {
    const response = await this.getWalletPositions(wallet); const current = new Map(response.data.map(position => [position.symbol, position])); const previous = this.snapshots.get(wallet.address) || new Map(); const events = [];
    for (const [symbol, position] of current) { const type = detectWhalePositionChange(previous.get(symbol), position); if (type) { const context = await this.getMarketContext(symbol); const nexusMatch = await this.findNexusMatch(symbol, position.detectedAt); const event = await this.persistAndBroadcast(this.buildEvent(position, type, context, nexusMatch)); if (event) events.push(event); } }
    for (const [symbol, position] of previous) if (!current.has(symbol)) { const context = await this.getMarketContext(symbol); const event = await this.persistAndBroadcast(this.buildEvent({ ...position, detectedAt: Date.now(), updatedAt: Date.now() }, 'CLOSE_POSITION', context, { nexusMatch: false })); if (event) events.push(event); }
    this.snapshots.set(wallet.address, current); await this.walletModel.updateOne({ _id: wallet._id }, { $set: { lastPolledAt: new Date(), lastError: '' } }); return { ...response, events };
  }
  async poll() { if (this.running) return; this.running = true; try { const wallets = await this.walletModel.find({ enabled: true }).sort({ priority: -1 }).lean(); await Promise.allSettled(wallets.map(wallet => this.pollWallet(wallet).catch(async error => { logger.warn(`[WHALE] ${wallet.alias || wallet.address}: ${error.message}`); await this.walletModel.updateOne({ _id: wallet._id }, { $set: { lastError: error.message } }); }))); } finally { this.running = false; } }
  start() { if (this.timer) return; this.poll().catch(error => logger.warn(`[WHALE] poll inicial falhou: ${error.message}`)); this.timer = setInterval(() => this.poll().catch(error => logger.warn(`[WHALE] poll falhou: ${error.message}`)), POLL_MS); }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
}

export const whaleRadarService = new WhaleRadarService();
