import React, { useEffect, useRef, useImperativeHandle, forwardRef } from 'react';
import { createChart, IChartApi, ISeriesApi, Time, CandlestickData, LineData, SeriesMarker, HistogramData } from 'lightweight-charts';
import { TradeSignal } from '../engines/SignalEngine';
import { Kline } from '../engines/utils';

interface ChartRendererProps {
  historicalData: Kline[];
  emaData: { ema9: LineData[]; ema21: LineData[]; ema50: LineData[]; ema200: LineData[] };
  indicatorsData: { 
    rsi: number[]; 
    macd: { macdLine: number[]; signalLine: number[]; histogram: number[] };
    volumes: HistogramData[];
  } | null;
  showRsi: boolean;
  showMacd: boolean;
  trend: 'bullish' | 'bearish' | 'neutral';
}

export interface ChartRendererRef {
  updateTick: (kline: Kline, emaUpdates: any, indUpdates: any) => void;
  addSignal: (signal: TradeSignal) => void;
  setData: (historicalData: Kline[], emaData: any, indData: any) => void;
}

export const ChartRenderer = React.memo(forwardRef<ChartRendererRef, ChartRendererProps>(({ 
  historicalData, 
  emaData, 
  indicatorsData,
  showRsi,
  showMacd,
  trend
}, ref) => {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  
  const candlestickSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const ema9SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const ema21SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const ema50SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const ema200SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  
  const rsiSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const macdSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const macdLineSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const macdSignalSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);

  const markersRef = useRef<SeriesMarker<Time>[]>([]);

  useEffect(() => {
    if (!chartContainerRef.current) return;

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { color: '#0B0F14' },
        textColor: '#d1d4dc',
        fontFamily: 'Inter, sans-serif',
      },
      grid: {
        vertLines: { color: 'rgba(31, 41, 55, 0.5)' },
        horzLines: { color: 'rgba(31, 41, 55, 0.5)' },
      },
      crosshair: {
        mode: 0,
        vertLine: { color: '#888', labelBackgroundColor: '#111' },
        horzLine: { color: '#888', labelBackgroundColor: '#111' },
      },
      timeScale: {
        borderColor: '#1f2937',
        timeVisible: true,
        secondsVisible: false,
      },
      rightPriceScale: {
        borderColor: '#1f2937',
        scaleMargins: {
          top: 0.1,
          bottom: 0.25,
        },
      },
      autoSize: true,
    });

    chartRef.current = chart;

    // Price Series
    candlestickSeriesRef.current = chart.addCandlestickSeries({
      upColor: '#00FF9C',
      downColor: '#FF4D4F',
      borderVisible: false,
      wickUpColor: '#00FF9C',
      wickDownColor: '#FF4D4F',
    });

    // Volume Series
    volumeSeriesRef.current = chart.addHistogramSeries({
      color: '#26a69a',
      priceFormat: { type: 'volume' },
      priceScaleId: '', // Overlay on the same pane
    });
    volumeSeriesRef.current.priceScale().applyOptions({
      scaleMargins: {
        top: 0.8,
        bottom: 0,
      },
    });

    // EMA Series with correct colors
    ema9SeriesRef.current = chart.addLineSeries({ color: '#F1C40F', lineWidth: 1.5, title: 'EMA 9' });
    ema21SeriesRef.current = chart.addLineSeries({ color: '#E67E22', lineWidth: 1.5, title: 'EMA 21' });
    ema50SeriesRef.current = chart.addLineSeries({ color: '#3498DB', lineWidth: 2, title: 'EMA 50' });
    ema200SeriesRef.current = chart.addLineSeries({ color: '#FF4D4F', lineWidth: 2.5, title: 'EMA 200' });

    // RSI Pane (Simulated by separate price scale)
    rsiSeriesRef.current = chart.addLineSeries({
      color: '#9B59B6',
      lineWidth: 2,
      priceScaleId: 'rsi-pane',
      title: 'RSI'
    });
    chart.priceScale('rsi-pane').applyOptions({
      scaleMargins: { top: 0.7, bottom: 0.1 },
      borderVisible: false,
    });

    // MACD Pane
    macdSeriesRef.current = chart.addHistogramSeries({
      priceScaleId: 'macd-pane',
      title: 'MACD Hist'
    });
    macdLineSeriesRef.current = chart.addLineSeries({ color: '#2980B9', lineWidth: 1, priceScaleId: 'macd-pane' });
    macdSignalSeriesRef.current = chart.addLineSeries({ color: '#E74C3C', lineWidth: 1, priceScaleId: 'macd-pane' });
    
    chart.priceScale('macd-pane').applyOptions({
      scaleMargins: { top: 0.85, bottom: 0 },
      borderVisible: false,
    });

    return () => {
      chart.remove();
    };
  }, []);

  const isInitialLoad = useRef(true);

  useEffect(() => {
    if (historicalData.length > 0 && chartRef.current) {
        handleSetData(historicalData, emaData, indicatorsData);
        isInitialLoad.current = false;
    }
  }, [historicalData, chartRef.current]); // Trigger when data or chart is ready

  // UpdateVisibility when showRsi/showMacd change
  useEffect(() => {
    if (rsiSeriesRef.current) rsiSeriesRef.current.applyOptions({ visible: showRsi });
    if (macdSeriesRef.current) {
        macdSeriesRef.current.applyOptions({ visible: showMacd });
        macdLineSeriesRef.current?.applyOptions({ visible: showMacd });
        macdSignalSeriesRef.current?.applyOptions({ visible: showMacd });
    }
  }, [showRsi, showMacd]);

  const handleSetData = (hData: Kline[], eData: any, iData: any) => {
    if (!candlestickSeriesRef.current || !volumeSeriesRef.current) return;

    const cData: CandlestickData[] = hData.map(k => ({
      time: (k.time / 1000) as Time,
      open: k.open, high: k.high, low: k.low, close: k.close,
    }));

    candlestickSeriesRef.current.setData(cData);
    volumeSeriesRef.current.setData(iData?.volumes || []);
    
    ema9SeriesRef.current?.setData(eData.ema9);
    ema21SeriesRef.current?.setData(eData.ema21);
    ema50SeriesRef.current?.setData(eData.ema50);
    ema200SeriesRef.current?.setData(eData.ema200);

    if (iData) {
      if (rsiSeriesRef.current) {
        const rsiLine: LineData[] = hData.map((k, i) => ({ time: (k.time / 1000) as Time, value: iData.rsi[i] }));
        rsiSeriesRef.current.setData(rsiLine.filter(d => d.value !== undefined));
      }
      if (macdSeriesRef.current) {
        const macdHist: HistogramData[] = hData.map((k, i) => ({ 
            time: (k.time / 1000) as Time, 
            value: iData.macd.histogram[i],
            color: iData.macd.histogram[i] >= 0 ? 'rgba(0, 255, 156, 0.5)' : 'rgba(255, 77, 79, 0.5)'
        }));
        const mLine: LineData[] = hData.map((k, i) => ({ time: (k.time / 1000) as Time, value: iData.macd.macdLine[i] }));
        const sLine: LineData[] = hData.map((k, i) => ({ time: (k.time / 1000) as Time, value: iData.macd.signalLine[i] }));
        
        macdSeriesRef.current.setData(macdHist);
        macdLineSeriesRef.current?.setData(mLine);
        macdSignalSeriesRef.current?.setData(sLine);
      }
    }

    markersRef.current = [];
    candlestickSeriesRef.current.setMarkers([]);
    chartRef.current?.timeScale().fitContent();
  };

  useImperativeHandle(ref, () => ({
    updateTick(kline, emaUpdates, indUpdates) {
      if (!candlestickSeriesRef.current) return;
      const time = (kline.time / 1000) as Time;
      
      candlestickSeriesRef.current.update({ time, open: kline.open, high: kline.high, low: kline.low, close: kline.close });
      volumeSeriesRef.current?.update({ time, value: kline.volume, color: kline.close >= kline.open ? 'rgba(0, 255, 156, 0.3)' : 'rgba(255, 77, 79, 0.3)' });

      if (emaUpdates) {
        ema9SeriesRef.current?.update({ time, value: emaUpdates.ema9 });
        ema21SeriesRef.current?.update({ time, value: emaUpdates.ema21 });
        ema50SeriesRef.current?.update({ time, value: emaUpdates.ema50 });
        ema200SeriesRef.current?.update({ time, value: emaUpdates.ema200 });
      }

      if (indUpdates) {
        if (showRsi) rsiSeriesRef.current?.update({ time, value: indUpdates.rsi });
        if (showMacd) {
            macdSeriesRef.current?.update({ 
                time, value: indUpdates.macd.histogram,
                color: indUpdates.macd.histogram >= 0 ? 'rgba(0, 255, 156, 0.5)' : 'rgba(255, 77, 79, 0.5)'
            });
            macdLineSeriesRef.current?.update({ time, value: indUpdates.macd.value });
            macdSignalSeriesRef.current?.update({ time, value: indUpdates.macd.signal });
        }
      }
    },
    addSignal(signal) {
      const time = (signal.timestamp / 1000) as Time;
      const newMarker: SeriesMarker<Time> = {
        time,
        position: signal.type === 'LONG' ? 'belowBar' : 'aboveBar',
        color: signal.type === 'LONG' ? '#00FF9C' : '#FF4D4F',
        shape: signal.type === 'LONG' ? 'arrowUp' : 'arrowDown',
        text: `ALPHA ${signal.confidence}%`,
      };
      markersRef.current.push(newMarker);
      candlestickSeriesRef.current?.setMarkers(markersRef.current);
    },
    setData(hData, eData, iData) { handleSetData(hData, eData, iData); }
  }));

  return (
    <div className="relative w-full h-full min-h-[350px] md:min-h-[500px] border border-gray-800 rounded-2xl overflow-hidden bg-[#0B0F14]">
      {/* Dynamic Trend Glow */}
      <div className={`absolute inset-0 pointer-events-none transition-opacity duration-1000 ${
        trend === 'bullish' ? 'opacity-[0.03] bg-emerald-500' : 
        trend === 'bearish' ? 'opacity-[0.03] bg-red-500' : 'opacity-0'
      }`} />
      
      <div ref={chartContainerRef} className="w-full h-full" />
      
      {/* EMA Legend Overlays */}
      <div className="absolute top-4 left-4 flex gap-3 pointer-events-none">
        <div className="flex items-center gap-1.5 bg-black/40 px-2 py-0.5 rounded border border-gray-800">
           <div className="w-2 h-2 rounded-full bg-[#F1C40F]" />
           <span className="text-[10px] font-bold text-gray-400">EMA 9</span>
        </div>
        <div className="flex items-center gap-1.5 bg-black/40 px-2 py-0.5 rounded border border-gray-800">
           <div className="w-2 h-2 rounded-full bg-[#E67E22]" />
           <span className="text-[10px] font-bold text-gray-400">EMA 21</span>
        </div>
        <div className="flex items-center gap-1.5 bg-black/40 px-2 py-0.5 rounded border border-gray-800">
           <div className="w-2 h-2 rounded-full bg-[#3498DB]" />
           <span className="text-[10px] font-bold text-gray-400">EMA 50</span>
        </div>
        <div className="flex items-center gap-1.5 bg-black/40 px-2 py-0.5 rounded border border-gray-800">
           <div className="w-2 h-2 rounded-full bg-[#FF4D4F]" />
           <span className="text-[10px] font-bold text-gray-400">EMA 200</span>
        </div>
      </div>
    </div>
  );
}));

ChartRenderer.displayName = 'ChartRenderer';
