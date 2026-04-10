import { useState, useEffect, useRef, useCallback } from "react";
import type { MarketType } from "@/lib/binance-api";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface OHLCBar {
  time: number; // Unix seconds (UTC)
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface VolumeBar {
  time: number;
  value: number;
  color: string;
}

export interface IndicatorPoint {
  time: number;
  value: number;
}

export type ChartInterval =
  | "1m" | "5m" | "15m" | "30m"
  | "1h" | "4h" | "1d" | "1w";

export interface TradingChartData {
  candles: OHLCBar[];
  volume: VolumeBar[];
  ema14: IndicatorPoint[];
  ema24: IndicatorPoint[];
  ema100: IndicatorPoint[];
  ema200: IndicatorPoint[];
  rsiSeries: IndicatorPoint[];
  macdLine: IndicatorPoint[];
  macdSignal: IndicatorPoint[];
  macdHistogram: IndicatorPoint[];
  isLoading: boolean;
  isConnected: boolean;
  lastPrice: number | null;
  lastChange: number | null; // % change vs prev close
}

// ─── Constants ────────────────────────────────────────────────────────────────

const WS_BASE_SPOT = "wss://stream.binance.com:9443/ws";
const WS_BASE_FUTURES = "wss://fstream.binance.com/ws";
const API_SPOT = "https://api.binance.com";
const API_FUTURES = "https://fapi.binance.com";

function klinesPath(market: MarketType) {
  return market === "futures" ? "/fapi/v1/klines" : "/api/v3/klines";
}

function wsBase(market: MarketType) {
  return market === "futures" ? WS_BASE_FUTURES : WS_BASE_SPOT;
}

// ─── Technical Analysis ───────────────────────────────────────────────────────

function calcEMASeries(closes: number[], times: number[], period: number): IndicatorPoint[] {
  if (closes.length < period) return [];
  const k = 2 / (period + 1);
  const result: IndicatorPoint[] = [];
  let ema = closes.slice(0, period).reduce((a, b) => a + b, 0) / period;
  result.push({ time: times[period - 1], value: ema });
  for (let i = period; i < closes.length; i++) {
    ema = closes[i] * k + ema * (1 - k);
    result.push({ time: times[i], value: ema });
  }
  return result;
}

function calcRSISeries(closes: number[], times: number[], period = 14): IndicatorPoint[] {
  if (closes.length < period + 1) return [];
  const result: IndicatorPoint[] = [];
  let avgGain = 0;
  let avgLoss = 0;

  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) avgGain += diff;
    else avgLoss -= diff;
  }
  avgGain /= period;
  avgLoss /= period;

  const rsiVal = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  result.push({ time: times[period], value: rsiVal });

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    const rsi = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    result.push({ time: times[i], value: rsi });
  }
  return result;
}

function calcMACDSeries(
  closes: number[],
  times: number[],
  fast = 12,
  slow = 26,
  signal = 9
): { macdLine: IndicatorPoint[]; signalLine: IndicatorPoint[]; histogram: IndicatorPoint[] } {
  const kFast = 2 / (fast + 1);
  const kSlow = 2 / (slow + 1);
  const kSignal = 2 / (signal + 1);

  if (closes.length < slow + signal) {
    return { macdLine: [], signalLine: [], histogram: [] };
  }

  let emaFast = closes.slice(0, fast).reduce((a, b) => a + b, 0) / fast;
  let emaSlow = closes.slice(0, slow).reduce((a, b) => a + b, 0) / slow;

  for (let i = fast; i < slow; i++) {
    emaFast = closes[i] * kFast + emaFast * (1 - kFast);
  }

  const macdValues: number[] = [];
  const macdTimes: number[] = [];

  for (let i = slow; i < closes.length; i++) {
    emaFast = closes[i] * kFast + emaFast * (1 - kFast);
    emaSlow = closes[i] * kSlow + emaSlow * (1 - kSlow);
    macdValues.push(emaFast - emaSlow);
    macdTimes.push(times[i]);
  }

  // Signal line EMA of MACD
  let sigEma = macdValues.slice(0, signal).reduce((a, b) => a + b, 0) / signal;
  const macdLine: IndicatorPoint[] = [];
  const signalLine: IndicatorPoint[] = [];
  const histogram: IndicatorPoint[] = [];

  for (let i = signal; i < macdValues.length; i++) {
    sigEma = macdValues[i] * kSignal + sigEma * (1 - kSignal);
    macdLine.push({ time: macdTimes[i], value: macdValues[i] });
    signalLine.push({ time: macdTimes[i], value: sigEma });
    histogram.push({ time: macdTimes[i], value: macdValues[i] - sigEma });
  }

  return { macdLine, signalLine, histogram };
}

// ─── Main Hook ────────────────────────────────────────────────────────────────

export function useTradingChart(
  symbol: string,
  interval: ChartInterval,
  market: MarketType
): TradingChartData {
  const [data, setData] = useState<TradingChartData>({
    candles: [],
    volume: [],
    ema14: [],
    ema24: [],
    ema100: [],
    ema200: [],
    rsiSeries: [],
    macdLine: [],
    macdSignal: [],
    macdHistogram: [],
    isLoading: true,
    isConnected: false,
    lastPrice: null,
    lastChange: null,
  });

  const wsRef = useRef<WebSocket | null>(null);
  const candlesRef = useRef<OHLCBar[]>([]);

  const recompute = useCallback((candles: OHLCBar[]) => {
    const closes = candles.map((c) => c.close);
    const times = candles.map((c) => c.time);

    const volume: VolumeBar[] = candles.map((c) => ({
      time: c.time,
      value: 0, // will be set separately
      color: c.close >= c.open ? "rgba(38,166,154,0.8)" : "rgba(239,83,80,0.8)",
    }));

    const ema14 = calcEMASeries(closes, times, 14);
    const ema24 = calcEMASeries(closes, times, 24);
    const ema100 = calcEMASeries(closes, times, 100);
    const ema200 = calcEMASeries(closes, times, 200);
    const rsiSeries = calcRSISeries(closes, times);
    const { macdLine, signalLine, histogram } = calcMACDSeries(closes, times);

    const lastPrice = closes[closes.length - 1] ?? null;
    const lastChange =
      closes.length >= 2
        ? ((closes[closes.length - 1] - closes[closes.length - 2]) /
            closes[closes.length - 2]) *
          100
        : null;

    return { volume, ema14, ema24, ema100, ema200, rsiSeries, macdLine, macdSignal: signalLine, macdHistogram: histogram, lastPrice, lastChange };
  }, []);

  // ── Fetch historic klines ──────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    setData((prev) => ({ ...prev, isLoading: true, isConnected: false }));
    candlesRef.current = [];

    const base = market === "futures" ? API_FUTURES : API_SPOT;
    const path = klinesPath(market);
    const url = `${base}${path}?symbol=${symbol.toUpperCase()}&interval=${interval}&limit=500`;

    fetch(url)
      .then((r) => r.json())
      .then((raw: any[]) => {
        if (cancelled) return;
        const candles: OHLCBar[] = raw.map((k: any[]) => ({
          time: Math.floor(k[0] / 1000),
          open: parseFloat(k[1]),
          high: parseFloat(k[2]),
          low: parseFloat(k[3]),
          close: parseFloat(k[4]),
        }));
        const volumes: VolumeBar[] = raw.map((k: any[], i) => ({
          time: Math.floor(k[0] / 1000),
          value: parseFloat(k[5]),
          color:
            parseFloat(k[4]) >= parseFloat(k[1])
              ? "rgba(38,166,154,0.8)"
              : "rgba(239,83,80,0.8)",
        }));

        candlesRef.current = candles;

        const computed = recompute(candles);

        setData({
          candles,
          volume: volumes,
          ...computed,
          isLoading: false,
          isConnected: false,
        });
      })
      .catch((err) => {
        if (!cancelled) {
          console.error("Chart fetch error:", err);
          setData((prev) => ({ ...prev, isLoading: false }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [symbol, interval, market, recompute]);

  // ── WebSocket for real-time updates ──────────────────────────────────────
  useEffect(() => {
    if (data.isLoading) return; // wait for history first

    const wsSymbol = symbol.toLowerCase();
    const wsUrl = `${wsBase(market)}/${wsSymbol}@kline_${interval}`;

    // Close previous WS
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setData((prev) => ({ ...prev, isConnected: true }));
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        const k = msg.k;
        if (!k) return;

        const bar: OHLCBar = {
          time: Math.floor(k.t / 1000),
          open: parseFloat(k.o),
          high: parseFloat(k.h),
          low: parseFloat(k.l),
          close: parseFloat(k.c),
        };

        const volBar: VolumeBar = {
          time: Math.floor(k.t / 1000),
          value: parseFloat(k.v),
          color: parseFloat(k.c) >= parseFloat(k.o) ? "rgba(38,166,154,0.8)" : "rgba(239,83,80,0.8)",
        };

        // Update candles array
        const candles = [...candlesRef.current];
        const lastIdx = candles.length - 1;
        if (lastIdx >= 0 && candles[lastIdx].time === bar.time) {
          candles[lastIdx] = bar;
        } else {
          candles.push(bar);
          if (candles.length > 1000) candles.shift();
        }
        candlesRef.current = candles;

        const computed = recompute(candles);

        // Update volume for last bar
        setData((prev) => {
          const vol = [...prev.volume];
          const vLast = vol.length - 1;
          if (vLast >= 0 && vol[vLast].time === volBar.time) {
            vol[vLast] = volBar;
          } else {
            vol.push(volBar);
            if (vol.length > 1000) vol.shift();
          }
          return {
            ...prev,
            candles,
            volume: vol,
            ...computed,
            isConnected: true,
          };
        });
      } catch (err) {
        console.error("WS parse error:", err);
      }
    };

    ws.onclose = () => {
      setData((prev) => ({ ...prev, isConnected: false }));
    };

    ws.onerror = (err) => {
      console.error("WS error:", err);
      setData((prev) => ({ ...prev, isConnected: false }));
    };

    return () => {
      ws.close();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.isLoading, symbol, interval, market]);

  return data;
}
