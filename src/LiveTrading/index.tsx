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
  const [notifications, setNotifications] = useState<string[]>([]);
  const addNotification = useCallback((msg: string) => {
    setNotifications(p => [...p, msg]);
    if (soundEnabled) playSound();
  }, [soundEnabled, playSound]);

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
      const e = engines.current;
      
      // 1. Fetch data
      const [klines1h, klines5m] = await Promise.all([
        e.feed.fetchHistoricalKlines('BTCUSDT', '1h', 200),
        e.feed.fetchHistoricalKlines('BTCUSDT', '5m', 200)
      ]);

      stateRef.current.klines5m = klines5m;
      stateRef.current.vols20 = klines5m.slice(-20).map(k => k.volume);

      // 2. Initialize Engines
      const { trend } = e.multiTimeframe.process(klines1h.map(k => k.close));
      setTrend1h(trend);

      e.indicators.initialize(klines5m);
      const startInds = e.indicators.getCache();
      setIndicatorsState(startInds);
      setPrevIndicatorsState(startInds); // At init, prev is same as current just for type safety
      setLastClose(klines5m[klines5m.length - 1].close);

      // Prepare UI Data for React
      const e9=[], e21=[], e50=[], e200=[];
      // For proper rendering we only have the final values right now inside cache, but actually we need the arrays for the chart.
      // We will re-calculate arrays just for initial chart plot.
      const calculateEMAArray = (data: number[], period: number) => {
        if (!data.length) return [];
        const k = 2 / (period + 1);
        const res = [{ time: klines5m[0].time / 1000, value: data[0] }];
        for (let i = 1; i < data.length; i++) {
          res.push({ time: klines5m[i].time / 1000, value: data[i] * k + res[i - 1].value * (1 - k) });
        }
        return res;
      };

      const closes = klines5m.map(k => k.close);
      setEmaData({
        ema9: calculateEMAArray(closes, 9),
        ema21: calculateEMAArray(closes, 21),
        ema50: calculateEMAArray(closes, 50),
        ema200: calculateEMAArray(closes, 200),
      });

      setHistoricalData(klines5m);
      setIsLoaded(true);

      // Fetch init OI
      const initialOI = await e.feed.fetchOpenInterest('BTCUSDT');
      stateRef.current.lastOI = initialOI;

      // 3. Connect WS
      e.feed.subscribeKline('BTCUSDT', '5m', async (tick) => {
        const klinesList = stateRef.current.klines5m;
        // Se isFinal = falso, apenas plotar tick
        if (!tick.isFinal) {
          // Send incremental visual update only
          chartRef.current?.updateTick(tick, null); // Indicators aren't drawn incrementally to avoid noise
          setLastClose(tick.close);
          return;
        }

        // --- isFinal === true ---
        // Adicionar ao historico
        const previousKline = klinesList[klinesList.length - 1];
        klinesList.push(tick);
        if (klinesList.length > 300) klinesList.shift();
        
        stateRef.current.vols20.push(tick.volume);
        if (stateRef.current.vols20.length > 20) stateRef.current.vols20.shift();

        // Salvar prevState para os cálculos baseados em prev
        const prevIndCache = Object.assign({}, e.indicators.getCache()) as IndicatorData;
        setPrevIndicatorsState(prevIndCache);

        // 1. Atualizar Indicators incrementally
        const currIndCache = e.indicators.update(tick, previousKline, stateRef.current.vols20);
        if (!currIndCache) return;
        setIndicatorsState(currIndCache);

        // Update Chart visually
        chartRef.current?.updateTick(tick, {
          ema9: currIndCache.ema9,
          ema21: currIndCache.ema21,
          ema50: currIndCache.ema50,
          ema200: currIndCache.ema200
        });

        // 2. Refresh trend 1h (ideally we should sub to 1h WS too, but we can rough fetch every few 5m closures, or just rely on the init for now / fetch here sometimes)
        // For stability, we won't poll 1h repeatedly here, only evaluating the 5m chain

        // 3. Chain of execution
        const { pressure } = e.orderFlow.process(tick);
        setOrderFlow(pressure);

        const { regime: volRegime } = e.volatility.process(currIndCache.atr, tick.close);
        setVolatility(volRegime);

        const { regime: mktRegime } = e.regime.process(currIndCache.ema9, currIndCache.ema21, tick.close);
        setMarketRegime(mktRegime);

        // Blocking criteria
        // Note: For UI we want to see everything even if blocked, but signal won't be generated.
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
            addNotification(`${p} ${finalSignal.type} BTC/USDT 5m — ${finalSignal.confidence}% de confiança`);
          }
        }

        // Cruzamento Alert (independent of signal)
        const crossUp = prevIndCache.ema9 < prevIndCache.ema21 && currIndCache.ema9 > currIndCache.ema21;
        const crossDown = prevIndCache.ema9 > prevIndCache.ema21 && currIndCache.ema9 < currIndCache.ema21;
        if (crossUp) addNotification('🔄 Cruzamento de EMA (LONG) detectado!');
        if (crossDown) addNotification('🔄 Cruzamento de EMA (SHORT) detectado!');

        // Update OI
        const newOI = await e.feed.fetchOpenInterest('BTCUSDT');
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
  }, [addNotification, trend1h]);

  return (
    <div className="flex h-screen w-full bg-black text-white p-4 font-sans">
      <AlertToast 
        notifications={notifications}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled(s => !s)}
        onClear={(i) => setNotifications(n => n.filter((_, idx) => idx !== i))}
      />

      <div className="flex-1 mr-4 flex flex-col">
        <h1 className="text-xl font-bold mb-4 flex items-center gap-2">
          ⚡ Live Trading Engine
          {!isLoaded && <span className="text-sm text-gray-500 font-normal">Conectando...</span>}
        </h1>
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
