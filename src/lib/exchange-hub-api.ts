import { mockSentiment } from "./crypto-data";

export const getApiBaseUrl = () => {
  if (typeof window === 'undefined') return "";
  const host = window.location.hostname;
  const origin = window.location.origin;
  
  // @ts-ignore
  const isNative = !!window.Capacitor || window.location.protocol === 'capacitor:';
  
  // URL DA PONTE (Localtunnel) OU NUVEM (Render/Servidor Fixo)
  // IMPORTANTE: Mude este link se o seu túnel mudar!
  const CLOUD_URL = "https://alpha-spark-hub.loca.lt/api";

  // 1. Prioridade para variável de ambiente
  if (import.meta.env.VITE_API_URL) return import.meta.env.VITE_API_URL;

  // 2. Se for App Nativo (APK/iOS) ou Lovable Cloud
  if (isNative || 
      host.includes('lovable.app') || 
      host.includes('gptengineer.run') || 
      host.includes('lovableproject.com')) {
    return CLOUD_URL;
  }

  // 3. Desenvolvimento Local (Navegador PC)
  if (host === 'localhost' || host === '127.0.0.1') {
    return `http://${host}:3001/api`;
  }

  return `${origin}/api`;
};

/**
 * Constrói a URL do WebSocket com base na URL da API
 */
export const getWsUrl = () => {
  const apiBtn = getApiBaseUrl();
  // Se a URL termina com /api, removemos para adicionar /ws
  const baseUrl = apiBtn.replace(/\/api$/, '');
  // Converte http -> ws e https -> wss
  return baseUrl.replace(/^http/, 'ws') + '/ws';
};

const API_BASE_URL = getApiBaseUrl();
const WS_URL = getWsUrl();

console.log(`📡 API Hub: ${API_BASE_URL}`);
console.log(`🌐 WS Hub: ${WS_URL}`);
console.log(`📡 API Hub connected to: ${API_BASE_URL}`);

/**
 * Standardized response handler to unwrap { success, data } from backend
 */
async function handleResponse(response: Response) {
  const json = await response.json();
  if (!response.ok || json.success === false) {
    throw new Error(json.message || json.error || `HTTP Error: ${response.status}`);
  }
  // Return the unwrapped data payload
  return json.data;
}

export interface MarketOverview {
  marketCap: number;
  volume24h: number;
  btcDominance: number;
  ethDominance: number;
  fearGreed: number;
  trend: 'bullish' | 'bearish' | 'neutral';
  btcPrice: number;
  fundingRate: number | null;
  openInterest: number | null;
  longShortRatio: number | null;
  oiIncreasing: boolean | null;
  derivativesFallback: boolean;
  topGainers: Array<{ symbol: string; change: number }>;
  topLosers: Array<{ symbol: string; change: number }>;
}

/**
 * Fetch global market overview with automatic fallback to mock data
 */
export async function fetchMarketOverview(): Promise<MarketOverview> {
  try {
    const response = await fetch(`${API_BASE_URL}/market/overview`, {
      headers: { 'Bypass-Tunnel-Reminder': 'true' }
    });
    return await handleResponse(response);
  } catch (error) {
    console.error("⚠️ Falha ao buscar overview real, usando fallback:", error);
    return {
      marketCap: mockSentiment.totalMarketCap,
      volume24h: mockSentiment.total24hVolume,
      btcDominance: mockSentiment.btcDominance,
      ethDominance: 18.5,
      fearGreed: mockSentiment.fearGreedIndex,
      trend: 'neutral',
      btcPrice: 65000,
      fundingRate: 0.0087,
      openInterest: 18500000000,
      oiIncreasing: false,
      derivativesFallback: true,
      topGainers: [
        { symbol: "SOL", change: 8.4 },
        { symbol: "FTM", change: 12.1 },
        { symbol: "PEPE", change: 15.6 },
      ],
      topLosers: [
        { symbol: "ADA", change: -4.2 },
        { symbol: "XRP", change: -2.8 },
        { symbol: "LTC", change: -3.1 },
      ]
    };
  }
}

/**
 * Fetch real-time price for a specific symbol
 */
export async function fetchPrice(symbol: string) {
  try {
    const formatted = symbol.replace('/', '-').toUpperCase();
    const response = await fetch(`${API_BASE_URL}/market/price/${formatted}`, {
      headers: { 'Bypass-Tunnel-Reminder': 'true' }
    });
    return await handleResponse(response);
  } catch (error) {
    console.error(`⚠️ Erro ao buscar preço de ${symbol}:`, error);
    return { price: 0, exchange: 'none' };
  }
}

/**
 * Fetch history/candles
 */
export async function fetchCandles(symbol: string, timeframe = '1h', limit = 100) {
  try {
    const formatted = symbol.replace('/', '-').toUpperCase();
    const response = await fetch(`${API_BASE_URL}/market/candles/${formatted}?timeframe=${timeframe}&limit=${limit}`, {
      headers: { 'Bypass-Tunnel-Reminder': 'true' }
    });
    return await handleResponse(response);
  } catch (error) {
    console.error(`⚠️ Erro ao buscar candles de ${symbol}:`, error);
    return [];
  }
}

/**
 * Fetch market scanning results from HUB (Backend)
 */
export async function fetchMarketScan() {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 90_000);

    const response = await fetch(`${API_BASE_URL}/market/scan`, { 
      signal: controller.signal,
      headers: { 'Bypass-Tunnel-Reminder': 'true' }
    });
    clearTimeout(timeoutId);
    return await handleResponse(response);
  } catch (error) {
    console.error("⚠️ Erro ao realizar varredura no Hub:", error);
    return [];
  }
}

/**
 * Fetch deep analysis for a single asset from HUB
 */
export async function fetchAssetAnalysis(symbol: string, marketType: 'spot' | 'futures' = 'spot') {
  try {
    const normalized = symbol.trim().toUpperCase().replace('/', '-').replace(' ', '');
    const url = `${API_BASE_URL}/market/analyze/${normalized}?market=${marketType}`;
    const response = await fetch(url, {
      headers: { 'Bypass-Tunnel-Reminder': 'true' }
    });
    return await handleResponse(response);
  } catch (error) {
    console.error(`⚠️ Erro ao analisar ${symbol} no Hub:`, error);
    return null;
  }
}

