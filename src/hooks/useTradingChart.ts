// @ts-nocheck
import { useState, useEffect, useRef, useCallback } from "react";
import { getApiBaseUrl, type SupportedMarketType } from "@/lib/exchange-hub-api";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface OHLCBar {
  time: number; // Unix seconds (UTC)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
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
  
export interface LiquidationEvent {
  symbol: string;
  side: "BUY" | "SELL"; // BUY = Short Liquidation, SELL = Long Liquidation
  price: number;
  quantity: number;
  usdValue: number;
  time: number;
}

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
  bbUpper: IndicatorPoint[];
  bbLower: IndicatorPoint[];
  bbMiddle: IndicatorPoint[];
  vwap: IndicatorPoint[];
  liquidations: LiquidationEvent[];
  isLoading: boolean;
  isConnected: boolean;
  lastPrice: number | null;
  lastChange: number | null; // % change vs prev close
}

function wsBase(market: SupportedMarketType) {
  return market === "futures" 
    ? "wss://fstream.binance.com/ws" 
    : "wss://stream.binance.com:9443/ws";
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
  if (closes.length < slow + signal) {
    return { macdLine: [], signalLine: [], histogram: [] };
  }

  const emaAligned = (values: number[], period: number): Array<number | null> => {
    if (values.length < period) return Array(values.length).fill(null);
    const k = 2 / (period + 1);
    const out: Array<number | null> = Array(values.length).fill(null);
    let ema = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
    out[period - 1] = ema;
    for (let i = period; i < values.length; i++) {
      ema = values[i] * k + ema * (1 - k);
      out[i] = ema;
    }
    return out;
  };

  const emaFast = emaAligned(closes, fast);
  const emaSlow = emaAligned(closes, slow);
  const macdValues: Array<number | null> = closes.map((_, i) =>
    emaFast[i] != null && emaSlow[i] != null ? emaFast[i]! - emaSlow[i]! : null
  );

  const compactMacd = macdValues.filter((v): v is number => v != null);
  const compactSignal = emaAligned(compactMacd, signal);
  const signalValues: Array<number | null> = Array(closes.length).fill(null);
  let compactIndex = 0;
  macdValues.forEach((value, i) => {
    if (value != null) {
      signalValues[i] = compactSignal[compactIndex] ?? null;
      compactIndex += 1;
    }
  });

  const macdLine: IndicatorPoint[] = [];
  const signalLine: IndicatorPoint[] = [];
  const histogram: IndicatorPoint[] = [];

  for (let i = 0; i < closes.length; i++) {
    const macd = macdValues[i];
    const sig = signalValues[i];
    if (macd == null || sig == null) continue;
    macdLine.push({ time: times[i], value: macd });
    signalLine.push({ time: times[i], value: sig });
    histogram.push({ time: times[i], value: macd - sig });
  }

  return { macdLine, signalLine, histogram };
}

function calcBollingerBandsSeries(closes: number[], times: number[], period = 20, stdDev = 2): { upper: IndicatorPoint[]; lower: IndicatorPoint[]; middle: IndicatorPoint[] } {
  if (closes.length < period) return { upper: [], lower: [], middle: [] };
  
  const upper: IndicatorPoint[] = [];
  const lower: IndicatorPoint[] = [];
  const middle: IndicatorPoint[] = [];

  for (let i = period - 1; i < closes.length; i++) {
    const slice = closes.slice(i - period + 1, i + 1);
    const avg = slice.reduce((a, b) => a + b, 0) / period;
    const variance = slice.reduce((a, b) => a + Math.pow(b - avg, 2), 0) / period;
    const sd = Math.sqrt(variance);
    
    middle.push({ time: times[i], value: avg });
    upper.push({ time: times[i], value: avg + sd * stdDev });
    lower.push({ time: times[i], value: avg - sd * stdDev });
  }

  return { upper, lower, middle };
}

function calcVWAPSeries(candles: OHLCBar[]): IndicatorPoint[] {
  if (candles.length === 0) return [];
  
  let cumulativePV = 0;
  let cumulativeV = 0;
  const vwap: IndicatorPoint[] = [];

  // Reset VWAP on each new day (typical institutional standard)
  let lastDay = -1;

  for (const c of candles) {
    const date = new Date(c.time * 1000);
    const day = date.getUTCDate();
    
    if (day !== lastDay) {
      cumulativePV = 0;
      cumulativeV = 0;
      lastDay = day;
    }

    const typicalPrice = (c.high + c.low + c.close) / 3;
    cumulativePV += typicalPrice * c.volume;
    cumulativeV += c.volume;
    
    vwap.push({ 
      time: c.time, 
      value: cumulativeV === 0 ? typicalPrice : cumulativePV / cumulativeV 
    });
  }
  return vwap;
}

// ─── Main Hook ────────────────────────────────────────────────────────────────

export function useTradingChart(
  symbol: string,
  interval: ChartInterval,
  market: SupportedMarketType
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
    bbUpper: [],
    bbLower: [],
    bbMiddle: [],
    vwap: [],
    liquidations: [],
    isLoading: true,
    isConnected: false,
    lastPrice: null,
    lastChange: null,
  });

  const wsRef = useRef<WebSocket | null>(null);
  const liqWsRef = useRef<WebSocket | null>(null);
  const candlesRef = useRef<OHLCBar[]>([]);
  const liquidationsRef = useRef<LiquidationEvent[]>([]);

  const recompute = useCallback((candles: OHLCBar[]) => {
    const closes = candles.map((c) => c.close);
    const times = candles.map((c) => c.time);

    const ema14 = calcEMASeries(closes, times, 14);
    const ema24 = calcEMASeries(closes, times, 24);
    const ema100 = calcEMASeries(closes, times, 100);
    const ema200 = calcEMASeries(closes, times, 200);
    const rsiSeries = calcRSISeries(closes, times);
    const { macdLine, signalLine, histogram } = calcMACDSeries(closes, times);
    const { upper: bbUpper, lower: bbLower, middle: bbMiddle } = calcBollingerBandsSeries(closes, times);
    const vwap = calcVWAPSeries(candles);

    const lastPrice = closes[closes.length - 1] ?? null;
    const lastChange =
      closes.length >= 2
        ? ((closes[closes.length - 1] - closes[closes.length - 2]) /
            closes[closes.length - 2]) *
          100
        : null;

    return { 
      ema14, ema24, ema100, ema200, rsiSeries, 
      macdLine, macdSignal: signalLine, macdHistogram: histogram,
      bbUpper, bbLower, bbMiddle, vwap,
      lastPrice, lastChange 
    };
  }, []);

  // ── Fetch historic klines ──────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    let refreshTimer: ReturnType<typeof setInterval> | null = null;
    const traditionalMarket = ["forex", "stock", "commodity"].includes(market);

    setData((prev) => ({ ...prev, isLoading: true, isConnected: false }));
    candlesRef.current = [];

    const formattedSymbol = symbol
      .split(':')[0]
      .replace('/', '-')
      .toUpperCase();
    const url = `${getApiBaseUrl()}/market/candles/${formattedSymbol}?timeframe=${interval}&limit=500&market=${market}`;

    const loadCandles = () => fetch(url, { headers: { 'Bypass-Tunnel-Reminder': 'true' } })
      .then((r) => r.json())
      .then((response: any) => {
        if (cancelled) return;
        
        // Unwrap data from { success, data }
        const raw = Array.isArray(response.data) ? response.data : [];
        
        const candles: OHLCBar[] = raw.map((k: any) => ({
          time: Math.floor(k.openTime / 1000),
          open: k.open,
          high: k.high,
          low: k.low,
          close: k.close,
          volume: k.volume,
        }));

        const volumes: VolumeBar[] = raw.map((k: any) => ({
          time: Math.floor(k.openTime / 1000),
          value: k.volume,
          color: k.close >= k.open ? "rgba(38,166,154,0.8)" : "rgba(239,83,80,0.8)",
        }));

        candlesRef.current = candles;
        const computed = recompute(candles);

        setData({
          candles,
          volume: volumes,
          ...computed,
          isLoading: false,
          isConnected: traditionalMarket,
        });
      })
      .catch((err) => {
        if (!cancelled) {
          console.error("Chart fetch error (HUB Relay):", err);
          setData((prev) => ({ ...prev, isLoading: false }));
        }
      });

    loadCandles();
    if (traditionalMarket) {
      refreshTimer = setInterval(loadCandles, 60_000);
    }

    return () => {
      cancelled = true;
      if (refreshTimer) clearInterval(refreshTimer);
    };
  }, [symbol, interval, market, recompute]);

  // ── WebSocket for real-time updates ──────────────────────────────────────
  useEffect(() => {
    if (data.isLoading) return; // wait for history first
    if (["forex", "stock", "commodity"].includes(market)) return;

    const wsSymbol = symbol.split(':')[0].toLowerCase().replace('/', '');
    const wsUrl = `${wsBase(market)}/${wsSymbol}@kline_${interval}`;

    let reconnectTimeout: any;

    const connect = () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        console.log(`🔌 Chart WS Connected: ${wsSymbol} @ ${interval}`);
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
            volume: parseFloat(k.v),
          };

          const volBar: VolumeBar = {
            time: Math.floor(k.t / 1000),
            value: parseFloat(k.v),
            color: parseFloat(k.c) >= parseFloat(k.o) ? "rgba(38,166,154,0.8)" : "rgba(239,83,80,0.8)",
          };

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

      ws.onclose = (e) => {
        setData((prev) => ({ ...prev, isConnected: false }));
        if (e.code !== 1000 && !reconnectTimeout) {
          console.warn("WS disconnected. Reconnecting in 3s...");
          reconnectTimeout = setTimeout(connect, 3000);
        }
      };

      ws.onerror = (err) => {
        console.error("WS error:", err);
        setData((prev) => ({ ...prev, isConnected: false }));
      };
    };

    connect();

    return () => {
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      if (wsRef.current) wsRef.current.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.isLoading, symbol, interval, market]);

  // ── Liquidation WebSocket & Initial Fetch ──
  useEffect(() => {
    if (data.isLoading || market !== "futures") return;

    const currentSymbolClean = symbol.split(':')[0].toUpperCase().replace('/', '');
    
    // 1. Fetch Historical Liquidations (API)
    const fetchRecentLiqs = async () => {
      try {
        const url = `https://fapi.binance.com/fapi/v1/allForceOrders?symbol=${currentSymbolClean}&limit=100`;
        const resp = await fetch(url);
        if (!resp.ok) return;
        const raw = await resp.json();
        
        if (!Array.isArray(raw)) return;

        const mapped: LiquidationEvent[] = raw.map((o: any) => ({
          symbol: o.symbol,
          side: o.side,
          price: parseFloat(o.price),
          quantity: parseFloat(o.origQty),
          usdValue: parseFloat(o.price) * parseFloat(o.origQty),
          time: Math.floor(o.time / 1000),
        }));
        
        liquidationsRef.current = mapped;
        setData(prev => ({ ...prev, liquidations: mapped }));
      } catch (e) {
        console.warn("Could not fetch historical liquidations:", e);
      }
    };

    fetchRecentLiqs();

    // 2. Real-time WebSocket
    if (liqWsRef.current) {
      liqWsRef.current.close();
    }
    
    const liqWsUrl = `wss://fstream.binance.com/ws/!forceOrder@arr`;
    const liqWs = new WebSocket(liqWsUrl);
    liqWsRef.current = liqWs;

    liqWs.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        const o = msg.o;
        if (!o) return;

        const liq: LiquidationEvent = {
          symbol: o.s,
          side: o.S,
          price: parseFloat(o.p),
          quantity: parseFloat(o.q),
          usdValue: parseFloat(o.p) * parseFloat(o.q),
          time: Math.floor(msg.E / 1000),
        };

        if (liq.symbol === currentSymbolClean) {
          const updatedLiqs = [...liquidationsRef.current, liq].slice(-200);
          liquidationsRef.current = updatedLiqs;
          setData(prev => ({ ...prev, liquidations: updatedLiqs }));
        }
      } catch (err) {}
    };

    return () => {
      if (liqWsRef.current) {
        liqWsRef.current.close();
        liqWsRef.current = null;
      }
    };
  }, [data.isLoading, symbol, market]);

  return data;
}
