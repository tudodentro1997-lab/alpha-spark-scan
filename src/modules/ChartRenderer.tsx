import React, { useEffect, useRef, useImperativeHandle, forwardRef } from 'react';
import { createChart, IChartApi, ISeriesApi, Time, CandlestickData, LineData, SeriesMarker } from 'lightweight-charts';
import { TradeSignal } from '../engines/SignalEngine';
import { Kline } from '../engines/utils';

interface ChartRendererProps {
  historicalData: Kline[];
  emaData: { ema9: LineData[]; ema21: LineData[]; ema50: LineData[]; ema200: LineData[] };
}

export interface ChartRendererRef {
  updateTick: (kline: Kline, emaUpdates: { ema9: number; ema21: number; ema50: number; ema200: number } | null) => void;
  addSignal: (signal: TradeSignal) => void;
  setData: (historicalData: Kline[], emaData: { ema9: LineData[]; ema21: LineData[]; ema50: LineData[]; ema200: LineData[] }) => void;
}

export const ChartRenderer = React.memo(forwardRef<ChartRendererRef, ChartRendererProps>(({ historicalData, emaData }, ref) => {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  
  const candlestickSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const ema9SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const ema21SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const ema50SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const ema200SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);

  const markersRef = useRef<SeriesMarker<Time>[]>([]);

  useEffect(() => {
    if (!chartContainerRef.current) return;

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { color: '#131722' },
        textColor: '#d1d4dc',
      },
      grid: {
        vertLines: { color: '#1f2937' },
        horzLines: { color: '#1f2937' },
      },
      crosshair: {
        mode: 0,
      },
      timeScale: {
        borderColor: '#2B2B43',
        timeVisible: true,
        secondsVisible: false,
      },
      autoSize: true,
    });

    chartRef.current = chart;

    candlestickSeriesRef.current = chart.addCandlestickSeries({
      upColor: '#26a69a',
      downColor: '#ef5350',
      borderVisible: false,
      wickUpColor: '#26a69a',
      wickDownColor: '#ef5350',
    });

    ema9SeriesRef.current = chart.addLineSeries({ color: '#A3E4D7', lineWidth: 1, title: 'EMA 9' });
    ema21SeriesRef.current = chart.addLineSeries({ color: '#F1C40F', lineWidth: 1, title: 'EMA 21' });
    ema50SeriesRef.current = chart.addLineSeries({ color: '#3498DB', lineWidth: 1, title: 'EMA 50' });
    ema200SeriesRef.current = chart.addLineSeries({ color: '#E74C3C', lineWidth: 2, title: 'EMA 200' });

    return () => {
      chart.remove();
    };
  }, []); // Only run once on mount

  // Initial Data Load
  useEffect(() => {
    if (historicalData.length > 0 && isLoaded.current === false) {
      handleSetData(historicalData, emaData);
      isLoaded.current = true;
    }
  }, [historicalData, emaData]);

  const isLoaded = useRef(false);

  const handleSetData = (hData: Kline[], eData: { ema9: LineData[]; ema21: LineData[]; ema50: LineData[]; ema200: LineData[] }) => {
    if (!candlestickSeriesRef.current) return;

    const cData: CandlestickData[] = hData.map(k => ({
      time: (k.time / 1000) as Time,
      open: k.open,
      high: k.high,
      low: k.low,
      close: k.close,
    }));

    candlestickSeriesRef.current.setData(cData);
    ema9SeriesRef.current?.setData(eData.ema9);
    ema21SeriesRef.current?.setData(eData.ema21);
    ema50SeriesRef.current?.setData(eData.ema50);
    ema200SeriesRef.current?.setData(eData.ema200);
    markersRef.current = []; // Clear markers on new data load (symbol change)
    candlestickSeriesRef.current.setMarkers([]);
    
    chartRef.current?.timeScale().fitContent();
  };

  useImperativeHandle(ref, () => ({
    updateTick(kline, emaUpdates) {
      if (!candlestickSeriesRef.current) return;

      const time = (kline.time / 1000) as Time;
      candlestickSeriesRef.current.update({
        time,
        open: kline.open,
        high: kline.high,
        low: kline.low,
        close: kline.close,
      });

      if (emaUpdates) {
        ema9SeriesRef.current?.update({ time, value: emaUpdates.ema9 });
        ema21SeriesRef.current?.update({ time, value: emaUpdates.ema21 });
        ema50SeriesRef.current?.update({ time, value: emaUpdates.ema50 });
        ema200SeriesRef.current?.update({ time, value: emaUpdates.ema200 });
      }
    },
    addSignal(signal) {
      if (!candlestickSeriesRef.current) return;

      const time = (signal.timestamp / 1000) as Time;
      const newMarker: SeriesMarker<Time> = {
        time,
        position: signal.type === 'LONG' ? 'belowBar' : 'aboveBar',
        color: signal.type === 'LONG' ? '#26a69a' : '#ef5350',
        shape: signal.type === 'LONG' ? 'arrowUp' : 'arrowDown',
        text: `${signal.type} (${signal.confidence}%)`,
      };

      markersRef.current.push(newMarker);
      candlestickSeriesRef.current.setMarkers(markersRef.current);
    },
    setData(hData, eData) {
      handleSetData(hData, eData);
    }
  }));

  return (
    <div ref={chartContainerRef} className="w-full h-full min-h-[400px] rounded-lg overflow-hidden border border-gray-800" />
  );
}));

ChartRenderer.displayName = 'ChartRenderer';
