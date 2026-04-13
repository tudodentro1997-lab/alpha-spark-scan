import { mockSentiment } from "./crypto-data";

export const getApiBaseUrl = () => {
  const host = window.location.hostname;
  const origin = window.location.origin;
  // @ts-ignore
  const isNative = !!window.Capacitor;
  
  // URL DA PONTE (Localtunnel) OU NUVEM (Render)
  // Usamos o seu link de túnel para o Lovable enxergar seu PC
  const CLOUD_URL = "https://alpha-spark-hub.loca.lt/api";

  // 1. Prioridade absoluta para variável de ambiente (Vite)
  if (import.meta.env.VITE_API_URL) return import.meta.env.VITE_API_URL;

  // 2. Se for App Nativo (Android/iOS), usamos a ponte
  if (isNative) return CLOUD_URL;

  // 3. Se for ambiente de preview do LOVABLE / GPT Engineer / Lovable Project
  if (
    host.includes('lovable.app') || 
    host.includes('gptengineer.run') || 
    host.includes('lovable.dev') ||
    host.includes('lovableproject.com') ||
    host.includes('.lovable.project')
  ) {
    return CLOUD_URL;
  }


  // 4. Se estiver rodando no navegador do PC (Desenvolvimento Local)
  if (host === 'localhost' || host === '127.0.0.1') {
    return `http://${host}:3001/api`;
  }

  // 5. PRODUÇÃO WEB (Render/Railway/Vercel)
  return `${origin}/api`;
};




const API_BASE_URL = getApiBaseUrl();
console.log(`📡 API Hub connected to: ${API_BASE_URL}`);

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
    if (!response.ok) throw new Error(`HTTP Error: ${response.status}`);
    const result = await response.json();
    if (result.success) return result.data;
    return result; // Fallback for old format if any remains
  } catch (error) {

    console.error("⚠️ Falha ao buscar overview real, usando fallback:", error);
    // Transform mockSentiment to the new MarketOverview format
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
    if (!response.ok) throw new Error(`HTTP Error: ${response.status}`);
    const result = await response.json();
    return result.success ? result.data : result;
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
    if (!response.ok) throw new Error(`HTTP Error: ${response.status}`);
    const result = await response.json();
    return result.success ? result.data : result;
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
    // The scan analyses ~20 assets sequentially — give it 90 seconds
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 90_000);

    const response = await fetch(`${API_BASE_URL}/market/scan`, { 
      signal: controller.signal,
      headers: { 'Bypass-Tunnel-Reminder': 'true' }
    });
    clearTimeout(timeoutId);

    if (!response.ok) throw new Error(`HTTP Error: ${response.status}`);
    const result = await response.json();
    return result.success ? result.data : result;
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
    // Normalize: 'BTC', 'BTCUSDT', 'BTC/USDT', 'BTC-USDT' all work on the backend
    const normalized = symbol.trim().toUpperCase().replace('/', '-').replace(' ', '');
    const url = `${API_BASE_URL}/market/analyze/${normalized}?market=${marketType}`;
    const response = await fetch(url, {
      headers: { 'Bypass-Tunnel-Reminder': 'true' }
    });
    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.message || errData.error || `HTTP Error: ${response.status}`);
    }
    const result = await response.json();
    return result.success ? result.data : result;
  } catch (error) {

    console.error(`⚠️ Erro ao analisar ${symbol} no Hub:`, error);
    return null;
  }
}
