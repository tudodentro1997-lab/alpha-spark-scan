import { mockSentiment, normalizeCryptoAsset } from "./crypto-data";
import { auth } from "./firebase";

export const getApiBaseUrl = () => {
  // URL OFICIAL DE PRODUÇÃO (Render - Novo Servidor em Singapore)
  const CLOUD_URL = "https://alpha-spark-scan-1.onrender.com/api"; 
  
  // 1. Prioridade absoluta: Variável de Ambiente
  if (import.meta.env.VITE_API_URL) return import.meta.env.VITE_API_URL;
  
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const protocol = typeof window !== 'undefined' ? window.location.protocol : '';
  const isLocal = host === 'localhost' || host === '127.0.0.1';
  const isPreview = host.includes('lovable') || host.includes('preview') || host.includes('webcontainer') || host.includes('stackblitz');

  // 2. Se o site está em HTTPS (Produção/Preview), o backend DEVE ser HTTPS (Render)
  // Isso evita erros de 'Mixed Content' e 'Connection Refused' no lançamento.
  if (protocol === 'https:' || isPreview || !isLocal) {
    return CLOUD_URL;
  }

  // 3. Fallback apenas se estiver rodando explicitamente em HTTP://localhost (Ambiente Dev puro)
  return "http://localhost:3001/api";
};

export const getWsUrl = () => {
  const apiBase = getApiBaseUrl();
  const baseUrl = apiBase.replace(/\/api$/, '');
  
  // Garantir protocolo seguro (wss://) se o backend usar https
  const protocol = baseUrl.startsWith('https') ? 'wss' : 'ws';
  return baseUrl.replace(/^https?/, protocol) + '/ws';
};

/**
 * Perform a quick health check to verify connectivity to the selected Hub
 */
export const checkHealth = async () => {
  try {
    const response = await fetch(`${getApiBaseUrl()}/market/health`, {
      method: 'GET',
      headers: { 'Bypass-Tunnel-Reminder': 'true' }
    });
    return response.ok;
  } catch (err) {
    return false;
  }
};

/**
 * Standardized response handler to unwrap { success, data } from backend
 */
async function handleResponse(response: Response) {
  let json;
  try {
    json = await response.json();
  } catch (e) {
    throw new Error(`Invalid JSON response from Hub: ${response.status}`);
  }

  if (!response.ok || json.success === false) {
    const errorMsg = json.message || json.error || `HTTP Error: ${response.status}`;
    console.error(`🔴 [HUB ERROR] ${errorMsg}`);
    throw new Error(errorMsg);
  }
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
    const response = await fetch(`${getApiBaseUrl()}/market/overview`, {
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
    const response = await fetch(`${getApiBaseUrl()}/market/price/${formatted}`, {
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
    const response = await fetch(`${getApiBaseUrl()}/market/candles/${formatted}?timeframe=${timeframe}&limit=${limit}`, {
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

    const response = await fetch(`${getApiBaseUrl()}/market/scan`, { 
      signal: controller.signal,
      headers: { 'Bypass-Tunnel-Reminder': 'true' }
    });
    clearTimeout(timeoutId);
    const data = await handleResponse(response);
    return Array.isArray(data) ? data.map(normalizeCryptoAsset) : [];
  } catch (error) {
    console.error("⚠️ Erro ao realizar varredura no Hub:", error);
    return [];
  }
}

/**
 * Fetch deep analysis for a single asset from HUB
 */
export async function fetchAssetAnalysis(symbol: string, marketType: 'spot' | 'futures' = 'spot', timeframe = '1h') {
  try {
    const user = auth.currentUser;
    // Sem token em desenvolvimento ou bypass local
    const token = user ? await user.getIdToken(true) : '';
    
    let normalized = symbol.trim().toUpperCase().replace(/\s+/g, '');
    // Se não contém o par (USDT, etc), adiciona USDT como padrão
    const quotes = ['USDT', 'USDC', 'BUSD', 'DAI'];
    const hasQuote = quotes.some(q => normalized.endsWith(q));
    
    if (!normalized.includes('/') && !hasQuote) {
       normalized += 'USDT';
    }
    const url = `${getApiBaseUrl()}/market/analyze?symbol=${normalized}&market=${marketType}&timeframe=${timeframe}`;
    
    const response = await fetch(url, {
      headers: { 
        'Bypass-Tunnel-Reminder': 'true',
        'Authorization': `Bearer ${token}`
      }
    });
    const data = await handleResponse(response);
    return data ? normalizeCryptoAsset(data) : null;
  } catch (error) {
    console.error(`⚠️ Erro ao analisar ${symbol} no Hub:`, error);
    return null;
  }
}
