import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_OUTPUT_PATH = path.resolve(__dirname, '../../../data/nexus-pre-ignition-shadow/snapshots.jsonl');
const STABLE_BASES = new Set([
  'USDT', 'USDC', 'FDUSD', 'TUSD', 'USDP', 'DAI', 'USDE', 'BUSD', 'EUR', 'BRL'
]);

function num(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function stableId(prefix, parts = []) {
  const digest = createHash('sha256')
    .update(parts.map(part => String(part ?? '')).join('|'))
    .digest('hex')
    .slice(0, 20);
  return `${prefix}_${digest}`;
}

function normalizedBase(asset = {}) {
  return String(asset.base || asset.symbol || '')
    .toUpperCase()
    .replace(':USDT', '')
    .replace('/USDT', '')
    .replace(/USDT$/, '');
}

function observedPrice(analysis = {}) {
  return num(
    analysis.analysisPrice ?? analysis.entryPrice ?? analysis.price ?? analysis.ticker?.lastPrice,
    0
  );
}

export function selectPreIgnitionShadowCandidates(masterList = [], options = {}) {
  const limit = Math.max(1, Math.min(20, Math.round(num(options.limit, 5))));
  const minVolume = Math.max(0, num(options.minVolume, 750_000));
  const maxAbsChange = Math.max(0, num(options.maxAbsChange, 1.2));
  const maxSpreadPct = Math.max(0, num(options.maxSpreadPct, 0.6));

  return [...masterList]
    .filter(asset => {
      const base = normalizedBase(asset);
      const spread = asset.spreadPct == null ? null : num(asset.spreadPct, Infinity);
      return base &&
        !STABLE_BASES.has(base) &&
        num(asset.volume24h) >= minVolume &&
        Math.abs(num(asset.change24h)) < maxAbsChange &&
        (spread == null || spread <= maxSpreadPct);
    })
    .sort((a, b) => {
      const quietA = Math.abs(num(a.change24h));
      const quietB = Math.abs(num(b.change24h));
      if (quietA !== quietB) return quietA - quietB;
      return num(b.volume24h) - num(a.volume24h);
    })
    .slice(0, limit)
    .map(asset => ({
      ...asset,
      discoveryLane: 'PRE_IGNITION_SHADOW',
      preIgnitionShadowOnly: true
    }));
}

export function buildPreIgnitionShadowSnapshot(analysis = {}, meta = {}) {
  const observedAt = new Date(meta.observedAt || Date.now()).toISOString();
  const route = analysis.nexusAlphaRoute || {};
  const asset = analysis.asset || meta.asset || {};
  const marketType = analysis.marketType || meta.marketType || 'unknown';
  const symbol = String(analysis.symbol || asset.symbol || asset.base || 'UNKNOWN').toUpperCase();
  const direction = ['LONG', 'SHORT'].includes(String(route.direction || '').toUpperCase())
    ? String(route.direction).toUpperCase()
    : 'NEUTRAL';
  const timeframe = analysis.executionTF || analysis.decisionTimeframe || analysis.timeframe || 'multi';
  const bucket = Math.floor(Date.parse(observedAt) / (2 * 60 * 60 * 1000));
  const opportunityId = stableId('preignition', [
    analysis.exchangeSource || asset.source || 'unknown', marketType, symbol, direction, timeframe, bucket
  ]);
  const price = observedPrice(analysis);

  return {
    version: 'pre-ignition-shadow-v1',
    opportunityId,
    snapshotId: stableId('snapshot', [opportunityId, observedAt, price]),
    observedAt,
    exchange: analysis.exchangeSource || asset.source || null,
    marketType,
    symbol,
    direction,
    timeframe,
    price: price || null,
    change24h: num(asset.change24h ?? analysis.ticker?.priceChangePercent),
    volume24h: num(asset.volume24h ?? analysis.volume24h),
    route: route.key || 'UNCLASSIFIED',
    state: route.state || 'WATCHING',
    qualified: route.key === 'PRE_IGNITION',
    lifecyclePhase: analysis.movementLifecycle?.phase || null,
    earlyMovePhase: analysis.earlyMove?.phase || null,
    score: num(analysis.score100 ?? analysis.confidenceScore),
    reason: route.reason || 'Sem rota de pre-ignicao confirmada.',
    operational: false,
    canPublish: false,
    canEnterRadar: false,
    canExecute: false
  };
}

export function recordPreIgnitionShadowSnapshot(snapshot, outputPath = DEFAULT_OUTPUT_PATH) {
  if (!snapshot || snapshot.operational !== false) return false;
  try {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.appendFileSync(outputPath, `${JSON.stringify(snapshot)}\n`, 'utf8');
    return true;
  } catch {
    return false;
  }
}
