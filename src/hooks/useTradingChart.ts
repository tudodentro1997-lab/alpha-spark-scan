import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { matchingIndicatorSnapshot, officialPoints, type OfficialIndicatorSnapshot } from '@/lib/official-indicator-snapshot';
import { getApiBaseUrl, type SupportedMarketType } from "@/lib/exchange-hub-api";
import type { ProviderCandle, HistoricalLiquidationPayload } from '@/lib/exchange-payload-types';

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
  historyKey?: string;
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


// ─── Main Hook ────────────────────────────────────────────────────────────────

function createEmptyChartData(): TradingChartData {
  return {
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
  };
}

export function useTradingChart(
  symbol: string,
  interval: ChartInterval,
  market: SupportedMarketType,
  official?: OfficialIndicatorSnapshot | null
): TradingChartData {
  const [data, setData] = useState<TradingChartData>(createEmptyChartData);
  const sourceExchange = official?.exchange;
  const historyKey = JSON.stringify([symbol, interval, market, sourceExchange]);

  const wsRef = useRef<WebSocket | null>(null);
  const liqWsRef = useRef<WebSocket | null>(null);
  const candlesRef = useRef<OHLCBar[]>([]);
  const liquidationsRef = useRef<LiquidationEvent[]>([]);

  const recompute = useCallback((candles: OHLCBar[]) => {
    const closes = candles.map((c) => c.close);


    const lastPrice = closes[closes.length - 1] ?? null;
    const lastChange =
      closes.length >= 2
        ? ((closes[closes.length - 1] - closes[closes.length - 2]) /
            closes[closes.length - 2]) *
          100
        : null;

    return { 
      lastPrice, lastChange 
    };
  }, []);

  // ── Fetch historic klines ──────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    let refreshTimer: ReturnType<typeof setInterval> | null = null;
    const traditionalMarket = ["forex", "stock", "commodity"].includes(market);
    const pair = symbol.split(':')[0];
    const settlement = symbol.split(':')[1];
    const quote = pair.includes('/') ? pair.split('/')[1] : '';
    const nonDefaultSettlement = market === 'futures' && Boolean(settlement) && (!quote || settlement !== quote);

    setData(createEmptyChartData());
    candlesRef.current = [];
    liquidationsRef.current = [];

    const formattedSymbol = encodeURIComponent(symbol.replace('/', '-').toUpperCase());
    const params = new URLSearchParams({ timeframe: interval, limit: '500', market });
    if (sourceExchange) params.set('exchange', sourceExchange);
    const url = `${getApiBaseUrl()}/market/candles/${formattedSymbol}?${params}`;

    const loadCandles = () => fetch(url, { headers: { 'Bypass-Tunnel-Reminder': 'true' } })
      .then((r) => r.json())
      .then((response: { data?: ProviderCandle[] }) => {
        if (cancelled) return;
        
        // Unwrap data from { success, data }
        const raw = Array.isArray(response.data) ? response.data : [];
        
        const candles: OHLCBar[] = raw.map((k) => ({
          time: Math.floor(k.openTime / 1000),
          open: k.open,
          high: k.high,
          low: k.low,
          close: k.close,
          volume: k.volume,
        }));

        const volumes: VolumeBar[] = raw.filter(k => typeof k.volume === 'number' && Number.isFinite(k.volume)).map((k) => ({
          time: Math.floor(k.openTime / 1000),
          value: k.volume,
          color: k.close >= k.open ? "rgba(38,166,154,0.8)" : "rgba(239,83,80,0.8)",
        }));

        candlesRef.current = candles;
        const computed = recompute(candles);

        setData((prev) => ({
          ...prev,
          candles,
          historyKey,
          volume: volumes,
          ...computed,
          isLoading: false,
          isConnected: traditionalMarket,
        }));
      })
      .catch((err) => {
        if (!cancelled) {
          console.error("Chart fetch error (HUB Relay):", err);
          setData((prev) => ({ ...prev, isLoading: false }));
        }
      });

    loadCandles();
    if (traditionalMarket || nonDefaultSettlement) {
      refreshTimer = setInterval(loadCandles, 60_000);
    }

    return () => {
      cancelled = true;
      if (refreshTimer) clearInterval(refreshTimer);
    };
  }, [symbol, interval, market, recompute, sourceExchange, historyKey]);

  // ── WebSocket for real-time updates ──────────────────────────────────────
  useEffect(() => {
    if (data.isLoading) return; // wait for history first
    if (["forex", "stock", "commodity"].includes(market)) return;
    const pair = symbol.split(':')[0];
    const settlement = symbol.split(':')[1];
    const quote = pair.includes('/') ? pair.split('/')[1] : '';
    if (market === 'futures' && settlement && (!quote || settlement !== quote)) return;
    if (official?.exchange && official.exchange !== 'binance') {
      setData(prev => prev.isConnected ? { ...prev, isConnected: false } : prev);
      return;
    }

    const wsSymbol = symbol.split(':')[0].toLowerCase().replace('/', '');
    const wsUrl = `${wsBase(market)}/${wsSymbol}@kline_${interval}`;

    let cancelled = false;
    let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (cancelled) return;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        console.log(`🔌 Chart WS Connected: ${wsSymbol} @ ${interval}`);
        setData((prev) => ({ ...prev, isConnected: true }));
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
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
        if (cancelled) return;
        setData((prev) => ({ ...prev, isConnected: false }));
        if (e.code !== 1000 && !reconnectTimeout) {
          console.warn("WS disconnected. Reconnecting in 3s...");
          reconnectTimeout = setTimeout(() => {
            reconnectTimeout = null;
            connect();
          }, 3000);
        }
      };

      ws.onerror = (err) => {
        if (cancelled) return;
        console.error("WS error:", err);
        setData((prev) => ({ ...prev, isConnected: false }));
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.isLoading, symbol, interval, market, official?.exchange]);

  // ── Liquidation WebSocket & Initial Fetch ──
  useEffect(() => {
    if (data.isLoading || market !== "futures") return;
    if (official?.exchange && official.exchange !== 'binance') return;
    const pair = symbol.split(':')[0];
    const settlement = symbol.split(':')[1];
    const quote = pair.includes('/') ? pair.split('/')[1] : '';
    if (settlement && (!quote || settlement !== quote)) return;

    let cancelled = false;

    const currentSymbolClean = symbol.split(':')[0].toUpperCase().replace('/', '');
    
    // 1. Fetch Historical Liquidations (API)
    const fetchRecentLiqs = async () => {
      try {
        const url = `https://fapi.binance.com/fapi/v1/allForceOrders?symbol=${currentSymbolClean}&limit=100`;
        const resp = await fetch(url);
        if (!resp.ok) return;
        const raw = await resp.json();

        if (cancelled || !Array.isArray(raw)) return;

        const mapped: LiquidationEvent[] = raw.map((o: HistoricalLiquidationPayload) => ({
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
      if (cancelled) return;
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
      } catch (err) { /* Optional operation: retain the existing fallback. */ }
    };

    return () => {
      cancelled = true;
      if (liqWsRef.current) {
        liqWsRef.current.close();
        liqWsRef.current = null;
      }
    };
  }, [data.isLoading, symbol, market, official?.exchange]);

  const confirmed = useMemo(() => {
    const snapshot = matchingIndicatorSnapshot(official, symbol, market, interval);
    const points = (key: string) => officialPoints(snapshot, key).map(p => ({ time: Number(p.time), value: p.value }));
    return { ema14: points('ema14'), ema24: points('ema24'), ema100: points('ema100'), ema200: points('ema200'),
    rsiSeries: points('rsi'), macdLine: points('macd'), macdSignal: points('macdSignal'), macdHistogram: points('macdHistogram'),
    bbUpper: points('bbUpper'), bbLower: points('bbLower'), bbMiddle: points('bbMiddle'), vwap: points('vwap') };
  }, [official, symbol, market, interval]);
  return useMemo(() => ({
    ...data,
    ...confirmed,
    historyKey: data.historyKey === historyKey ? historyKey : undefined,
  }), [data, confirmed, historyKey]);
}
