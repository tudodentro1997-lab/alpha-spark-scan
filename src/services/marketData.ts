import type { BinanceCandleRow, StringCandleRow, ProviderCandle } from '@/lib/exchange-payload-types';
import { fetchCandles } from "@/lib/exchange-hub-api";

export interface Kline {
  time: number; // timestamp em ms (Open Time)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type MarketDataSource = "binance" | "bybit" | "okx" | "hub_backend";

export interface MarketDataResult {
  source: MarketDataSource;
  candles: Kline[];
}

/**
 * Mapeamento de timeframes amigáveis para os formatos exigidos por cada exchange
 */
const TIMEFRAME_MAPS = {
  binance: {
    "4h": "4h",
    "1d": "1d",
    "1w": "1w",
    "1M": "1M"
  },
  bybit: {
    "4h": "240", // Minutos
    "1d": "D",
    "1w": "W",
    "1M": "M"
  },
  okx: {
    "4h": "4H",
    "1d": "1D",
    "1w": "1W",
    "1M": "1M"
  }
};

/**
 * Busca candles reais de BTC/USDT da Binance (API pública com CORS)
 */
async function fetchFromBinance(timeframe: string, limit: number): Promise<Kline[]> {
  const binanceTf = TIMEFRAME_MAPS.binance[timeframe] || "4h";
  const url = `https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=${binanceTf}&limit=${limit}`;
  
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Erro Binance API: ${response.statusText}`);
  }
  const rawData: BinanceCandleRow[] = await response.json();
  if (!Array.isArray(rawData)) {
    throw new Error("Formato de retorno inválido da Binance");
  }

  return rawData.map((item) => ({
    time: Number(item[0]),
    open: parseFloat(item[1]),
    high: parseFloat(item[2]),
    low: parseFloat(item[3]),
    close: parseFloat(item[4]),
    volume: parseFloat(item[5])
  }));
}

/**
 * Busca candles reais de BTC/USDT da Bybit (API pública com CORS)
 */
async function fetchFromBybit(timeframe: string, limit: number): Promise<Kline[]> {
  const bybitTf = TIMEFRAME_MAPS.bybit[timeframe] || "240";
  const url = `https://api.bybit.com/v3/market/kline?category=spot&symbol=BTCUSDT&interval=${bybitTf}&limit=${limit}`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Erro Bybit API: ${response.statusText}`);
  }
  const rawData: { retCode: number; retMsg: string; result: { list: StringCandleRow[] } } = await response.json();
  if (rawData.retCode !== 0 || !rawData.result?.list) {
    throw new Error(`Bybit retornou erro: ${rawData.retMsg}`);
  }

  // A Bybit retorna do mais novo para o mais antigo, precisamos inverter
  const list = rawData.result.list;
  return list.map((item) => ({
    time: Number(item[0]),
    open: parseFloat(item[1]),
    high: parseFloat(item[2]),
    low: parseFloat(item[3]),
    close: parseFloat(item[4]),
    volume: parseFloat(item[5])
  })).reverse();
}

/**
 * Busca candles reais de BTC/USDT da OKX (API pública com CORS)
 */
async function fetchFromOkx(timeframe: string, limit: number): Promise<Kline[]> {
  const okxTf = TIMEFRAME_MAPS.okx[timeframe] || "4H";
  const url = `https://www.okx.com/api/v5/market/candles?instId=BTC-USDT&bar=${okxTf}&limit=${limit}`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Erro OKX API: ${response.statusText}`);
  }
  const rawData: { code: string; msg: string; data: StringCandleRow[] } = await response.json();
  if (rawData.code !== "0" || !rawData.data) {
    throw new Error(`OKX retornou erro: ${rawData.msg}`);
  }

  // A OKX retorna do mais novo para o mais antigo, precisamos inverter
  const list = rawData.data;
  return list.map((item) => ({
    time: Number(item[0]),
    open: parseFloat(item[1]),
    high: parseFloat(item[2]),
    low: parseFloat(item[3]),
    close: parseFloat(item[4]),
    volume: parseFloat(item[5])
  })).reverse();
}

/**
 * Busca candles do Hub Backend (fallback final caso as conexões diretas falhem)
 */
async function fetchFromBackend(timeframe: string, limit: number): Promise<Kline[]> {
  const data = await fetchCandles("BTCUSDT", timeframe, limit);
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error("Backend Hub não retornou candles válidos");
  }

  return data.map((c: ProviderCandle & { time?: number }, index: number) => ({
    time: Number(c.time ?? c.openTime ?? c.closeTime ?? index),
    open: Number(c.open),
    high: Number(c.high),
    low: Number(c.low),
    close: Number(c.close),
    volume: Number(c.volume || 0)
  }));
}

/**
 * Método unificado para buscar candles com pipeline de resiliência automático (Binance -> Bybit -> OKX -> Backend)
 */
export async function getRealTimeCandles(
  timeframe: "4h" | "1d" | "1w" | "1M",
  limit = 200
): Promise<MarketDataResult> {
  // 1. Tentar Binance
  try {
    const candles = await fetchFromBinance(timeframe, limit);
    if (candles && candles.length > 0) {
      return { source: "binance", candles };
    }
  } catch (error) {
    console.warn("⚠️ Falha ao obter dados da Binance, tentando Bybit...", error);
  }

  // 2. Tentar Bybit
  try {
    const candles = await fetchFromBybit(timeframe, limit);
    if (candles && candles.length > 0) {
      return { source: "bybit", candles };
    }
  } catch (error) {
    console.warn("⚠️ Falha ao obter dados da Bybit, tentando OKX...", error);
  }

  // 3. Tentar OKX
  try {
    const candles = await fetchFromOkx(timeframe, limit);
    if (candles && candles.length > 0) {
      return { source: "okx", candles };
    }
  } catch (error) {
    console.warn("⚠️ Falha ao obter dados da OKX, tentando Backend Hub...", error);
  }

  // 4. Tentar Backend Hub (último recurso)
  try {
    const candles = await fetchFromBackend(timeframe, limit);
    return { source: "hub_backend", candles };
  } catch (error) {
    console.error("❌ Todas as fontes de market data falharam:", error);
    throw new Error("Impossível obter dados de mercado em tempo real.");
  }
}
