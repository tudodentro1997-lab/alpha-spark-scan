import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import type { Time } from 'lightweight-charts';
import type { ChartEmaHistory, ChartIndicatorHistory, ChartIndicatorSettings, OfficialChartAnalysis } from '../lib/chart-types';
import { useOfficialIndicatorSnapshot } from '../hooks/useOfficialIndicatorSnapshot';
import { officialPanelIndicators } from '../lib/official-indicator-snapshot';
import { ChartRenderer, ChartRendererRef } from '../modules/ChartRenderer';
import { InfoPanel } from '../components/InfoPanel';
import { IndicatorProvenance } from '../components/IndicatorProvenance';
import { AuxiliaryOpinion } from '../components/AuxiliaryOpinion';
import { DataFeed, FeedConnectionStatus, FeedMarket } from '../modules/DataFeed';
import { LiveHeader } from './LiveHeader';
import { TradeMonitorPanel } from './TradeMonitorPanel';
import { fetchAssetAnalysis } from '../lib/exchange-hub-api';
import { getDisplaySymbol } from '../lib/binance-api';
import { formatAssetPrice } from '../lib/price-format';
import type { LucideIcon } from 'lucide-react';
import { MultiTimeframeEngine, TrendStatus } from '../engines/MultiTimeframeEngine';
import { IndicatorsEngine } from '../engines/IndicatorsEngine';
import { OrderFlowEngine, PressureStatus } from '../engines/OrderFlowEngine';
import { VolatilityEngine, Regimes } from '../engines/VolatilityEngine';
import { MarketRegimeEngine, MarketRegime } from '../engines/MarketRegimeEngine';
import { Kline } from '../engines/utils';
import { Activity, BarChart3, Bell, Brain, CheckCircle2, ChevronDown, Eye, EyeOff, Info, Newspaper, Pencil, Plus, Search, Settings, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { spotAssetFromBase, type MarketNavigationAsset } from '../lib/market-navigation';
import { useIsMobile } from '../hooks/use-mobile';
import { cn } from '../lib/utils';
import { useAuth } from '../context/AuthContext';
import { KronosScenarios, useKronosObserver } from '../components/KronosScenarios';
import { kronosUnavailableReason } from '../lib/kronos-identity';

interface LiveMarketStats {
  price: number | null;
  change24h: number | null;
  absoluteChange24h: number | null;
  high24h: number | null;
  low24h: number | null;
  volume24h: number | null;
  referenceTime: number | null;
}

const EMPTY_LIVE_STATS: LiveMarketStats = {
  price: null,
  change24h: null,
  absoluteChange24h: null,
  high24h: null,
  low24h: null,
  volume24h: null,
  referenceTime: null,
};

const FRAME_DURATION_MS: Record<string, number> = {
  '1m': 60_000, '3m': 180_000, '5m': 300_000, '15m': 900_000,
  '30m': 1_800_000, '1h': 3_600_000, '4h': 14_400_000, '1d': 86_400_000,
};

type LiveSection = 'chart' | 'indicators' | 'ai' | 'information';

export const LiveTradingEngine: React.FC<{ initialAsset?: MarketNavigationAsset | null; availablePairs?: string[]; onOpenNews?: (asset: MarketNavigationAsset) => void; onBack?: () => void }> = ({ initialAsset, availablePairs = [], onOpenNews, onBack }) => {
  const chartRef = useRef<ChartRendererRef>(null);
  const { user } = useAuth();
  const [showKronos, setShowKronos] = useState(false);

  // States for UI
  const [isLoaded, setIsLoaded] = useState(false);
  const [chartLoadIssue, setChartLoadIssue] = useState<'empty' | 'error' | null>(null);
  const [historicalData, setHistoricalData] = useState<Kline[]>([]);
  const emaData = useMemo<ChartEmaHistory>(() => ({ ema9: [], ema21: [], ema50: [], ema200: [] }), []);
  const [indicatorsHistory, setIndicatorsHistory] = useState<ChartIndicatorHistory>(null);

  const [stats, setStats] = useState<LiveMarketStats>(EMPTY_LIVE_STATS);
  const [priceUpdatedAt, setPriceUpdatedAt] = useState<number | null>(null);
  const [clockNow, setClockNow] = useState(Date.now);
  const marketMetricsRef = useRef<{ anchorPrice: number | null; high: number | null; low: number | null } | null>(null);
  const [activeSection, setActiveSection] = useState<LiveSection>('chart');
  const [showAdditionalInfo, setShowAdditionalInfo] = useState(() => {
    try { return localStorage.getItem('andros_live_additional_info_visible_v1') !== 'false'; } catch { return true; }
  });
  const pendingSectionScrollRef = useRef<LiveSection | null>(null);
  const [mapOverlayVisible, setMapOverlayVisible] = useState(false);
  const [favoriteSymbols, setFavoriteSymbols] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('andros_live_favorites_v1') || '[]');
      return Array.isArray(saved) ? saved.filter((item): item is string => typeof item === 'string') : [];
    } catch { return []; }
  });

  // Live Pro chart controls
  const [indicatorVisibility, setIndicatorVisibility] = useState(() => {
    try {
      const stored = localStorage.getItem('alpha_live_pro_indicators:v3'); // bumped version
      if (stored) return { volume: true, ema9: true, ema21: true, ema50: true, ema200: true, rsi: false, macd: false, vwap: false, bb: false, fvg: false, vp: false, ...JSON.parse(stored) };
    } catch { /* Optional operation: retain the existing fallback. */ }
    return { volume: true, ema9: true, ema21: true, ema50: true, ema200: true, rsi: false, macd: false, vwap: false, bb: false, fvg: false, vp: false };
  });

  const [indicatorSettings, setIndicatorSettings] = useState<ChartIndicatorSettings>(() => {
    try {
      const stored = localStorage.getItem('alpha_live_pro_settings:v1');
      if (stored) return JSON.parse(stored);
    } catch { /* Optional operation: retain the existing fallback. */ }
    return {
      bb: { period: 20, multiplier: 2 },
      vp: { type: 'session', valueArea: 70 },
      ema9: { period: 9 },
      ema21: { period: 21 },
      ema50: { period: 50 },
      ema200: { period: 200 },
      rsi: { period: 14 },
      macd: { fast: 12, slow: 26, signal: 9 }
    };
  });
  
  const [activeSettingsModal, setActiveSettingsModal] = useState<string | null>(null);
  const [showIndicatorPanel, setShowIndicatorPanel] = useState(false);
  const [showAlertPanel, setShowAlertPanel] = useState(false);
  const [newAlertCondition, setNewAlertCondition] = useState<'above' | 'below'>('above');
  const [newAlertPrice, setNewAlertPrice] = useState('');
  const [chartAlerts, setChartAlerts] = useState<Array<{
    id: string;
    symbol: string;
    market: FeedMarket;
    timeframe: string;
    condition: 'above' | 'below';
    price: number;
    active: boolean;
    message: string;
    createdAt: number;
    triggeredAt?: number;
  }>>([]);

  // States from Engines
  const [selectedSymbol, setSelectedSymbol] = useState(initialAsset ? initialAsset.pair.replace('/', '') : "BTCUSDT");
  const [selectedInterval, setSelectedInterval] = useState("5m");
  const [selectedMarket, setSelectedMarket] = useState<FeedMarket>(initialAsset?.market || 'futures');
  const [connectionStatus, setConnectionStatus] = useState<FeedConnectionStatus>('connecting');
  const [officialAnalysis, setOfficialAnalysis] = useState<OfficialChartAnalysis>(null);
  const [officialAnalysisLoading, setOfficialAnalysisLoading] = useState(false);
  const officialRequestRef = useRef(0);
  const [trend1h, setTrend1h] = useState<TrendStatus>('neutral');
  const [orderFlow, setOrderFlow] = useState<PressureStatus>('neutral');
  const [volatility, setVolatility] = useState<Regimes>('normal');
  const [volatilityReady, setVolatilityReady] = useState(false);
  const [marketRegime, setMarketRegime] = useState<MarketRegime>('ranging');
  const [openInterestStatus, setOpenInterestStatus] = useState<'rising' | 'falling' | 'stable' | null>(null);
  const [lastClose, setLastClose] = useState<number>(0);
  const officialIndicatorsSnapshot = useOfficialIndicatorSnapshot(selectedSymbol, selectedMarket, selectedInterval, officialAnalysis?.chartIndicatorSnapshot);
  const kronosSource = officialIndicatorsSnapshot?.exchange || '';
  const analysisRevision = useRef({ value: officialAnalysis, revision: 0 });
  if (analysisRevision.current.value !== officialAnalysis) analysisRevision.current = { value: officialAnalysis, revision: analysisRevision.current.revision + 1 };
  const kronos = useKronosObserver({ symbol: selectedSymbol.toUpperCase(), market: selectedMarket, timeframe: selectedInterval,
    exchange: kronosSource, userId: user?.id || '', analysisKey: JSON.stringify([analysisRevision.current.revision, officialAnalysis?.chartIndicatorSnapshot?.snapshotId,
      officialAnalysis?.rawSignal, officialAnalysis?.signal, officialAnalysis?.confidenceScore, officialAnalysis?.entryPrice,
      officialAnalysis?.stopLoss, officialAnalysis?.takeProfit1, officialAnalysis?.takeProfit2, officialAnalysis?.takeProfit3,
      officialAnalysis?.tradeStrategy]) });
  const kronosReason = kronosUnavailableReason({ market: selectedMarket, exchange: kronosSource, timeframe: selectedInterval, allowed: user?.isAdmin === true });
  const panelIndicators = useMemo(() => officialPanelIndicators(officialIndicatorsSnapshot), [officialIndicatorsSnapshot]);
  const previousPanelIndicators = useMemo(() => officialPanelIndicators(officialIndicatorsSnapshot, 2), [officialIndicatorsSnapshot]);

  useEffect(() => {
    try { localStorage.setItem('andros_live_favorites_v1', JSON.stringify(favoriteSymbols)); } catch { /* Optional preference. */ }
  }, [favoriteSymbols]);

  useEffect(() => {
    try { localStorage.setItem('andros_live_additional_info_visible_v1', String(showAdditionalInfo)); } catch { /* Optional preference. */ }
  }, [showAdditionalInfo]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const updateLivePrice = useCallback((price: number, updatedAt = Date.now()) => {
    if (!Number.isFinite(price) || price <= 0) return;
    const reference = marketMetricsRef.current;
    if (reference) {
      reference.high = reference.high === null ? price : Math.max(reference.high, price);
      reference.low = reference.low === null ? price : Math.min(reference.low, price);
    }
    setStats((current) => {
      const anchor = reference?.anchorPrice ?? null;
      return {
        ...current,
        price,
        change24h: anchor ? ((price / anchor) - 1) * 100 : null,
        absoluteChange24h: anchor ? price - anchor : null,
        high24h: reference?.high ?? null,
        low24h: reference?.low ?? null,
      };
    });
    setPriceUpdatedAt(updatedAt);
  }, []);

  const navigateToSection = useCallback((section: LiveSection) => {
    setActiveSection(section);
    if (section !== 'chart' && !showAdditionalInfo) {
      pendingSectionScrollRef.current = section;
      setShowAdditionalInfo(true);
      return;
    }
    pendingSectionScrollRef.current = null;
    document.getElementById(`live-${section}-section`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [showAdditionalInfo]);

  useEffect(() => {
    const section = pendingSectionScrollRef.current;
    if (!section || section === 'chart' || !showAdditionalInfo) return;
    pendingSectionScrollRef.current = null;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(`live-${section}-section`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeSection, showAdditionalInfo]);

  const toggleAdditionalInfo = useCallback(() => {
    pendingSectionScrollRef.current = null;
    if (showAdditionalInfo) {
      setActiveSection('chart');
      setShowAdditionalInfo(false);
      document.getElementById('live-chart-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    setShowAdditionalInfo(true);
  }, [showAdditionalInfo]);

  const engines = useRef({
    feed: new DataFeed(),
    multiTimeframe: new MultiTimeframeEngine(),
    indicators: new IndicatorsEngine(),
    orderFlow: new OrderFlowEngine(),
    volatility: new VolatilityEngine(),
    regime: new MarketRegimeEngine(),
  });

  const stateRef = useRef({
    klines5m: [] as Kline[],
    vols20: [] as number[],
    lastOI: null as number | null
  });
  const lastOfficialRefreshRef = useRef(0);

  const lastUiTickRef = useRef(0);
  const alertStorageKey = useMemo(
    () => `alpha_live_pro_alerts:v1:${selectedMarket}:${selectedSymbol}:${selectedInterval}`,
    [selectedInterval, selectedMarket, selectedSymbol]
  );

  useEffect(() => {
    localStorage.setItem('alpha_live_pro_indicators:v3', JSON.stringify(indicatorVisibility));
  }, [indicatorVisibility]);

  useEffect(() => {
    localStorage.setItem('alpha_live_pro_settings:v1', JSON.stringify(indicatorSettings));
  }, [indicatorSettings]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(alertStorageKey);
      setChartAlerts(stored ? JSON.parse(stored) : []);
    } catch {
      setChartAlerts([]);
    }
    setNewAlertPrice('');
  }, [alertStorageKey]);

  useEffect(() => {
    localStorage.setItem(alertStorageKey, JSON.stringify(chartAlerts));
  }, [alertStorageKey, chartAlerts]);

  const toggleIndicator = useCallback((key: keyof typeof indicatorVisibility) => {
    setIndicatorVisibility((current) => ({ ...current, [key]: !current[key] }));
  }, []);

  const evaluateAlerts = useCallback((price: number) => {
    if (!Number.isFinite(price)) return;
    setChartAlerts((current) => current.map((alert) => {
      if (!alert.active || alert.triggeredAt) return alert;
      const triggered = alert.condition === 'above' ? price >= alert.price : price <= alert.price;
      return triggered ? { ...alert, active: false, triggeredAt: Date.now() } : alert;
    }));
  }, []);

  const addPriceAlert = useCallback(() => {
    const price = Number(newAlertPrice || stats.price);
    if (!Number.isFinite(price) || price <= 0) return;
    const alert = {
      id: `alert_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      symbol: selectedSymbol,
      market: selectedMarket,
      timeframe: selectedInterval,
      condition: newAlertCondition,
      price,
      active: true,
      message: `${selectedSymbol} ${newAlertCondition === 'above' ? 'acima de' : 'abaixo de'} ${price}`,
      createdAt: Date.now(),
    };
    setChartAlerts((current) => [alert, ...current].slice(0, 20));
    setNewAlertPrice('');
  }, [newAlertCondition, newAlertPrice, selectedInterval, selectedMarket, selectedSymbol, stats.price]);

  const removeAlert = useCallback((id: string) => {
    setChartAlerts((current) => current.filter((alert) => alert.id !== id));
  }, []);

  const indicatorCategories = useMemo(() => [
    {
      group: 'Smart Money & Institucional',
      options: [
        { key: 'vp', label: 'Volume Profile', note: 'Distribuição (Sessão)' },
        { key: 'fvg', label: 'SMC FVGs', note: 'Gaps de Liquidez' },
        { key: 'vwap', label: 'VWAP Diário', note: 'Preço Médio Volume' },
      ]
    },
    {
      group: 'Volatilidade & Tendência',
      options: [
        { key: 'bb', label: 'Bollinger Bands', note: 'Canais de Volatilidade' },
        { key: 'ema9', label: `EMA ${indicatorSettings.ema9?.period || 9}`, note: 'Média Móvel Rápida' },
        { key: 'ema21', label: `EMA ${indicatorSettings.ema21?.period || 21}`, note: 'Média Móvel Curta' },
        { key: 'ema50', label: `EMA ${indicatorSettings.ema50?.period || 50}`, note: 'Média Móvel Média' },
        { key: 'ema200', label: `EMA ${indicatorSettings.ema200?.period || 200}`, note: 'Média Móvel Longa' },
      ]
    },
    {
      group: 'Osciladores & Base',
      options: [
        { key: 'volume', label: 'Volume Clássico', note: 'Barras inferiores' },
        { key: 'rsi', label: 'RSI', note: 'Força / Exaustão' },
        { key: 'macd', label: 'MACD', note: 'Momentum' },
      ]
    }
  ], [indicatorSettings]);

  const loadOfficialAnalysis = useCallback(async (symbol: string, market: FeedMarket, timeframe: string) => {
    const requestId = ++officialRequestRef.current;
    setOfficialAnalysisLoading(true);
    try {
      const payload = await fetchAssetAnalysis(symbol, market, timeframe);
      if (requestId !== officialRequestRef.current) return;
      const analysis = payload?.analyses?.[timeframe]
        || payload;
      setOfficialAnalysis(analysis || null);
      const openInterest = Number(analysis?.derivativesSnapshot?.openInterest || 0);
      if (market === 'futures' && openInterest > 0) {
        const previousOpenInterest = stateRef.current.lastOI;
        if (previousOpenInterest) {
          if (openInterest > previousOpenInterest * 1.02) setOpenInterestStatus('rising');
          else if (openInterest < previousOpenInterest * 0.98) setOpenInterestStatus('falling');
          else setOpenInterestStatus('stable');
        }
        stateRef.current.lastOI = openInterest;
      } else {
        setOpenInterestStatus(null);
        stateRef.current.lastOI = null;
      }
      lastOfficialRefreshRef.current = Date.now();
    } catch (error) {
      if (requestId !== officialRequestRef.current) return;
      console.error('Falha ao obter leitura oficial do Nexus para o Live Pro:', error);
      setOfficialAnalysis(null);
    } finally {
      if (requestId === officialRequestRef.current) setOfficialAnalysisLoading(false);
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      setIsLoaded(false);
      setChartLoadIssue(null);
      setOfficialAnalysis(null);
      setConnectionStatus('connecting');
      setVolatilityReady(false);
      marketMetricsRef.current = null;
      setStats(EMPTY_LIVE_STATS);
      setPriceUpdatedAt(null);
      const e = engines.current;

      e.feed.unsubscribe();

      const [klines1h, klinesInterval] = await Promise.all([
        e.feed.fetchHistoricalKlines(selectedSymbol, '1h', 240, selectedMarket),
        e.feed.fetchHistoricalKlines(selectedSymbol, selectedInterval, 240, selectedMarket)
      ]);
      if (cancelled) return;
      void loadOfficialAnalysis(selectedSymbol, selectedMarket, selectedInterval);

      if (!klines1h.length || !klinesInterval.length) {
        setConnectionStatus('offline');
        setChartLoadIssue('empty');
        return;
      }

      const recentHourly = klines1h.slice(-24);
      const hasFullDay = recentHourly.length === 24;
      const high24h = hasFullDay ? Math.max(...recentHourly.map((candle) => candle.high)) : null;
      const low24h = hasFullDay ? Math.min(...recentHourly.map((candle) => candle.low)) : null;
      const anchorPrice = hasFullDay ? recentHourly[0].open : null;
      marketMetricsRef.current = { anchorPrice, high: high24h, low: low24h };
      setStats({
        ...EMPTY_LIVE_STATS,
        high24h,
        low24h,
        volume24h: hasFullDay ? recentHourly.reduce((total, candle) => total + candle.volume, 0) : null,
        referenceTime: hasFullDay ? recentHourly[recentHourly.length - 1].time : null,
      });

      stateRef.current.klines5m = klinesInterval;
      stateRef.current.vols20 = klinesInterval.slice(-20).map(k => k.volume);

      const { trend } = e.multiTimeframe.process(klines1h.map(k => k.close));
      setTrend1h(trend);

      const indArrays = e.indicators.initialize(klinesInterval);
      if (!indArrays) { setChartLoadIssue('error'); return; }

      setLastClose(klinesInterval[klinesInterval.length - 1].close);
      updateLivePrice(klinesInterval[klinesInterval.length - 1].close);
      evaluateAlerts(klinesInterval[klinesInterval.length - 1].close);


      const indDataForChart = {
        rsi: indArrays.rsi,
        macd: indArrays.macd,
        volumes: klinesInterval.map(k => ({
          time: (k.time / 1000) as Time,
          value: k.volume,
          color: k.close >= k.open ? 'rgba(0, 255, 156, 0.3)' : 'rgba(255, 77, 79, 0.3)'
        }))
      };

      setHistoricalData(klinesInterval);
      setIndicatorsHistory(indDataForChart);

      chartRef.current?.setData(klinesInterval, emaData, indDataForChart);
      setIsLoaded(true);

      e.feed.subscribeKline(selectedSymbol, selectedInterval, selectedMarket, async (tick) => {
        const klinesList = stateRef.current.klines5m;


        if (!tick.isFinal) {
          chartRef.current?.updateTick(tick);
          const now = Date.now();
          if (now - lastUiTickRef.current > 250) {
            lastUiTickRef.current = now;
            setLastClose(tick.close);
            updateLivePrice(tick.close);
            evaluateAlerts(tick.close);
          }
          return;
        }

        const previousKline = klinesList[klinesList.length - 1];
        klinesList.push(tick);
        if (klinesList.length > 300) klinesList.shift();


        const currIndCache = e.indicators.update(tick, previousKline, stateRef.current.vols20);
        if (!currIndCache) return;

        chartRef.current?.updateTick(tick);

        // Update technical states
        const { pressure } = e.orderFlow.process(tick);
        setOrderFlow(pressure);
        const { regime: volRegime } = e.volatility.process(currIndCache.atr, tick.close);
        setVolatility(volRegime);
        setVolatilityReady(true);
        const { regime: mktRegime } = e.regime.process(currIndCache.ema9, currIndCache.ema21, tick.close);
        setMarketRegime(mktRegime);

        // Indicadores locais atualizam a visualizacao. Direcao, score e niveis
        // operacionais exibidos no Live Pro devem vir apenas do Nexus oficial.

        setLastClose(tick.close);
        updateLivePrice(tick.close);
        evaluateAlerts(tick.close);
        lastUiTickRef.current = Date.now();
      }, setConnectionStatus);
    };

    let cancelled = false;
    void init().catch(() => { if (!cancelled) { setConnectionStatus('offline'); setChartLoadIssue('error'); } });

    // Refresh the official Nexus reading and derivative snapshot together.
    const officialInterval = setInterval(() => {
      void loadOfficialAnalysis(selectedSymbol, selectedMarket, selectedInterval);
    }, 60000);

    return () => {
      cancelled = true;
      officialRequestRef.current++;
      engines.current.feed.unsubscribe();
      clearInterval(officialInterval);
    };
  }, [evaluateAlerts, loadOfficialAnalysis, selectedSymbol, selectedInterval, selectedMarket, updateLivePrice]);


  const isMobile = useIsMobile();
  const trendType = trend1h === 'bullish' ? 'bullish' : trend1h === 'bearish' ? 'bearish' : 'neutral';
  const liveNewsAsset = spotAssetFromBase(selectedSymbol.endsWith('USDT') ? selectedSymbol.slice(0, -4) : '', availablePairs);
  const volumeAsset = getDisplaySymbol(selectedSymbol);
  const staleAfterMs = Math.max(90_000, (FRAME_DURATION_MS[selectedInterval] || FRAME_DURATION_MS['5m']) * 2);
  const freshness = connectionStatus === 'offline'
    ? 'offline'
    : connectionStatus === 'connecting'
      ? 'connecting'
      : !priceUpdatedAt || clockNow - priceUpdatedAt > staleAfterMs
        ? 'delayed'
        : 'live';
  const volatilityLabel = !volatilityReady ? '—' : volatility === 'expanding' ? 'Alta' : volatility === 'contracting' ? 'Baixa' : 'Normal';
  const favorite = favoriteSymbols.includes(selectedSymbol);
  const toggleFavorite = () => setFavoriteSymbols((current) => favorite
    ? current.filter((item) => item !== selectedSymbol)
    : [...new Set([...current, selectedSymbol])]);
  const rawDirection = String(officialAnalysis?.signal || officialAnalysis?.rawSignal || '').toUpperCase();
  const directionLabel = rawDirection.includes('LONG') || rawDirection.includes('BUY')
    ? 'LONG'
    : rawDirection.includes('SHORT') || rawDirection.includes('SELL')
      ? 'SHORT'
      : rawDirection.includes('WAIT') || rawDirection.includes('NEUTRAL') || rawDirection.includes('NO_TRADE')
        ? 'AGUARDAR'
        : 'Não registrada';
  const observationLabel = officialAnalysis ? 'Em observação' : officialAnalysisLoading ? 'Atualizando leitura' : 'Sem leitura oficial';

  return (
    <div className={cn(
      'relative flex min-h-screen w-full flex-col overflow-x-hidden bg-[#050A12] font-sans text-[#F7F8FA] selection:bg-[#EAC15A]/20',
      isMobile ? 'pb-[calc(88px+var(--safe-area-bottom,0px))]' : 'px-5 py-4 xl:px-7'
    )}>
      <div className="andros-live-header-stack mx-auto flex w-full max-w-[1480px] flex-col gap-2 md:gap-3">
        <LiveHeader
          symbol={selectedSymbol}
          price={stats.price}
          change24h={stats.change24h}
          absoluteChange24h={stats.absoluteChange24h}
          high24h={stats.high24h}
          low24h={stats.low24h}
          volume24h={stats.volume24h}
          volumeAsset={volumeAsset}
          volatility={volatilityLabel}
          referenceTime={stats.referenceTime}
          priceUpdatedAt={priceUpdatedAt}
          freshness={freshness}
          market={selectedMarket}
          timeframe={selectedInterval}
          favorite={favorite}
          hasNews={Boolean(liveNewsAsset)}
          onBack={onBack || (() => window.history.back())}
          onSymbolChange={setSelectedSymbol}
          onTimeframeChange={setSelectedInterval}
          onMarketChange={setSelectedMarket}
          onFavoriteToggle={toggleFavorite}
          onOpenInfo={() => navigateToSection('information')}
          onOpenNews={() => {
            if (liveNewsAsset) onOpenNews?.({ ...liveNewsAsset, market: selectedMarket });
          }}
        />

        <nav className="sticky top-0 z-40 grid grid-cols-4 gap-1 rounded-[14px] border border-[#24313D] bg-[#080D13]/95 p-1 backdrop-blur-lg" aria-label="Seções das operações">
          {([
            { id: 'chart', label: 'Gráfico', icon: Activity },
            { id: 'indicators', label: 'Indicadores', icon: BarChart3 },
            { id: 'ai', label: 'Análise IA', icon: Brain },
            { id: 'information', label: 'Informações', icon: Info },
          ] as const).map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" onClick={() => navigateToSection(id)} aria-current={activeSection === id ? 'page' : undefined} className={cn('flex h-9 min-w-0 items-center justify-center gap-1.5 rounded-[10px] border px-1.5 text-[9px] font-medium transition-colors sm:text-[10px]', activeSection === id ? 'border-[#EAC15A]/70 bg-[#EAC15A]/10 text-[#EAC15A]' : 'border-transparent text-[#96A5B7] hover:bg-white/[0.04] hover:text-white')}>
              <Icon size={13} /> <span className="truncate">{label}</span>
            </button>
          ))}
        </nav>
      </div>

      <div className={cn("andros-live-main relative z-10 flex flex-1 gap-4", isMobile ? "flex-col gap-2 pt-2" : "flex-row pt-3")}>
        {/* CENTER COLUMN: CHART & TERMINAL CONTROLS */}
        <div className={cn("andros-live-chart-column min-w-0 flex-1 flex flex-col", isMobile ? "gap-2" : "gap-4")}>

          {/* TOOLBAR */}
          {typeof document !== 'undefined' && createPortal(
          <div className="pointer-events-none fixed inset-0 z-[130] overflow-visible">
            <div className="hidden">
              <div className="flex items-center gap-2 bg-black/40 p-1.5 rounded-xl border border-white/5 group focus-within:border-primary/40 transition-all">
                <Search size={14} className="ml-2 text-white/20 group-focus-within:text-primary transition-colors" />
                <input
                  type="text"
                  value={selectedSymbol}
                  onChange={(e) => setSelectedSymbol(e.target.value.toUpperCase())}
                  className="bg-transparent border-none focus:outline-none px-2 w-24 font-mono text-primary font-black uppercase text-xs"
                  placeholder="SEARCH..."
                />
                <div className="w-[1px] h-4 bg-white/10" />
                <select
                  value={selectedInterval}
                  onChange={(e) => setSelectedInterval(e.target.value)}
                  className="bg-transparent border-none focus:outline-none rounded-lg px-2 py-0.5 text-[10px] text-white/60 font-black uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                >
                  {['1m', '3m', '5m', '15m', '30m', '1h', '4h', '1d'].map(tf => <option key={tf} value={tf} className="bg-[#0B0F14]">{tf}</option>)}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button type="button" title={liveNewsAsset ? 'Notícias do ativo' : 'Ativo não confirmado para notícias'} aria-label="Notícias do ativo" disabled={!liveNewsAsset} className="hidden" onClick={() => {
                if (liveNewsAsset) onOpenNews?.({ ...liveNewsAsset, market: selectedMarket });
              }}><Newspaper size={15} /></button>
              <div className="hidden">
                {([
                  { value: 'futures', label: 'Futuros' },
                  { value: 'spot', label: 'Spot' }
                ] as const).map(({ value, label }) => (
                  <button
                    key={value}
                    onClick={() => setSelectedMarket(value)}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all",
                      selectedMarket === value ? 'bg-primary/20 text-primary border border-primary/30' : 'text-white/30 border border-transparent hover:text-white/60'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="pointer-events-none absolute right-3 top-[18vh]">
                <button
                  onClick={() => {
                    setShowIndicatorPanel((current) => !current);
                    setShowAlertPanel(false);
                  }}
                  className="hidden"
                >
                  <SlidersHorizontal size={13} />
                  Indicadores
                </button>
                {showIndicatorPanel && (
                  <div className="pointer-events-auto fixed inset-x-3 top-[18vh] z-[140] mx-auto max-h-[68vh] w-auto max-w-[380px] overflow-y-auto rounded-2xl border border-[#24313D] bg-[#080D12]/[0.98] p-3 shadow-2xl backdrop-blur-xl">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-white">Painel de indicadores</p>
                        <p className="mt-1 text-[9px] text-white/40">Ligue apenas o que ajuda sua leitura.</p>
                      </div>
                      <button onClick={() => setShowIndicatorPanel(false)} className="rounded-lg p-1.5 text-white/45 hover:bg-white/5 hover:text-white">
                        <X size={14} />
                      </button>
                    </div>
                    <div className="mt-3 max-h-[65vh] flex flex-col gap-3 overflow-y-auto pr-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {indicatorCategories.map((cat) => (
                        <div key={cat.group} className="flex flex-col gap-2">
                          <div className="flex items-center gap-2 opacity-60">
                            <div className="h-[1px] flex-1 bg-white/10" />
                            <span className="text-[8px] font-black uppercase tracking-widest text-white/70">{cat.group}</span>
                            <div className="h-[1px] flex-1 bg-white/10" />
                          </div>
                          {cat.options.map((option) => {
                            const enabled = Boolean(indicatorVisibility[option.key as keyof typeof indicatorVisibility]);
                            const hasSettings = Boolean(indicatorSettings[option.key]);
                            return (
                              <div key={option.key} className="flex items-center gap-1">
                                <button
                                  onClick={() => toggleIndicator(option.key as keyof typeof indicatorVisibility)}
                                  className={cn(
                                    "flex flex-1 items-center justify-between rounded-xl border px-3 py-2 text-left transition-all",
                                    enabled ? 'border-primary/30 bg-primary/10' : 'border-white/8 bg-white/[0.025] hover:bg-white/[0.055]'
                                  )}
                                >
                                  <span>
                                    <span className={cn("block text-[10px] font-black uppercase tracking-wider", enabled ? 'text-primary' : 'text-white/55')}>{option.label}</span>
                                    <span className="mt-0.5 block text-[9px] text-white/35">{option.note}</span>
                                  </span>
                                  <span className={cn("h-5 w-9 rounded-full border p-0.5 transition-all", enabled ? 'border-primary/50 bg-primary/25' : 'border-white/10 bg-black/40')}>
                                    <span className={cn("block h-3.5 w-3.5 rounded-full transition-transform", enabled ? 'translate-x-4 bg-primary' : 'bg-white/25')} />
                                  </span>
                                </button>
                                {hasSettings && (
                                  <button
                                    onClick={() => setActiveSettingsModal(option.key)}
                                    className={cn(
                                      "p-3 rounded-xl border transition-colors",
                                      activeSettingsModal === option.key ? 'bg-primary/20 border-primary/40 text-primary' : 'border-white/8 bg-white/[0.025] hover:bg-white/[0.055] text-white/45'
                                    )}
                                    title={`Configurar ${option.label}`}
                                  >
                                    <Settings size={14} />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                
                {activeSettingsModal && (
                  <div role="dialog" aria-label="Configurar indicador" className="pointer-events-auto fixed inset-x-3 top-[24vh] z-[141] mx-auto w-auto max-w-[320px] rounded-2xl border border-[#24313D] bg-[#080D12] p-3 shadow-2xl">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <p className="text-[10px] font-black uppercase tracking-[0.18em] text-white">Configurar</p>
                      <button onClick={() => setActiveSettingsModal(null)} className="rounded-lg p-1.5 text-white/45 hover:bg-white/5 hover:text-white">
                        <X size={14} />
                      </button>
                    </div>
                    <div className="mt-3 grid gap-3">
                      {Object.entries(indicatorSettings[activeSettingsModal] || {}).map(([key, value]) => (
                        <div key={key} className="flex flex-col gap-1.5">
                          <label className="text-[9px] font-black uppercase tracking-wider text-white/50">{key}</label>
                          {typeof value === 'number' ? (
                            <input 
                              type="number"
                              value={value}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                if (!Number.isNaN(val)) {
                                  setIndicatorSettings(curr => ({
                                    ...curr,
                                    [activeSettingsModal]: { ...curr[activeSettingsModal], [key]: val }
                                  }));
                                }
                              }}
                              className="rounded-xl border border-white/10 bg-black px-3 py-2 text-[11px] font-mono text-white outline-none"
                            />
                          ) : typeof value === 'string' ? (
                            <select 
                              value={value}
                              onChange={(e) => {
                                setIndicatorSettings(curr => ({
                                  ...curr,
                                  [activeSettingsModal]: { ...curr[activeSettingsModal], [key]: e.target.value }
                                }));
                              }}
                              className="rounded-xl border border-white/10 bg-black px-2 py-2 text-[10px] font-bold uppercase text-white outline-none"
                            >
                              <option value="session" className="bg-[#080D12]">Sessao (Diario)</option>
                              <option value="visible" className="bg-[#080D12]">Visivel</option>
                            </select>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="pointer-events-none absolute right-3 top-[18vh]">
                <button
                  onClick={() => {
                    setShowAlertPanel((current) => !current);
                    setShowIndicatorPanel(false);
                  }}
                  className="hidden"
                >
                  <Bell size={13} />
                  Alertas
                  {chartAlerts.filter((alert) => alert.active).length > 0 && (
                    <span className="rounded-full bg-amber-300 px-1.5 py-0.5 text-[8px] text-black">{chartAlerts.filter((alert) => alert.active).length}</span>
                  )}
                </button>
                {showAlertPanel && (
                  <div className="pointer-events-auto fixed inset-x-3 top-[18vh] z-[140] mx-auto max-h-[68vh] w-auto max-w-[380px] overflow-y-auto rounded-2xl border border-[#24313D] bg-[#080D12]/[0.98] p-3 shadow-2xl backdrop-blur-xl">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-white">Alertas do grafico</p>
                        <p className="mt-1 text-[9px] text-white/40">Linhas amarelas aparecem direto no candle.</p>
                      </div>
                      <button onClick={() => setShowAlertPanel(false)} className="rounded-lg p-1.5 text-white/45 hover:bg-white/5 hover:text-white">
                        <X size={14} />
                      </button>
                    </div>
                    <div className="mt-3 grid grid-cols-[76px_minmax(0,1fr)_38px] gap-2">
                      <select
                        value={newAlertCondition}
                        onChange={(event) => setNewAlertCondition(event.target.value as 'above' | 'below')}
                        className="rounded-xl border border-white/10 bg-black/50 px-2 py-2 text-[10px] font-bold uppercase text-white/70 outline-none"
                      >
                        <option value="above" className="bg-[#080D12]">Acima</option>
                        <option value="below" className="bg-[#080D12]">Abaixo</option>
                      </select>
                      <input
                        value={newAlertPrice}
                        onChange={(event) => setNewAlertPrice(event.target.value)}
                        placeholder={stats.price ? stats.price.toString() : 'Preco'}
                        className="min-w-0 w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-[11px] font-mono text-white outline-none placeholder:text-white/25"
                      />
                      <button onClick={addPriceAlert} className="rounded-xl bg-amber-300 text-black transition-transform hover:scale-105">
                        <Plus size={16} className="mx-auto" />
                      </button>
                    </div>
                    <div className="mt-3 max-h-48 space-y-2 overflow-y-auto pr-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {chartAlerts.length === 0 && (
                        <div className="rounded-xl border border-white/8 bg-white/[0.025] px-3 py-3 text-[10px] text-white/40">
                          Nenhum alerta criado para este ativo/timeframe.
                        </div>
                      )}
                      {chartAlerts.map((alert) => (
                        <div key={alert.id} className="flex items-center justify-between rounded-xl border border-white/8 bg-white/[0.025] px-3 py-2">
                          <div>
                            <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-white/65">
                              {alert.triggeredAt ? <CheckCircle2 size={12} className="text-emerald-300" /> : <Bell size={12} className="text-amber-300" />}
                              {alert.condition === 'above' ? 'Acima de' : 'Abaixo de'} {alert.price}
                            </div>
                            <p className="mt-0.5 text-[9px] text-white/35">{alert.triggeredAt ? 'Disparado' : 'Ativo'} no {alert.timeframe}</p>
                          </div>
                          <button onClick={() => removeAlert(alert.id)} className="rounded-lg p-1.5 text-white/35 hover:bg-white/5 hover:text-rose-300">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>, document.body)}

          {/* MAIN CHART CONTAINER */}
          <div className="andros-live-chart-frame relative h-[70dvh] w-full flex-none overflow-hidden rounded-[16px] border border-[#24313D] bg-[#050A12]">
            <section id="live-chart-section" aria-label="Gráfico do ativo" className="h-full scroll-mt-14">
            {isLoaded ? (
              <>
                <ChartRenderer
                  ref={chartRef}
                  historicalData={historicalData}
                  emaData={emaData}
                  indicatorsData={indicatorsHistory}
                  showRsi={Boolean(indicatorVisibility.rsi)}
                  showMacd={Boolean(indicatorVisibility.macd)}
                  trend={trendType}
                  symbol={selectedSymbol}
                  timeframe={selectedInterval}
                  market={selectedMarket}
                  officialAnalysis={officialAnalysis}
                  indicatorVisibility={indicatorVisibility}
                  indicatorSettings={indicatorSettings}
                  onTimeframeChange={setSelectedInterval}
                  onOpenIndicators={() => {
                    setShowAlertPanel(false);
                    setShowIndicatorPanel(true);
                  }}
                  chartAlerts={chartAlerts}
                  kronos={kronos.job?.status === 'AVAILABLE' ? kronos.job.result : null}
                  showKronos={showKronos}
                />
              </>
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-[#0B0F14]/80 backdrop-blur-md z-50">
                {!chartLoadIssue && <div className="relative">
                  <div className="w-16 h-16 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
                  <div className="absolute inset-0 border-2 border-accent/20 border-b-accent rounded-full animate-[spin_2s_linear_infinite_reverse]" />
                </div>}
                <div className="text-center space-y-2">
                  <p className="text-sm font-bold text-primary">{chartLoadIssue === 'empty' ? 'Sem candles disponíveis para este ativo e período.' : chartLoadIssue === 'error' ? 'Não foi possível carregar o gráfico.' : 'Carregando gráfico e dados de mercado'}</p>
                  <p className="text-xs text-white/45">{chartLoadIssue ? 'Confira o ativo, o mercado e a conexão.' : 'Isso pode levar alguns instantes.'}</p>
                </div>
              </div>
            )}
            </section>
          </div>

          <div className="andros-live-tools grid grid-cols-5 gap-1.5" aria-label="Ferramentas do gráfico">
            <ToolButton label="Mapa IA" icon={Brain} pressed={mapOverlayVisible} onClick={() => {
              if (!chartRef.current) return;
              chartRef.current.toggleNexusOverlay();
              setMapOverlayVisible((visible) => !visible);
            }} />
            <ToolButton label="Desenhos" icon={Pencil} onClick={() => chartRef.current?.openDrawingTools()} />
            <ToolButton label="Indicadores" icon={BarChart3} pressed={showIndicatorPanel} onClick={() => {
              setShowAlertPanel(false);
              setShowIndicatorPanel((visible) => !visible);
            }} />
            <ToolButton label="Alertas" icon={Bell} pressed={showAlertPanel} count={chartAlerts.filter((alert) => alert.active).length} onClick={() => {
              setShowIndicatorPanel(false);
              setShowAlertPanel((visible) => !visible);
            }} />
            <ToolButton label="Limpar" icon={Trash2} onClick={() => chartRef.current?.clearDrawings()} />
          </div>

          <button
            type="button"
            data-testid="additional-info-toggle"
            onClick={toggleAdditionalInfo}
            aria-expanded={showAdditionalInfo}
            aria-controls="live-additional-info"
            className="flex min-h-11 w-full items-center gap-2 rounded-[12px] border border-[#24313D] bg-[#080D13] px-3 text-left text-[10px] font-semibold text-[#E8EDF2] transition-colors hover:border-[#EAC15A]/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EAC15A]/70"
          >
            {showAdditionalInfo ? <Eye size={15} className="shrink-0 text-[#EAC15A]" /> : <EyeOff size={15} className="shrink-0 text-[#96A5B7]" />}
            <span className="min-w-0 flex-1">Informações adicionais</span>
            <span className="text-[9px] font-normal text-[#96A5B7]">{showAdditionalInfo ? 'Visíveis' : 'Ocultas'}</span>
            <ChevronDown size={15} className={cn('shrink-0 text-[#96A5B7] transition-transform', showAdditionalInfo && 'rotate-180')} />
          </button>

          <div id="live-additional-info" hidden={!showAdditionalInfo} className="space-y-2.5">
            <section id="live-indicators-section" aria-label="Indicadores confirmados" className="andros-live-provenance scroll-mt-14 space-y-2">
              <IndicatorProvenance snapshot={officialIndicatorsSnapshot} />
            </section>

            <section id="live-ai-section" aria-label="Parecer auxiliar de inteligência artificial" className="andros-live-ai scroll-mt-14">
              <AuxiliaryOpinion opinion={officialAnalysis?.auxiliaryOpinion} snapshotId={officialIndicatorsSnapshot?.snapshotId} />
            </section>

          <section id="live-information-section" aria-label="Informações e contexto do ativo" className="scroll-mt-14 space-y-2.5">
            <div className="rounded-[16px] border border-[#24313D] bg-[#080D13] p-3">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[#EAC15A]/15 bg-[#EAC15A]/[0.08] text-[#EAC15A]"><Info size={16} /></span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-[11px] font-bold">Contexto detectado</h2>
                  <p className="truncate text-[9px] text-[#96A5B7]">Direção {directionLabel} · {selectedInterval.toUpperCase()} · {observationLabel}</p>
                </div>
                <span className="rounded-full border border-white/[0.08] px-2 py-1 text-[8px] text-[#96A5B7]">{selectedMarket === 'futures' ? 'Futuros' : 'Spot'}</span>
              </div>
              <p className="mt-2 pl-10 text-[9px] leading-4 text-[#96A5B7]">{officialAnalysis?.signalReason || officialAnalysis?.setup?.name || 'Sem contexto oficial disponível para este ativo e período.'}</p>
            </div>

            <details className="group rounded-[14px] border border-[#24313D] bg-[#080D13]">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-[10px] font-semibold [&::-webkit-details-marker]:hidden"><span className="text-[#EAC15A]">01</span><span className="flex-1">Contexto do preço</span><Info size={14} className="text-[#96A5B7] transition-transform group-open:rotate-180" /></summary>
              <div className="border-t border-white/[0.07] p-2.5"><InfoPanel currentSignal={null} trend1h={trend1h} orderFlow={orderFlow} volatility={volatility} marketRegime={marketRegime} indicators={panelIndicators} prevIndicators={previousPanelIndicators} openInterestStatus={openInterestStatus} currentClose={lastClose} symbol={selectedSymbol} officialAnalysis={officialAnalysis} officialAnalysisLoading={officialAnalysisLoading} isMobile={isMobile} /></div>
            </details>

            <details className="group rounded-[14px] border border-[#24313D] bg-[#080D13]">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-[10px] font-semibold [&::-webkit-details-marker]:hidden"><span className="text-[#EAC15A]">02</span><span className="flex-1">Zonas da operação</span><Activity size={14} className="text-[#96A5B7] transition-transform group-open:rotate-180" /></summary>
              <div className="grid grid-cols-2 gap-px border-t border-white/[0.07] bg-white/[0.06]">
                {[
                  ['Referência de entrada', officialAnalysis?.entryPrice],
                  ['Stop', officialAnalysis?.stopLoss],
                  ['Alvo 1', officialAnalysis?.takeProfit1],
                  ['Alvo 2', officialAnalysis?.takeProfit2],
                ].map(([label, value]) => <div key={label} className="min-w-0 bg-[#080D13] px-3 py-2"><p className="text-[8px] text-[#96A5B7]">{label}</p><p className="mt-1 truncate font-mono text-[10px] font-semibold text-white">{typeof value === 'number' && Number.isFinite(value) ? formatAssetPrice(value, { currency: true }) : 'Não definido'}</p></div>)}
                <p className="col-span-2 bg-[#080D13] px-3 pb-2 text-[8px] leading-3 text-[#96A5B7]">{officialAnalysis?.isExecutable ? 'Valores conforme análise oficial. A visualização não envia ordens.' : 'Níveis exibidos não significam entrada liberada; aguarde validação oficial.'}</p>
              </div>
            </details>

            <details className="group rounded-[14px] border border-[#24313D] bg-[#080D13]">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-[10px] font-semibold [&::-webkit-details-marker]:hidden"><span className="text-[#EAC15A]">03</span><span className="flex-1">Fluxo institucional</span><Activity size={14} className="text-[#96A5B7] transition-transform group-open:rotate-180" /></summary>
              <div className="space-y-2 border-t border-white/[0.07] p-2.5">
                <p className="text-[9px] text-[#96A5B7]">Tendência 1h: <span className="text-white">{trend1h}</span> · Pressão: <span className="text-white">{orderFlow}</span> · Volatilidade: <span className="text-white">{volatilityReady ? volatilityLabel : '—'}</span></p>
                {kronos.job?.status === 'AVAILABLE' && <button type="button" onClick={() => setShowKronos((visible) => !visible)} aria-pressed={showKronos} className="rounded-lg border border-[#24313D] px-2 py-1 text-[9px] text-[#EAC15A]">{showKronos ? 'Ocultar projeção Kronos' : 'Exibir projeção Kronos'}</button>}
                <KronosScenarios state={kronos} supported={!kronosReason} unavailableReason={kronosReason} />
              </div>
            </details>

            <details className="group rounded-[14px] border border-[#24313D] bg-[#080D13]">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-[10px] font-semibold [&::-webkit-details-marker]:hidden"><span className="text-[#EAC15A]">04</span><span className="flex-1">Alertas de risco</span><Bell size={14} className="text-[#96A5B7] transition-transform group-open:rotate-180" /></summary>
              <div className="space-y-2 border-t border-white/[0.07] p-2.5">
                {[...(officialAnalysis?.executionBlockers || []), ...(officialAnalysis?.executionWarnings || [])].length > 0
                  ? [...(officialAnalysis?.executionBlockers || []), ...(officialAnalysis?.executionWarnings || [])].map((message, index) => <p key={`${index}-${message}`} className="text-[9px] leading-4 text-[#EAC15A]">{message}</p>)
                  : <p className="text-[9px] text-[#96A5B7]">Sem alerta oficial de risco disponível.</p>}
                {chartAlerts.map((alert) => <p key={alert.id} className="text-[9px] text-[#96A5B7]">{alert.triggeredAt ? 'Disparado' : 'Ativo'} · {alert.condition === 'above' ? 'acima de' : 'abaixo de'} {formatAssetPrice(alert.price, { currency: true })}</p>)}
              </div>
            </details>

            <details className="group rounded-[14px] border border-[#24313D] bg-[#080D13]">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-[10px] font-semibold [&::-webkit-details-marker]:hidden"><span className="flex-1">Monitor de operações</span><Activity size={14} className="text-[#96A5B7] transition-transform group-open:rotate-180" /></summary>
              <div className="border-t border-white/[0.07] p-2.5"><TradeMonitorPanel symbol={selectedSymbol} compact /></div>
            </details>
          </section>
          </div>
        </div>

      </div>
    </div>
  );
};

function ToolButton({ label, icon: Icon, pressed, count, onClick }: { label: string; icon: LucideIcon; pressed?: boolean; count?: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-pressed={pressed} title={label} className={cn('relative flex h-[50px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-[13px] border bg-[#080D13] px-1 text-[#E8EDF2] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EAC15A]/70 sm:h-[66px]', pressed ? 'border-[#EAC15A]/65 bg-[#EAC15A]/[0.07] text-[#EAC15A]' : 'border-[#24313D] hover:border-white/20 hover:bg-[#101923]')}>
      <Icon size={17} strokeWidth={1.8} />
      <span className="max-w-full truncate text-[8px] font-medium leading-3 sm:text-[9px]">{label}</span>
      {typeof count === 'number' && count > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#EAC15A] px-1 text-[8px] font-bold text-[#111]">{count}</span>}
    </button>
  );
}
