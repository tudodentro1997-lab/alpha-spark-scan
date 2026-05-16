import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { ChartRenderer, ChartRendererRef } from '../modules/ChartRenderer';
import { InfoPanel } from '../components/InfoPanel';
import { AlertToast, useAlertSound } from '../components/AlertToast';
import { DataFeed } from '../modules/DataFeed';
import { LiveHeader } from './LiveHeader';
import { TradeMonitorPanel } from './TradeMonitorPanel';
import { fetchMarketOverview } from '../lib/exchange-hub-api';
import { MultiTimeframeEngine, TrendStatus } from '../engines/MultiTimeframeEngine';
import { IndicatorsEngine, IndicatorData } from '../engines/IndicatorsEngine';
import { OrderFlowEngine, PressureStatus } from '../engines/OrderFlowEngine';
import { VolatilityEngine, Regimes } from '../engines/VolatilityEngine';
import { MarketRegimeEngine, MarketRegime } from '../engines/MarketRegimeEngine';
import { ConfluenceEngine } from '../engines/ConfluenceEngine';
import { StrategyEngine } from '../engines/StrategyEngine';
import { RiskEngine } from '../engines/RiskEngine';
import { SignalEngine, TradeSignal } from '../engines/SignalEngine';
import { SniperEngine, SniperSignal } from '../engines/SniperEngine';
import { Kline } from '../engines/utils';
import { LayoutGrid, Eye, EyeOff, Info, Search } from 'lucide-react';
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
  
  // Toggles for Sub-panes
  const [showRsi, setShowRsi] = useState(false);
  const [showMacd, setShowMacd] = useState(false);

  // States from Engines
  const [currentSignal, setCurrentSignal] = useState<TradeSignal | null>(null);
  const [selectedSymbol, setSelectedSymbol] = useState("BTCUSDT");
  const [selectedInterval, setSelectedInterval] = useState("5m");
  const [trend1h, setTrend1h] = useState<TrendStatus>('neutral');
  const [orderFlow, setOrderFlow] = useState<PressureStatus>('neutral');
  const [volatility, setVolatility] = useState<Regimes>('normal');
  const [marketRegime, setMarketRegime] = useState<MarketRegime>('ranging');
  const [indicatorsState, setIndicatorsState] = useState<IndicatorData | null>(null);
  const [prevIndicatorsState, setPrevIndicatorsState] = useState<IndicatorData | null>(null);
  const [openInterestStatus, setOpenInterestStatus] = useState<'rising' | 'falling' | 'stable' | null>(null);
  const [lastClose, setLastClose] = useState<number>(0);

  // Alert System
  const { playSound } = useAlertSound();
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundRef = useRef(soundEnabled);
  
  useEffect(() => {
    soundRef.current = soundEnabled;
  }, [soundEnabled]);

  const [notifications, setNotifications] = useState<string[]>([]);
  const addNotification = useCallback((msg: string) => {
    setNotifications(p => [...p, msg]);
    if (soundRef.current) playSound();
  }, [playSound]);

  const engines = useRef({
    feed: new DataFeed(),
    multiTimeframe: new MultiTimeframeEngine(),
    indicators: new IndicatorsEngine(),
    orderFlow: new OrderFlowEngine(),
    volatility: new VolatilityEngine(),
    regime: new MarketRegimeEngine(),
    confluence: new ConfluenceEngine(),
    strategy: new StrategyEngine(),
    risk: new RiskEngine(),
    signal: new SignalEngine(),
    sniper: new SniperEngine(),
  });

  const stateRef = useRef({
    klines5m: [] as Kline[],
    vols20: [] as number[],
    lastOI: null as number | null
  });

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
      } catch (e) {}
    };
    fetchStats();
  }, []);

  useEffect(() => {
    const init = async () => {
      setIsLoaded(false);
      setCurrentSignal(null);
      const e = engines.current;
      
      e.feed.unsubscribe();
      
      const [klines1h, klinesInterval] = await Promise.all([
        e.feed.fetchHistoricalKlines(selectedSymbol, '1h', 240),
        e.feed.fetchHistoricalKlines(selectedSymbol, selectedInterval, 240)
      ]);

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
      const initialEmaData = {
        ema9: calculateEMAArray(closes, 9),
        ema21: calculateEMAArray(closes, 21),
        ema50: calculateEMAArray(closes, 50),
        ema200: calculateEMAArray(closes, 200),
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

      const initialOI = await e.feed.fetchOpenInterest(selectedSymbol);
      stateRef.current.lastOI = initialOI;

      e.feed.subscribeKline(selectedSymbol, selectedInterval, async (tick) => {
        const klinesList = stateRef.current.klines5m;
        
        if (!tick.isFinal) {
          chartRef.current?.updateTick(tick, null, null);
          setLastClose(tick.close);
          setStats(prev => ({ ...prev, price: tick.close }));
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

        chartRef.current?.updateTick(tick, {
          ema9: currIndCache.ema9,
          ema21: currIndCache.ema21,
          ema50: currIndCache.ema50,
          ema200: currIndCache.ema200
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

        const isBlocked = volRegime === 'contracting' || mktRegime === 'ranging' || trend1h === 'neutral';
        const { direction } = e.strategy.process(currIndCache, prevIndCache, tick);
        
        const { confidence } = e.confluence.process({
          trend1h, indicators: currIndCache, prevIndicators: prevIndCache,
          close: tick.close, orderFlow: pressure, volatility: volRegime,
          suggestedDirection: direction
        });

        if (direction && !isBlocked) {
          const riskLevels = e.risk.process(direction, tick.close, currIndCache.atr);
          const finalSignal = e.signal.generate(direction, riskLevels, confidence, tick.time);
          
          // Sniper Check (Refinement)
          const sniperResult = e.sniper.process(
            tick.close, 
            currIndCache, 
            trend1h, 
            direction, 
            klinesList,
            'safe' // Default mode
          );

          if (sniperResult) {
            // Priority: if Sniper triggers, it overrides the signal with ELITE status
            const sniperSignal: TradeSignal = {
              ...finalSignal!,
              type: 'LONG', // will be overwritten below
              confidence: sniperResult.confidence.score,
              timestamp: sniperResult.timestamp
            };
            sniperSignal.type = sniperResult.direction;
            setCurrentSignal(sniperSignal);
            chartRef.current?.addSignal(sniperSignal);
            addNotification(`Visual only: Sniper ${sniperResult.direction} com ${sniperResult.confidence.score}% no painel. Execucao real somente pelo backend/Nexus.`);
          } else if (finalSignal) {
            setCurrentSignal(finalSignal);
            chartRef.current?.addSignal(finalSignal);
            addNotification(`Visual only: ${finalSignal.type} ${selectedSymbol} com confianca ${finalSignal.confidence}%. Execucao real somente pelo backend/Nexus.`);
          }
        }

        setLastClose(tick.close);
        setStats(prev => ({ ...prev, price: tick.close }));
      });
    };

    init();

    // Background sync for OI every 60s
    const oiInterval = setInterval(async () => {
      const oi = await engines.current.feed.fetchOpenInterest(selectedSymbol);
      if (oi && stateRef.current.lastOI) {
         if (oi > stateRef.current.lastOI * 1.02) setOpenInterestStatus('rising');
         else if (oi < stateRef.current.lastOI * 0.98) setOpenInterestStatus('falling');
         else setOpenInterestStatus('stable');
      }
      stateRef.current.lastOI = oi;
    }, 60000);

    return () => { 
      engines.current.feed.unsubscribe();
      clearInterval(oiInterval);
    };
  }, [addNotification, selectedSymbol, selectedInterval]);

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

      <AlertToast 
        notifications={notifications}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled(s => !s)}
        onClear={(i) => setNotifications(n => n.filter((_, idx) => idx !== i))}
      />

      <LiveHeader 
        symbol={selectedSymbol}
        price={stats.price}
        change24h={stats.change24h}
        volume24h={stats.volume24h}
        fearAndGreed={stats.fearAndGreed}
        isLive={isLoaded}
      />

      <div className={cn("flex flex-1 gap-6 overflow-hidden relative z-10", isMobile ? "flex-col p-4" : "flex-row")}>
        {/* CENTER COLUMN: CHART & TERMINAL CONTROLS */}
        <div className="flex-1 flex flex-col gap-6 overflow-hidden">
          
          {/* TOOLBAR */}
          <div className="flex items-center justify-between bg-white/5 border border-white/10 p-2 rounded-2xl backdrop-blur-xl">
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
                  {['1m','3m','5m','15m','30m','1h','4h','1d'].map(tf => <option key={tf} value={tf} className="bg-[#0B0F14]">{tf}</option>)}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2">
               <div className="flex items-center p-1 bg-black/40 rounded-xl border border-white/5">
                  <button 
                    onClick={() => setShowRsi(!showRsi)}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all flex items-center gap-2",
                      showRsi ? 'bg-primary/20 text-primary border border-primary/30 shadow-[0_0_15px_rgba(0,255,156,0.2)]' : 'text-white/20 hover:text-white/40 border border-transparent'
                    )}
                  >
                    RSI
                  </button>
                  <button 
                    onClick={() => setShowMacd(!showMacd)}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all flex items-center gap-2",
                      showMacd ? 'bg-primary/20 text-primary border border-primary/30 shadow-[0_0_15px_rgba(0,255,156,0.2)]' : 'text-white/20 hover:text-white/40 border border-transparent'
                    )}
                  >
                    MACD
                  </button>
               </div>
            </div>
          </div>

          {/* MAIN CHART CONTAINER */}
          <div className="flex-1 relative rounded-[32px] overflow-hidden border border-white/5 bg-black/40 backdrop-blur-xl group">
            {/* Cyber Glow Overlay */}
            <div className="absolute inset-0 pointer-events-none border border-primary/5 group-hover:border-primary/10 transition-colors z-20" />
            <div className="absolute -top-24 -left-24 w-48 h-48 bg-primary/10 blur-[100px] pointer-events-none" />
            
            {isLoaded ? (
              <>
                <ChartRenderer 
                  ref={chartRef}
                  historicalData={historicalData}
                  emaData={emaData}
                  indicatorsData={indicatorsHistory}
                  showRsi={showRsi}
                  showMacd={showMacd}
                  trend={trendType}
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
                          currentSignal={currentSignal}
                          trend1h={trend1h}
                          orderFlow={orderFlow}
                          volatility={volatility}
                          marketRegime={marketRegime}
                          indicators={indicatorsState}
                          prevIndicators={prevIndicatorsState}
                          openInterestStatus={openInterestStatus}
                          currentClose={lastClose}
                          symbol={selectedSymbol}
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
          <div className="w-[380px] h-full flex flex-col gap-4 overflow-y-auto pr-1 animate-in slide-in-from-right duration-700">
            <TradeMonitorPanel symbol={selectedSymbol} />
            <InfoPanel 
                currentSignal={currentSignal}
                trend1h={trend1h}
                orderFlow={orderFlow}
                volatility={volatility}
                marketRegime={marketRegime}
                indicators={indicatorsState}
                prevIndicators={prevIndicatorsState}
                openInterestStatus={openInterestStatus}
                currentClose={lastClose}
                symbol={selectedSymbol}
                className="h-auto min-h-[520px]"
              />
          </div>
        )}
      </div>
    </div>
  );
};
