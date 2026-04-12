import { mockSentiment } from "./crypto-data";

export const getApiBaseUrl = () => {
  const host = window.location.hostname;
  const protocol = window.location.protocol;
  // @ts-ignore - Capacitor may not be in types but exists globally in the app
  const isNative = !!window.Capacitor;
  
  // LOG PARA DEPURAÇÃO (Visível no console do navegador/Lovable/Android Studio)
  console.log(`[Network Check] Hostname: "${host}", Protocolo: "${protocol}", Nativo: ${isNative}`);

  // 1. Prioridade para variável de ambiente
  if (import.meta.env.VITE_API_URL) return import.meta.env.VITE_API_URL;

  // 2. Se for NATIVO (APK/Capacitor), NUNCA use localhost. Use o Túnel ou IP do PC.
  if (isNative) {
    const tunnelUrl = `https://alpha-spark-hub.loca.lt/api`;
    console.log(`[Network Check] Dispositivo Nativo detectado. Usando Túnel como prioridade: ${tunnelUrl}`);
    return tunnelUrl;
  }

  // 3. Se estiver em modo Web (Lovable ou outros previews), usar o túnel
  if (host.includes('lovable') || host.includes('netlify') || host.includes('vercel')) {
    const tunnelUrl = `https://alpha-spark-hub.loca.lt/api`;
    console.log(`[Network Check] Ambiente Web Cloud detectado. Usando Túnel: ${tunnelUrl}`);
    return tunnelUrl;
  }

  // 4. Se estiver rodando no navegador do PC (Desenvolvimento local)
  if (host === 'localhost' || host === '127.0.0.1') {
    return `http://${host}:3001/api`;
  }

  // 5. FALLBACK: Outros dispositivos na mesma rede Wi-Fi
  const DEV_PC_IP = "192.168.1.14"; 
  console.log(`[Network Check] Fallback para IP Local: ${DEV_PC_IP}`);
  return `http://${DEV_PC_IP}:3001/api`;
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
    return await response.json();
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
    return await response.json();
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
    return await response.json();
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
    return await response.json();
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
      throw new Error(errData.error || `HTTP Error: ${response.status}`);
    }
    return await response.json();
  } catch (error) {
    console.error(`⚠️ Erro ao analisar ${symbol} no Hub:`, error);
    return null;
  }
}
