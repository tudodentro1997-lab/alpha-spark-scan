// @ts-nocheck
import React, { useEffect, useRef, useImperativeHandle, forwardRef, useState, useCallback } from 'react';
import { createChart, IChartApi, ISeriesApi, Time, CandlestickData, LineData, SeriesMarker, HistogramData } from 'lightweight-charts';
import { TradeSignal } from '../engines/SignalEngine';
import { Kline } from '../engines/utils';
import { Brain, Sparkles, Eye, EyeOff, Trash2, MousePointer2, Type, Pencil, Box, GitCommit, MoveHorizontal, Baseline, Maximize2, Minimize2 } from 'lucide-react';
import { cn } from '../lib/utils';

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

type DrawingTool = "none" | "trendline" | "hline" | "rectangle" | "fibonacci" | "brush" | "text";

interface Drawing {
  id: string;
  type: DrawingTool;
  points: { time: number; price: number }[];
  color: string;
  text?: string;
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
  
  // Drawing & AI States
  const [activeTool, setActiveTool] = useState<DrawingTool>("none");
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [isAutoReading, setIsAutoReading] = useState(false);
  const [isMagnetActive, setIsMagnetActive] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [aiInsights, setAiInsights] = useState<string[]>([]);
  const [hoverOHLC, setHoverOHLC] = useState<{ o: number; h: number; l: number; c: number } | null>(null);
  const [currentIndValues, setCurrentIndValues] = useState<any>(null);

  const getSnapPoint = useCallback((time: number, price: number) => {
    if (!isMagnetActive || !historicalData.length) return { time, price };
    const candle = historicalData.reduce((prev, curr) => 
      Math.abs(curr.time/1000 - time) < Math.abs(prev.time/1000 - time) ? curr : prev
    );
    const points = [candle.open, candle.high, candle.low, candle.close];
    const snappedPrice = points.reduce((prev, curr) => Math.abs(curr - price) < Math.abs(prev - price) ? curr : prev);
    return { time: candle.time/1000, price: snappedPrice };
  }, [isMagnetActive, historicalData]);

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

    chart.subscribeCrosshairMove((param) => {
      if (param.time && candlestickSeriesRef.current) {
        const data = param.seriesData.get(candlestickSeriesRef.current) as CandlestickData | undefined;
        if (data) setHoverOHLC({ o: data.open, h: data.high, l: data.low, c: data.close });

        // Update indicator values in legend based on crosshair
        const indVals: any = {};
        if (ema9SeriesRef.current) indVals.ema9 = param.seriesData.get(ema9SeriesRef.current);
        if (ema21SeriesRef.current) indVals.ema21 = param.seriesData.get(ema21SeriesRef.current);
        if (ema50SeriesRef.current) indVals.ema50 = param.seriesData.get(ema50SeriesRef.current);
        if (ema200SeriesRef.current) indVals.ema200 = param.seriesData.get(ema200SeriesRef.current);
        if (rsiSeriesRef.current) indVals.rsi = param.seriesData.get(rsiSeriesRef.current);
        if (macdLineSeriesRef.current) indVals.macd = param.seriesData.get(macdLineSeriesRef.current);
        setCurrentIndValues(indVals);
      } else {
        setHoverOHLC(null);
        setCurrentIndValues(null);
      }
    });

    return () => {
      chart.remove();
    };
  }, []);

  // Handle manual resize on fullscreen toggle or mount
  useEffect(() => {
    if (chartRef.current && chartContainerRef.current) {
      const handleResize = () => {
        const width = chartContainerRef.current?.clientWidth || 0;
        const height = chartContainerRef.current?.clientHeight || 0;
        chartRef.current?.applyOptions({ width, height });
      };
      window.addEventListener('resize', handleResize);
      setTimeout(handleResize, 100); // Give it a moment to settle
      return () => window.removeEventListener('resize', handleResize);
    }
  }, [isFullscreen]);

  // ── Drawing Interactions ────────────────────────────────────────────────
  const isDrawing = useRef(false);
  const currentDrawingId = useRef<string | null>(null);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (activeTool === "none" || !chartContainerRef.current || !chartRef.current || !candlestickSeriesRef.current) return;
    
    const container = chartContainerRef.current;
    const chart = chartRef.current;
    const series = candlestickSeriesRef.current;
    const rect = container.getBoundingClientRect();
    
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const time = chart.timeScale().coordinateToTime(x);
    const price = series.coordinateToPrice(y);
    if (time === null || price === null) return;

    const snapped = getSnapPoint(Number(time), price);
    
    if (activeTool === "text") {
      const content = prompt("Anotação:");
      if (content) {
        setDrawings(prev => [...prev, {
          id: Math.random().toString(36).substring(7),
          type: "text", points: [snapped], color: "#fff", text: content
        }]);
      }
      setActiveTool("none");
      return;
    }

    isDrawing.current = true;
    const id = Math.random().toString(36).substring(7);
    currentDrawingId.current = id;
    setDrawings(prev => [...prev, {
      id, type: activeTool, points: [snapped, snapped],
      color: activeTool === "fibonacci" ? "#F1C40F" : "#00FF9C"
    }]);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDrawing.current || !currentDrawingId.current || !chartContainerRef.current || !chartRef.current || !candlestickSeriesRef.current) return;
    
    const container = chartContainerRef.current;
    const chart = chartRef.current;
    const series = candlestickSeriesRef.current;
    const rect = container.getBoundingClientRect();
    
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const time = chart.timeScale().coordinateToTime(x);
    const price = series.coordinateToPrice(y);
    if (time === null || price === null) return;
    const snapped = getSnapPoint(Number(time), price);

    setDrawings(prev => prev.map(d => {
      if (d.id !== currentDrawingId.current) return d;
      return d.type === "brush" ? { ...d, points: [...d.points, snapped] } : { ...d, points: [d.points[0], snapped] };
    }));
  };

  const handleMouseUp = () => {
    if (isDrawing.current) {
      isDrawing.current = false;
      currentDrawingId.current = null;
      if (activeTool !== "brush") setActiveTool("none");
    }
  };

  // ── AI Analysis Logic ───────────────────────────────────────────────────
  useEffect(() => {
    if (!isAutoReading) { setAiInsights([]); return; }
    const insights: string[] = [];
    const lastKline = historicalData[historicalData.length - 1];
    if (!lastKline) return;

    // 1. Tendência Macro
    if (trend === 'bullish') insights.push("📈 Tendência de Alta confirmada pelo motor multitimeframe.");
    else if (trend === 'bearish') insights.push("📉 Pressão vendedora dominante no gráfico macro.");
    else insights.push("⚖️ Mercado em equilíbrio lateral (Neutral).");

    // 2. Análise de Médias (EMA)
    const lastPrice = lastKline.close;
    const ema200Arr = emaData.ema200;
    if (ema200Arr && ema200Arr.length > 0) {
      const lastEma200 = ema200Arr[ema200Arr.length - 1].value;
      if (lastPrice > lastEma200) insights.push("🛡️ Suporte Institucional: Preço acima da EMA 200.");
      else insights.push("⚠️ Resistência Ativa: Preço abaixo da barreira institucional (EMA 200).");
    }

    // 3. Momento (RSI) - se disponível
    if (indicatorsData?.rsi && indicatorsData.rsi.length > 0) {
      const lastRsi = indicatorsData.rsi[indicatorsData.rsi.length - 1];
      if (lastRsi > 70) insights.push("🔥 Alerta: Ativo em Sobrecompra (RSI alto). Risco de correção.");
      else if (lastRsi < 30) insights.push("🧊 Oportunidade: Ativo em Sobrevenda (RSI baixo). Exaustão vendedora.");
    }
    
    setAiInsights(insights);
  }, [isAutoReading, historicalData, trend, emaData, indicatorsData]);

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
    <div className={cn(
      "relative w-full border border-gray-800 bg-[#0B0F14] flex flex-col transition-all duration-300",
      isFullscreen ? "fixed inset-0 z-[9999] rounded-none border-none h-[100dvh]" : "h-full min-h-[350px] md:min-h-[500px] rounded-2xl overflow-hidden shadow-2xl"
    )}>
      {/* PROFESSIONAL TOP BAR */}
      <div className="flex items-center justify-between px-4 py-2 bg-black/40 border-b border-gray-800 z-40">
        <div className="flex items-center gap-3">
           <button
            onClick={() => setIsAutoReading(!isAutoReading)}
            className={cn(
              "flex items-center gap-2 px-3 py-1 rounded-md border transition-all",
              isAutoReading ? "bg-primary/20 border-primary text-primary" : "bg-white/5 border-white/10 text-white/40"
            )}
          >
            <Brain size={12} className={isAutoReading ? "animate-pulse" : ""} />
            <span className="text-[9px] font-black uppercase tracking-widest">IA Alpha</span>
          </button>
        </div>

        {/* OHLC Display */}
        {hoverOHLC && (
          <div className="hidden md:flex gap-3 text-[10px] font-mono font-bold">
            <span className="text-white/40 text-[9px] font-black">O <span className="text-white">{hoverOHLC.o.toFixed(2)}</span></span>
            <span className="text-white/40 text-[9px] font-black">H <span className="text-success">{hoverOHLC.h.toFixed(2)}</span></span>
            <span className="text-white/40 text-[9px] font-black">L <span className="text-destructive">{hoverOHLC.l.toFixed(2)}</span></span>
            <span className="text-white/40 text-[9px] font-black">C <span className={hoverOHLC.c >= hoverOHLC.o ? "text-success" : "text-destructive"}>{hoverOHLC.c.toFixed(2)}</span></span>
          </div>
        )}

        <div className="flex items-center gap-2">
          <button onClick={() => setIsMagnetActive(!isMagnetActive)} className={cn("p-1.5 transition-all", isMagnetActive ? "text-primary" : "text-white/10")}><Sparkles size={14} /></button>
          <button onClick={() => setDrawings([])} className="p-1.5 text-white/20 hover:text-destructive transition-all"><Trash2 size={14} /></button>
        </div>
      </div>

      <div className="flex-1 relative flex overflow-hidden">
        {/* SIDEBAR TOOLS */}
        <div className="w-10 border-r border-gray-800 bg-black/20 flex flex-col items-center py-4 gap-4 z-40">
          {[
            { tool: "trendline" as DrawingTool, icon: MousePointer2 },
            { tool: "hline" as DrawingTool, icon: MoveHorizontal },
            { tool: "rectangle" as DrawingTool, icon: Box },
            { tool: "fibonacci" as DrawingTool, icon: GitCommit },
            { tool: "brush" as DrawingTool, icon: Pencil },
            { tool: "text" as DrawingTool, icon: Baseline },
          ].map((t) => (
            <button
              key={t.tool}
              onClick={() => setActiveTool(prev => prev === t.tool ? "none" : t.tool)}
              className={cn(
                "p-2 rounded-lg transition-all",
                activeTool === t.tool ? "bg-primary text-black shadow-lg" : "text-white/20 hover:text-white"
              )}
            >
              <t.icon size={16} />
            </button>
          ))}
        </div>

        <div className="flex-1 relative">
          {/* Floating Expand Button - Highly Visible */}
          <button 
            onClick={() => setIsFullscreen(!isFullscreen)}
            className={cn(
              "absolute top-4 right-4 z-[60] flex items-center gap-2 px-3 py-2 rounded-xl transition-all shadow-2xl",
              "bg-primary/20 border border-primary/40 text-primary backdrop-blur-md hover:bg-primary hover:text-black",
              isFullscreen ? "fixed top-6 right-6" : ""
            )}
          >
            {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            <span className="text-[10px] font-black uppercase tracking-widest hidden md:inline">
              {isFullscreen ? "Sair" : "Tela Cheia"}
            </span>
          </button>

          {/* Dynamic Trend Glow */}
          <div className={`absolute inset-0 pointer-events-none transition-opacity duration-1000 ${
            trend === 'bullish' ? 'opacity-[0.03] bg-emerald-500' : 
            trend === 'bearish' ? 'opacity-[0.03] bg-red-500' : 'opacity-0'
          }`} />
          
          {/* AI BALLOONS */}
          {isAutoReading && aiInsights.length > 0 && (
            <div className="absolute top-4 left-4 z-50 flex flex-col gap-2 pointer-events-none">
              {aiInsights.map((insight, idx) => (
                <div key={idx} className="glass-premium px-3 py-2 border-l-4 border-l-primary flex items-center gap-2 animate-slide-in-right">
                  <Sparkles size={12} className="text-primary" />
                  <p className="text-[10px] font-bold text-white">{insight}</p>
                </div>
              ))}
            </div>
          )}

          {/* SVG DRAWING LAYER */}
          <svg className="absolute inset-0 z-30 pointer-events-none w-full h-full">
            {drawings.map(d => {
              if (!chartRef.current || !candlestickSeriesRef.current) return null;
              const ts = chartRef.current.timeScale();
              const ps = candlestickSeriesRef.current;
              const coords = d.points.map(p => ({ x: ts.timeToCoordinate(p.time as any), y: ps.priceToCoordinate(p.price) })).filter(c => c.x !== null && c.y !== null);
              if (coords.length < 1) return null;

              if (d.type === "trendline" && coords.length >= 2) return <line key={d.id} x1={coords[0].x} y1={coords[0].y} x2={coords[1].x} y2={coords[1].y} stroke={d.color} strokeWidth="2" strokeDasharray="4 2" />;
              if (d.type === "rectangle" && coords.length >= 2) {
                const x = Math.min(coords[0].x!, coords[1].x!), y = Math.min(coords[0].y!, coords[1].y!);
                const w = Math.abs(coords[0].x! - coords[1].x!), h = Math.abs(coords[0].y! - coords[1].y!);
                return <rect key={d.id} x={x} y={y} width={w} height={h} fill={d.color + "20"} stroke={d.color} strokeWidth="1" />;
              }
              if (d.type === "fibonacci" && coords.length >= 2) {
                const levels = [
                  { l: 0, color: "#95a5a6" },
                  { l: 0.236, color: "#e74c3c" },
                  { l: 0.382, color: "#e67e22" },
                  { l: 0.5, color: "#2ecc71" },
                  { l: 0.618, color: "#f1c40f" }, // Golden
                  { l: 0.786, color: "#3498db" },
                  { l: 1, color: "#9b59b6" }
                ];
                const p1 = d.points[0].price, p2 = d.points[1].price, diff = p2 - p1;
                return levels.map((lvl, idx) => {
                  const price = p1 + diff * lvl.l;
                  const y = ps.priceToCoordinate(price);
                  if (y === null) return null;
                  
                  const nextLvl = levels[idx + 1];
                  let zone = null;
                  if (nextLvl) {
                    const nextY = ps.priceToCoordinate(p1 + diff * nextLvl.l);
                    if (nextY !== null) {
                      zone = <rect x="0" y={Math.min(y, nextY)} width="100%" height={Math.abs(y - nextY)} fill={lvl.color} opacity="0.1" />;
                    }
                  }

                  return (
                    <g key={`${d.id}-${lvl.l}`}>
                      {zone}
                      <line x1="0" y1={y} x2="100%" y2={y} stroke={lvl.color} strokeWidth="1" strokeDasharray={lvl.l === 0.618 ? "" : "4 2"} opacity="0.6" />
                      <rect x="5" y={y - 12} width="80" height="12" fill="#000" rx="2" opacity="0.5" />
                      <text x="8" y={y - 3} fill={lvl.color} fontSize="9" className="font-bold">
                        {lvl.l === 0.618 ? "GOLDEN " : ""}{lvl.l.toFixed(3)} ({price.toFixed(price < 1 ? 6 : 2)})
                      </text>
                    </g>
                  );
                });
              }
              if (d.type === "brush") return <path key={d.id} d={coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x} ${c.y}`).join(" ")} fill="none" stroke={d.color} strokeWidth="2" strokeLinecap="round" />;
              if (d.type === "text" && d.text) return <text key={d.id} x={coords[0].x} y={coords[0].y} fill={d.color} fontSize="12" className="font-bold">{d.text}</text>;
              return null;
            })}
          </svg>

          {/* INTERACTION OVERLAY - Fix for Capture */}
          <div 
            className={cn(
              "absolute inset-0 z-40",
              activeTool === "none" ? "pointer-events-none" : "pointer-events-auto cursor-crosshair"
            )}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
          />

          <div ref={chartContainerRef} className="w-full h-full" />
          
          {/* Real-time Legend Overlays */}
          <div className="absolute top-2 left-4 z-50 flex flex-col gap-1 pointer-events-none">
            {currentIndValues ? (
              <>
                <div className="flex gap-2 bg-black/60 p-1.5 rounded-lg border border-white/5 backdrop-blur-sm">
                  <span className="text-[9px] font-bold text-[#F1C40F]">EMA9: {Number(currentIndValues.ema9?.value || 0).toFixed(2)}</span>
                  <span className="text-[9px] font-bold text-[#E67E22]">EMA21: {Number(currentIndValues.ema21?.value || 0).toFixed(2)}</span>
                  <span className="text-[9px] font-bold text-[#3498DB]">EMA50: {Number(currentIndValues.ema50?.value || 0).toFixed(2)}</span>
                  <span className="text-[9px] font-bold text-[#FF4D4F]">EMA200: {Number(currentIndValues.ema200?.value || 0).toFixed(2)}</span>
                </div>
                <div className="flex gap-2 bg-black/60 p-1.5 rounded-lg border border-white/5 backdrop-blur-sm">
                  <span className="text-[9px] font-bold text-[#9B59B6]">RSI: {Number(currentIndValues.rsi?.value || 0).toFixed(2)}</span>
                  <span className="text-[9px] font-bold text-[#2980B9]">MACD: {Number(currentIndValues.macd?.value || 0).toFixed(4)}</span>
                </div>
              </>
            ) : (
              <div className="flex gap-2 bg-black/40 p-1.5 rounded border border-gray-800">
                <span className="text-[9px] font-bold text-gray-500 uppercase tracking-widest">Aguardando dados...</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}));

ChartRenderer.displayName = 'ChartRenderer';