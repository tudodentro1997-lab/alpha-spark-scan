import { useEffect, useState, useCallback, useRef } from "react";
import { getRealTimeCandles, type Kline, type MarketDataSource } from "@/services/marketData";

interface UseRealMarketDataResult {
  candles: Kline[];
  loading: boolean;
  error: string | null;
  source: MarketDataSource | null;
  refresh: (force?: boolean) => Promise<void>;
}

const CACHE_VERSION = "v3";
const REFRESH_INTERVAL_MS = 60 * 1000; // Atualiza a cada 60 segundos
const MAX_CACHE_AGE_MS = 15 * 60 * 1000; // Validade de cache de 15 minutos

function getCacheKey(timeframe: string): string {
  return `alpha_spark_btc_real_candles_${CACHE_VERSION}_${timeframe}`;
}

export function useRealMarketData(
  timeframe: "4h" | "1d" | "1w" | "1M",
  limit = 200
): UseRealMarketDataResult {
  const [candles, setCandles] = useState<Kline[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<MarketDataSource | null>(null);
  
  const timerRef = useRef<number | null>(null);
  const aliveRef = useRef<boolean>(true);

  // Lê dados válidos do cache local, se existirem e forem recentes
  const readCache = useCallback((tf: string): { candles: Kline[]; source: MarketDataSource } | null => {
    try {
      const raw = localStorage.getItem(getCacheKey(tf));
      if (!raw) return null;
      
      const parsed = JSON.parse(raw);
      const isFresh = Date.now() - parsed.timestamp < MAX_CACHE_AGE_MS;
      
      if (isFresh && Array.isArray(parsed.candles) && parsed.candles.length > 0) {
        return {
          candles: parsed.candles,
          source: parsed.source || "binance"
        };
      }
    } catch {
      // Ignorar erros de leitura de cache
    }
    return null;
  }, []);

  // Grava dados no cache local
  const writeCache = useCallback((tf: string, data: Kline[], src: MarketDataSource) => {
    try {
      localStorage.setItem(
        getCacheKey(tf),
        JSON.stringify({
          timestamp: Date.now(),
          candles: data,
          source: src
        })
      );
    } catch {
      // Ignorar falhas silenciosas do localStorage
    }
  }, []);

  const refresh = useCallback(async (force = false) => {
    if (!aliveRef.current) return;
    
    // Tenta ler do cache antes de fazer o loading de rede, se não for um force refresh
    if (!force) {
      const cached = readCache(timeframe);
      if (cached) {
        setCandles(cached.candles);
        setSource(cached.source);
        setLoading(false);
        setError(null);
        return;
      }
    }

    if (candles.length === 0) {
      setLoading(true);
    }
    
    try {
      const result = await getRealTimeCandles(timeframe, limit);
      if (!aliveRef.current) return;

      if (result.candles && result.candles.length > 0) {
        setCandles(result.candles);
        setSource(result.source);
        setError(null);
        writeCache(timeframe, result.candles, result.source);
      } else {
        throw new Error("Nenhum candle retornado da API.");
      }
    } catch (err: unknown) {
      if (!aliveRef.current) return;
      setError(err instanceof Error ? err.message : "Erro desconhecido ao carregar candles.");
      
      // Em caso de erro, tenta carregar dados obsoletos do cache como fallback secundário de emergência
      try {
        const raw = localStorage.getItem(getCacheKey(timeframe));
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed.candles) && parsed.candles.length > 0) {
            setCandles(parsed.candles);
            setSource(parsed.source || "binance");
            setError(null); // Limpa o erro pois conseguimos renderizar dados obsoletos de emergência
          }
        }
      } catch {
        // Ignora falhas de leitura
      }
    } finally {
      if (aliveRef.current) {
        setLoading(false);
      }
    }
  }, [timeframe, limit, readCache, writeCache, candles.length]);

  useEffect(() => {
    aliveRef.current = true;
    
    // Reset de estado rápido ao mudar de timeframe
    const cached = readCache(timeframe);
    if (cached) {
      setCandles(cached.candles);
      setSource(cached.source);
      setLoading(false);
      setError(null);
    } else {
      setCandles([]);
      setLoading(true);
      setError(null);
      setSource(null);
    }

    refresh();

    // Configurar polling automático de tempo em tempo
    timerRef.current = window.setInterval(() => {
      refresh(true);
    }, REFRESH_INTERVAL_MS);

    return () => {
      aliveRef.current = false;
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
      }
    };
  }, [timeframe, refresh, readCache]);

  return {
    candles,
    loading,
    error,
    source,
    refresh
  };
}
