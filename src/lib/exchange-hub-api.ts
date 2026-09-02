// @ts-nocheck
import { Capacitor } from "@capacitor/core";
import { normalizeCryptoAsset } from "./crypto-data";
import { auth } from "./firebase";

export const getApiBaseUrl = () => {
  // VITE_API_URL local nao deve vencer host de tunel/LAN.
  // Em APK, o WebView usa localhost para os assets empacotados; isso nao
  // significa que existe um backend local no telefone.
  if (Capacitor.isNativePlatform()) {
    return import.meta.env.VITE_MOBILE_API_URL || "https://alpha-spark-scan-1.onrender.com/api";
  }
  
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const tunnelHost = (
    host.includes('.lhr.life') ||
    host.includes('.loca.lt') ||
    host.includes('.serveousercontent.com') ||
    host === 'serveo.net' ||
    host.includes('.trycloudflare.com') ||
    host.includes('ngrok') ||
    host.includes('xgrok')
  );
  
  // FORÇAR LOCALHOST DURANTE TESTES LOCAIS (mesmo em IP de rede local ou túneis de dev)
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.startsWith('192.168.') ||
    tunnelHost
  ) {
    // Para túneis HTTP/HTTPS de dev, usar caminhos relativos para passar pelo proxy do Vite
    if (
      tunnelHost
    ) {
      return '/api';
    }
    return `http://${host}:3001/api`;
  }

  // Never send a public browser to a backend address that only exists on the
  // developer machine. Local API URLs are valid only for local/LAN hosts.
  const configuredApiUrl = String(import.meta.env.VITE_API_URL || '').trim();
  const configuredHost = configuredApiUrl
    .replace(/^https?:\/\//i, '')
    .split('/')[0]
    .split(':')[0]
    .toLowerCase();
  const isLocalConfiguredApi = configuredHost === 'localhost' ||
    configuredHost === '127.0.0.1' ||
    configuredHost === '0.0.0.0' ||
    configuredHost.startsWith('10.') ||
    configuredHost.startsWith('192.168.') ||
    configuredHost.startsWith('172.16.') ||
    configuredHost.startsWith('172.17.') ||
    configuredHost.startsWith('172.18.') ||
    configuredHost.startsWith('172.19.') ||
    configuredHost.startsWith('172.2') ||
    configuredHost.startsWith('172.3');
  if (configuredApiUrl && !isLocalConfiguredApi) return configuredApiUrl;

  return "https://alpha-spark-scan-1.onrender.com/api"; 
};

export const getStoredAuthToken = () => {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem('auth_token');
};

export const clearStoredAuthSession = (reason = 'AUTH_REQUIRED') => {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem('auth_token');
  window.localStorage.removeItem('refresh_token');
  window.localStorage.removeItem('alpha_spark_user_profile');
  window.dispatchEvent(new CustomEvent('auth-session-cleared', { detail: { reason } }));
};

export const requireStoredAuthToken = () => {
  const token = getStoredAuthToken();
  if (!token) {
    clearStoredAuthSession('AUTH_TOKEN_MISSING');
    throw new Error('Login obrigatorio. Entre novamente para acessar este recurso.');
  }
  return token;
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

let isRefreshingToken = false;
let refreshQueue: Array<(token: string | null) => void> = [];

const processQueue = (err: Error | null, token: string | null = null) => {
  refreshQueue.forEach((cb) => cb(token));
  refreshQueue = [];
};

export const authFetch = async (input: RequestInfo | URL, init: RequestInit & { _retry?: boolean } = {}): Promise<Response> => {
  requireStoredAuthToken();

  const response = await fetch(input, {
    ...init,
    headers: getAuthHeaders(init.headers)
  });

  if (response.status === 401) {
    const refreshToken = typeof window !== 'undefined' ? window.localStorage.getItem('refresh_token') : null;

    if (refreshToken) {
      if (init._retry) {
        clearStoredAuthSession('AUTH_REQUIRED');
        return response;
      }

      if (!isRefreshingToken) {
        isRefreshingToken = true;
        try {
          const apiBaseUrl = getApiBaseUrl();
          const refreshRes = await fetch(`${apiBaseUrl}/auth/refresh`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken })
          });

          if (refreshRes.ok) {
            const payload = await refreshRes.json();
            if (payload.success && payload.data?.accessToken) {
              const newAccessToken = payload.data.accessToken;
              const newRefreshToken = payload.data.refreshToken;

              if (typeof window !== 'undefined') {
                window.localStorage.setItem('auth_token', newAccessToken);
                if (newRefreshToken) {
                  window.localStorage.setItem('refresh_token', newRefreshToken);
                }
              }

              isRefreshingToken = false;
              processQueue(null, newAccessToken);

              const nextInit = { ...init, _retry: true };
              nextInit.headers = getAuthHeaders(init.headers);
              return await fetch(input, nextInit);
            }
          }
          throw new Error('Refresh token invalid');
        } catch (err) {
          isRefreshingToken = false;
          processQueue(err as Error);
          clearStoredAuthSession('AUTH_REQUIRED');
          return response;
        }
      } else {
        return new Promise((resolve) => {
          refreshQueue.push(async (token) => {
            if (token) {
              const nextInit = { ...init, _retry: true };
              nextInit.headers = getAuthHeaders(init.headers);
              resolve(await fetch(input, nextInit));
            } else {
              resolve(response);
            }
          });
        });
      }
    } else {
      clearStoredAuthSession('AUTH_REQUIRED');
    }
  }

  return response;
};

export const getWsUrl = () => {
  const apiBase = getApiBaseUrl();
  
  // Se for caminho relativo, construir URL absoluta baseada na origem da página para evitar erro do construtor WebSocket
  if (apiBase === '/api') {
    const protocol = typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss' : 'ws';
    const host = typeof window !== 'undefined' ? window.location.host : '';
    const wsUrl = `${protocol}://${host}/api/ws`;
    const token = getStoredAuthToken();
    return token ? `${wsUrl}?token=${encodeURIComponent(token)}` : wsUrl;
  }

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
    if (response.status === 401 || json.error === 'AUTH_REQUIRED' || json.error === 'AUTH_INVALID') {
      clearStoredAuthSession(json.error || 'AUTH_REQUIRED');
    }
    console.error(`🔴 [HUB ERROR] ${errorMsg}`);
    throw new Error(errorMsg);
  }
  return json.data;
}

export interface OverviewImportantNews {
  id: string;
  title: string;
  titlePtBr?: string;
  summaryPtBr?: string;
  url: string;
  sourceName: string;
  sourceTier?: 'official' | 'tier1' | 'tier2' | 'watchlist';
  publishedAt: string;
  sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  impactScore: number;
  impactLevel?: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  impactCategory: string;
  confidenceScore?: number;
  confirmationStatus?: string;
  relatedAssets?: string[];
  riskFlags?: string[];
  
  eventType?: string;
  eventTypeLabel?: string;
  marketMoverScore?: number;
  overviewImportanceScore: number;
  
  whyItMatters: string;
  marketImpact: string;
  riskLabel: string;
  
  eventKey?: string;
  duplicateGroupSize?: number;
  selectedForOverview?: boolean;
}

export interface MarketOverview {
  marketCap: number | null;
  volume24h: number | null;
  btcDominance: number | null;
  ethDominance: number | null;
  fearGreed: number | null;
  fearGreedClassification?: string | null;
  trend: 'bullish' | 'bearish' | 'neutral';
  btcPrice: number | null;
  fundingRate: number | null;
  openInterest: number | null;
  longShortRatio: number | null;
  volatilityIndex?: number | null;
  oiIncreasing: boolean | null;
  derivativesFallback: boolean;
  topGainers: Array<{ symbol: string; change: number }>;
  topLosers: Array<{ symbol: string; change: number }>;
  btcCorrelation?: number;
  recommendedAction?: string;
  dataSources?: Record<string, string | null>;
  unavailable?: Record<string, boolean>;
  updatedAt?: number | null;
  importantNews?: OverviewImportantNews[];
}

/**
 * Fetch global market overview. When providers fail, return unavailable fields instead of mocked values.
 */
export async function fetchMarketOverview(): Promise<MarketOverview> {
  try {
    const response = await fetch(getApiBaseUrl() + '/market/overview', {
      headers: { 'Bypass-Tunnel-Reminder': 'true' }
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Falha ao buscar overview real. Exibindo dados indisponiveis:', error);
    return {
      marketCap: null,
      volume24h: null,
      btcDominance: null,
      ethDominance: null,
      fearGreed: null,
      fearGreedClassification: null,
      trend: 'neutral',
      btcPrice: null,
      fundingRate: null,
      openInterest: null,
      longShortRatio: null,
      volatilityIndex: null,
      oiIncreasing: false,
      derivativesFallback: true,
      topGainers: [],
      topLosers: [],
      importantNews: [],
      dataSources: {},
      unavailable: {
        marketCap: true,
        volume24h: true,
        btcDominance: true,
        fearGreed: true,
        fundingRate: true,
        openInterest: true,
        longShortRatio: true,
        volatilityIndex: true
      },
      updatedAt: null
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
export type SupportedMarketType = 'spot' | 'futures' | 'forex' | 'stock' | 'commodity';

export async function fetchCandles(symbol: string, timeframe = '1h', limit = 100, market: SupportedMarketType = 'spot') {
  try {
    const formatted = symbol.replace('/', '-').toUpperCase();
    const params = new URLSearchParams({ timeframe, limit: String(limit), market });
    const response = await fetch(`${getApiBaseUrl()}/market/candles/${formatted}?${params.toString()}`, {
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
export async function fetchMarketScan(
  marketType: SupportedMarketType = 'futures',
  mode: 'safe' | 'aggressive' = 'safe',
  options: { signal?: AbortSignal } = {}
) {
  const controller = new AbortController();
  const abortFromCaller = () => controller.abort();
  const timeoutId = setTimeout(() => controller.abort(), 300_000);

  if (options.signal?.aborted) {
    controller.abort();
  } else if (options.signal) {
    options.signal.addEventListener('abort', abortFromCaller, { once: true });
  }

  try {
    const response = await authFetch(`${getApiBaseUrl()}/market/scan?market=${marketType}&mode=${mode}`, {
      signal: controller.signal,
      headers: { 'Bypass-Tunnel-Reminder': 'true' }
    });
    const data = await handleResponse(response);
    const rawResults = Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : [];
    const normalizedResults = rawResults.map(normalizeCryptoAsset);
    const stats = Array.isArray(data) ? null : data?.stats;

    if (stats) {
      Object.defineProperty(normalizedResults, '__scanStats', {
        value: stats,
        enumerable: false,
        configurable: true
      });
    }

    return normalizedResults;
  } catch (error) {
    if ((error as any)?.name !== 'AbortError') {
      console.error("Erro ao realizar varredura no Hub:", error);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
    if (options.signal) {
      options.signal.removeEventListener('abort', abortFromCaller);
    }
  }
}

export interface AutoSignalFeedItem {
  id: string;
  symbol: string;
  market: SupportedMarketType;
  direction: 'LONG' | 'SHORT';
  directionLabel: string;
  stage: 'SETUP' | 'ENTRY' | 'EXECUTABLE';
  readyToTrade: boolean;
  signalTier?: 'ELITE' | 'HIGH_CONFIDENCE' | 'AGGRESSIVE_RADAR';
  signalTierLabel?: string;
  executionBlocked?: boolean;
  executionBlockers?: string[];
  blockedReason?: string | null;
  blockedReasonText?: string | null;
  score: number;
  setup: string;
  timeframe: string;
  analysisTimeframe?: string;
  signalRoute?: 'FAST_5M' | 'STRUCTURAL_15M' | string;
  planQuality?: {
    targetPlanType: string;
    hasStructuralTarget: boolean;
    hasSetupAwareTarget: boolean;
    mathematicalOnly: boolean;
    officialPlanBlocked: boolean;
    executionApproved: boolean;
    warnings: string[];
    blockers: string[];
  };
  entry: number;
  entryLow?: number;
  entryHigh?: number;
  entryRange?: {
    low: number;
    high: number;
    source?: string;
  };
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number | null;
  takeProfit3: number | null;
  riskReward: number | null;
  invalidation: string;
  reason: string;
  detectedAt: string;
  publishedAt?: string;
  lastSeenAt?: string;
  nexusMatch?: {
    matched: true;
    nexusDetectionId: string;
    detectedAt: string;
    detectedPrice: number;
    confirmedPrice: number;
    leadTimeSeconds: number;
    movementPercent: number;
    movementType: 'FAVORABLE' | 'ADVERSE' | 'FLAT';
    initialScore: number;
    timeframe: string;
  };
  nexusMatchCheckedAt?: string;
}

export interface AutoSignalFeed {
  market: SupportedMarketType;
  mode: 'safe' | 'aggressive';
  intervalMinutes: number;
  status: 'ACTIVE' | 'STALE' | 'WAITING_FIRST_SCAN';
  refreshing: boolean;
  generatedAt: string | null;
  nextRunAt: string | null;
  analyzed: number;
  routeSize: number;
  universe: number;
  candidates: number;
  published: number;
  watching: number;
  signals: AutoSignalFeedItem[];
  watchlist: AutoSignalFeedItem[];
  tiers?: {
    elite: AutoSignalFeedItem[];
    highConfidence: AutoSignalFeedItem[];
    aggressiveRadar: AutoSignalFeedItem[];
  };
  tierCounts?: {
    elite: number;
    highConfidence: number;
    aggressiveRadar: number;
  };
}

export async function fetchAutoSignalFeed(
  market: SupportedMarketType = 'spot',
  mode: 'safe' | 'aggressive' = 'safe'
): Promise<AutoSignalFeed> {
  const params = new URLSearchParams({ market, mode });
  const response = await authFetch(`${getApiBaseUrl()}/market/auto-signals?${params.toString()}`, {
    headers: { 'Bypass-Tunnel-Reminder': 'true' }
  });
  return handleResponse(response);
}

export async function fetchNexusRadarDetection(detectionId: string): Promise<any> {
  const response = await authFetch(`/radar/detections/${encodeURIComponent(detectionId)}`);
  const payload = await response.json();
  if (!response.ok || payload.success === false) throw new Error(payload.error || 'Nao foi possivel abrir a deteccao do Nexus.');
  return payload.data;
}

/**
 * Fetch deep analysis for a single asset from HUB
 */
type AssetAnalysisRequestOptions = {
  timeframe?: string;
  source?: 'manual' | 'radar' | 'live';
};

const MANUAL_ANALYSIS_TIMEOUT_MS = 120_000;

export async function fetchAssetAnalysis(
  symbol: string,
  marketType: SupportedMarketType = 'spot',
  timeframeOrOptions?: string | AssetAnalysisRequestOptions
) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), MANUAL_ANALYSIS_TIMEOUT_MS);
  try {
    let normalized = symbol.trim().toUpperCase().replace(/\s+/g, '');
    // Se não contém o par (USDT, etc), adiciona USDT como padrão
    const traditionalMarket = ['forex', 'stock', 'commodity'].includes(marketType);
    if (!traditionalMarket) {
      const quotes = ['USDT', 'USDC', 'BUSD', 'DAI'];
      const hasQuote = quotes.some(q => normalized.endsWith(q));
      if (!normalized.includes('/') && !hasQuote) normalized += 'USDT';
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
      signal: controller.signal,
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
    if ((error as Error)?.name === 'AbortError') {
      throw new Error('Tempo limite da análise excedido. A exchange ou o servidor demorou mais de 120 segundos.');
    }
    console.error(`⚠️ Erro ao analisar ${symbol} no Hub:`, error);
    throw error; // Re-lança para que o Index.tsx possa mostrar o erro real no toast
  } finally {
    clearTimeout(timeoutId);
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
  visibility?: {
    chartReadable: boolean;
    candlesVisible: boolean;
    priceScaleVisible: boolean;
    symbolVisible: boolean;
    timeframeVisible: boolean;
    volumeVisible: boolean;
    rsiVisible: boolean;
    macdVisible: boolean;
    otherIndicatorsVisible: boolean;
  };
  unconfirmed?: string[];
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
export async function fetchChartLayout(symbol: string, market: string = 'spot', timeframe: string = '15m') {
  try {
    const formatted = symbol.replace('/', '-').toUpperCase();
    const query = `?market=${encodeURIComponent(market)}&timeframe=${encodeURIComponent(timeframe)}`;
    const response = await authFetch(`${getApiBaseUrl()}/chart/layout/${formatted}${query}`);
    return await handleResponse(response);
  } catch (error) {
    console.error(`⚠️ Erro ao buscar layout do gráfico para ${symbol}:`, error);
    return null;
  }
}

/**
 * Gráfico: Salva o layout (desenhos, indicadores, timeframe) do usuário
 */
export async function saveChartLayout(
  symbol: string,
  layoutData: { timeframe?: string; indicators?: any; drawings?: any[]; layoutVersion?: number },
  market: string = 'spot'
) {
  try {
    const formatted = symbol.replace('/', '-').toUpperCase();
    const timeframe = layoutData.timeframe || '15m';
    const query = `?market=${encodeURIComponent(market)}&timeframe=${encodeURIComponent(timeframe)}`;
    const response = await authFetch(`${getApiBaseUrl()}/chart/layout/${formatted}${query}`, {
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

/**
 * Fetch unified multi-market analysis from Market Intelligence Engine
 */
export async function fetchMarketIntelligence(
  symbol: string,
  marketType: string,
  options: { timeframe?: string; exchange?: string; region?: string } = {}
) {
  const params = new URLSearchParams({
    symbol: symbol.trim(),
    marketType: marketType.trim()
  });
  if (options.timeframe) params.set('timeframe', options.timeframe);
  if (options.exchange) params.set('exchange', options.exchange);
  if (options.region) params.set('region', options.region);

  const response = await authFetch(`${getApiBaseUrl()}/market-intelligence/analyze?${params.toString()}`, {
    headers: {
      'Bypass-Tunnel-Reminder': 'true'
    }
  });
  return await handleResponse(response);
}
