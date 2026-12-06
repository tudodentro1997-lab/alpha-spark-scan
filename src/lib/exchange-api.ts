import type { BinanceCandleRow, StringCandleRow, BinanceTickerPayload, BybitTickerPayload, OkxTickerPayload, MexcContractTickerPayload, GateTickerPayload, KucoinTickerPayload, ExchangeListResponse, ExchangeDataResponse } from './exchange-payload-types';
import { KlineData, TickerData } from "./binance-api";

export type ExchangeName = "binance" | "bybit" | "mexc" | "okx" | "gateio" | "kucoin";
export type MarketType = "spot" | "futures";

// CORS Proxy publico fallback para proteger o navegador contra bloqueios de cross-origin das Exchanges
const CORS_PROXY = "https://corsproxy.io/?";

const EXCHANGE_URLS = {
  binance: { spot: "https://api.binance.com", futures: "https://fapi.binance.com" },
  bybit: { futures: "https://api.bybit.com", spot: "https://api.bybit.com" },
  mexc: { spot: "https://api.mexc.com", futures: "https://contract.mexc.com" },
  okx: { spot: "https://www.okx.com", futures: "https://www.okx.com" },
  gateio: { spot: "https://api.gateio.ws", futures: "https://api.gateio.ws" },
  kucoin: { spot: "https://api.kucoin.com", futures: "https://api-futures.kucoin.com" },
};

// ============= UTILITARIOS =============

async function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Interceptador Fetch Seguro para bypass opcional de CORS com Retry Automático
async function fetchSafe<T>(url: string, useProxy: boolean = false, retryCount: number = 0): Promise<T> {
  const maxRetries = 3;
  const baseDelay = 1000;
  
  const finalUrl = useProxy ? `${CORS_PROXY}${encodeURIComponent(url)}` : url;
  try {
    const res = await fetch(finalUrl, { 
       headers: { "Accept": "application/json" }
    });
    if (!res.ok) throw new Error(`HTTP Error: ${res.status}`);
    return await res.json();
  } catch (err: unknown) {
    const detail = err && typeof err === 'object' ? err as { status?: number; message?: string } : null;
    const is429 = detail?.status === 429 || detail?.message?.includes("429");
    const is5xx = detail?.status >= 500 && detail?.status < 600;
    const isNetworkError = detail?.message?.includes("Failed to fetch") || detail?.message?.includes("NetworkError");
    
    if ((is429 || is5xx || isNetworkError) && retryCount < maxRetries) {
      const retryDelay = baseDelay * Math.pow(2, retryCount);
      console.warn(`[Retry ${retryCount + 1}/${maxRetries}] ${url.substring(0, 40)}... after ${retryDelay}ms`);
      await delay(retryDelay);
      return fetchSafe<T>(url, useProxy, retryCount + 1);
    }
    
    if (!useProxy && retryCount === 0) {
      console.warn(`[CORS/Fail] Fallback triggered via Proxy for: ${url.substring(0, 50)}...`);
      return fetchSafe<T>(url, true, 0);
    }
    throw err;
  }
}

// Convert common Interval Strings
function mapInterval(exchange: ExchangeName, interval: string): string {
  if (exchange === "okx") {
     if (interval === "1h") return "1H";
     if (interval === "1d") return "1D";
     if (interval === "4h") return "4H";
  }
  if (exchange === "gateio") return interval; 
  if (exchange === "bybit") {
     if (interval === "1h") return "60";
     if (interval === "1d") return "D";
     if (interval === "4h") return "240";
  }
  if (exchange === "kucoin") {
     if (interval === "1h") return "1hour";
     if (interval === "1d") return "1day";
     if (interval === "4h") return "4hour";
  }
  if (exchange === "mexc") {
     if (interval === "1h") return "60";
     if (interval === "1d") return "1D";
     if (interval === "4h") return "240";
  }
  return interval; 
}


// ==========================================
// 📈 FETCH TICKER (24HR)
// ==========================================
export async function fetchUniversalTicker(
  exchange: ExchangeName,
  symbol: string,
  market: MarketType
): Promise<TickerData> {
  const base = EXCHANGE_URLS[exchange][market];

  try {
    if (exchange === "binance") {
      const path = market === "futures" ? "/fapi/v1/ticker/24hr" : "/api/v3/ticker/24hr";
      const data = await fetchSafe<BinanceTickerPayload>(`${base}${path}?symbol=${symbol.toUpperCase().replace("-", "")}`);
      return {
        symbol: data.symbol, lastPrice: parseFloat(data.lastPrice), priceChangePercent: parseFloat(data.priceChangePercent),
        volume: parseFloat(data.volume), quoteVolume: parseFloat(data.quoteVolume), highPrice: parseFloat(data.highPrice), lowPrice: parseFloat(data.lowPrice)
      };
    }

    if (exchange === "bybit") {
      const ctg = market === "futures" ? "linear" : "spot";
      const formatSym = symbol.replace("-", "").toUpperCase();
      const data = await fetchSafe<ExchangeListResponse<BybitTickerPayload>>(`${base}/v5/market/tickers?category=${ctg}&symbol=${formatSym}`);
      const t = data.result.list[0];
      if(!t) throw new Error("Ticker absent from bybit response");
      return {
        symbol: t.symbol, lastPrice: parseFloat(t.lastPrice),
        priceChangePercent: parseFloat(t.price24hPcnt) * 100,
        volume: parseFloat(t.volume24h), quoteVolume: parseFloat(t.turnover24h),
        highPrice: parseFloat(t.highPrice24h), lowPrice: parseFloat(t.lowPrice24h)
      };
    }

    if (exchange === "okx") {
      let okxSym = symbol.includes("-") ? symbol : symbol.replace("USDT", "-USDT");
      if (market === "futures" && !okxSym.includes("SWAP")) okxSym += "-SWAP";

      const data = await fetchSafe<ExchangeDataResponse<OkxTickerPayload[]>>(`${base}/api/v5/market/ticker?instId=${okxSym.toUpperCase()}`);
      const t = data.data[0];
      const openTimePrice = parseFloat(t.sodUtc0);
      const last = parseFloat(t.last);
      const chg = ((last - openTimePrice)/openTimePrice)*100;
      return {
        symbol: symbol, lastPrice: last, priceChangePercent: chg,
        volume: parseFloat(t.volCcy24h), quoteVolume: parseFloat(t.volCcy24h) * last, 
        highPrice: parseFloat(t.high24h), lowPrice: parseFloat(t.low24h)
      };
    }

    if (exchange === "mexc") {
      const formatSym = symbol.replace("-","").toUpperCase();
      if (market === "futures") {
        const mSym = formatSym.replace("USDT", "_USDT");
        const data = await fetchSafe<ExchangeDataResponse<MexcContractTickerPayload>>(`${base}/api/v1/contract/ticker?symbol=${mSym}`);
        const t = data.data;
        const chg = t.lastPrice ? ((parseFloat(t.lastPrice) - parseFloat(t.fairPrice)) / parseFloat(t.fairPrice)) * 100 : 0; 
        return {
          symbol, lastPrice: parseFloat(t.lastPrice), priceChangePercent: chg,
          volume: parseFloat(t.volume24), quoteVolume: parseFloat(t.amount24),
          highPrice: parseFloat(t.high24Price), lowPrice: parseFloat(t.low24Price)
        };
      } else {
        const data = await fetchSafe<BinanceTickerPayload>(`${base}/api/v3/ticker/24hr?symbol=${formatSym}`);
        return {
          symbol, lastPrice: parseFloat(data.lastPrice), priceChangePercent: parseFloat(data.priceChangePercent),
          volume: parseFloat(data.volume), quoteVolume: parseFloat(data.quoteVolume),
          highPrice: parseFloat(data.highPrice), lowPrice: parseFloat(data.lowPrice)
        };
      }
    }

    if (exchange === "gateio") {
      const sym = symbol.replace("-","").toUpperCase();
      const ctg = market === "futures" ? "futures" : "spot";
      const data = await fetchSafe<GateTickerPayload[]>(`${base}/api/v4/${ctg}/tickers?currency_pair=${sym}`);
      const t = data[0];
      const chg = t.change ? parseFloat(t.change) * 100 : ((parseFloat(t.last) - parseFloat(t.open)) / parseFloat(t.open)) * 100;
      return {
        symbol: t.currency_pair || sym, lastPrice: parseFloat(t.last),
        priceChangePercent: chg,
        volume: parseFloat(t.volume), quoteVolume: parseFloat(t.quote_volume),
        highPrice: parseFloat(t.high), lowPrice: parseFloat(t.low)
      };
    }

    if (exchange === "kucoin") {
      const sym = symbol.replace("-","").toUpperCase();
      const type = market === "futures" ? "index" : "spot";
      const data = await fetchSafe<ExchangeDataResponse<KucoinTickerPayload>>(`${base}/api/v1/market/stat?type=${type}&symbol=${sym}`);
      const t = data.data;
      return {
        symbol: t.symbol, lastPrice: parseFloat(t.last),
        priceChangePercent: parseFloat(t.changeRate) * 100,
        volume: parseFloat(t.vol), quoteVolume: parseFloat(t.volValue),
        highPrice: parseFloat(t.high), lowPrice: parseFloat(t.low)
      };
    }
    
    // Fallback Gateio Kucoin etc for brevity logic... (we can expand if requested, now it defaults to binance wrapper fallback logic)
    console.warn(`Ticker Universal Not Full Map: ${exchange}. Falling back to default proxy...`);
    
  } catch (err) {
    console.error(`Falha no Hub Ticker (${exchange}):`, err);
    throw err;
  }

  throw new Error(`Ticker mapping not completely implemented for ${exchange}`);
}


// ==========================================
// 📊 FETCH KLINES (CANDLES)
// ==========================================
export async function fetchUniversalKlines(
  exchange: ExchangeName,
  symbol: string,
  interval: string = "1h",
  limit: number = 100,
  market: MarketType = "spot"
): Promise<KlineData[]> {
  const base = EXCHANGE_URLS[exchange][market];
  const mappedInt = mapInterval(exchange, interval);
  
  // Atraso intencional Anti-Ban API Público (Rate Limit throttle de segurança de 300ms)
  await delay(300);

  try {
    if (exchange === "binance") {
      const path = market === "futures" ? "/fapi/v1/klines" : "/api/v3/klines";
      const sym = symbol.toUpperCase().replace("-","");
      const data = await fetchSafe<BinanceCandleRow[]>(`${base}${path}?symbol=${sym}&interval=${interval}&limit=${limit}`);
      return data.map((k) => ({
        openTime: k[0], open: parseFloat(k[1]), high: parseFloat(k[2]), low: parseFloat(k[3]),
        close: parseFloat(k[4]), volume: parseFloat(k[5]), closeTime: k[6]
      }));
    }

    if (exchange === "bybit") {
      const ctg = market === "futures" ? "linear" : "spot";
      const sym = symbol.toUpperCase().replace("-","");
      const data = await fetchSafe<ExchangeListResponse<StringCandleRow>>(`${base}/v5/market/kline?category=${ctg}&symbol=${sym}&interval=${mappedInt}&limit=${limit}`);
      
      const list = data.result.list.reverse(); 
      return list.map((k) => ({
        openTime: parseInt(k[0]), open: parseFloat(k[1]), high: parseFloat(k[2]), low: parseFloat(k[3]),
        close: parseFloat(k[4]), volume: parseFloat(k[5]), closeTime: parseInt(k[0]) + 3600000
      }));
    }

    if (exchange === "okx") {
      let okxSym = symbol.includes("-") ? symbol.toUpperCase() : symbol.toUpperCase().replace("USDT", "-USDT");
      if (market === "futures" && !okxSym.includes("SWAP")) okxSym += "-SWAP";

      const data = await fetchSafe<ExchangeDataResponse<StringCandleRow[]>>(`${base}/api/v5/market/candles?instId=${okxSym}&bar=${mappedInt}&limit=${limit}`);
      const list = data.data.reverse(); 
      return list.map((k) => ({
         openTime: parseInt(k[0]), open: parseFloat(k[1]), high: parseFloat(k[2]), low: parseFloat(k[3]),
         close: parseFloat(k[4]), volume: parseFloat(k[5]), closeTime: parseInt(k[0])
      }));
    }

    if (exchange === "mexc") {
      const sym = symbol.toUpperCase().replace("-","");
      if (market === "futures") {
        const mSym = sym.replace("USDT", "_USDT");
        const data = await fetchSafe<ExchangeDataResponse<StringCandleRow[]>>(`${base}/api/v1/contract/kline?symbol=${mSym}&type=${mappedInt}&limit=${limit}`);
        const list = data.data || [];
        return list.map((k) => ({
          openTime: parseInt(k[0]) * 1000, open: parseFloat(k[1]), high: parseFloat(k[2]), low: parseFloat(k[3]),
          close: parseFloat(k[4]), volume: parseFloat(k[5]), closeTime: parseInt(k[0]) * 1000 + 3600000
        }));
      } else {
        const data = await fetchSafe<BinanceCandleRow[]>(`${base}/api/v3/klines?symbol=${sym}&interval=${mappedInt}&limit=${limit}`);
        return data.map((k) => ({
          openTime: k[0], open: parseFloat(k[1]), high: parseFloat(k[2]), low: parseFloat(k[3]),
          close: parseFloat(k[4]), volume: parseFloat(k[5]), closeTime: k[6]
        }));
      }
    }

    if (exchange === "gateio") {
      const sym = symbol.toUpperCase().replace("-","");
      const ctg = market === "futures" ? "futures" : "spot";
      const data = await fetchSafe<StringCandleRow[]>(`${base}/api/v4/${ctg}/klines?currency_pair=${sym}&interval=${mappedInt}&limit=${limit}`);
      const list = data.reverse();
      return list.map((k) => ({
        openTime: parseInt(k[0]) * 1000, open: parseFloat(k[1]), high: parseFloat(k[2]), low: parseFloat(k[3]),
        close: parseFloat(k[4]), volume: parseFloat(k[5]), closeTime: parseInt(k[0]) * 1000 + 3600000
      }));
    }

    if (exchange === "kucoin") {
      const sym = symbol.toUpperCase().replace("-","");
      const type = market === "futures" ? "index" : "spot";
      const data = await fetchSafe<ExchangeDataResponse<StringCandleRow[]>>(`${base}/api/v1/market/candles?type=${type}&symbol=${sym}&size=${limit}&kaiInterval=${mappedInt}`);
      const list = data.data.reverse();
      return list.map((k) => ({
        openTime: parseInt(k[0]) * 1000, open: parseFloat(k[1]), high: parseFloat(k[2]), low: parseFloat(k[3]),
        close: parseFloat(k[4]), volume: parseFloat(k[5]), closeTime: parseInt(k[0]) * 1000 + 3600000
      }));
    }

  } catch (err) {
    console.error(`Falha no Hub Klines (${exchange} ${market} ${symbol}):`, err);
    throw err; 
  }

  throw new Error(`Klines map pending development for exotic API structure: ${exchange}`);
}
