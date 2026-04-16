/**
 * INSTRUÇÕES DE INSTALAÇÃO E EXECUÇÃO
 * 
 * 1. Instale o Lightweight Charts, caso não tenha feito:
 *    npm install lightweight-charts lucide-react
 * 
 * 2. Adicione este componente (`LiveTradingEngine`) em uma de suas rotas (ex: `App.tsx` ou em alguma view):
 *    import { LiveTradingEngine } from './LiveTrading';
 *    <LiveTradingEngine />
 * 
 * 3. Inicie o app:
 *    npm run dev
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ChartRenderer, ChartRendererRef } from '../modules/ChartRenderer';
import { InfoPanel } from '../components/InfoPanel';
import { AlertToast, useAlertSound } from '../components/AlertToast';
import { DataFeed } from '../modules/DataFeed';
import { MultiTimeframeEngine, TrendStatus } from '../engines/MultiTimeframeEngine';
import { IndicatorsEngine, IndicatorData } from '../engines/IndicatorsEngine';
import { OrderFlowEngine, PressureStatus } from '../engines/OrderFlowEngine';
import { VolatilityEngine, Regimes } from '../engines/VolatilityEngine';
import { MarketRegimeEngine, MarketRegime } from '../engines/MarketRegimeEngine';
import { ConfluenceEngine } from '../engines/ConfluenceEngine';
import { StrategyEngine } from '../engines/StrategyEngine';
import { RiskEngine } from '../engines/RiskEngine';
import { SignalEngine, TradeSignal } from '../engines/SignalEngine';
import { Kline } from '../engines/utils';

export const LiveTradingEngine: React.FC = () => {
  const chartRef = useRef<ChartRendererRef>(null);

  // States for UI
  const [isLoaded, setIsLoaded] = useState(false);
  const [historicalData, setHistoricalData] = useState<Kline[]>([]);
  const [emaData, setEmaData] = useState<{ ema9: any[]; ema21: any[]; ema50: any[]; ema200: any[] }>({ ema9: [], ema21: [], ema50: [], ema200: [] });
  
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

  // Engines instances (kept in ref to persist between renders without causing loops)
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
  });

  const stateRef = useRef({
    klines5m: [] as Kline[],
    vols20: [] as number[],
    lastOI: null as number | null
  });

  useEffect(() => {
    const init = async () => {
      setIsLoaded(false);
      setCurrentSignal(null);
      const e = engines.current;
      
      // Cleanup previous sub
      e.feed.unsubscribe();
      
      // 1. Fetch data
      const [klines1h, klinesInterval] = await Promise.all([
        e.feed.fetchHistoricalKlines(selectedSymbol, '1h', 200),
        e.feed.fetchHistoricalKlines(selectedSymbol, selectedInterval, 200)
      ]);

      stateRef.current.klines5m = klinesInterval;
      stateRef.current.vols20 = klinesInterval.slice(-20).map(k => k.volume);

      // 2. Initialize Engines
      const { trend } = e.multiTimeframe.process(klines1h.map(k => k.close));
      setTrend1h(trend);

      e.indicators.initialize(klinesInterval);
      const startInds = e.indicators.getCache();
      setIndicatorsState(startInds);
      setPrevIndicatorsState(startInds); 
      setLastClose(klinesInterval[klinesInterval.length - 1].close);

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
      
      setEmaData(initialEmaData);
      setHistoricalData(klinesInterval);
      
      // Sync manual chart data reset
      chartRef.current?.setData(klinesInterval, initialEmaData);
      
      setIsLoaded(true);

      // Fetch init OI
      const initialOI = await e.feed.fetchOpenInterest(selectedSymbol);
      stateRef.current.lastOI = initialOI;

      // 3. Connect WS
      e.feed.subscribeKline(selectedSymbol, selectedInterval, async (tick) => {
        const klinesList = stateRef.current.klines5m;
        if (!tick.isFinal) {
          chartRef.current?.updateTick(tick, null);
          setLastClose(tick.close);
          return;
        }

        const previousKline = klinesList[klinesList.length - 1];
        klinesList.push(tick);
        if (klinesList.length > 300) klinesList.shift();
        
        stateRef.current.vols20.push(tick.volume);
        if (stateRef.current.vols20.length > 20) stateRef.current.vols20.shift();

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
        });

        const { pressure } = e.orderFlow.process(tick);
        setOrderFlow(pressure);

        const { regime: volRegime } = e.volatility.process(currIndCache.atr, tick.close);
        setVolatility(volRegime);

        const { regime: mktRegime } = e.regime.process(currIndCache.ema9, currIndCache.ema21, tick.close);
        setMarketRegime(mktRegime);

        const isBlocked = volRegime === 'contracting' || mktRegime === 'ranging' || trend1h === 'neutral';
        const { direction } = e.strategy.process(currIndCache, prevIndCache, tick);
        
        const { confidence } = e.confluence.process({
          trend1h,
          indicators: currIndCache,
          prevIndicators: prevIndCache,
          close: tick.close,
          orderFlow: pressure,
          volatility: volRegime,
          suggestedDirection: direction
        });

        if (direction && !isBlocked) {
          const riskLevels = e.risk.process(direction, tick.close, currIndCache.atr);
          const finalSignal = e.signal.generate(direction, riskLevels, confidence, tick.time);
          
          if (finalSignal) {
            setCurrentSignal(finalSignal);
            chartRef.current?.addSignal(finalSignal);
            
            const p = finalSignal.type === 'LONG'? '🟢' : '🔴';
            addNotification(`${p} ${finalSignal.type} ${selectedSymbol} ${selectedInterval} — ${finalSignal.confidence}% de confiança`);
          }
        }

        const crossUp = prevIndCache.ema9 < prevIndCache.ema21 && currIndCache.ema9 > currIndCache.ema21;
        const crossDown = prevIndCache.ema9 > prevIndCache.ema21 && currIndCache.ema9 < currIndCache.ema21;
        if (crossUp) addNotification(`🔄 Cruzamento de EMA (LONG) em ${selectedSymbol}!`);
        if (crossDown) addNotification(`🔄 Cruzamento de EMA (SHORT) em ${selectedSymbol}!`);

        const newOI = await e.feed.fetchOpenInterest(selectedSymbol);
        if (newOI && stateRef.current.lastOI) {
          if (newOI > stateRef.current.lastOI) setOpenInterestStatus('rising');
          else if (newOI < stateRef.current.lastOI) setOpenInterestStatus('falling');
          else setOpenInterestStatus('stable');
        }
        if (newOI) stateRef.current.lastOI = newOI;

        setLastClose(tick.close);
      });
    };

    init();

    return () => {
      engines.current.feed.unsubscribe();
    };
  }, [addNotification, selectedSymbol, selectedInterval]); // Removed trend1h to avoid re-init loop

  return (
    <div className="flex h-screen w-full bg-black text-white p-4 font-sans">
      <AlertToast 
        notifications={notifications}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled(s => !s)}
        onClear={(i) => setNotifications(n => n.filter((_, idx) => idx !== i))}
      />

      <div className="flex-1 mr-4 flex flex-col">
        <header className="flex items-center justify-between mb-4 bg-gray-900/50 p-3 rounded-xl border border-gray-800">
          <div className="flex items-center gap-4">
            <h1 className="text-xl font-bold flex items-center gap-2">
              ⚡ Live Engine
            </h1>
            <div className="flex items-center gap-2 bg-black/40 p-1 rounded-lg border border-gray-700">
              <input 
                type="text" 
                value={selectedSymbol}
                onChange={(e) => setSelectedSymbol(e.target.value.toUpperCase())}
                className="bg-transparent border-none focus:outline-none px-2 w-24 font-mono text-emerald-400 font-bold"
                placeholder="BTCUSDT"
              />
              <select 
                value={selectedInterval}
                onChange={(e) => setSelectedInterval(e.target.value)}
                className="bg-gray-800 border-none focus:outline-none rounded px-2 py-1 text-xs text-gray-300"
              >
                <option value="1m">1m</option>
                <option value="3m">3m</option>
                <option value="5m">5m</option>
                <option value="15m">15m</option>
                <option value="30m">30m</option>
                <option value="1h">1h</option>
                <option value="2h">2h</option>
                <option value="4h">4h</option>
                <option value="6h">6h</option>
                <option value="12h">12h</option>
                <option value="1d">1d</option>
                <option value="3d">3d</option>
                <option value="1w">1w</option>
              </select>
            </div>
          </div>
          <div className="flex items-center gap-3">
             <div className="flex items-center gap-2 text-xs text-gray-400">
               <span className={`w-2 h-2 rounded-full ${isLoaded ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`}></span>
               {isLoaded ? 'Live' : 'Desconectado'}
             </div>
          </div>
        </header>

        {isLoaded ? (
          <div className="flex-1 w-full relative">
            <ChartRenderer 
              ref={chartRef}
              historicalData={historicalData}
              emaData={emaData}
            />
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center border border-gray-800 rounded-lg">
            <div className="animate-spin h-8 w-8 border-t-2 border-emerald-500 rounded-full"></div>
          </div>
        )}
      </div>

      {isLoaded && (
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
        />
      )}
    </div>
  );
};
