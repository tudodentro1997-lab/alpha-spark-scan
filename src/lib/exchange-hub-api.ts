// @ts-nocheck
import { mockSentiment, normalizeCryptoAsset } from "./crypto-data";
import { auth } from "./firebase";

export const getApiBaseUrl = () => {
  // 1. Prioridade absoluta: Variável de Ambiente
  if (import.meta.env.VITE_API_URL) return import.meta.env.VITE_API_URL;
  
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const protocol = typeof window !== 'undefined' ? window.location.protocol : '';
  
  // FORÇAR LOCALHOST DURANTE TESTES LOCAIS (mesmo em IP de rede local)
  if (host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.')) {
    return `http://${host}:3001/api`;
  }

  // URL OFICIAL DE PRODUÇÃO (Render)
  return "https://alpha-spark-scan-1.onrender.com/api"; 
};

export const getStoredAuthToken = () => {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem('auth_token');
};

export const getAuthHeaders = (headers?: HeadersInit) => {
  const next = new Headers(headers || {});
  next.set('Bypass-Tunnel-Reminder', 'true');

  const token = getStoredAuthToken();
  if (token && !next.has('Authorization')) {
    next.set('Authorization', `Bearer ${token}`);
  }

  return next;
};

export const authFetch = (input: RequestInfo | URL, init: RequestInit = {}) => (
  fetch(input, {
    ...init,
    headers: getAuthHeaders(init.headers)
  })
);

export const getWsUrl = () => {
  const apiBase = getApiBaseUrl();
  const baseUrl = apiBase.replace(/\/api$/, '');
  
  // Garantir protocolo seguro (wss://) se o backend usar https
  const protocol = baseUrl.startsWith('https') ? 'wss' : 'ws';
  const wsUrl = baseUrl.replace(/^https?/, protocol) + '/ws';
  const token = getStoredAuthToken();
  return token ? `${wsUrl}?token=${encodeURIComponent(token)}` : wsUrl;
};

/**
 * Perform a quick health check to verify connectivity to the selected Hub
 */
export const checkHealth = async () => {
  try {
    const response = await fetch(`${getApiBaseUrl()}/system/ready`, {
      method: 'GET',
      headers: { 'Bypass-Tunnel-Reminder': 'true' }
    });
    if (!response.ok) return false;
    const payload = await response.json().catch(() => null);
    return payload?.ready !== false;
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
  btcCorrelation?: number;
  recommendedAction?: string;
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
export async function fetchMarketScan(marketType: 'spot' | 'futures' = 'futures', mode: 'safe' | 'aggressive' = 'safe') {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 300_000);

    const response = await authFetch(`${getApiBaseUrl()}/market/scan?market=${marketType}&mode=${mode}`, {
      signal: controller.signal,
      headers: { 'Bypass-Tunnel-Reminder': 'true' }
    });
    clearTimeout(timeoutId);
    const data = await handleResponse(response);
    return Array.isArray(data) ? data.map(normalizeCryptoAsset) : [];
  } catch (error) {
    console.error("⚠️ Erro ao realizar varredura no Hub:", error);
    throw error;
  }
}

/**
 * Fetch deep analysis for a single asset from HUB
 */
type AssetAnalysisRequestOptions = {
  timeframe?: string;
  source?: 'manual' | 'radar' | 'live';
};

export async function fetchAssetAnalysis(
  symbol: string,
  marketType: 'spot' | 'futures' = 'spot',
  timeframeOrOptions?: string | AssetAnalysisRequestOptions
) {
  try {
    let normalized = symbol.trim().toUpperCase().replace(/\s+/g, '');
    // Se não contém o par (USDT, etc), adiciona USDT como padrão
    const quotes = ['USDT', 'USDC', 'BUSD', 'DAI'];
    const hasQuote = quotes.some(q => normalized.endsWith(q));
    
    if (!normalized.includes('/') && !hasQuote) {
       normalized += 'USDT';
    }
    const options = typeof timeframeOrOptions === 'string'
      ? { timeframe: timeframeOrOptions }
      : (timeframeOrOptions || {});
    const params = new URLSearchParams({
      symbol: normalized,
      market: marketType
    });
    if (options.timeframe) params.set('timeframe', options.timeframe);
    if (options.source) params.set('source', options.source);

    const url = `${getApiBaseUrl()}/market/analyze?${params.toString()}`;
    
    const response = await authFetch(url, {
      headers: { 
        'Bypass-Tunnel-Reminder': 'true'
      }
    });
    const data = await handleResponse(response);
    if (!data) return null;

    if (data.isMultiTimeframe) {
      const normalizedAnalyses: Record<string, any> = {};
      if (data.analyses) {
        for (const [tf, analysis] of Object.entries(data.analyses)) {
          normalizedAnalyses[tf] = normalizeCryptoAsset(analysis);
        }
      }
      return {
        ...data,
        analyses: normalizedAnalyses
      };
    }

    return normalizeCryptoAsset(data);
  } catch (error) {
    console.error(`⚠️ Erro ao analisar ${symbol} no Hub:`, error);
    throw error; // Re-lança para que o Index.tsx possa mostrar o erro real no toast
  }
}

export interface ChartScreenshotAnalysis {
  version: string;
  source: string;
  available: boolean;
  symbol: string;
  timeframe: string;
  decision: "COMPRAR" | "VENDER" | "AGUARDAR" | "EVITAR" | string;
  bias: "ALTA" | "BAIXA" | "NEUTRO" | string;
  confidence: number;
  regime: string;
  setup: string;
  bestPath: string;
  entryStyle: string;
  entryZone: string | Record<string, unknown> | null;
  stopLoss: string | Record<string, unknown> | null;
  takeProfits: Array<string | Record<string, unknown>>;
  riskReward: string | number | null;
  invalidation: string;
  supportResistance: Array<string | Record<string, unknown>>;
  needsConfirmation: string[];
  warnings: string[];
  observations: string[];
  checklist: Array<{ label: string; status: string }>;
  summary: string;
  createdAt: string;
  apiValidation?: {
    version: string;
    available: boolean;
    status: string;
    agreement: string;
    summary: string;
    recommendation: string;
    symbol?: string;
    timeframe?: string;
    marketType?: string;
    exchange?: string;
    price?: number;
    visualDirection?: string;
    apiDirection?: string;
    screenshotCanExecute?: boolean;
    nexusCanExecuteFromScreenshot?: boolean;
    apiSignalStage?: string;
    apiIsExecutable?: boolean;
    apiScore?: number;
    apiRegime?: string | null;
    apiRegimeAction?: string | null;
    apiExecutionScore?: number | null;
    apiExecutionBlockers?: string[];
    nextTrigger?: string | null;
    warnings?: string[];
    checkedAt?: string;
    error?: string;
  };
}

export async function analyzeChartScreenshot(payload: {
  image: string;
  symbol?: string;
  timeframe?: string;
  notes?: string;
  market?: "spot" | "futures";
}): Promise<ChartScreenshotAnalysis> {
  const response = await authFetch(`${getApiBaseUrl()}/market/chart-screenshot`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Bypass-Tunnel-Reminder": "true"
    },
    body: JSON.stringify(payload)
  });

  return await handleResponse(response);
}

/**
 * Execute a trade manually through the Hub backend
 */
export async function executeManualTrade(signal: any) {
  const response = await authFetch(`${getApiBaseUrl()}/bot/execute-manual`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Bypass-Tunnel-Reminder": "true"
    },
    body: JSON.stringify(signal)
  });

  return await handleResponse(response);
}

/**
 * Gráfico: Busca o layout salvo do usuário para um ativo específico
 */
export async function fetchChartLayout(symbol: string) {
  try {
    const formatted = symbol.replace('/', '-').toUpperCase();
    const response = await authFetch(`${getApiBaseUrl()}/chart/layout/${formatted}`);
    return await handleResponse(response);
  } catch (error) {
    console.error(`⚠️ Erro ao buscar layout do gráfico para ${symbol}:`, error);
    return null;
  }
}

/**
 * Gráfico: Salva o layout (desenhos, indicadores, timeframe) do usuário
 */
export async function saveChartLayout(symbol: string, layoutData: { timeframe?: string; indicators?: any; drawings?: any[] }) {
  try {
    const formatted = symbol.replace('/', '-').toUpperCase();
    const response = await authFetch(`${getApiBaseUrl()}/chart/layout/${formatted}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(layoutData)
    });
    return await handleResponse(response);
  } catch (error) {
    console.error(`⚠️ Erro ao salvar layout do gráfico para ${symbol}:`, error);
    throw error;
  }
}

/**
 * Gráfico: Busca todos os alertas ativos do usuário
 */
export async function fetchChartAlerts() {
  try {
    const response = await authFetch(`${getApiBaseUrl()}/chart/alerts`);
    return await handleResponse(response);
  } catch (error) {
    console.error("⚠️ Erro ao buscar alertas do gráfico:", error);
    return [];
  }
}

/**
 * Gráfico: Cria um novo alerta
 */
export async function createChartAlert(payload: { symbol: string; priceTarget: number; condition: 'above' | 'below'; note?: string }) {
  try {
    const response = await authFetch(`${getApiBaseUrl()}/chart/alerts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload)
    });
    return await handleResponse(response);
  } catch (error) {
    console.error("⚠️ Erro ao criar alerta:", error);
    throw error;
  }
}

/**
 * Gráfico: Cancela um alerta
 */
export async function cancelChartAlert(alertId: string) {
  try {
    const response = await authFetch(`${getApiBaseUrl()}/chart/alerts/${alertId}`, {
      method: "DELETE",
    });
    return await handleResponse(response);
  } catch (error) {
    console.error("⚠️ Erro ao cancelar alerta:", error);
    throw error;
  }
}
