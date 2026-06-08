// @ts-nocheck
import { useEffect, useRef, useState, useCallback } from "react";
import {
  createChart,
  type IChartApi,
  type ISeriesApi,
  type CandlestickData,
  type LineData,
  type HistogramData,
  CrosshairMode,
  LineStyle,
} from "lightweight-charts";
import type { MarketType } from "@/lib/binance-api";
import { useTradingChart, type ChartInterval, type OHLCBar, type VolumeBar, type IndicatorPoint } from "@/hooks/useTradingChart";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { formatAssetPrice, getChartPriceFormat } from "@/lib/price-format";
import { Brain, Sparkles, Eye, EyeOff, Trash2, Settings, MousePointer2, Type, Eraser, Pencil, Box, GitCommit, MoveHorizontal, Baseline, Maximize2, Minimize2, TrendingUp, TrendingDown } from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface TradingChartProps {
  symbol: string;        // e.g. "BTCUSDT"
  market: MarketType;
  initialPrice?: number;
  entryPrice?: number;
  takeProfit?: number;
  takeProfit2?: number;
  takeProfit3?: number;
  stopLoss?: number;
  analysis?: any; // Passing detailedAnalysis for AI mode
}

type DrawingTool = "none" | "trendline" | "hline" | "rectangle" | "fibonacci" | "brush" | "text" | "channel" | "long" | "short";

interface Drawing {
  id: string;
  type: DrawingTool;
  points: { time: number; price: number }[];
  color: string;
  text?: string;
  settings?: {
    entry?: number;
    target?: number;
    stop?: number;
    rr?: number;
  };
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TIMEFRAMES: { label: string; value: ChartInterval }[] = [
  { label: "1m", value: "1m" },
  { label: "5m", value: "5m" },
  { label: "15m", value: "15m" },
  { label: "30m", value: "30m" },
  { label: "1h", value: "1h" },
  { label: "4h", value: "4h" },
  { label: "1D", value: "1d" },
  { label: "1W", value: "1w" },
];

const EMA_COLORS = {
  ema14: "#f7c948",   // gold
  ema24: "#4fc3f7",   // sky blue
  ema100: "#ff7043",  // orange
  ema200: "#ab47bc",  // purple
};

const CHART_THEME = {
  background: "#080b0f", // Deeper black
  text: "#94a3b8",      // Slate 400
  grid: "#151b23",
  crosshair: "#00ff9c", // Neon Cyan/Green
  border: "#1e293b",
};

function formatPrice(n: number | null | undefined): string {
  return formatAssetPrice(n, { empty: "—" });
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function TradingChart({ symbol, market, initialPrice, entryPrice, takeProfit, takeProfit2, takeProfit3, stopLoss, analysis }: TradingChartProps) {
  const isMobile = useIsMobile();
  const [interval, setInterval] = useLocalStorage<ChartInterval>("chart_interval", "1h");
  const [showEMA14, setShowEMA14] = useLocalStorage("chart_show_ema14", true);
  const [showEMA24, setShowEMA24] = useLocalStorage("chart_show_ema24", true);
  const [showEMA100, setShowEMA100] = useLocalStorage("chart_show_ema100", false);
  const [showEMA200, setShowEMA200] = useLocalStorage("chart_show_ema200", false);
  const [showRSI, setShowRSI] = useLocalStorage("chart_show_rsi", true);
  const [showMACD, setShowMACD] = useLocalStorage("chart_show_macd", true);
  const [showVolume, setShowVolume] = useLocalStorage("chart_show_volume", true);
  const [showBB, setShowBB] = useLocalStorage("chart_show_bb", false);
  const [showVWAP, setShowVWAP] = useLocalStorage("chart_show_vwap", false);
  const [showLiquidations, setShowLiquidations] = useLocalStorage("chart_show_liquidations", false);
  const [showLiquidity, setShowLiquidity] = useLocalStorage("chart_show_liquidity", true);
  const [showOrderBlocks, setShowOrderBlocks] = useLocalStorage("chart_show_ob", false);
  const [showFVG, setShowFVG] = useLocalStorage("chart_show_fvg", false);
  const [showStructure, setShowStructure] = useLocalStorage("chart_show_structure", true);
  const [activeTool, setActiveTool] = useState<DrawingTool>("none");
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [hoverOHLC, setHoverOHLC] = useState<{ o: number; h: number; l: number; c: number; v?: number; t?: string } | null>(null);
  const [isAutoReading, setIsAutoReading] = useState(false);
  const [aiInsights, setAiInsights] = useState<string[]>([]);
  const [currentIndValues, setCurrentIndValues] = useState<any>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Chart container refs
  const mainRef = useRef<HTMLDivElement>(null);
  const rsiRef = useRef<HTMLDivElement>(null);
  const macdRef = useRef<HTMLDivElement>(null);
  const volRef = useRef<HTMLDivElement>(null);

  // lightweight-charts instance refs
  const mainChartRef = useRef<IChartApi | null>(null);
  const rsiChartRef = useRef<IChartApi | null>(null);
  const macdChartRef = useRef<IChartApi | null>(null);
  const volChartRef = useRef<IChartApi | null>(null);

  // Series refs
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const ema14Ref = useRef<ISeriesApi<"Line"> | null>(null);
  const ema24Ref = useRef<ISeriesApi<"Line"> | null>(null);
  const ema100Ref = useRef<ISeriesApi<"Line"> | null>(null);
  const ema200Ref = useRef<ISeriesApi<"Line"> | null>(null);
  const rsiSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const macdLineRef = useRef<ISeriesApi<"Line"> | null>(null);
  const macdSigRef = useRef<ISeriesApi<"Line"> | null>(null);
  const macdHistRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const volSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const bbUpperRef = useRef<ISeriesApi<"Line"> | null>(null);
  const bbLowerRef = useRef<ISeriesApi<"Line"> | null>(null);
  const bbMiddleRef = useRef<ISeriesApi<"Line"> | null>(null);
  const vwapRef = useRef<ISeriesApi<"Line"> | null>(null);
  const pocLineRef = useRef<any>(null);
  const obSeriesRefs = useRef<any[]>([]);
  const liqSeriesRefs = useRef<any[]>([]);
  const fvgSeriesRefs = useRef<any[]>([]);
  
  const entryLineRef = useRef<any>(null);
  const tpLineRef = useRef<any>(null);
  const tp2LineRef = useRef<any>(null);
  const tp3LineRef = useRef<any>(null);
  const slLineRef = useRef<any>(null);
  const cockpitBuyZoneRef = useRef<any>(null);
  const cockpitSellZoneRef = useRef<any>(null);
  const cockpitEntryMarkerRef = useRef<any>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const [isMagnetActive, setIsMagnetActive] = useState(false);

  // Fetch data from hook
  const chartData = useTradingChart(symbol, interval, market);

  // Persistence for drawings
  useEffect(() => {
    const saved = localStorage.getItem(`drawings_${symbol}`);
    if (saved) {
      try {
        setDrawings(JSON.parse(saved));
      } catch (e) {
        console.error("Erro ao carregar desenhos:", e);
      }
    } else {
      setDrawings([]);
    }
  }, [symbol]);

  useEffect(() => {
    if (drawings.length > 0) {
      localStorage.setItem(`drawings_${symbol}`, JSON.stringify(drawings));
    }
  }, [drawings, symbol]);

  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const getSnapPoint = useCallback((time: number, price: number) => {
    if (!isMagnetActive || !chartData.candles.length) return { time, price };
    
    // Find closest candle by time
    const candle = chartData.candles.reduce((prev, curr) => 
      Math.abs(curr.time - time) < Math.abs(prev.time - time) ? curr : prev
    );

    // Snap to closest OHLC point
    const points = [candle.open, candle.high, candle.low, candle.close];
    const snappedPrice = points.reduce((prev, curr) =>
      Math.abs(curr - price) < Math.abs(prev - price) ? curr : prev
    );

    return { time: candle.time, price: snappedPrice };
  }, [isMagnetActive, chartData.candles]);

  // Track whether we've done the initial full load (to avoid fitContent on every WS update)
  const isFirstLoad = useRef(true);
  // Track last candle time to differentiate full reload vs incremental update
  const lastLoadedInterval = useRef<string>("");

  // ── Create charts on mount ───────────────────────────────────────────────

  const sharedTimeScaleOptions = {
    timeVisible: true,
    secondsVisible: false,
    borderColor: CHART_THEME.border,
  };

  const isDrawing = useRef(false);
  const currentDrawingId = useRef<string | null>(null);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (activeTool === "none" || !mainRef.current || !mainChartRef.current || !candleSeriesRef.current) return;
    
    const chart = mainChartRef.current;
    const series = candleSeriesRef.current;
    const container = mainRef.current;
    const rect = container.getBoundingClientRect();
    
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const time = chart.timeScale().coordinateToTime(x);
    const price = series.coordinateToPrice(y);
    if (time === null || price === null) return;

    const snapped = getSnapPoint(Number(time), price);
    
    if (activeTool === "text") {
      const content = prompt("Digite seu texto:");
      if (content) {
        setDrawings(prev => [...prev, {
          id: Math.random().toString(36).substring(7),
          type: "text",
          points: [snapped],
          color: "#fff",
          text: content
        }]);
      }
      setActiveTool("none");
      return;
    }

    isDrawing.current = true;
    const id = Math.random().toString(36).substring(7);
    currentDrawingId.current = id;

    setDrawings(prev => [...prev, {
      id,
      type: activeTool,
      points: [snapped, snapped],
      color: activeTool === "fibonacci" ? "#ffeb3b" : activeTool === "long" ? "#26a69a" : activeTool === "short" ? "#ef5350" : "#00ff9c"
    }]);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDrawing.current || !currentDrawingId.current || !mainRef.current || !mainChartRef.current || !candleSeriesRef.current) return;

    const chart = mainChartRef.current;
    const series = candleSeriesRef.current;
    const container = mainRef.current;
    const rect = container.getBoundingClientRect();
    
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const time = chart.timeScale().coordinateToTime(x);
    const price = series.coordinateToPrice(y);
    if (time === null || price === null) return;
    const snapped = getSnapPoint(Number(time), price);

    setDrawings(prev => prev.map(d => {
      if (d.id !== currentDrawingId.current) return d;
      if (d.type === "brush") return { ...d, points: [...d.points, snapped] };
      return { ...d, points: [d.points[0], snapped] };
    }));
  };

  const handleMouseUp = () => {
    if (isDrawing.current) {
      isDrawing.current = false;
      currentDrawingId.current = null;
      if (activeTool !== "brush") {
        setActiveTool("none");
      }
    }
  };

  const handleSvgClick = (e: React.MouseEvent) => {
    if (activeTool !== "none") return;
    // Basic hit detection (this is complex in SVG, but we can use pointer-events on elements)
  };

  const handleDrawingClick = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedDrawingId(prev => prev === id ? null : id);
  };

  const sharedLayoutOptions = {
    background: { color: CHART_THEME.background },
    textColor: CHART_THEME.text,
  };

  const sharedGridOptions = {
    vertLines: { color: CHART_THEME.grid, style: LineStyle.Solid },
    horzLines: { color: CHART_THEME.grid, style: LineStyle.Solid },
  };

  useEffect(() => {
    if (!mainRef.current) return;

    // ── Main Chart ──
    const mainChart = createChart(mainRef.current, {
      layout: sharedLayoutOptions,
      grid: sharedGridOptions,
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: CHART_THEME.crosshair,
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: "#2a3142",
        },
        horzLine: {
          color: CHART_THEME.crosshair,
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: "#2a3142",
        },
      },
      rightPriceScale: {
        borderColor: CHART_THEME.border,
        textColor: CHART_THEME.text,
        scaleMargins: { top: 0.05, bottom: 0.1 },
      },
      timeScale: {
        ...sharedTimeScaleOptions,
        visible: false, // hidden on main — shown on bottom panels only
      },
      handleScroll: true,
      handleScale: true,
    });

    // Candlestick series
    const candleSeries = mainChart.addCandlestickSeries({
      upColor: "#26a69a",
      downColor: "#ef5350",
      borderUpColor: "#26a69a",
      borderDownColor: "#ef5350",
      wickUpColor: "#26a69a",
      wickDownColor: "#ef5350",
    });
    candleSeriesRef.current = candleSeries;

    // EMA series
    ema14Ref.current = mainChart.addLineSeries({ color: EMA_COLORS.ema14, lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    ema24Ref.current = mainChart.addLineSeries({ color: EMA_COLORS.ema24, lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    ema100Ref.current = mainChart.addLineSeries({ color: EMA_COLORS.ema100, lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    ema200Ref.current = mainChart.addLineSeries({ color: EMA_COLORS.ema200, lineWidth: 1, priceLineVisible: false, lastValueVisible: false });

    // Bollinger Bands
    bbUpperRef.current = mainChart.addLineSeries({ color: "rgba(33, 150, 243, 0.4)", lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false });
    bbLowerRef.current = mainChart.addLineSeries({ color: "rgba(33, 150, 243, 0.4)", lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false });
    bbMiddleRef.current = mainChart.addLineSeries({ color: "rgba(33, 150, 243, 0.2)", lineWidth: 1, priceLineVisible: false, lastValueVisible: false });

    // VWAP
    vwapRef.current = mainChart.addLineSeries({ color: "#ffeb3b", lineWidth: 2, priceLineVisible: false, lastValueVisible: true, title: "VWAP" });

    mainChartRef.current = mainChart;

    // Crosshair subscription for OHLC tooltip + Indicators
    mainChart.subscribeCrosshairMove((param) => {
      if (param.time && candleSeriesRef.current) {
        const data = param.seriesData.get(candleSeriesRef.current) as CandlestickData | undefined;
        if (data) setHoverOHLC({ o: data.open, h: data.high, l: data.low, c: data.close });

        // Update dynamic indicator values
        const indVals: any = {};
        if (ema14Ref.current) indVals.ema14 = param.seriesData.get(ema14Ref.current);
        if (ema24Ref.current) indVals.ema24 = param.seriesData.get(ema24Ref.current);
        if (ema100Ref.current) indVals.ema100 = param.seriesData.get(ema100Ref.current);
        if (ema200Ref.current) indVals.ema200 = param.seriesData.get(ema200Ref.current);
        if (rsiSeriesRef.current) indVals.rsi = param.seriesData.get(rsiSeriesRef.current);
        if (macdLineRef.current) indVals.macd = param.seriesData.get(macdLineRef.current);
        setCurrentIndValues(indVals);
      } else {
        setHoverOHLC(null);
        setCurrentIndValues(null);
      }
    });

    // ── RSI Chart ──
    if (rsiRef.current) {
      const rsiChart = createChart(rsiRef.current, {
        layout: sharedLayoutOptions,
        grid: sharedGridOptions,
        rightPriceScale: { borderColor: CHART_THEME.border, textColor: CHART_THEME.text, scaleMargins: { top: 0.05, bottom: 0.05 } },
        timeScale: { ...sharedTimeScaleOptions, visible: false },
        handleScroll: true,
        handleScale: true,
      });

      rsiSeriesRef.current = rsiChart.addLineSeries({ color: "#4fc3f7", lineWidth: 2, priceLineVisible: false, lastValueVisible: true });

      // RSI reference lines 70 & 30
      rsiSeriesRef.current.createPriceLine({ price: 70, color: "#ef5350", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "OB" });
      rsiSeriesRef.current.createPriceLine({ price: 30, color: "#26a69a", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "OS" });
      rsiSeriesRef.current.createPriceLine({ price: 50, color: "#888", lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: "" });

      rsiChartRef.current = rsiChart;
    }

    // ── MACD Chart ──
    if (macdRef.current) {
      const macdChart = createChart(macdRef.current, {
        layout: sharedLayoutOptions,
        grid: sharedGridOptions,
        rightPriceScale: { borderColor: CHART_THEME.border, textColor: CHART_THEME.text, scaleMargins: { top: 0.1, bottom: 0.1 } },
        timeScale: { ...sharedTimeScaleOptions, visible: false },
        handleScroll: true,
        handleScale: true,
      });

      macdHistRef.current = macdChart.addHistogramSeries({ color: "#26a69a", priceLineVisible: false, lastValueVisible: false });
      macdLineRef.current = macdChart.addLineSeries({ color: "#4fc3f7", lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
      macdSigRef.current = macdChart.addLineSeries({ color: "#f7c948", lineWidth: 2, priceLineVisible: false, lastValueVisible: false });

      macdChartRef.current = macdChart;
    }

    // ── Volume Chart ──
    if (volRef.current) {
      const volChart = createChart(volRef.current, {
        layout: sharedLayoutOptions,
        grid: sharedGridOptions,
        rightPriceScale: { borderColor: CHART_THEME.border, textColor: CHART_THEME.text, scaleMargins: { top: 0.2, bottom: 0.05 } },
        timeScale: { ...sharedTimeScaleOptions, visible: true },
        handleScroll: true,
        handleScale: true,
      });

      volSeriesRef.current = volChart.addHistogramSeries({ color: "#26a69a", priceLineVisible: false, lastValueVisible: false });
      volChartRef.current = volChart;
    }

    // ── Sync timescales (com flag anti-loop) ────────────────────────────────
    const charts = [mainChart, rsiChartRef.current, macdChartRef.current, volChartRef.current].filter(Boolean) as IChartApi[];

    // isSyncing flag prevents the infinite loop:
    // When A syncs B → B fires event → B would sync A → A fires event → loop
    let isSyncing = false;

    const syncCharts = (sourceChart: IChartApi) => {
      if (isSyncing) return; // break re-entrant loop
      const range = sourceChart.timeScale().getVisibleLogicalRange();
      if (!range) return;
      isSyncing = true;
      charts.forEach((c) => {
        if (c !== sourceChart) {
          c.timeScale().setVisibleLogicalRange(range);
        }
      });
      isSyncing = false;
    };

    charts.forEach((c) => {
      c.timeScale().subscribeVisibleLogicalRangeChange(() => syncCharts(c));
    });

    // ── ResizeObserver ───────────────────────────────────────────────────────
    const handleResize = () => {
      if (mainRef.current) mainChart.applyOptions({ width: mainRef.current.clientWidth });
      if (rsiRef.current && rsiChartRef.current) rsiChartRef.current.applyOptions({ width: rsiRef.current.clientWidth });
      if (macdRef.current && macdChartRef.current) macdChartRef.current.applyOptions({ width: macdRef.current.clientWidth });
      if (volRef.current && volChartRef.current) volChartRef.current.applyOptions({ width: volRef.current.clientWidth });
    };

    const resizeObserver = new ResizeObserver(handleResize);
    if (mainRef.current) resizeObserver.observe(mainRef.current.parentElement!);

    return () => {
      resizeObserver.disconnect();
      mainChart.remove();
      rsiChartRef.current?.remove();
      macdChartRef.current?.remove();
      volChartRef.current?.remove();
      mainChartRef.current = null;
      rsiChartRef.current = null;
      macdChartRef.current = null;
      volChartRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // mount only

  // Handle manual resize on fullscreen toggle
  useEffect(() => {
    if (mainChartRef.current && mainRef.current) {
      const handleResize = () => {
        const width = mainRef.current?.clientWidth || 0;
        const height = mainRef.current?.clientHeight || 0;
        mainChartRef.current?.applyOptions({ width, height });
        
        if (rsiChartRef.current && rsiRef.current) rsiChartRef.current.applyOptions({ width: rsiRef.current.clientWidth });
        if (macdChartRef.current && macdRef.current) macdChartRef.current.applyOptions({ width: macdRef.current.clientWidth });
        if (volChartRef.current && volRef.current) volChartRef.current.applyOptions({ width: volRef.current.clientWidth });
      };
      window.addEventListener('resize', handleResize);
      setTimeout(handleResize, 100);
      return () => window.removeEventListener('resize', handleResize);
    }
  }, [isFullscreen]);

  // ── Update data when chartData changes ──────────────────────────────────

  useEffect(() => {
    if (!candleSeriesRef.current || chartData.isLoading || chartData.candles.length === 0) return;
    const referencePrice = chartData.lastPrice ?? chartData.candles[chartData.candles.length - 1]?.close ?? initialPrice;
    const priceFormat = getChartPriceFormat(referencePrice);
    [
      candleSeriesRef.current,
      ema14Ref.current,
      ema24Ref.current,
      ema100Ref.current,
      ema200Ref.current,
      bbUpperRef.current,
      bbLowerRef.current,
      bbMiddleRef.current,
      vwapRef.current,
    ].forEach((series) => series?.applyOptions({ priceFormat }));

    const toCandle = (c: OHLCBar): CandlestickData => ({
      time: c.time as any,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    });

    const toLine = (p: IndicatorPoint): LineData => ({ time: p.time as any, value: p.value });

    // Detect if this is a full reload (interval changed or first load)
    const isFullReload = isFirstLoad.current || lastLoadedInterval.current !== interval;

    if (isFullReload) {
      // ── Full reload: setData all series + fitContent ──
      candleSeriesRef.current.setData(chartData.candles.map(toCandle));
      ema14Ref.current?.setData(chartData.ema14.map(toLine));
      ema24Ref.current?.setData(chartData.ema24.map(toLine));
      ema100Ref.current?.setData(chartData.ema100.map(toLine));
      ema200Ref.current?.setData(chartData.ema200.map(toLine));
      volSeriesRef.current?.setData(
        chartData.volume.map((v) => ({ time: v.time as any, value: v.value, color: v.color }))
      );
      rsiSeriesRef.current?.setData(chartData.rsiSeries.map(toLine));
      macdHistRef.current?.setData(
        chartData.macdHistogram.map((p) => ({
          time: p.time as any,
          value: p.value,
          color: p.value >= 0 ? "rgba(38,166,154,0.8)" : "rgba(239,83,80,0.8)",
        }))
      );
      macdLineRef.current?.setData(chartData.macdLine.map(toLine));
      macdSigRef.current?.setData(chartData.macdSignal.map(toLine));

      bbUpperRef.current?.setData(chartData.bbUpper.map(toLine));
      bbLowerRef.current?.setData(chartData.bbLower.map(toLine));
      bbMiddleRef.current?.setData(chartData.bbMiddle.map(toLine));
      vwapRef.current?.setData(chartData.vwap.map(toLine));

      // Only fitContent on full reload — never on WS updates
      mainChartRef.current?.timeScale().fitContent();

      isFirstLoad.current = false;
      lastLoadedInterval.current = interval;
    } else {
      // ── Incremental WS update: only update the LAST bar on each series ──
      // This does NOT reset the viewport/scroll position
      const lastCandle = chartData.candles[chartData.candles.length - 1];
      if (lastCandle) {
        candleSeriesRef.current.update(toCandle(lastCandle));
      }

      const lastVol = chartData.volume[chartData.volume.length - 1];
      if (lastVol) {
        volSeriesRef.current?.update({ time: lastVol.time as any, value: lastVol.value, color: lastVol.color });
      }

      const lastEma14 = chartData.ema14[chartData.ema14.length - 1];
      if (lastEma14) ema14Ref.current?.update(toLine(lastEma14));

      const lastEma24 = chartData.ema24[chartData.ema24.length - 1];
      if (lastEma24) ema24Ref.current?.update(toLine(lastEma24));

      const lastEma100 = chartData.ema100[chartData.ema100.length - 1];
      if (lastEma100) ema100Ref.current?.update(toLine(lastEma100));

      const lastEma200 = chartData.ema200[chartData.ema200.length - 1];
      if (lastEma200) ema200Ref.current?.update(toLine(lastEma200));

      const lastRsi = chartData.rsiSeries[chartData.rsiSeries.length - 1];
      if (lastRsi) rsiSeriesRef.current?.update(toLine(lastRsi));

      const lastMacdLine = chartData.macdLine[chartData.macdLine.length - 1];
      if (lastMacdLine) macdLineRef.current?.update(toLine(lastMacdLine));

      const lastMacdSig = chartData.macdSignal[chartData.macdSignal.length - 1];
      if (lastMacdSig) macdSigRef.current?.update(toLine(lastMacdSig));

      const lastBBUpper = chartData.bbUpper[chartData.bbUpper.length - 1];
      if (lastBBUpper) bbUpperRef.current?.update(toLine(lastBBUpper));

      const lastBBLower = chartData.bbLower[chartData.bbLower.length - 1];
      if (lastBBLower) bbLowerRef.current?.update(toLine(lastBBLower));

      const lastBBMiddle = chartData.bbMiddle[chartData.bbMiddle.length - 1];
      if (lastBBMiddle) bbMiddleRef.current?.update(toLine(lastBBMiddle));

      const lastVWAP = chartData.vwap[chartData.vwap.length - 1];
      if (lastVWAP) vwapRef.current?.update(toLine(lastVWAP));

      const lastHist = chartData.macdHistogram[chartData.macdHistogram.length - 1];
      if (lastHist) {
        macdHistRef.current?.update({
          time: lastHist.time as any,
          value: lastHist.value,
          color: lastHist.value >= 0 ? "rgba(38,166,154,0.8)" : "rgba(239,83,80,0.8)",
        });
      }
    }
  }, [chartData, interval]);

  // ── AI Analysis Logic (Leitura Automática) ────────────────────────────────
  useEffect(() => {
    if (!isAutoReading || chartData.isLoading) {
      setAiInsights([]);
      return;
    }

    const insights: string[] = [];
    const lastPrice = chartData.lastPrice;
    const rsi = chartData.rsiSeries[chartData.rsiSeries.length - 1]?.value;
    const ema14 = chartData.ema14[chartData.ema14.length - 1]?.value;
    const ema200 = chartData.ema200[chartData.ema200.length - 1]?.value;

    if (rsi > 70) insights.push("⚠️ RSI > 70: Ativo em região de sobrecompra. Risco de correção alto.");
    if (rsi < 30) insights.push("✅ RSI < 30: Ativo em região de sobrevenda. Oportunidade de repique.");
    
    if (lastPrice && ema200) {
      if (lastPrice > ema200) insights.push("📈 Preço acima da EMA200: Tendência de alta institucional confirmada.");
      else insights.push("📉 Preço abaixo da EMA200: Tendência de baixa macro. Cuidado com compras.");
    }

    if (ema14 && lastPrice) {
      if (lastPrice > ema14) insights.push("⚡ Momentum de curto prazo forte (acima da EMA14).");
    }

    // Include backend analysis if available
    if (analysis) {
      if (analysis.bullishConditions && lastPrice > (ema200 || 0)) {
        insights.push(`🎯 Alvo Alpha: ${analysis.bullishConditions.split('.')[0]}.`);
      }
    }

    setAiInsights(insights);
  }, [isAutoReading, chartData, analysis]);

  // ── Smart Money Layers Rendering ──────────────────────────────────────────
  useEffect(() => {
    if (!mainChartRef.current || !candleSeriesRef.current || !analysis?.smartMoneyData) return;

    // Clear old layers
    liqSeriesRefs.current.forEach(l => candleSeriesRef.current?.removePriceLine(l));
    liqSeriesRefs.current = [];
    
    // We'll use price lines for Liquidity Zones
    const numericPrice = (value: any) => {
      const n = Number(value);
      return Number.isFinite(n) ? n : null;
    };

    if (showLiquidity) {
      const zones = (analysis.smartMoneyData.liquidityZones || []).slice(0, 5);
      zones.forEach((z: any) => {
        const price = numericPrice(z.price);
        if (price == null) return;
        const pl = candleSeriesRef.current?.createPriceLine({
          price,
          color: z.type === 'high_liq' ? "rgba(239, 83, 80, 0.5)" : "rgba(33, 150, 243, 0.5)",
          lineWidth: z.strength === 'HIGH' ? 2 : 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `Liq ${z.strength}`
        });
        if (pl) liqSeriesRefs.current.push(pl);
      });
    }

    // Order Blocks and FVGs (Simplified as price lines for now to avoid complexity)
    // In a real scenario, we'd use a separate series or custom drawings
    obSeriesRefs.current.forEach(l => candleSeriesRef.current?.removePriceLine(l));
    obSeriesRefs.current = [];
    if (showOrderBlocks) {
      const obs = (analysis.smartMoneyData.orderBlocks || []).slice(0, 3);
      obs.forEach((ob: any) => {
        const price = numericPrice(ob.midpoint ?? ob.price);
        if (price == null) return;
        const pl = candleSeriesRef.current?.createPriceLine({
          price,
          color: ob.type === 'bullish' ? "rgba(38, 166, 154, 0.8)" : "rgba(239, 83, 80, 0.8)",
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: `OB ${ob.type === 'bullish' ? 'Bull' : 'Bear'}`
        });
        if (pl) obSeriesRefs.current.push(pl);
      });
    }

    fvgSeriesRefs.current.forEach(l => candleSeriesRef.current?.removePriceLine(l));
    fvgSeriesRefs.current = [];
    if (showFVG) {
      const parseGap = (fvg: any) => {
        const top = numericPrice(fvg.top);
        const bottom = numericPrice(fvg.bottom);
        if (top != null && bottom != null) return { top: Math.max(top, bottom), bottom: Math.min(top, bottom) };
        const nums = String(fvg.gap || '').match(/-?\d+(?:\.\d+)?/g)?.map(Number).filter(Number.isFinite) || [];
        if (nums.length >= 2) return { top: Math.max(nums[0], nums[1]), bottom: Math.min(nums[0], nums[1]) };
        return null;
      };

      const fvgs = (analysis.smartMoneyData.fvgs || []).slice(0, 2);
      fvgs.forEach((fvg: any) => {
        const gap = parseGap(fvg);
        if (!gap) return;
        [gap.top, gap.bottom].forEach((price) => {
          const pl = candleSeriesRef.current?.createPriceLine({
            price,
            color: fvg.type === 'bullish' ? "rgba(34, 197, 94, 0.45)" : "rgba(239, 68, 68, 0.45)",
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: false,
            title: `FVG ${fvg.type || ''}`
          });
          if (pl) fvgSeriesRefs.current.push(pl);
        });
      });
    }

  }, [analysis, showLiquidity, showOrderBlocks, showFVG]);

  // ── Toggle EMA visibility ────────────────────────────────────────────────

  useEffect(() => {
    ema14Ref.current?.applyOptions({ visible: showEMA14 });
  }, [showEMA14]);

  useEffect(() => {
    ema24Ref.current?.applyOptions({ visible: showEMA24 });
  }, [showEMA24]);

  useEffect(() => {
    ema100Ref.current?.applyOptions({ visible: showEMA100 });
  }, [showEMA100]);

  useEffect(() => {
    ema200Ref.current?.applyOptions({ visible: showEMA200 });
  }, [showEMA200]);

  useEffect(() => {
    bbUpperRef.current?.applyOptions({ visible: showBB });
    bbLowerRef.current?.applyOptions({ visible: showBB });
    bbMiddleRef.current?.applyOptions({ visible: showBB });
  }, [showBB]);

  useEffect(() => {
    vwapRef.current?.applyOptions({ visible: showVWAP });
  }, [showVWAP]);

  // ── Trade Markers ────────────────────────────────────────────────────────
  useEffect(() => {
    if (!candleSeriesRef.current) return;

    if (entryLineRef.current) { candleSeriesRef.current.removePriceLine(entryLineRef.current); entryLineRef.current = null; }
    if (tpLineRef.current) { candleSeriesRef.current.removePriceLine(tpLineRef.current); tpLineRef.current = null; }
    if (tp2LineRef.current) { candleSeriesRef.current.removePriceLine(tp2LineRef.current); tp2LineRef.current = null; }
    if (tp3LineRef.current) { candleSeriesRef.current.removePriceLine(tp3LineRef.current); tp3LineRef.current = null; }
    if (slLineRef.current) { candleSeriesRef.current.removePriceLine(slLineRef.current); slLineRef.current = null; }
    if (cockpitBuyZoneRef.current) { candleSeriesRef.current.removePriceLine(cockpitBuyZoneRef.current); cockpitBuyZoneRef.current = null; }
    if (cockpitSellZoneRef.current) { candleSeriesRef.current.removePriceLine(cockpitSellZoneRef.current); cockpitSellZoneRef.current = null; }
    if (cockpitEntryMarkerRef.current) { candleSeriesRef.current.removePriceLine(cockpitEntryMarkerRef.current); cockpitEntryMarkerRef.current = null; }
    
    if (entryPrice && entryPrice > 0) {
      entryLineRef.current = candleSeriesRef.current.createPriceLine({
        price: entryPrice,
        color: "#1f6feb",
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: "ENTRADA PLANEJADA",
      });
    }

    if (takeProfit && takeProfit > 0) {
      tpLineRef.current = candleSeriesRef.current.createPriceLine({
        price: takeProfit,
        color: "#26a69a",
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "ALVO 1",
      });
    }

    if (takeProfit2 && takeProfit2 > 0) {
      tp2LineRef.current = candleSeriesRef.current.createPriceLine({
        price: takeProfit2,
        color: "#00c17c",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "ALVO 2",
      });
    }

    if (takeProfit3 && takeProfit3 > 0) {
      tp3LineRef.current = candleSeriesRef.current.createPriceLine({
        price: takeProfit3,
        color: "#54d39a",
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: "ALVO 3",
      });
    }

    if (stopLoss && stopLoss > 0) {
      slLineRef.current = candleSeriesRef.current.createPriceLine({
        price: stopLoss,
        color: "#ef5350",
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "STOP LOSS",
      });
    }

    // ── Cockpit Zones & Entry ──
    if (analysis?.cockpit) {
      const { zones, tradePlan } = analysis.cockpit;

      // Buy Zone (using midpoint)
      if (zones.buyZone.range) {
        const parts = zones.buyZone.range.split(' – ').map((p: string) => parseFloat(p.replace(/[^0-9.]/g, '')));
        if (parts.length === 2) {
          const mid = (parts[0] + parts[1]) / 2;
          cockpitBuyZoneRef.current = candleSeriesRef.current.createPriceLine({
            price: mid,
            color: "rgba(34, 197, 94, 0.4)",
            lineWidth: 10, // Thick to simulate a zone
            lineStyle: LineStyle.Solid,
            axisLabelVisible: true,
            title: "ZONA COMPRA",
          });
        }
      }

      // Sell Zone (using midpoint)
      if (zones.sellZone.range) {
        const parts = zones.sellZone.range.split(' – ').map((p: string) => parseFloat(p.replace(/[^0-9.]/g, '')));
        if (parts.length === 2) {
          const mid = (parts[0] + parts[1]) / 2;
          cockpitSellZoneRef.current = candleSeriesRef.current.createPriceLine({
            price: mid,
            color: "rgba(239, 68, 68, 0.4)",
            lineWidth: 10,
            lineStyle: LineStyle.Solid,
            axisLabelVisible: true,
            title: "ZONA VENDA",
          });
        }
      }

      // Ideal Entry Marker
      if (tradePlan.idealEntry) {
        const entryPriceVal = parseFloat(tradePlan.idealEntry.replace(/[^0-9.]/g, ''));
        if (entryPriceVal > 0) {
          cockpitEntryMarkerRef.current = candleSeriesRef.current.createPriceLine({
            price: entryPriceVal,
            color: "#00ff9c",
            lineWidth: 2,
            lineStyle: LineStyle.Solid,
            axisLabelVisible: true,
            title: "ENTRADA ALPHA",
          });
        }
      }
    }
  }, [entryPrice, takeProfit, takeProfit2, takeProfit3, stopLoss, analysis]);

  // ── POC Visualization ──────────────────────────────────────────────────
  useEffect(() => {
    if (!candleSeriesRef.current) return;

    // Remove old POC line
    if (pocLineRef.current) {
      candleSeriesRef.current.removePriceLine(pocLineRef.current);
      pocLineRef.current = null;
    }

    if (analysis?.volumeProfile?.poc) {
      const pocPrice = analysis.volumeProfile.poc;
      pocLineRef.current = candleSeriesRef.current.createPriceLine({
        price: pocPrice,
        color: "#ab47bc", // Purple for Institutional POC
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: "POC INST",
      });
    }
  }, [analysis]);

  // ── Liquidation Markers ──────────────────────────────────────────────────
  useEffect(() => {
    if (!candleSeriesRef.current || !showLiquidations) {
      if (candleSeriesRef.current) candleSeriesRef.current.setMarkers([]);
      return;
    }

    const markers: SeriesMarker<Time>[] = (chartData.liquidations || []).map(liq => ({
      time: liq.time as Time,
      position: liq.side === "SELL" ? "aboveBar" : "belowBar",
      color: liq.side === "SELL" ? "#ef5350" : "#26a69a",
      shape: liq.side === "SELL" ? "arrowDown" : "arrowUp",
      text: liq.usdValue >= 100000 ? `LIQ $${(liq.usdValue / 1000).toFixed(0)}k` : "",
      size: liq.usdValue >= 1000000 ? 2 : 1,
    }));

    candleSeriesRef.current.setMarkers(markers);
  }, [chartData.liquidations, showLiquidations]);

  // ── Reset first-load flag on interval or symbol change (triggers full reload + fitContent) ──
  useEffect(() => {
    isFirstLoad.current = true;
    // Trigger a resize to ensure container is ready
    if (mainChartRef.current) {
      setTimeout(() => {
        mainChartRef.current?.timeScale().fitContent();
      }, 100);
    }
  }, [interval, symbol]);

  // ── Drawing tools helpers ────────────────────────────────────────────────

  const handleToolClick = (tool: DrawingTool) => {
    setActiveTool((prev) => (prev === tool ? "none" : tool));
  };

  const removeDrawing = (id: string) => {
    setDrawings((prev) => prev.filter((d) => d.id !== id));
  };

  // ─── Render ───────────────────────────────────────────────────────────────

  const displaySymbol = symbol.includes("/") ? symbol : symbol.replace(/USDT$/, "") + "/USDT";
  const priceColor = (chartData.lastChange ?? 0) >= 0 ? "#26a69a" : "#ef5350";

  if (isMobile) {
    return (
      <div className={cn(
        "flex flex-col w-full transition-all duration-300",
        isFullscreen ? "fixed inset-0 z-[9999] h-[100dvh] bg-[#080b0f]" : "h-full min-h-[350px]"
      )} style={{ background: CHART_THEME.background }}>
        {/* Compact Mobile Top Bar */}
        <div className="flex items-center justify-between px-3 py-2 border-b border-white/5">
           <div className="flex items-center gap-2">
             <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">{interval}</span>
             <div className="w-1 h-1 rounded-full bg-white/10" />
             <span className={cn("text-xs font-black number-mono", chartData.isConnected ? "text-success" : "text-warning")}>
                {formatPrice(chartData.lastPrice ?? initialPrice)}
             </span>
           </div>
           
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
          </button>

           {chartData.isLoading && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0d1117]/80">
                <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              </div>
           )}
           <div ref={mainRef} className="w-full h-full" />
        </div>
        
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  return (
    <div className={cn(
      "flex flex-col w-full transition-all duration-300",
      isFullscreen ? "fixed inset-0 z-[9999] h-[100dvh] rounded-none" : "rounded-lg overflow-hidden border"
    )} style={{ background: CHART_THEME.background, border: isFullscreen ? 'none' : `1px solid ${CHART_THEME.border}` }}>

      {/* ── Top Bar ─────────────────────────────────────────────────────────── */}
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "8px", padding: "10px 14px", borderBottom: `1px solid ${CHART_THEME.border}`, background: "#0d1117" }}>
        {/* Symbol + price */}
        <div style={{ display: "flex", alignItems: "baseline", gap: "8px", marginRight: "8px" }}>
          <span style={{ fontWeight: 700, fontSize: "15px", color: "#e6edf3", letterSpacing: "0.5px" }}>{displaySymbol}</span>
          <span style={{ fontWeight: 600, fontSize: "17px", color: priceColor, fontVariantNumeric: "tabular-nums" }}>
            {formatPrice(chartData.lastPrice ?? initialPrice)}
          </span>
          {chartData.lastChange != null && (
            <span style={{ fontSize: "12px", color: priceColor, fontWeight: 500 }}>
              {chartData.lastChange >= 0 ? "+" : ""}{chartData.lastChange.toFixed(2)}%
            </span>
          )}
        </div>

        {/* Connection status */}
        <div style={{ display: "flex", alignItems: "center", gap: "4px", marginRight: "8px" }}>
          <div style={{ width: "6px", height: "6px", borderRadius: "50%", background: chartData.isConnected ? "#26a69a" : chartData.isLoading ? "#f7c948" : "#555" }} />
          <span style={{ fontSize: "10px", color: "#6e7681" }}>
            {chartData.isConnected ? "Em tempo real" : chartData.isLoading ? "Carregando..." : "Desconectado"}
          </span>
        </div>

        {/* Timeframe selector */}
        <div style={{ display: "flex", gap: "3px", flexWrap: "wrap", background: "rgba(255,255,255,0.03)", padding: "3px", borderRadius: "8px", border: "1px solid rgba(255,255,255,0.05)" }}>
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf.value}
              onClick={() => setInterval(tf.value)}
              style={{
                padding: "4px 10px",
                borderRadius: "6px",
                fontSize: "11px",
                fontWeight: 700,
                cursor: "pointer",
                border: "none",
                background: interval === tf.value ? "#1f6feb" : "transparent",
                color: interval === tf.value ? "#fff" : "#64748b",
                transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
                textTransform: "uppercase",
              }}
            >
              {tf.label}
            </button>
          ))}
        </div>

        {/* AI Auto Reading Toggle */}
        <button
          onClick={() => setIsAutoReading(!isAutoReading)}
          className={cn(
            "flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-all animate-pulse-slow",
            isAutoReading ? "bg-primary/20 border-primary text-primary shadow-[0_0_15px_rgba(0,255,156,0.3)]" : "bg-white/5 border-white/10 text-white/40"
          )}
        >
          <Brain size={14} className={isAutoReading ? "animate-bounce" : ""} />
          <span className="text-[10px] font-black uppercase tracking-widest">Leitura Automática</span>
        </button>

        {/* Spacer */}
        <div style={{ flex: 1 }} />

        {/* EMA Toggles with 👁 icon */}
        <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", alignItems: "center" }}>
          {[
            { key: "ema14", label: "14", color: EMA_COLORS.ema14, value: showEMA14, set: setShowEMA14 },
            { key: "ema24", label: "24", color: EMA_COLORS.ema24, value: showEMA24, set: setShowEMA24 },
            { key: "ema100", label: "100", color: EMA_COLORS.ema100, value: showEMA100, set: setShowEMA100 },
            { key: "ema200", label: "200", color: EMA_COLORS.ema200, value: showEMA200, set: setShowEMA200 },
          ].map((ema) => (
            <button
              key={ema.key}
              onClick={() => ema.set(!ema.value)}
              className={cn(
                "flex items-center gap-1.5 px-2 py-1 rounded-md border transition-all",
                ema.value ? "bg-white/5 border-white/20 text-white" : "opacity-30 grayscale border-transparent"
              )}
            >
              <div style={{ width: "8px", height: "2px", background: ema.color }} />
              <span className="text-[9px] font-bold">EMA{ema.label}</span>
              {ema.value ? <Eye size={10} /> : <EyeOff size={10} />}
            </button>
          ))}
        </div>
      </div>

      {/* ── Toolbar Superior (Fixa e Estabilizada) ────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-2 bg-[#0d1117] border-b border-white/5 min-h-[52px] max-h-[52px] overflow-hidden">
        <div className="flex items-center gap-1 bg-black/40 p-1 rounded-lg">
          {[
            { label: "LIQ", value: showLiquidity, set: setShowLiquidity, tip: "Zonas de Liquidez SMC" },
            { label: "OB", value: showOrderBlocks, set: setShowOrderBlocks, tip: "Order Blocks" },
            { label: "FVG", value: showFVG, set: setShowFVG, tip: "Fair Value Gaps" },
            { label: "BOS", value: showStructure, set: setShowStructure, tip: "Estrutura (BOS/CHoCH)" },
          ].map((s) => (
            <button
              key={s.label}
              onClick={() => s.set(!s.value)}
              title={s.tip}
              className={cn(
                "px-2 py-1 rounded text-[9px] font-black transition-all",
                s.value ? "bg-primary text-black" : "bg-transparent text-white/20 hover:text-white/40"
              )}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="w-[1px] h-4 bg-white/10 mx-1" />

        <div className="flex items-center gap-1.5 p-1 bg-black/40 rounded-lg">
          {[
            { tool: "trendline" as DrawingTool, icon: MousePointer2, label: "Linha de tendencia" },
            { tool: "hline" as DrawingTool, icon: MoveHorizontal, label: "Linha horizontal" },
            { tool: "rectangle" as DrawingTool, icon: Box, label: "Zona de preco" },
            { tool: "fibonacci" as DrawingTool, icon: GitCommit, label: "Fibonacci" },
            { tool: "brush" as DrawingTool, icon: Pencil, label: "Desenho livre" },
            { tool: "text" as DrawingTool, icon: Baseline, label: "Texto" },
            { tool: "long" as DrawingTool, icon: TrendingUp, label: "Risco e retorno de compra" },
            { tool: "short" as DrawingTool, icon: TrendingDown, label: "Risco e retorno de venda" },
          ].map((t) => (
            <button
              key={t.tool}
              onClick={() => handleToolClick(t.tool)}
              className={cn(
                "p-1.5 rounded transition-all",
                activeTool === t.tool ? "bg-primary text-black" : "text-white/40 hover:text-white"
              )}
              title={t.label}
            >
              <t.icon size={14} />
            </button>
          ))}
          <div className="w-[1px] h-4 bg-white/10 mx-1" />
          <button 
            onClick={() => setIsMagnetActive(!isMagnetActive)}
            className={cn("p-1.5 rounded transition-all", isMagnetActive ? "text-primary" : "text-white/20")}
            title="Imã de preço"
          >
            <Sparkles size={14} />
          </button>
          <div style={{ display: "flex", gap: "4px" }}>
            {selectedDrawingId && (
              <button 
                onClick={() => { removeDrawing(selectedDrawingId); setSelectedDrawingId(null); }} 
                className="p-1.5 rounded bg-destructive/20 text-destructive border border-destructive/30 animate-in fade-in zoom-in"
                title="Excluir desenho selecionado"
              >
                <Trash2 size={14} />
              </button>
            )}
            <button onClick={() => setDrawings([])} title="Limpar desenhos" style={{ background: "transparent", border: "none", color: "#8b949e", cursor: "pointer", padding: "4px" }}>
              <Eraser size={16} />
            </button>
            <button onClick={() => setIsFullscreen(!isFullscreen)} title={isFullscreen ? "Sair da Tela Cheia" : "Expandir Gráfico"} style={{ background: "#21262d", border: "1px solid #30363d", borderRadius: "6px", color: "#e6edf3", cursor: "pointer", padding: "4px 8px", display: "flex", alignItems: "center", gap: "4px", fontSize: "12px", fontWeight: 600 }}>
              {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              {isFullscreen ? "Sair" : "Expandir"}
            </button>
          </div>
        </div>

        {/* OHLC Hover display - Travado para não empurrar layout */}
        {hoverOHLC && (
          <div className="ml-auto hidden sm:flex gap-3 text-[10px] number-mono font-bold min-w-[200px] justify-end">
            <span className="text-white/40">O <span className="text-white">{formatPrice(hoverOHLC.o)}</span></span>
            <span className="text-white/40">H <span className="text-success">{formatPrice(hoverOHLC.h)}</span></span>
            <span className="text-white/40">L <span className="text-destructive">{formatPrice(hoverOHLC.l)}</span></span>
            <span className="text-white/40">C <span className={hoverOHLC.c >= hoverOHLC.o ? "text-success" : "text-destructive"}>{formatPrice(hoverOHLC.c)}</span></span>
          </div>
        )}
      </div>

      {/* ── Main Candlestick Chart ─────────────────────────────────────────── */}
      <div style={{ position: "relative" }}>
        {/* AI Insight Balloons Overlay */}
        {isAutoReading && aiInsights.length > 0 && (
          <div className="absolute top-4 left-4 z-50 flex flex-col gap-2 pointer-events-none">
            {aiInsights.map((insight, idx) => (
              <div 
                key={idx}
                className="glass-premium px-3 py-2 border-l-4 border-l-primary flex items-center gap-2 animate-slide-in-right shadow-2xl"
                style={{ animationDelay: `${idx * 150}ms` }}
              >
                <Sparkles size={12} className="text-primary shrink-0" />
                <p className="text-[10px] font-bold text-white leading-tight drop-shadow-md">{insight}</p>
              </div>
            ))}
          </div>
        )}

        {chartData.isLoading && (
          <div style={{
            position: "absolute", inset: 0, zIndex: 10,
            display: "flex", alignItems: "center", justifyContent: "center",
            background: "rgba(13,17,23,0.85)",
          }}>
            <div style={{ textAlign: "center" }}>
              <div style={{ width: "28px", height: "28px", border: "3px solid #1f6feb", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite", margin: "0 auto 8px" }} />
              <span style={{ color: "#8b949e", fontSize: "12px" }}>Carregando candles...</span>
            </div>
          </div>
        )}

        {/* SVG Drawing Layer */}
        <svg 
          ref={svgRef} 
          className={cn(
            "absolute inset-0 z-30 w-full h-full",
            activeTool === "none" ? "pointer-events-auto" : "pointer-events-none"
          )}
          onClick={handleSvgClick}
        >
          {drawings.map(d => {
            if (!mainChartRef.current || !candleSeriesRef.current) return null;
            const timeScale = mainChartRef.current.timeScale();
            const priceScale = candleSeriesRef.current;
            const coords = d.points.map(p => ({
              x: timeScale.timeToCoordinate(p.time as any),
              y: priceScale.priceToCoordinate(p.price)
            })).filter(c => c.x !== null && c.y !== null);

            if (coords.length < 1) return null;
            const isSelected = selectedDrawingId === d.id;

            const commonProps = {
              onClick: (e: any) => handleDrawingClick(d.id, e),
              style: { cursor: activeTool === "none" ? "pointer" : "crosshair" },
              className: cn("transition-all duration-200", isSelected ? "filter drop-shadow-[0_0_5px_rgba(0,255,156,0.5)]" : "")
            };

            if (d.type === "trendline" && coords.length >= 2) return <line key={d.id} x1={coords[0].x} y1={coords[0].y} x2={coords[1].x} y2={coords[1].y} stroke={d.color} strokeWidth={isSelected ? "3" : "2"} strokeDasharray={isSelected ? "" : "4 2"} {...commonProps} />;
            
            if (d.type === "rectangle" && coords.length >= 2) {
              const x = Math.min(coords[0].x!, coords[1].x!), y = Math.min(coords[0].y!, coords[1].y!);
              const w = Math.abs(coords[0].x! - coords[1].x!), h = Math.abs(coords[0].y! - coords[1].y!);
              return <rect key={d.id} x={x} y={y} width={w} height={h} fill={d.color + (isSelected ? "40" : "20")} stroke={d.color} strokeWidth={isSelected ? "2" : "1"} {...commonProps} />;
            }

            if (d.type === "long" || d.type === "short") {
               if (coords.length < 2) return null;
               const entryY = coords[0].y!;
               const targetY = coords[1].y!;
               const stopY = entryY + (entryY - targetY) * 0.5; // Calculado
               const x1 = coords[0].x!;
               const x2 = coords[1].x!;
               const width = Math.abs(x2 - x1) || 100;
               const isLong = d.type === "long";
               
               const profitColor = "rgba(38, 166, 154, 0.3)";
               const lossColor = "rgba(239, 83, 80, 0.3)";

               const topY = isLong ? Math.min(entryY, targetY) : Math.min(entryY, stopY);
               const midY = entryY;
               const botY = isLong ? Math.max(entryY, stopY) : Math.max(entryY, targetY);

               return (
                 <g key={d.id} {...commonProps}>
                    {/* Profit Zone */}
                    <rect 
                      x={Math.min(x1, x2)} y={isLong ? targetY : entryY} 
                      width={width} height={Math.abs(targetY - entryY)} 
                      fill={profitColor} stroke="rgba(38,166,154,0.5)" 
                    />
                    {/* Loss Zone */}
                    <rect 
                      x={Math.min(x1, x2)} y={isLong ? entryY : stopY} 
                      width={width} height={Math.abs(stopY - entryY)} 
                      fill={lossColor} stroke="rgba(239,83,80,0.5)" 
                    />
                    {/* Entry Line */}
                    <line x1={Math.min(x1, x2)} y1={entryY} x2={Math.max(x1, x2)} y2={entryY} stroke="#fff" strokeWidth="1" strokeDasharray="2 2" />
                    <text x={Math.min(x1, x2) + 5} y={isLong ? targetY + 15 : targetY - 5} fill="#fff" fontSize="9" className="font-bold">
                      R:R {(Math.abs(targetY - entryY) / Math.abs(stopY - entryY)).toFixed(2)}
                    </text>
                 </g>
               );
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
              return (
                <g key={d.id} {...commonProps}>
                  {levels.map((lvl, idx) => {
                    const price = p1 + diff * lvl.l;
                    const y = priceScale.priceToCoordinate(price);
                    if (y === null) return null;
                    
                    const nextLvl = levels[idx + 1];
                    let zone = null;
                    if (nextLvl) {
                      const nextY = priceScale.priceToCoordinate(p1 + diff * nextLvl.l);
                      if (nextY !== null) {
                        zone = <rect x="0" y={Math.min(y, nextY)} width="100%" height={Math.abs(y - nextY)} fill={lvl.color} opacity="0.1" />;
                      }
                    }

                    return (
                      <g key={`${d.id}-${lvl.l}`}>
                        {zone}
                        <line x1="0" y1={y} x2="100%" y2={y} stroke={lvl.color} strokeWidth="1" strokeDasharray={lvl.l === 0.618 ? "" : "4 2"} opacity="0.6" />
                        <text x="8" y={y - 3} fill={lvl.color} fontSize="9" className="font-bold">
                          {lvl.l === 0.618 ? "GOLDEN " : ""}{lvl.l.toFixed(3)} ({formatPrice(price)})
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            }
            if (d.type === "brush") return <path key={d.id} d={coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x} ${c.y}`).join(" ")} fill="none" stroke={d.color} strokeWidth="2" strokeLinecap="round" {...commonProps} />;
            if (d.type === "hline") return <line key={d.id} x1="0" y1={coords[0].y} x2="100%" y2={coords[0].y} stroke={d.color} strokeWidth="1" strokeDasharray="10 5" {...commonProps} />;
            if (d.type === "text" && d.text) return <text key={d.id} x={coords[0].x} y={coords[0].y} fill={d.color} fontSize="12" className="font-bold select-none" {...commonProps}>{d.text}</text>;
            return null;
          })}
        </svg>

        {/* Interaction Overlay */}
        <div 
          className={cn("absolute inset-0 z-40", activeTool === "none" ? "pointer-events-none" : "pointer-events-auto cursor-crosshair")}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
        />

        <div ref={mainRef} style={{ width: "100%", height: "380px" }} />
        
        {/* Dynamic Legend Overlays */}
        <div className="absolute top-2 left-4 z-50 flex flex-col gap-1 pointer-events-none">
          {currentIndValues ? (
            <>
              <div className="flex gap-2 bg-black/60 p-1.5 rounded-lg border border-white/5 backdrop-blur-sm">
                <span className="text-[9px] font-bold text-[#facc15]">EMA14: {formatPrice(Number(currentIndValues.ema14?.value || 0))}</span>
                <span className="text-[9px] font-bold text-[#fb923c]">EMA24: {formatPrice(Number(currentIndValues.ema24?.value || 0))}</span>
                <span className="text-[9px] font-bold text-[#3b82f6]">EMA100: {formatPrice(Number(currentIndValues.ema100?.value || 0))}</span>
                <span className="text-[9px] font-bold text-[#ef4444]">EMA200: {formatPrice(Number(currentIndValues.ema200?.value || 0))}</span>
              </div>
              <div className="flex gap-2 bg-black/60 p-1.5 rounded-lg border border-white/5 backdrop-blur-sm">
                <span className="text-[9px] font-bold text-[#a855f7]">RSI: {Number(currentIndValues.rsi?.value || 0).toFixed(2)}</span>
                <span className="text-[9px] font-bold text-[#3b82f6]">MACD: {Number(currentIndValues.macd?.value || 0).toFixed(4)}</span>
              </div>
            </>
          ) : (
            <div className="flex gap-2 bg-black/40 p-1.5 rounded border border-gray-800">
              <span className="text-[9px] font-bold text-gray-500 uppercase tracking-widest">Aguardando dados...</span>
            </div>
          )}
        </div>
      </div>

      {/* ── RSI Panel ─────────────────────────────────────────────────────── */}
      {showRSI && (
        <div style={{ borderTop: `1px solid ${CHART_THEME.border}` }}>
          <div style={{ padding: "4px 14px", display: "flex", alignItems: "center", gap: "8px", background: "#0d1117" }}>
            <span style={{ fontSize: "10px", fontWeight: 700, color: "#4fc3f7", letterSpacing: "0.5px" }}>RSI (14)</span>
          </div>
          <div ref={rsiRef} style={{ width: "100%", height: "100px" }} />
        </div>
      )}

      {/* ── MACD Panel ────────────────────────────────────────────────────── */}
      {showMACD && (
        <div style={{ borderTop: `1px solid ${CHART_THEME.border}` }}>
          <div style={{ padding: "4px 14px", display: "flex", alignItems: "center", gap: "12px", background: "#0d1117" }}>
            <span style={{ fontSize: "10px", fontWeight: 700, color: "#8b949e", letterSpacing: "0.5px" }}>MACD (12, 26, 9)</span>
            <span style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "10px", color: "#4fc3f7" }}>
              <span style={{ width: "12px", height: "2px", background: "#4fc3f7", display: "inline-block" }} /> MACD
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "10px", color: "#f7c948" }}>
              <span style={{ width: "12px", height: "2px", background: "#f7c948", display: "inline-block" }} /> Signal
            </span>
          </div>
          <div ref={macdRef} style={{ width: "100%", height: "100px" }} />
        </div>
      )}

      {/* ── Volume Panel ──────────────────────────────────────────────────── */}
      {showVolume && (
        <div style={{ borderTop: `1px solid ${CHART_THEME.border}` }}>
          <div style={{ padding: "4px 14px", background: "#0d1117" }}>
            <span style={{ fontSize: "10px", fontWeight: 700, color: "#8b949e", letterSpacing: "0.5px" }}>VOLUME</span>
          </div>
          <div ref={volRef} style={{ width: "100%", height: "80px" }} />
        </div>
      )}

      {/* Spinner keyframe */}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
