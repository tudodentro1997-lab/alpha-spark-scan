import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { ChartRenderer, ChartRendererRef } from '../modules/ChartRenderer';
import { InfoPanel } from '../components/InfoPanel';
import { DataFeed, FeedConnectionStatus, FeedMarket } from '../modules/DataFeed';
import { LiveHeader } from './LiveHeader';
import { TradeMonitorPanel } from './TradeMonitorPanel';
import { fetchAssetAnalysis, fetchMarketOverview } from '../lib/exchange-hub-api';
import { MultiTimeframeEngine, TrendStatus } from '../engines/MultiTimeframeEngine';
import { IndicatorsEngine, IndicatorData } from '../engines/IndicatorsEngine';
import { OrderFlowEngine, PressureStatus } from '../engines/OrderFlowEngine';
import { VolatilityEngine, Regimes } from '../engines/VolatilityEngine';
import { MarketRegimeEngine, MarketRegime } from '../engines/MarketRegimeEngine';
import { Kline } from '../engines/utils';
import { Bell, CheckCircle2, LayoutGrid, Plus, Search, SlidersHorizontal, Trash2, X, Settings } from 'lucide-react';
import { useIsMobile } from '../hooks/use-mobile';
import { cn } from '../lib/utils';
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger
} from '../components/ui/drawer';

export const LiveTradingEngine: React.FC = () => {
  const chartRef = useRef<ChartRendererRef>(null);

  // States for UI
  const [isLoaded, setIsLoaded] = useState(false);
  const [historicalData, setHistoricalData] = useState<Kline[]>([]);
  const [emaData, setEmaData] = useState<{ ema9: any[]; ema21: any[]; ema50: any[]; ema200: any[] }>({ ema9: [], ema21: [], ema50: [], ema200: [] });
  const [indicatorsHistory, setIndicatorsHistory] = useState<any>(null);

  // Header Stats
  const [stats, setStats] = useState({ price: 0, change24h: 0, volume24h: 0, fearAndGreed: 50 });

  // Live Pro chart controls
  const [indicatorVisibility, setIndicatorVisibility] = useState(() => {
    try {
      const stored = localStorage.getItem('alpha_live_pro_indicators:v3'); // bumped version
      if (stored) return { volume: true, ema9: true, ema21: true, ema50: true, ema200: true, rsi: false, macd: false, vwap: false, bb: false, fvg: false, vp: false, ...JSON.parse(stored) };
    } catch {}
    return { volume: true, ema9: true, ema21: true, ema50: true, ema200: true, rsi: false, macd: false, vwap: false, bb: false, fvg: false, vp: false };
  });

  const [indicatorSettings, setIndicatorSettings] = useState<Record<string, any>>(() => {
    try {
      const stored = localStorage.getItem('alpha_live_pro_settings:v1');
      if (stored) return JSON.parse(stored);
    } catch {}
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
  const [selectedSymbol, setSelectedSymbol] = useState("BTCUSDT");
  const [selectedInterval, setSelectedInterval] = useState("5m");
  const [selectedMarket, setSelectedMarket] = useState<FeedMarket>('futures');
  const [connectionStatus, setConnectionStatus] = useState<FeedConnectionStatus>('connecting');
  const [officialAnalysis, setOfficialAnalysis] = useState<any>(null);
  const [officialAnalysisLoading, setOfficialAnalysisLoading] = useState(false);
  const [trend1h, setTrend1h] = useState<TrendStatus>('neutral');
  const [orderFlow, setOrderFlow] = useState<PressureStatus>('neutral');
  const [volatility, setVolatility] = useState<Regimes>('normal');
  const [marketRegime, setMarketRegime] = useState<MarketRegime>('ranging');
  const [indicatorsState, setIndicatorsState] = useState<IndicatorData | null>(null);
  const [prevIndicatorsState, setPrevIndicatorsState] = useState<IndicatorData | null>(null);
  const [openInterestStatus, setOpenInterestStatus] = useState<'rising' | 'falling' | 'stable' | null>(null);
  const [lastClose, setLastClose] = useState<number>(0);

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

  const indicatorSettingsRef = useRef(indicatorSettings);
  const emaDataRef = useRef(emaData);

  useEffect(() => {
    indicatorSettingsRef.current = indicatorSettings;
  }, [indicatorSettings]);

  useEffect(() => {
    emaDataRef.current = emaData;
  }, [emaData]);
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
    setOfficialAnalysisLoading(true);
    try {
      const payload: any = await fetchAssetAnalysis(symbol, market);
      const analysis = payload?.analyses?.[timeframe]
        || payload?.analyses?.['15m']
        || payload?.analyses?.['1h']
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
      console.error('Falha ao obter leitura oficial do Nexus para o Live Pro:', error);
      setOfficialAnalysis(null);
    } finally {
      setOfficialAnalysisLoading(false);
    }
  }, []);

  // Effect to fetch initial market stats
  useEffect(() => {
    const fetchStats = async () => {
      try {
        const overview = await fetchMarketOverview();
        setStats(prev => ({
          ...prev,
          fearAndGreed: overview.fearGreed || 50,
          volume24h: overview.volume24h || 0
        }));
      } catch (e) { }
    };
    fetchStats();
  }, []);

  useEffect(() => {
    const init = async () => {
      setIsLoaded(false);
      setOfficialAnalysis(null);
      setConnectionStatus('connecting');
      const e = engines.current;

      e.feed.unsubscribe();

      const [klines1h, klinesInterval] = await Promise.all([
        e.feed.fetchHistoricalKlines(selectedSymbol, '1h', 240, selectedMarket),
        e.feed.fetchHistoricalKlines(selectedSymbol, selectedInterval, 240, selectedMarket)
      ]);
      void loadOfficialAnalysis(selectedSymbol, selectedMarket, selectedInterval);

      if (!klines1h.length || !klinesInterval.length) {
        setConnectionStatus('offline');
        return;
      }

      stateRef.current.klines5m = klinesInterval;
      stateRef.current.vols20 = klinesInterval.slice(-20).map(k => k.volume);

      const { trend } = e.multiTimeframe.process(klines1h.map(k => k.close));
      setTrend1h(trend);

      const indArrays = e.indicators.initialize(klinesInterval);
      if (!indArrays) return;

      const startInds = e.indicators.getCache();
      setIndicatorsState(startInds);
      setPrevIndicatorsState(startInds);
      setLastClose(klinesInterval[klinesInterval.length - 1].close);
      setStats(prev => ({ ...prev, price: klinesInterval[klinesInterval.length - 1].close }));
      evaluateAlerts(klinesInterval[klinesInterval.length - 1].close);

      const calculateEMAArray = (data: number[], period: number) => {
        if (!data.length) return [];
        const k = 2 / (period + 1);
        const res = [{ time: klinesInterval[0].time / 1000, value: data[0] }];
        for (let i = 1; i < data.length; i++) {
          res.push({ time: klinesInterval[i].time / 1000, value: data[i] * k + res[i - 1].value * (1 - k) });
        }
        return res;
      };

      const closes = klinesInterval.map(k => k.close);
      
      const ema9Period = indicatorSettings.ema9?.period || 9;
      const ema21Period = indicatorSettings.ema21?.period || 21;
      const ema50Period = indicatorSettings.ema50?.period || 50;
      const ema200Period = indicatorSettings.ema200?.period || 200;

      const initialEmaData = {
        ema9: calculateEMAArray(closes, ema9Period),
        ema21: calculateEMAArray(closes, ema21Period),
        ema50: calculateEMAArray(closes, ema50Period),
        ema200: calculateEMAArray(closes, ema200Period),
      };

      const indDataForChart = {
        rsi: indArrays.rsi,
        macd: indArrays.macd,
        volumes: klinesInterval.map(k => ({
          time: (k.time / 1000) as any,
          value: k.volume,
          color: k.close >= k.open ? 'rgba(0, 255, 156, 0.3)' : 'rgba(255, 77, 79, 0.3)'
        }))
      };

      setEmaData(initialEmaData);
      setHistoricalData(klinesInterval);
      setIndicatorsHistory(indDataForChart);

      chartRef.current?.setData(klinesInterval, initialEmaData, indDataForChart);
      setIsLoaded(true);

      e.feed.subscribeKline(selectedSymbol, selectedInterval, selectedMarket, async (tick) => {
        const klinesList = stateRef.current.klines5m;

        const settings = indicatorSettingsRef.current;
        const ema9Period = settings.ema9?.period || 9;
        const ema21Period = settings.ema21?.period || 21;
        const ema50Period = settings.ema50?.period || 50;
        const ema200Period = settings.ema200?.period || 200;

        const currentEmaData = emaDataRef.current;
        const prevEma9 = currentEmaData.ema9[currentEmaData.ema9.length - 1]?.value ?? tick.close;
        const prevEma21 = currentEmaData.ema21[currentEmaData.ema21.length - 1]?.value ?? tick.close;
        const prevEma50 = currentEmaData.ema50[currentEmaData.ema50.length - 1]?.value ?? tick.close;
        const prevEma200 = currentEmaData.ema200[currentEmaData.ema200.length - 1]?.value ?? tick.close;

        const k9 = 2 / (ema9Period + 1);
        const k21 = 2 / (ema21Period + 1);
        const k50 = 2 / (ema50Period + 1);
        const k200 = 2 / (ema200Period + 1);

        const ema9Val = tick.close * k9 + prevEma9 * (1 - k9);
        const ema21Val = tick.close * k21 + prevEma21 * (1 - k21);
        const ema50Val = tick.close * k50 + prevEma50 * (1 - k50);
        const ema200Val = tick.close * k200 + prevEma200 * (1 - k200);

        if (!tick.isFinal) {
          chartRef.current?.updateTick(tick, {
            ema9: ema9Val,
            ema21: ema21Val,
            ema50: ema50Val,
            ema200: ema200Val
          }, null);
          const now = Date.now();
          if (now - lastUiTickRef.current > 250) {
            lastUiTickRef.current = now;
            setLastClose(tick.close);
            setStats(prev => ({ ...prev, price: tick.close }));
            evaluateAlerts(tick.close);
          }
          return;
        }

        const previousKline = klinesList[klinesList.length - 1];
        klinesList.push(tick);
        if (klinesList.length > 300) klinesList.shift();

        const prevIndCache = Object.assign({}, e.indicators.getCache()) as IndicatorData;
        setPrevIndicatorsState(prevIndCache);

        const currIndCache = e.indicators.update(tick, previousKline, stateRef.current.vols20);
        if (!currIndCache) return;
        setIndicatorsState(currIndCache);

        // Update finalized EMA state
        const newTime = tick.time / 1000;
        setEmaData(prev => ({
          ema9: [...prev.ema9, { time: newTime, value: ema9Val }].slice(-300),
          ema21: [...prev.ema21, { time: newTime, value: ema21Val }].slice(-300),
          ema50: [...prev.ema50, { time: newTime, value: ema50Val }].slice(-300),
          ema200: [...prev.ema200, { time: newTime, value: ema200Val }].slice(-300),
        }));

        chartRef.current?.updateTick(tick, {
          ema9: ema9Val,
          ema21: ema21Val,
          ema50: ema50Val,
          ema200: ema200Val
        }, {
          rsi: currIndCache.rsi,
          macd: currIndCache.macd
        });

        // Update technical states
        const { pressure } = e.orderFlow.process(tick);
        setOrderFlow(pressure);
        const { regime: volRegime } = e.volatility.process(currIndCache.atr, tick.close);
        setVolatility(volRegime);
        const { regime: mktRegime } = e.regime.process(currIndCache.ema9, currIndCache.ema21, tick.close);
        setMarketRegime(mktRegime);

        // Indicadores locais atualizam a visualizacao. Direcao, score e niveis
        // operacionais exibidos no Live Pro devem vir apenas do Nexus oficial.

        setLastClose(tick.close);
        setStats(prev => ({ ...prev, price: tick.close }));
        evaluateAlerts(tick.close);
        lastUiTickRef.current = Date.now();
      }, setConnectionStatus);
    };

    init();

    // Refresh the official Nexus reading and derivative snapshot together.
    const officialInterval = setInterval(() => {
      void loadOfficialAnalysis(selectedSymbol, selectedMarket, selectedInterval);
    }, 60000);

    return () => {
      engines.current.feed.unsubscribe();
      clearInterval(officialInterval);
    };
  }, [evaluateAlerts, loadOfficialAnalysis, selectedSymbol, selectedInterval, selectedMarket]);

  useEffect(() => {
    if (!historicalData.length || !isLoaded) return;
    
    const ema9Period = indicatorSettings.ema9?.period || 9;
    const ema21Period = indicatorSettings.ema21?.period || 21;
    const ema50Period = indicatorSettings.ema50?.period || 50;
    const ema200Period = indicatorSettings.ema200?.period || 200;

    const closes = historicalData.map(k => k.close);
    
    const calculateEMAArray = (data: number[], period: number) => {
      if (!data.length) return [];
      const k = 2 / (period + 1);
      const res = [{ time: historicalData[0].time / 1000, value: data[0] }];
      for (let i = 1; i < data.length; i++) {
        res.push({ time: historicalData[i].time / 1000, value: data[i] * k + res[i - 1].value * (1 - k) });
      }
      return res;
    };

    const nextEmaData = {
      ema9: calculateEMAArray(closes, ema9Period),
      ema21: calculateEMAArray(closes, ema21Period),
      ema50: calculateEMAArray(closes, ema50Period),
      ema200: calculateEMAArray(closes, ema200Period),
    };

    setEmaData(nextEmaData);
    chartRef.current?.setData(historicalData, nextEmaData, indicatorsHistory);
  }, [indicatorSettings]);

  const isMobile = useIsMobile();
  const trendType = trend1h === 'bullish' ? 'bullish' : trend1h === 'bearish' ? 'bearish' : 'neutral';

  return (
    <div className={cn(
      "flex flex-col bg-[#0B0F14] text-gray-100 font-sans overflow-hidden selection:bg-primary/30",
      isMobile ? "h-auto min-h-screen p-0" : "h-screen w-full p-6"
    )}>
      {/* Dynamic Background Glows */}
      <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-primary/5 blur-[120px] rounded-full pointer-events-none z-0" />
      <div className="absolute bottom-0 right-1/4 w-[400px] h-[400px] bg-accent/5 blur-[100px] rounded-full pointer-events-none z-0" />

      <LiveHeader
        symbol={selectedSymbol}
        price={stats.price}
        change24h={stats.change24h}
        volume24h={stats.volume24h}
        fearAndGreed={stats.fearAndGreed}
        connectionStatus={connectionStatus}
        market={selectedMarket}
      />

      <div className={cn("flex flex-1 gap-6 overflow-hidden relative z-10", isMobile ? "flex-col gap-3 px-0 pb-4" : "flex-row")}>
        {/* CENTER COLUMN: CHART & TERMINAL CONTROLS */}
        <div className={cn("flex-1 flex flex-col overflow-hidden", isMobile ? "gap-3 overflow-visible" : "gap-6")}>

          {/* TOOLBAR */}
          <div className={cn(
            "relative z-50 flex items-center justify-between bg-white/5 border border-white/10 p-2 rounded-2xl backdrop-blur-xl",
            isMobile && "rounded-none border-x-0 px-3 py-1.5"
          )}>
            <div className="flex items-center gap-3">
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
              <div className="flex items-center p-1 bg-black/40 rounded-xl border border-white/5">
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
              <div className="relative">
                <button
                  onClick={() => {
                    setShowIndicatorPanel((current) => !current);
                    setShowAlertPanel(false);
                  }}
                  className={cn(
                    "px-3 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all flex items-center gap-2 border",
                    showIndicatorPanel ? 'bg-primary/20 text-primary border-primary/35 shadow-[0_0_18px_rgba(0,255,156,0.16)]' : 'bg-black/40 text-white/45 border-white/5 hover:text-white/75'
                  )}
                >
                  <SlidersHorizontal size={13} />
                  Indicadores
                </button>
                {showIndicatorPanel && (
                  <div className="absolute right-0 top-11 z-[80] w-[310px] rounded-2xl border border-white/10 bg-[#080D12]/96 p-3 shadow-2xl backdrop-blur-xl">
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
                  <div className="absolute right-[320px] top-11 z-[90] w-[280px] rounded-2xl border border-white/10 bg-[#080D12] p-3 shadow-2xl">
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

              <div className="relative">
                <button
                  onClick={() => {
                    setShowAlertPanel((current) => !current);
                    setShowIndicatorPanel(false);
                  }}
                  className={cn(
                    "px-3 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all flex items-center gap-2 border",
                    showAlertPanel ? 'bg-amber-400/15 text-amber-300 border-amber-300/35' : 'bg-black/40 text-white/45 border-white/5 hover:text-white/75'
                  )}
                >
                  <Bell size={13} />
                  Alertas
                  {chartAlerts.filter((alert) => alert.active).length > 0 && (
                    <span className="rounded-full bg-amber-300 px-1.5 py-0.5 text-[8px] text-black">{chartAlerts.filter((alert) => alert.active).length}</span>
                  )}
                </button>
                {showAlertPanel && (
                  <div className="absolute right-0 top-11 z-[80] w-[330px] rounded-2xl border border-white/10 bg-[#080D12]/96 p-3 shadow-2xl backdrop-blur-xl">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-white">Alertas do grafico</p>
                        <p className="mt-1 text-[9px] text-white/40">Linhas amarelas aparecem direto no candle.</p>
                      </div>
                      <button onClick={() => setShowAlertPanel(false)} className="rounded-lg p-1.5 text-white/45 hover:bg-white/5 hover:text-white">
                        <X size={14} />
                      </button>
                    </div>
                    <div className="mt-3 grid grid-cols-[90px_1fr_38px] gap-2">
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
                        className="rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-[11px] font-mono text-white outline-none placeholder:text-white/25"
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
          </div>

          {/* MAIN CHART CONTAINER */}
          <div className={cn(
            "flex-1 relative overflow-hidden bg-black/40 group",
            isMobile
              ? "rounded-none border-0 bg-black/20 backdrop-blur-none"
              : "rounded-[32px] border border-white/5 backdrop-blur-xl"
          )}>
            {/* Cyber Glow Overlay */}
            <div className={cn(
              "absolute inset-0 pointer-events-none border border-primary/5 group-hover:border-primary/10 transition-colors z-20",
              isMobile && "hidden"
            )} />
            <div className="absolute -top-24 -left-24 w-48 h-48 bg-primary/10 blur-[100px] pointer-events-none" />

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
                  chartAlerts={chartAlerts}
                />

                {isMobile && (
                  <Drawer>
                    <DrawerTrigger asChild>
                      <button className="absolute bottom-6 right-6 z-30 w-14 h-14 rounded-2xl bg-primary text-black shadow-[0_10px_30px_rgba(0,255,156,0.4)] flex items-center justify-center animate-bounce hover:scale-110 active:scale-95 transition-all">
                        <LayoutGrid size={24} />
                      </button>
                    </DrawerTrigger>
                    <DrawerContent className="bg-[#0B0F14]/95 backdrop-blur-3xl border-white/5 h-[90vh]">
                      <DrawerHeader className="border-b border-white/5 pb-6">
                        <DrawerTitle className="text-white font-black uppercase tracking-[0.3em] text-center text-xs">Terminal Intelligence</DrawerTitle>
                      </DrawerHeader>
                      <div className="flex-1 overflow-y-auto w-full px-4 py-6 scrollbar-hide">
                        <InfoPanel
                          currentSignal={null}
                          trend1h={trend1h}
                          orderFlow={orderFlow}
                          volatility={volatility}
                          marketRegime={marketRegime}
                          indicators={indicatorsState}
                          prevIndicators={prevIndicatorsState}
                          openInterestStatus={openInterestStatus}
                          currentClose={lastClose}
                          symbol={selectedSymbol}
                          officialAnalysis={officialAnalysis}
                          officialAnalysisLoading={officialAnalysisLoading}
                          isMobile={true}
                        />
                        <TradeMonitorPanel symbol={selectedSymbol} compact className="mt-4" />
                      </div>
                    </DrawerContent>
                  </Drawer>
                )}
              </>
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-[#0B0F14]/80 backdrop-blur-md z-50">
                <div className="relative">
                  <div className="w-16 h-16 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
                  <div className="absolute inset-0 border-2 border-accent/20 border-b-accent rounded-full animate-[spin_2s_linear_infinite_reverse]" />
                </div>
                <div className="text-center space-y-2">
                  <p className="text-[10px] font-black uppercase tracking-[0.4em] text-primary animate-pulse">Syncing Hub Terminal</p>
                  <p className="text-[8px] font-bold text-white/20 uppercase tracking-widest">Awaiting WebSocket Handshake...</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: ANALYTICAL COCKPIT (Hidden on Mobile) */}
        {!isMobile && (
          <div className="w-[380px] h-full flex flex-col gap-4 overflow-y-auto pr-1 animate-in slide-in-from-right duration-700 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <TradeMonitorPanel symbol={selectedSymbol} />
            <InfoPanel
              currentSignal={null}
              trend1h={trend1h}
              orderFlow={orderFlow}
              volatility={volatility}
              marketRegime={marketRegime}
              indicators={indicatorsState}
              prevIndicators={prevIndicatorsState}
              openInterestStatus={openInterestStatus}
              currentClose={lastClose}
              symbol={selectedSymbol}
              officialAnalysis={officialAnalysis}
              officialAnalysisLoading={officialAnalysisLoading}
              className="h-auto min-h-[520px]"
            />
          </div>
        )}
      </div>
    </div>
  );
};
