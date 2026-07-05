import { Settings } from '../../models/Settings.js';

export const ANDROS_INTELLIGENT_TIMEFRAMES = ['1m', '3m', '5m', '15m', '30m', '1h', '4h', '1d'];

export const ANDROS_INTELLIGENT_FIXED_ASSETS = Object.freeze({
  crypto: [
    'BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'BNB/USDT', 'XRP/USDT',
    'DOGE/USDT', 'ADA/USDT', 'AVAX/USDT', 'LINK/USDT', 'DOT/USDT',
    'NEAR/USDT', 'SUI/USDT', 'SEI/USDT', 'ARB/USDT', 'OP/USDT',
    'INJ/USDT', 'FET/USDT', 'WIF/USDT', 'PEPE/USDT', 'FLOKI/USDT'
  ],
  forex: ['EUR/USD', 'GBP/USD', 'USD/JPY', 'USD/CHF', 'AUD/USD', 'USD/CAD', 'NZD/USD', 'EUR/JPY', 'GBP/JPY', 'XAU/USD'],
  stock: ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'AMZN', 'META', 'GOOGL', 'PETR4.SA', 'VALE3.SA', 'ITUB4.SA'],
  commodity: ['GC=F', 'SI=F', 'CL=F', 'NG=F', 'KC=F', 'ZS=F', 'ZC=F']
});

export const ANDROS_INTELLIGENT_PROVIDER_PRIORITY = Object.freeze({
  crypto: ['binance', 'bybit'],
  forex: ['yahoo'],
  stock: ['yahoo'],
  commodity: ['yahoo']
});

export const ANDROS_INTELLIGENT_MARKET_TYPE = Object.freeze({
  crypto: 'spot',
  forex: 'forex',
  stock: 'stock',
  commodity: 'commodity'
});

export const MARKET_MOVEMENT_THRESHOLDS = Object.freeze({
  crypto: {
    confirmThresholdPct: 0.35,
    strongBodyPct: 0.8,
    wideRangePct: 1.2,
    extremeBodyPct: 2.5,
    extremeRangePct: 3.0
  },
  forex: {
    confirmThresholdPct: 0.12,
    strongBodyPct: 0.18,
    wideRangePct: 0.35,
    extremeBodyPct: 0.6,
    extremeRangePct: 0.9
  },
  stock: {
    confirmThresholdPct: 0.45,
    strongBodyPct: 0.7,
    wideRangePct: 1.1,
    extremeBodyPct: 2.0,
    extremeRangePct: 3.0
  },
  commodity: {
    confirmThresholdPct: 0.30,
    strongBodyPct: 0.5,
    wideRangePct: 0.9,
    extremeBodyPct: 1.5,
    extremeRangePct: 2.5
  }
});

export function getAndrosMovementThresholds(market) {
  return MARKET_MOVEMENT_THRESHOLDS[String(market || '').toLowerCase()]
    || MARKET_MOVEMENT_THRESHOLDS.crypto;
}

export function isAndrosIntelligentEnabled() {
  return String(process.env.ANDROS_INTELLIGENT_ENABLED || 'true').toLowerCase() !== 'false';
}

export async function getAndrosIntelligentEnabledSetting() {
  try {
    const setting = await Settings.findOne({ key: 'andros_intelligent_enabled' }).lean();
    if (!setting) {
      await Settings.findOneAndUpdate(
        { key: 'andros_intelligent_enabled' },
        { key: 'andros_intelligent_enabled', value: true },
        { upsert: true }
      );
      return true;
    }
    return String(setting.value).toLowerCase() !== 'false';
  } catch {
    return isAndrosIntelligentEnabled();
  }
}

export async function setAndrosIntelligentEnabledSetting(enabled) {
  const value = Boolean(enabled);
  await Settings.findOneAndUpdate(
    { key: 'andros_intelligent_enabled' },
    { key: 'andros_intelligent_enabled', value },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  return value;
}

export function getAndrosIntelligentCycleMinutes() {
  const raw = Number(process.env.ANDROS_INTELLIGENT_INTERVAL_MINUTES || 5);
  return Number.isFinite(raw) ? Math.max(1, Math.min(60, Math.floor(raw))) : 5;
}

export function getAndrosIntelligentMaxAssetsPerCycle() {
  const raw = Number(process.env.ANDROS_INTELLIGENT_MAX_ASSETS_PER_CYCLE || 60);
  return Number.isFinite(raw) ? Math.max(1, Math.min(60, Math.floor(raw))) : 60;
}

export function timeframeToMs(timeframe) {
  const value = String(timeframe || '').trim();
  const n = Number(value.slice(0, -1));
  const unit = value.slice(-1);
  if (!Number.isFinite(n) || n <= 0) return 60_000;
  if (unit === 'm') return n * 60_000;
  if (unit === 'h') return n * 60 * 60_000;
  if (unit === 'd') return n * 24 * 60 * 60_000;
  return 60_000;
}

export function normalizeAndrosAssetSymbol(symbol) {
  return String(symbol || '').trim().toUpperCase();
}
