import { useEffect, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  createChart,
  type IChartApi,
  type ISeriesApi,
  type CandlestickData,
  type LineData,
  type HistogramData,
  type LineWidth,
  type SeriesMarker,
  type Time,
  type IPriceLine,
  CrosshairMode,
  LineStyle,
} from "lightweight-charts";
import type { SupportedMarketType } from "@/lib/exchange-hub-api";
import type { OfficialChartAnalysis, SmartMoneyChartData } from '@/lib/chart-types';
import { IndicatorProvenance } from './IndicatorProvenance';
import { AuxiliaryOpinion } from './AuxiliaryOpinion';
import { officialPoints } from '@/lib/official-indicator-snapshot';
import { useOfficialIndicatorSnapshot } from '@/hooks/useOfficialIndicatorSnapshot';
import { useTradingChart, type ChartInterval, type OHLCBar, type VolumeBar, type IndicatorPoint } from "@/hooks/useTradingChart";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { formatAssetPrice, getChartPriceFormat } from "@/lib/price-format";
import { buildChartAnnotations } from "@/lib/validation-map-annotations";
import { Brain, Sparkles, Eye, EyeOff, Trash2, Settings, MousePointer2, Type, Eraser, Pencil, Box, GitCommit, MoveHorizontal, Baseline, Maximize2, Minimize2, TrendingUp, TrendingDown, Ruler } from "lucide-react";
import type { KronosResult } from './KronosScenarios';
import { matchesKronosChartAnchor, sameKronosSymbol } from '@/lib/kronos-identity';
import { AssetSimulationDialog } from './AssetSimulationDialog';
import type { SimulationContext } from '@/lib/chart-simulation';

// ─── Types ────────────────────────────────────────────────────────────────────

interface TradingChartProps {
  symbol: string;        // e.g. "BTCUSDT"
  market: SupportedMarketType;
  initialPrice?: number;
  entryPrice?: number;
  takeProfit?: number;
  takeProfit2?: number;
  takeProfit3?: number;
  stopLoss?: number;
  analysis?: OfficialChartAnalysis;
  kronos?: KronosResult | null;
  compact?: boolean;
  simulationContext?: SimulationContext;
}

type DrawingTool = "none" | "trendline" | "hline" | "rectangle" | "fibonacci" | "brush" | "text" | "channel" | "long" | "short" | "measure";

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

export function TradingChart({ symbol, market, initialPrice, entryPrice, takeProfit, takeProfit2, takeProfit3, stopLoss, analysis, kronos, compact = false, simulationContext }: TradingChartProps) {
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
  const [showLiquidity, setShowLiquidity] = useLocalStorage("chart_show_liquidity", false);
  const [showOrderBlocks, setShowOrderBlocks] = useLocalStorage("chart_show_ob", false);
  const [showFVG, setShowFVG] = useLocalStorage("chart_show_fvg", false);
  const [showStructure, setShowStructure] = useLocalStorage("chart_show_structure", false);
  const [showKronos, setShowKronos] = useState(false);
  const [activeTool, setActiveTool] = useState<DrawingTool>("none");
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const ohlcContainerRef = useRef<HTMLDivElement>(null);
  const [isAutoReading, setIsAutoReading] = useState(false);
  const [aiInsights, setAiInsights] = useState<string[]>([]);
  const indValuesRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Chart container refs
  const mainRef = useRef<HTMLDivElement>(null);
  const rsiRef = useRef<HTMLDivElement>(null);
  const macdRef = useRef<HTMLDivElement>(null);
  const volRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);

  const toggleFullscreen = useCallback(() => {
    if (compact) {
      setIsFullscreen((current) => !current);
      return;
    }

    const element = workspaceRef.current;
    if (!element) return;

    if (!document.fullscreenElement) {
      if (typeof element.requestFullscreen !== "function") {
        setIsFullscreen(true);
        return;
      }
      void element.requestFullscreen()
        .then(() => setIsFullscreen(true))
        .catch((err) => {
          console.error("Erro ao entrar em modo tela cheia:", err);
          setIsFullscreen(true);
        });
    } else {
      if (document.exitFullscreen) {
        void document.exitFullscreen()
          .then(() => setIsFullscreen(false))
          .catch((err) => {
            console.error("Erro ao sair do modo tela cheia:", err);
            setIsFullscreen(false);
          });
      } else {
        setIsFullscreen(false);
      }
    }
  }, [compact]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === workspaceRef.current);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, []);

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
  const kronosMedianRef = useRef<ISeriesApi<"Line"> | null>(null);
  const kronosP10Ref = useRef<ISeriesApi<"Line"> | null>(null);
  const kronosP90Ref = useRef<ISeriesApi<"Line"> | null>(null);
  const pocLineRef = useRef<IPriceLine>(null);
  const obSeriesRefs = useRef<IPriceLine[]>([]);
  const liqSeriesRefs = useRef<IPriceLine[]>([]);
  const fvgSeriesRefs = useRef<IPriceLine[]>([]);
  
  const entryLineRef = useRef<IPriceLine>(null);
  const tpLineRef = useRef<IPriceLine>(null);
  const tp2LineRef = useRef<IPriceLine>(null);
  const tp3LineRef = useRef<IPriceLine>(null);
  const slLineRef = useRef<IPriceLine>(null);
  const validationMapPriceLinesRef = useRef<IPriceLine[]>([]);
  const cockpitBuyZoneRef = useRef<IPriceLine>(null);
  const cockpitSellZoneRef = useRef<IPriceLine>(null);
  const cockpitEntryMarkerRef = useRef<IPriceLine>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const [isMagnetActive, setIsMagnetActive] = useState(false);

  // Fetch data from hook
  const confirmedSnapshot = useOfficialIndicatorSnapshot(symbol, market, interval, analysis?.chartIndicatorSnapshot);
  const chartData = useTradingChart(symbol, interval, market, confirmedSnapshot);
  const hasCandles = chartData.candles.length > 0;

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
  const [hoveredDrawingId, setHoveredDrawingId] = useState<string | null>(null);
  const [isPlacingDrawing, setIsPlacingDrawing] = useState(false);
  const clickStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const drawingRef = useRef<{ id: string } | null>(null);
  const editingRef = useRef<{
    id: string;
    mode: 'move' | 'point';
    index?: number;
    start: { time: number; price: number };
    original: { time: number; price: number }[];
  } | null>(null);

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

  const pointFromMouseEvent = useCallback((event: React.MouseEvent) => {
    if (!mainRef.current || !mainChartRef.current || !candleSeriesRef.current) return null;
    const bounds = mainRef.current.getBoundingClientRect();
    const time = mainChartRef.current.timeScale().coordinateToTime(event.clientX - bounds.left);
    const price = candleSeriesRef.current.coordinateToPrice(event.clientY - bounds.top);
    if (time === null || price === null) return null;
    return getSnapPoint(Number(time), price);
  }, [getSnapPoint]);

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

  const beginDrawing = (event: React.MouseEvent) => {
    if (activeTool === "none") return;
    const point = pointFromMouseEvent(event);
    if (!point) return;

    clickStartPosRef.current = { x: event.clientX, y: event.clientY };

    if (isPlacingDrawing && drawingRef.current) {
      setDrawings((current) => current.map((drawing) => {
        if (drawing.id !== drawingRef.current?.id) return drawing;
        if (drawing.type === 'long' || drawing.type === 'short') {
          const entry = drawing.points[0];
          const target = point;
          const stopPrice = entry.price - (target.price - entry.price) / 2;
          return {
            ...drawing,
            points: [entry, target, { time: target.time, price: stopPrice }]
          };
        }
        return {
          ...drawing,
          points: drawing.type === 'brush' ? [...drawing.points, point] : [drawing.points[0], point]
        };
      }));
      drawingRef.current = null;
      setIsPlacingDrawing(false);
      setActiveTool("none");
      return;
    }

    const defaultColor = activeTool === "fibonacci" ? "#ffeb3b" : activeTool === "long" ? "#26a69a" : activeTool === "short" ? "#ef5350" : "#00ff9c";
    const id = Math.random().toString(36).substring(7);
    const drawing: Drawing = {
      id,
      type: activeTool,
      points: activeTool === "text" || activeTool === "hline" ? [point] : (activeTool === "long" || activeTool === "short" ? [point, point, { time: point.time, price: point.price * 0.995 }] : [point, point]),
      color: defaultColor,
      text: activeTool === "text" ? "Anotacao" : undefined
    };
    
    if (activeTool === "text") {
      const content = prompt("Digite seu texto:");
      if (content) {
        drawing.text = content;
        setDrawings(prev => [...prev, drawing]);
      }
      setActiveTool("none");
      return;
    }

    setDrawings((current) => [...current, drawing]);
    setSelectedDrawingId(drawing.id);
    if (activeTool === "hline") {
      setActiveTool("none");
      return;
    }
    drawingRef.current = { id: drawing.id };
  };

  const beginEditing = (event: React.MouseEvent, drawing: Drawing, pointIndex?: number) => {
    if (activeTool !== "none") return;
    event.preventDefault();
    event.stopPropagation();
    const point = pointFromMouseEvent(event);
    if (!point) return;
    setSelectedDrawingId(drawing.id);
    editingRef.current = {
      id: drawing.id,
      mode: pointIndex === undefined ? 'move' : 'point',
      index: pointIndex,
      start: point,
      original: drawing.points.map((originalPoint) => ({ ...originalPoint })),
    };
  };

  const handleMouseMove = (event: React.MouseEvent) => {
    const point = pointFromMouseEvent(event);
    if (!point) return;
    
    if (drawingRef.current) {
      setDrawings((current) => current.map((drawing) => {
        if (drawing.id !== drawingRef.current?.id) return drawing;
        if (drawing.type === 'brush') {
          return { ...drawing, points: [...drawing.points, point] };
        }
        if (drawing.type === 'long' || drawing.type === 'short') {
          const entry = drawing.points[0];
          const target = point;
          const stopPrice = entry.price - (target.price - entry.price) / 2;
          return {
            ...drawing,
            points: [entry, target, { time: target.time, price: stopPrice }]
          };
        }
        return { ...drawing, points: [drawing.points[0], point] };
      }));
      return;
    }

    if (!editingRef.current) return;
    const edit = editingRef.current;
    setDrawings((current) => current.map((drawing) => {
      if (drawing.id !== edit.id) return drawing;
      if (edit.mode === 'point') {
        return { ...drawing, points: drawing.points.map((original, index) => index === edit.index ? point : original) };
      }
      const deltaTime = point.time - edit.start.time;
      const deltaPrice = point.price - edit.start.price;
      return {
        ...drawing,
        points: edit.original.map((original) => ({ time: original.time + deltaTime, price: original.price + deltaPrice })),
      };
    }));
  };

  const endInteraction = (event?: React.MouseEvent) => {
    if (drawingRef.current) {
      if (event) {
        const dx = clickStartPosRef.current ? Math.abs(event.clientX - clickStartPosRef.current.x) : 0;
        const dy = clickStartPosRef.current ? Math.abs(event.clientY - clickStartPosRef.current.y) : 0;
        if (dx < 6 && dy < 6) {
          setIsPlacingDrawing(true);
          return;
        }
      }
      drawingRef.current = null;
      setIsPlacingDrawing(false);
      setActiveTool("none");
    }
    editingRef.current = null;
  };

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;

      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedDrawingId) {
        setDrawings((current) => current.filter((drawing) => drawing.id !== selectedDrawingId));
        setSelectedDrawingId(null);
      }
      if (event.key === 'Escape') {
        if (isPlacingDrawing && drawingRef.current) {
          const targetId = drawingRef.current.id;
          setDrawings((current) => current.filter((d) => d.id !== targetId));
        }
        drawingRef.current = null;
        editingRef.current = null;
        setIsPlacingDrawing(false);
        setActiveTool("none");
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedDrawingId, isPlacingDrawing]);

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
    let disposed = false;

    // useIsMobile resolves after the first paint. Recreate the chart against
    // the DOM branch that is actually visible after that breakpoint resolves.
    isFirstLoad.current = true;
    lastLoadedInterval.current = "";
    const initialMainWidth = Math.max(mainRef.current.clientWidth, 1);
    const initialMainHeight = Math.max(mainRef.current.clientHeight, 1);

    // ── Main Chart ──
    const mainChart = createChart(mainRef.current, {
      width: initialMainWidth,
      height: initialMainHeight,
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
    ema14Ref.current = mainChart.addLineSeries({ color: EMA_COLORS.ema14, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, visible: showEMA14 });
    ema24Ref.current = mainChart.addLineSeries({ color: EMA_COLORS.ema24, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, visible: showEMA24 });
    ema100Ref.current = mainChart.addLineSeries({ color: EMA_COLORS.ema100, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, visible: showEMA100 });
    ema200Ref.current = mainChart.addLineSeries({ color: EMA_COLORS.ema200, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, visible: showEMA200 });

    // Bollinger Bands
    bbUpperRef.current = mainChart.addLineSeries({ color: "rgba(33, 150, 243, 0.4)", lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false, visible: showBB });
    bbLowerRef.current = mainChart.addLineSeries({ color: "rgba(33, 150, 243, 0.4)", lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false, visible: showBB });
    bbMiddleRef.current = mainChart.addLineSeries({ color: "rgba(33, 150, 243, 0.2)", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, visible: showBB });

    // VWAP
    vwapRef.current = mainChart.addLineSeries({ color: "#ffeb3b", lineWidth: 2, priceLineVisible: false, lastValueVisible: true, title: "VWAP", visible: showVWAP });
    kronosMedianRef.current = mainChart.addLineSeries({ color: '#f9c74f', lineWidth: 2, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false });
    kronosP10Ref.current = mainChart.addLineSeries({ color: 'rgba(249,199,79,0.5)', lineWidth: 1, lineStyle: LineStyle.Dotted, priceLineVisible: false, lastValueVisible: false });
    kronosP90Ref.current = mainChart.addLineSeries({ color: 'rgba(249,199,79,0.5)', lineWidth: 1, lineStyle: LineStyle.Dotted, priceLineVisible: false, lastValueVisible: false });

    mainChartRef.current = mainChart;

    // Crosshair subscription for OHLC tooltip + Indicators
    mainChart.subscribeCrosshairMove((param) => {
      const ohlcContainer = ohlcContainerRef.current;
      const indValuesContainer = indValuesRef.current;

      if (param.time && candleSeriesRef.current) {
        const data = param.seriesData.get(candleSeriesRef.current) as CandlestickData | undefined;
        if (data && ohlcContainer) {
          ohlcContainer.innerHTML = `
            <span class="text-white/40">O <span class="text-white">${formatPrice(data.open)}</span></span>
            <span class="text-white/40">H <span class="text-success">${formatPrice(data.high)}</span></span>
            <span class="text-white/40">L <span class="text-destructive">${formatPrice(data.low)}</span></span>
            <span class="text-white/40">C <span class="${data.close >= data.open ? "text-success" : "text-destructive"}">${formatPrice(data.close)}</span></span>
          `;
        } else if (ohlcContainer) {
          ohlcContainer.innerHTML = '';
        }

        if (indValuesContainer) {
          const ema14 = param.seriesData.get(ema14Ref.current!) as LineData;
          const ema24 = param.seriesData.get(ema24Ref.current!) as LineData;
          const ema100 = param.seriesData.get(ema100Ref.current!) as LineData;
          const ema200 = param.seriesData.get(ema200Ref.current!) as LineData;
          const rsi = param.seriesData.get(rsiSeriesRef.current!) as LineData;
          const macd = param.seriesData.get(macdLineRef.current!) as LineData;

          const ema14Val = formatPrice(Number(ema14?.value || 0));
          const ema24Val = formatPrice(Number(ema24?.value || 0));
          const ema100Val = formatPrice(Number(ema100?.value || 0));
          const ema200Val = formatPrice(Number(ema200?.value || 0));
          const rsiVal = Number(rsi?.value || 0).toFixed(2);
          const macdVal = Number(macd?.value || 0).toFixed(4);

          indValuesContainer.innerHTML = `
            <div class="flex gap-2 bg-black/60 p-1.5 rounded-lg border border-white/5 backdrop-blur-sm">
              <span class="text-[9px] font-bold text-[#facc15]">EMA14: ${ema14Val}</span>
              <span class="text-[9px] font-bold text-[#fb923c]">EMA24: ${ema24Val}</span>
              <span class="text-[9px] font-bold text-[#3b82f6]">EMA100: ${ema100Val}</span>
              <span class="text-[9px] font-bold text-[#ef4444]">EMA200: ${ema200Val}</span>
            </div>
            <div class="flex gap-2 bg-black/60 p-1.5 rounded-lg border border-white/5 backdrop-blur-sm">
              <span class="text-[9px] font-bold text-[#a855f7]">RSI: ${rsiVal}</span>
              <span class="text-[9px] font-bold text-[#3b82f6]">MACD: ${macdVal}</span>
            </div>
          `;
        }
      } else {
        if (ohlcContainer) {
          ohlcContainer.innerHTML = '';
        }
        if (indValuesContainer) {
          indValuesContainer.innerHTML = `
            <div class="flex gap-2 bg-black/40 p-1.5 rounded border border-gray-800">
              <span class="text-[9px] font-bold text-gray-500 uppercase tracking-widest">Aguardando dados...</span>
            </div>
          `;
        }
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
    let resizeFrame: number | null = null;
    let lastMainSize = { width: 0, height: 0 };
    const chartSizes = new WeakMap<IChartApi, { width: number; height: number }>();

    const resizeChartToContainer = (chart: IChartApi | null, container: HTMLDivElement | null) => {
      if (!chart || !container) return false;
      const width = Math.floor(container.clientWidth);
      const height = Math.floor(container.clientHeight);
      if (width < 2 || height < 2) return false;
      const previous = chartSizes.get(chart);
      if (!previous || previous.width !== width || previous.height !== height) {
        chart.applyOptions({ width, height });
        chartSizes.set(chart, { width, height });
      }
      return true;
    };

    const handleResize = () => {
      if (disposed) return;
      resizeFrame = null;
      const mainContainer = mainRef.current;
      const mainReady = resizeChartToContainer(mainChart, mainContainer);
      resizeChartToContainer(rsiChartRef.current, rsiRef.current);
      resizeChartToContainer(macdChartRef.current, macdRef.current);
      resizeChartToContainer(volChartRef.current, volRef.current);

      if (mainReady && mainContainer) {
        const nextSize = {
          width: Math.floor(mainContainer.clientWidth),
          height: Math.floor(mainContainer.clientHeight),
        };
        const recoveredFromZero = lastMainSize.width < 2 || lastMainSize.height < 2;
        const changed = nextSize.width !== lastMainSize.width || nextSize.height !== lastMainSize.height;
        lastMainSize = nextSize;
        if (recoveredFromZero && changed) {
          mainChart.timeScale().fitContent();
        }
      }
    };

    const scheduleResize = () => {
      if (disposed) return;
      if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(handleResize);
    };

    const resizeObserver = new ResizeObserver(scheduleResize);
    [workspaceRef.current, mainRef.current, rsiRef.current, macdRef.current, volRef.current]
      .filter((element): element is HTMLDivElement => Boolean(element))
      .forEach((element) => resizeObserver.observe(element));

    const recoveryTimers = [0, 80, 240, 600].map((delay) => window.setTimeout(scheduleResize, delay));
    const handleVisibilityRecovery = () => {
      if (document.visibilityState === "visible") scheduleResize();
    };
    window.addEventListener("orientationchange", scheduleResize);
    window.addEventListener("pageshow", scheduleResize);
    document.addEventListener("visibilitychange", handleVisibilityRecovery);

    return () => {
      disposed = true;
      resizeObserver.disconnect();
      recoveryTimers.forEach((timer) => window.clearTimeout(timer));
      if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
      window.removeEventListener("orientationchange", scheduleResize);
      window.removeEventListener("pageshow", scheduleResize);
      document.removeEventListener("visibilitychange", handleVisibilityRecovery);
      const chartsToRemove = [mainChart, rsiChartRef.current, macdChartRef.current, volChartRef.current];
      mainChartRef.current = null;
      rsiChartRef.current = null;
      macdChartRef.current = null;
      volChartRef.current = null;
      candleSeriesRef.current = null;
      ema14Ref.current = null;
      ema24Ref.current = null;
      ema100Ref.current = null;
      ema200Ref.current = null;
      rsiSeriesRef.current = null;
      macdLineRef.current = null;
      macdSigRef.current = null;
      macdHistRef.current = null;
      volSeriesRef.current = null;
      bbUpperRef.current = null;
      bbLowerRef.current = null;
      bbMiddleRef.current = null;
      vwapRef.current = null;
      kronosMedianRef.current = null;
      kronosP10Ref.current = null;
      kronosP90Ref.current = null;
      pocLineRef.current = null;
      obSeriesRefs.current = [];
      liqSeriesRefs.current = [];
      fvgSeriesRefs.current = [];
      entryLineRef.current = null;
      tpLineRef.current = null;
      tp2LineRef.current = null;
      tp3LineRef.current = null;
      slLineRef.current = null;
      validationMapPriceLinesRef.current = [];
      cockpitBuyZoneRef.current = null;
      cockpitSellZoneRef.current = null;
      cockpitEntryMarkerRef.current = null;
      chartsToRemove.forEach((chart) => {
        try {
          chart?.remove();
        } catch (error) {
          // Route changes/fullscreen transitions can make cleanup repeatable.
          console.warn("[CHART] Instância já descartada durante cleanup:", error);
        }
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMobile, isFullscreen]);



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
      time: c.time as Time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    });

    const toLine = (p: IndicatorPoint): LineData => ({ time: p.time as Time, value: p.value });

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
        chartData.volume.map((v) => ({ time: v.time as Time, value: v.value, color: v.color }))
      );
      rsiSeriesRef.current?.setData(chartData.rsiSeries.map(toLine));
      macdHistRef.current?.setData(
        chartData.macdHistogram.map((p) => ({
          time: p.time as Time,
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
        volSeriesRef.current?.update({ time: lastVol.time as Time, value: lastVol.value, color: lastVol.color });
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
          time: lastHist.time as Time,
          value: lastHist.value,
          color: lastHist.value >= 0 ? "rgba(38,166,154,0.8)" : "rgba(239,83,80,0.8)",
        });
      }
    }
  }, [chartData, interval, isMobile, isFullscreen]);

  useEffect(() => {
    const sameIdentity = kronos && kronos.identity.timeframe === interval && kronos.identity.market === market &&
      sameKronosSymbol(kronos.identity.symbol, confirmedSnapshot?.symbol || '') && confirmedSnapshot?.exchange === kronos.identity.exchange &&
      matchesKronosChartAnchor(confirmedSnapshot, kronos) && Date.now() < kronos.validUntil;
    const step = ({ '5m': 300, '15m': 900, '1h': 3600, '4h': 14400 } as Record<string, number>)[interval];
    const points = showKronos && sameIdentity && step ? kronos.summary.trajectory : [];
    const range = mainChartRef.current?.timeScale().getVisibleRange();
    for (const [ref, field] of [[kronosMedianRef, 'median'], [kronosP10Ref, 'p10'], [kronosP90Ref, 'p90']] as const) {
      ref.current?.setData(points.map((point, index) => ({ time: (kronos!.lastClosedAt / 1000 + index * step) as Time, value: point[field] })));
    }
    if (range) mainChartRef.current?.timeScale().setVisibleRange(range);
  }, [kronos, showKronos, interval, market, symbol, confirmedSnapshot, isMobile]);

  // Display backend evidence only; chart-side heuristics cannot create a verdict.
  useEffect(() => {
    setAiInsights(isAutoReading && analysis ? [analysis.publicExplanation || analysis.signalReason || analysis.noTradeReason || 'Sem explicacao oficial disponivel.'] : []);
  }, [isAutoReading, analysis]);

  useEffect(() => {
    const line = (key: string) => officialPoints(confirmedSnapshot, key);
    ema14Ref.current?.setData(line('ema14'));
    ema24Ref.current?.setData(line('ema24'));
    ema100Ref.current?.setData(line('ema100'));
    ema200Ref.current?.setData(line('ema200'));
    rsiSeriesRef.current?.setData(line('rsi'));
    macdLineRef.current?.setData(line('macd'));
    macdSigRef.current?.setData(line('macdSignal'));
    macdHistRef.current?.setData(line('macdHistogram').map(p => ({ ...p, color: p.value >= 0 ? 'rgba(38,166,154,0.8)' : 'rgba(239,83,80,0.8)' })));
    bbUpperRef.current?.setData(line('bbUpper'));
    bbLowerRef.current?.setData(line('bbLower'));
    bbMiddleRef.current?.setData(line('bbMiddle'));
    vwapRef.current?.setData(line('vwap'));
  }, [confirmedSnapshot, isFullscreen, isMobile]);

  // ── Smart Money Layers Rendering ──────────────────────────────────────────
  useEffect(() => {
    if (!mainChartRef.current || !candleSeriesRef.current || !analysis?.smartMoneyData) return;

    // Clear old layers
    liqSeriesRefs.current.forEach(l => candleSeriesRef.current?.removePriceLine(l));
    liqSeriesRefs.current = [];
    
    // We'll use price lines for Liquidity Zones
    const numericPrice = (value: unknown) => {
      const n = Number(value);
      return Number.isFinite(n) ? n : null;
    };

    if (showLiquidity) {
      const zones = (analysis.smartMoneyData.liquidityZones || []).slice(0, 5);
      zones.forEach((z) => {
        const price = numericPrice(z.price);
        if (price == null) return;
        const isBsl = z.type?.includes('BSL');
        const isHighStr = z.points >= 3 || z.strength === 'HIGH';
        const pl = candleSeriesRef.current?.createPriceLine({
          price,
          color: isBsl ? "rgba(239, 83, 80, 0.5)" : "rgba(33, 150, 243, 0.5)",
          lineWidth: isHighStr ? 2 : 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: isBsl ? "Liq BSL" : "Liq SSL"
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
      obs.forEach((ob) => {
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
      const parseGap = (fvg: NonNullable<SmartMoneyChartData['fvgs']>[number]) => {
        const top = numericPrice(fvg.top);
        const bottom = numericPrice(fvg.bottom);
        if (top != null && bottom != null) return { top: Math.max(top, bottom), bottom: Math.min(top, bottom) };
        const nums = String(fvg.gap || '').match(/-?\d+(?:\.\d+)?/g)?.map(Number).filter(Number.isFinite) || [];
        if (nums.length >= 2) return { top: Math.max(nums[0], nums[1]), bottom: Math.min(nums[0], nums[1]) };
        return null;
      };

      const fvgs = (analysis.smartMoneyData.fvgs || []).slice(0, 2);
      fvgs.forEach((fvg) => {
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

  }, [analysis, showLiquidity, showOrderBlocks, showFVG, isFullscreen, isMobile]);

  useEffect(() => {
    ema14Ref.current?.applyOptions({ visible: showEMA14 });
  }, [showEMA14, isFullscreen]);

  useEffect(() => {
    ema24Ref.current?.applyOptions({ visible: showEMA24 });
  }, [showEMA24, isFullscreen]);

  useEffect(() => {
    ema100Ref.current?.applyOptions({ visible: showEMA100 });
  }, [showEMA100, isFullscreen]);

  useEffect(() => {
    ema200Ref.current?.applyOptions({ visible: showEMA200 });
  }, [showEMA200, isFullscreen]);

  useEffect(() => {
    bbUpperRef.current?.applyOptions({ visible: showBB });
    bbLowerRef.current?.applyOptions({ visible: showBB });
    bbMiddleRef.current?.applyOptions({ visible: showBB });
  }, [showBB, isFullscreen]);

  useEffect(() => {
    vwapRef.current?.applyOptions({ visible: showVWAP });
  }, [showVWAP, isFullscreen]);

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
        title: "ENTRADA IDEAL",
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

    // ── Cockpit Zones & Entry (Removed to keep chart clean) ──
  }, [entryPrice, takeProfit, takeProfit2, takeProfit3, stopLoss, analysis, isFullscreen, isMobile]);

  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    if (!candleSeries) return;

    validationMapPriceLinesRef.current.forEach((line) => {
      try {
        candleSeries.removePriceLine(line);
      } catch {
        // Hot reload can leave stale lightweight-charts handles behind.
      }
    });
    validationMapPriceLinesRef.current = [];

    const validationMap = analysis?.validationMap || analysis?.result?.validationMap || analysis?.detailedAnalysis?.validationMap || null;
    const annotations = buildChartAnnotations(validationMap);
    if (!annotations) return;

    const addPriceLine = (
      price: number | null | undefined,
      title: string,
      color: string,
      lineStyle = LineStyle.Dashed,
      lineWidth: LineWidth = 1,
    ) => {
      if (!Number.isFinite(Number(price)) || Number(price) <= 0) return;
      const line = candleSeries.createPriceLine({
        price: Number(price),
        color,
        lineWidth,
        lineStyle,
        axisLabelVisible: true,
        title,
      });
      validationMapPriceLinesRef.current.push(line);
    };

    addPriceLine(annotations.currentPriceLine.price, "AGORA", "rgba(255,255,255,0.55)", LineStyle.Solid, 1);

    annotations.supportLines.forEach((zone) => {
      addPriceLine(zone.top, `${zone.label || "Suporte"} topo`, "rgba(38,166,154,0.38)", LineStyle.Dotted, 1);
      addPriceLine(zone.bottom, `${zone.label || "Suporte"} base`, "rgba(38,166,154,0.38)", LineStyle.Dotted, 1);
    });

    annotations.resistanceLines.forEach((zone) => {
      addPriceLine(zone.top, `${zone.label || "Resistencia"} topo`, "rgba(239,83,80,0.38)", LineStyle.Dotted, 1);
      addPriceLine(zone.bottom, `${zone.label || "Resistencia"} base`, "rgba(239,83,80,0.38)", LineStyle.Dotted, 1);
    });

    annotations.retestZones.forEach((zone) => {
      const color = zone.direction === "LONG" ? `rgba(38,166,154,${zone.opacity})` : `rgba(239,83,80,${zone.opacity})`;
      addPriceLine(zone.top, `${zone.direction} zona topo`, color, LineStyle.Dashed, 1);
      addPriceLine(zone.bottom, `${zone.direction} zona base`, color, LineStyle.Dashed, 1);
    });

    annotations.targetLines.forEach((target) => {
      const title = target.riskReward ? `${target.direction} ${target.level} RR ${target.riskReward.toFixed(2)}` : `${target.direction} ${target.level}`;
      addPriceLine(target.price, title, `rgba(38,166,154,${target.opacity})`, LineStyle.Dashed, 1);
    });

    annotations.stopLines.forEach((stop) => {
      addPriceLine(stop.price, `${stop.direction} stop cond.`, `rgba(239,83,80,${stop.opacity})`, LineStyle.Dashed, 1);
    });
  }, [analysis, isFullscreen, isMobile]);

  // ── POC Visualization (Removed to keep chart clean) ───────────────────
  useEffect(() => {
    if (!candleSeriesRef.current) return;

    // Remove old POC line
    if (pocLineRef.current) {
      candleSeriesRef.current.removePriceLine(pocLineRef.current);
      pocLineRef.current = null;
    }
  }, [analysis, isFullscreen]);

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
  }, [chartData.liquidations, showLiquidations, isFullscreen]);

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

  useEffect(() => {
    if (!mainChartRef.current || !mainRef.current || chartData.candles.length === 0) return;

    const recoverLayout = () => {
      const container = mainRef.current;
      const chart = mainChartRef.current;
      if (!container || !chart) return;
      const rect = container.getBoundingClientRect();
      const width = Math.floor(container.clientWidth || rect.width || 0);
      const height = Math.floor(container.clientHeight || rect.height || 0);
      if (width < 2 || height < 2) return;
      chart.applyOptions({ width, height });
      chart.timeScale().fitContent();
    };

    const timers = [0, 120, 360, 800].map((delay) => window.setTimeout(recoverLayout, delay));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [hasCandles, isMobile, symbol, interval, isFullscreen]);

  // ── Drawing tools helpers ────────────────────────────────────────────────

  const handleToolClick = (tool: DrawingTool) => {
    setActiveTool((prev) => (prev === tool ? "none" : tool));
  };

  const removeDrawing = (id: string) => {
    setDrawings((prev) => prev.filter((d) => d.id !== id));
  };

  // ─── Render ───────────────────────────────────────────────────────────────

  const displaySymbol = symbol.includes('/') || !['spot', 'futures'].includes(market) || !symbol.endsWith('USDT')
    ? symbol : `${symbol.slice(0, -4)}/USDT`;
  const priceColor = (chartData.lastChange ?? 0) >= 0 ? "#26a69a" : "#ef5350";
  const simulationAction = simulationContext && !isFullscreen && (
    <div className="flex justify-end border-t border-[var(--ads-border)] bg-[var(--ads-bg)] px-3 py-2">
      <AssetSimulationDialog
        key={JSON.stringify([symbol, market, interval, simulationContext.analysisInterval, simulationContext.analysisRevision, analysis?.chartIndicatorSnapshot?.snapshotId])}
        symbol={displaySymbol}
        canonicalSymbol={symbol}
        market={market}
        interval={interval}
        attached={analysis?.chartIndicatorSnapshot}
        history={chartData.historyKey ? chartData.candles : []}
        loading={!analysis?.chartIndicatorSnapshot && (chartData.isLoading || (!chartData.historyKey && chartData.candles.length > 0))}
        context={simulationContext}
      />
    </div>
  );

  if (isMobile) {
    const mobileContent = (
      <div ref={workspaceRef} className={cn(
        "flex flex-col w-full transition-all duration-300",
        isFullscreen ? "fixed inset-0 z-[9999] h-[100dvh] bg-[#080b0f] rounded-none" : compact ? "h-[176px] min-h-[176px]" : "h-[430px] min-h-[430px]"
      )} style={{ background: CHART_THEME.background }}>
        {(!compact || isFullscreen) && <>
          <IndicatorProvenance snapshot={confirmedSnapshot} />
          <AuxiliaryOpinion opinion={analysis?.auxiliaryOpinion} snapshotId={confirmedSnapshot?.snapshotId} />
        </>}
        {kronos && <button type="button" onClick={() => setShowKronos(value => !value)} className="px-3 py-1 text-left text-xs text-amber-200" aria-pressed={showKronos}>Kronos mediana e P10–P90: {showKronos ? 'visível' : 'oculto'}</button>}
        {/* Compact Mobile Top Bar */}
        {compact ? (
          <div className="flex min-h-10 items-center justify-between gap-2 border-b border-white/5 px-2.5">
            <span className="min-w-0 truncate text-[11px] font-medium text-white/75">Gráfico <span className="text-white/35">· {displaySymbol}</span></span>
            <div className="flex shrink-0 items-center gap-1.5">
              <select aria-label="Período do gráfico" value={interval} onChange={(event) => setInterval(event.target.value as ChartInterval)} className="h-8 rounded-md border border-white/10 bg-[#101317] px-2 text-[10px] font-medium text-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D8BE78]">
                {TIMEFRAMES.map((timeframe) => <option key={timeframe.value} value={timeframe.value}>{timeframe.label}</option>)}
              </select>
              <button type="button" onClick={toggleFullscreen} title={isFullscreen ? "Sair da tela cheia" : "Expandir gráfico"} aria-label={isFullscreen ? "Sair da tela cheia" : "Expandir gráfico"} className="flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-white/75 hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D8BE78]">
                {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between border-b border-white/5 px-3 py-2">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-widest text-white/40">{interval}</span>
              <div className="h-1 w-1 rounded-full bg-white/10" />
              <span className={cn("number-mono text-xs font-black", chartData.isConnected ? "text-success" : "text-warning")}>
                {formatPrice(chartData.lastPrice ?? initialPrice)}
              </span>
            </div>
          </div>
        )}

        <div className="relative min-h-0 flex-1">
          {!compact && <button
            onClick={toggleFullscreen}
            className={cn(
              "absolute top-4 right-4 z-[60] flex items-center gap-2 px-3 py-2 rounded-xl transition-all shadow-2xl",
              "bg-primary/20 border border-primary/40 text-primary backdrop-blur-md hover:bg-primary hover:text-black",
              isFullscreen ? "fixed top-6 right-6" : ""
            )}
          >
            {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>}

           {chartData.isLoading && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0d1117]/80">
                <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              </div>
           )}
           {!chartData.isLoading && !hasCandles && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#0d1117]/90 px-6 text-center">
                <span className="text-[11px] font-black uppercase tracking-[0.22em] text-white/55">Sem candles carregados</span>
                <span className="text-[10px] leading-relaxed text-white/35">
                  Nao houve retorno de candles para {symbol.split(':')[0]} em {market}. Tente trocar o mercado ou timeframe.
                </span>
              </div>
           )}
           <div ref={mainRef} className="w-full h-full" />
        </div>
        
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );

    if (isFullscreen) {
      return createPortal(mobileContent, document.body);
    }
    return <>{mobileContent}{simulationAction}</>;
  }

  const desktopContent = (
    <div ref={workspaceRef} className={cn(
      "flex flex-col w-full transition-all duration-300",
      isFullscreen ? "fixed inset-0 z-[9999] h-[100dvh] rounded-none" : "rounded-lg overflow-hidden border"
    )} style={{ background: CHART_THEME.background, border: isFullscreen ? 'none' : `1px solid ${CHART_THEME.border}` }}>

      {(!compact || isFullscreen) && <>
        <IndicatorProvenance snapshot={confirmedSnapshot} />
        <AuxiliaryOpinion opinion={analysis?.auxiliaryOpinion} snapshotId={confirmedSnapshot?.snapshotId} />
        {kronos && <button type="button" onClick={() => setShowKronos(value => !value)} className="px-3 py-1 text-left text-xs text-amber-200" aria-pressed={showKronos}>Kronos mediana e P10–P90: {showKronos ? 'visível' : 'oculto'}</button>}
      </>}
      {/* ── Top Bar ─────────────────────────────────────────────────────────── */}
      {compact && !isFullscreen ? (
        <div className="flex min-h-10 items-center justify-between gap-2 border-b border-white/5 px-3">
          <span className="min-w-0 truncate text-[12px] font-medium text-white/75">Gráfico <span className="text-white/35">· {displaySymbol}</span></span>
          <div className="flex shrink-0 items-center gap-2">
            <span className={cn("hidden text-[10px] sm:inline", chartData.isConnected ? "text-emerald-300" : "text-white/35")}>{chartData.isConnected ? "Em tempo real" : chartData.isLoading ? "Carregando" : "Desconectado"}</span>
            <select aria-label="Período do gráfico" value={interval} onChange={(event) => setInterval(event.target.value as ChartInterval)} className="h-8 rounded-md border border-white/10 bg-[#101317] px-2 text-[10px] font-medium text-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D8BE78]">
              {TIMEFRAMES.map((timeframe) => <option key={timeframe.value} value={timeframe.value}>{timeframe.label}</option>)}
            </select>
            <button type="button" onClick={toggleFullscreen} title="Expandir gráfico" aria-label="Expandir gráfico" className="flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-white/75 hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D8BE78]"><Maximize2 size={15} /></button>
          </div>
        </div>
      ) : (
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
      )}

      {/* ── Toolbar Superior (Fixa e Estabilizada) ────────────────────────────────── */}
      {(!compact || isFullscreen) && <div className="flex flex-wrap items-center gap-2 px-4 py-2 bg-[#0d1117] border-b border-white/5 min-h-[52px] max-h-[52px] overflow-hidden">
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
            { tool: "none" as DrawingTool, icon: MousePointer2, label: "Selecionar" },
            { tool: "trendline" as DrawingTool, icon: TrendingUp, label: "Linha de tendencia" },
            { tool: "hline" as DrawingTool, icon: MoveHorizontal, label: "Linha horizontal" },
            { tool: "rectangle" as DrawingTool, icon: Box, label: "Zona de preco" },
            { tool: "fibonacci" as DrawingTool, icon: GitCommit, label: "Fibonacci" },
            { tool: "brush" as DrawingTool, icon: Pencil, label: "Desenho livre" },
            { tool: "text" as DrawingTool, icon: Type, label: "Texto" },
            { tool: "long" as DrawingTool, icon: TrendingUp, label: "Risco retorno LONG" },
            { tool: "short" as DrawingTool, icon: TrendingDown, label: "Risco retorno SHORT" },
            { tool: "measure" as DrawingTool, icon: Ruler, label: "Regua de preco" },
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
            <button onClick={toggleFullscreen} title={isFullscreen ? "Sair da Tela Cheia" : "Expandir Gráfico"} style={{ background: "#21262d", border: "1px solid #30363d", borderRadius: "6px", color: "#e6edf3", cursor: "pointer", padding: "4px 8px", display: "flex", alignItems: "center", gap: "4px", fontSize: "12px", fontWeight: 600 }}>
              {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              {isFullscreen ? "Sair" : "Expandir"}
            </button>
          </div>
        </div>

        {/* OHLC Hover display - Travado para não empurrar layout */}
        <div ref={ohlcContainerRef} className="ml-auto hidden sm:flex gap-3 text-[10px] number-mono font-bold min-w-[200px] justify-end" />
      </div>}

      {/* ── Main Candlestick Chart ─────────────────────────────────────────── */}
      <div className={cn("relative", isFullscreen ? "flex-1 min-h-0" : "")}>
        {/* Floating Drawing Editor Bar */}
        {selectedDrawingId && (() => {
          const drawing = drawings.find(d => d.id === selectedDrawingId);
          if (!drawing) return null;
          return (
            <div className="absolute bottom-4 left-1/2 z-[60] flex max-w-[calc(100%-28px)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#0d1117]/95 p-2 shadow-2xl backdrop-blur-md">
              <span className="rounded bg-white/5 px-2 py-1 text-[8px] font-black uppercase tracking-wider text-white/50">{drawing.type}</span>
              {["#00D4A1", "#38BDF8", "#FACC15", "#FB7185", "#F97316", "#F8FAFC"].map((color) => (
                <button
                  key={color}
                  onClick={() => {
                    setDrawings(prev => prev.map(d => d.id === selectedDrawingId ? { ...d, color } : d));
                  }}
                  className={cn('h-5 w-5 rounded-full border transition-transform hover:scale-105', drawing.color === color ? 'border-white' : 'border-transparent')}
                  style={{ backgroundColor: color }}
                  title="Alterar cor"
                />
              ))}
              <button
                title="Excluir desenho"
                onClick={() => {
                  setDrawings(prev => prev.filter(d => d.id !== selectedDrawingId));
                  setSelectedDrawingId(null);
                }}
                className="p-1.5 rounded text-rose-400 hover:bg-white/5"
              >
                <Trash2 size={14} />
              </button>
              <button
                onClick={() => setSelectedDrawingId(null)}
                className="rounded border border-white/10 px-2 py-1 text-[9px] font-black text-white/45 hover:bg-white/5 hover:text-white"
              >
                OK
              </button>
            </div>
          );
        })()}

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
          style={{ pointerEvents: activeTool === "none" ? "auto" : "none" }}
        >
          {drawings.map(d => {
            if (!mainChartRef.current || !candleSeriesRef.current) return null;
            const timeScale = mainChartRef.current.timeScale();
            const priceScale = candleSeriesRef.current;
            const coords = d.points.map(p => ({
              x: timeScale.timeToCoordinate(p.time as Time),
              y: priceScale.priceToCoordinate(p.price)
            })).filter(c => c.x !== null && c.y !== null);

            if (coords.length < 1) return null;
            const isSelected = selectedDrawingId === d.id;
            const isHovered = hoveredDrawingId === d.id;
            const chartWidth = Math.max(mainRef.current?.clientWidth || 0, 1);
            
            const first = coords[0];
            const second = coords[1] || coords[0];
            const x = Math.min(first.x!, second.x!);
            const y = Math.min(first.y!, second.y!);
            const w = Math.abs(first.x! - second.x!);
            const h = Math.abs(first.y! - second.y!);

            const currentWidth = isHovered || isSelected ? 3 : 2;
            const currentOpacity = isHovered || isSelected ? 0.9 : 0.7;

            const eventProps = {
              onMouseDown: (e: React.MouseEvent) => beginEditing(e, d),
              onMouseEnter: () => activeTool === "none" && setHoveredDrawingId(d.id),
              onMouseLeave: () => activeTool === "none" && setHoveredDrawingId(null),
              style: { 
                pointerEvents: activeTool === "none" ? "all" : "none", 
                cursor: isSelected ? "grabbing" : "grab" 
              } as React.CSSProperties,
            };

            if (d.type === "trendline" && coords.length >= 2) {
              return (
                <g key={d.id}>
                  <line 
                    x1={first.x} y1={first.y} x2={second.x} y2={second.y} 
                    stroke="transparent" strokeWidth="14" 
                    {...eventProps}
                  />
                  <line 
                    x1={first.x} y1={first.y} x2={second.x} y2={second.y} 
                    stroke={d.color} strokeWidth={currentWidth} strokeDasharray={isSelected ? "" : "4 2"} 
                    opacity={currentOpacity} style={{ pointerEvents: 'none' }}
                  />
                </g>
              );
            }
            
            if (d.type === "rectangle" && coords.length >= 2) {
              return (
                <g key={d.id} {...eventProps}>
                  <rect x={x} y={y} width={w} height={h} fill={d.color} opacity={isSelected || isHovered ? 0.28 : 0.16} />
                  <rect x={x} y={y} width={w} height={h} fill="none" stroke={d.color} strokeWidth={currentWidth} />
                </g>
              );
            }

            if (d.type === "long" || d.type === "short") {
              const entry = d.points[0].price;
              const target = d.points[1].price;
              const stop = d.points[2]?.price ?? (d.type === 'long' ? entry - Math.abs(target - entry) / 2 : entry + Math.abs(target - entry) / 2);
              
              const entryY = priceScale.priceToCoordinate(entry);
              const targetY = priceScale.priceToCoordinate(target);
              const stopY = priceScale.priceToCoordinate(stop);
              const zoneWidth = Math.max(w, 130);
              
              if (entryY !== null && targetY !== null && stopY !== null) {
                const targetDiff = Math.abs(target - entry);
                const stopDiff = Math.abs(entry - stop);
                const rr = stopDiff > 0 ? (targetDiff / stopDiff).toFixed(2) : '0.00';
                const targetPercent = (((target - entry) / entry) * 100).toFixed(2);
                const stopPercent = (((stop - entry) / entry) * 100).toFixed(2);

                return (
                  <g key={d.id} {...eventProps}>
                    <rect x={x} y={Math.min(entryY, targetY)} width={zoneWidth} height={Math.abs(entryY - targetY)} fill="#26a69a" opacity={isSelected || isHovered ? 0.24 : 0.14} />
                    <rect x={x} y={Math.min(entryY, stopY)} width={zoneWidth} height={Math.abs(entryY - stopY)} fill="#ef5350" opacity={isSelected || isHovered ? 0.24 : 0.14} />
                    <line x1={x} y1={entryY} x2={x + zoneWidth} y2={entryY} stroke="#fff" strokeWidth="1.5" />
                    
                    <text x={x + 6} y={targetY > entryY ? targetY - 6 : targetY + 12} fill="#26a69a" fontSize="9" fontWeight="800">
                      ALVO: {formatPrice(target)} ({targetPercent}%)
                    </text>
                    <text x={x + 6} y={stopY > entryY ? stopY - 6 : stopY + 12} fill="#ef5350" fontSize="9" fontWeight="800">
                      STOP: {formatPrice(stop)} ({stopPercent}%)
                    </text>
                    <rect x={x + zoneWidth - 75} y={entryY - 9} width="70" height="16" rx="4" fill="#090D12" stroke={d.color} strokeWidth="1" opacity="0.9" />
                    <text x={x + zoneWidth - 40} y={entryY + 2} fill="#FFFFFF" fontSize="9" fontWeight="900" textAnchor="middle">
                      R:R {rr}
                    </text>
                  </g>
                );
              }
            }

            if (d.type === "fibonacci" && coords.length >= 2) {
              const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
              const p1 = d.points[0].price, p2 = d.points[1].price, diff = p2 - p1;
              return (
                <g key={d.id} {...eventProps}>
                  {levels.map((lvl) => {
                    const price = p1 + diff * lvl;
                    const levelY = priceScale.priceToCoordinate(price);
                    if (levelY === null) return null;
                    return (
                      <g key={`${d.id}-${lvl}`}>
                        <line x1={first.x} y1={levelY} x2={chartWidth} y2={levelY} stroke={d.color} strokeWidth={lvl === 0.618 ? 2 : 1} strokeDasharray={lvl === 0.618 ? "" : "4 2"} opacity="0.6" />
                        <text x={first.x + 8} y={levelY - 3} fill={d.color} fontSize="9" className="font-bold">
                          {lvl === 0.618 ? "GOLDEN " : ""}{lvl.toFixed(3)} ({formatPrice(price)})
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            }

            if (d.type === "measure" && coords.length >= 2) {
              const delta = d.points[1].price - d.points[0].price;
              const t1 = d.points[0].time;
              const t2 = d.points[1].time;
              const isMs = t1 > 2000000000;
              const divisor = isMs ? 60000 : 60;
              const timeDeltaMinutes = Math.abs(t2 - t1) / divisor;
              
              let timeString = '';
              if (timeDeltaMinutes < 60) {
                timeString = `${timeDeltaMinutes.toFixed(0)}m`;
              } else if (timeDeltaMinutes < 1440) {
                timeString = `${(timeDeltaMinutes / 60).toFixed(1)}h`;
              } else {
                timeString = `${(timeDeltaMinutes / 1440).toFixed(1)}d`;
              }
              
              const minT = Math.min(t1, t2);
              const maxT = Math.max(t1, t2);
              const barCount = chartData.candles.filter(k => k.time >= minT && k.time <= maxT).length;
              
              const barsLabel = `${barCount} barras (${timeString})`;
              const deltaPercent = (((d.points[1].price - d.points[0].price) / d.points[0].price) * 100).toFixed(2);
              const priceLabel = `${delta >= 0 ? '+' : ''}${formatPrice(delta)} (${deltaPercent}%)`;
              
              const midX = (first.x! + second.x!) / 2;
              const midY = (first.y! + second.y!) / 2;
              const badgeWidth = 160;
              const badgeHeight = 36;
              const badgeX = midX - badgeWidth / 2;
              const badgeY = midY - badgeHeight / 2;

              return (
                <g key={d.id} {...eventProps}>
                  <rect x={x} y={y} width={w || 1} height={h || 1} fill={d.color} opacity={0.12} stroke={d.color} strokeWidth="1.5" rx="3" />
                  <line x1={first.x} y1={first.y} x2={second.x} y2={second.y} stroke={d.color} strokeWidth="2" strokeDasharray="4 4" />
                  
                  <g transform={`translate(${badgeX}, ${badgeY})`}>
                    <rect width={badgeWidth} height={badgeHeight} rx="8" fill="#090D12" stroke={d.color} strokeWidth="1.5" opacity="0.95" />
                    <text x={badgeWidth / 2} y="15" fill="#FFFFFF" fontSize="10" fontWeight="900" textAnchor="middle">
                      {priceLabel}
                    </text>
                    <text x={badgeWidth / 2} y="27" fill={d.color} fontSize="9" fontWeight="700" textAnchor="middle" opacity="0.85">
                      {barsLabel}
                    </text>
                  </g>
                </g>
              );
            }

            if (d.type === "brush") {
              return (
                <g key={d.id}>
                  <path 
                    d={coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x} ${c.y}`).join(" ")} 
                    fill="none" stroke="transparent" strokeWidth="14" 
                    {...eventProps}
                  />
                  <path 
                    d={coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x} ${c.y}`).join(" ")} 
                    fill="none" stroke={d.color} strokeWidth="2" strokeLinecap="round" 
                    opacity={currentOpacity} style={{ pointerEvents: 'none' }}
                  />
                </g>
              );
            }

            if (d.type === "hline") {
              return (
                <g key={d.id}>
                  <line 
                    x1="0" y1={first.y} x2="100%" y2={first.y} 
                    stroke="transparent" strokeWidth="14" 
                    {...eventProps}
                  />
                  <line 
                    x1="0" y1={first.y} x2="100%" y2={first.y} 
                    stroke={d.color} strokeWidth="1.5" strokeDasharray="10 5" 
                    opacity={currentOpacity} style={{ pointerEvents: 'none' }}
                  />
                </g>
              );
            }

            if (d.type === "text" && d.text) {
              return (
                <text 
                  key={d.id} 
                  x={first.x} y={first.y} 
                  fill={d.color} fontSize="12" className="font-bold select-none" 
                  {...eventProps}
                >
                  {d.text}
                </text>
              );
            }

            return null;
          })}
          
          {/* Handles rendering */}
          {drawings.map(d => {
            if (selectedDrawingId !== d.id || d.type === 'brush') return null;
            if (!mainChartRef.current || !candleSeriesRef.current) return null;
            const timeScale = mainChartRef.current.timeScale();
            const priceScale = candleSeriesRef.current;
            const coords = d.points.map(p => ({
              x: timeScale.timeToCoordinate(p.time as Time),
              y: priceScale.priceToCoordinate(p.price)
            })).filter(c => c.x !== null && c.y !== null);

            return (
              <g key={`${d.id}_handles`}>
                {coords.map((coordinate, index) => (
                  <g key={`${d.id}_handle_${index}`}>
                    <circle
                      cx={coordinate.x}
                      cy={coordinate.y}
                      r="12"
                      fill="transparent"
                      style={{ pointerEvents: 'all', cursor: 'crosshair' }}
                      onMouseDown={(event) => beginEditing(event, d, index)}
                    />
                    <circle
                      cx={coordinate.x}
                      cy={coordinate.y}
                      r="4.5"
                      fill="#0d1117"
                      stroke={d.color}
                      strokeWidth="2.5"
                      pointerEvents="none"
                    />
                    <circle
                      cx={coordinate.x}
                      cy={coordinate.y}
                      r="1.5"
                      fill="#FFFFFF"
                      pointerEvents="none"
                    />
                  </g>
                ))}
              </g>
            );
          })}
        </svg>

        {/* Interaction Overlay */}
        {activeTool !== "none" && (
          <div 
            className="absolute inset-0 z-40 cursor-crosshair pointer-events-auto"
            onMouseDown={beginDrawing}
            onMouseMove={handleMouseMove}
            onMouseUp={endInteraction}
          />
        )}

        {/* Editing Interaction Layer */}
        {activeTool === "none" && editingRef.current && (
          <div 
            className="absolute inset-0 z-[35] pointer-events-auto cursor-grabbing"
            onMouseMove={handleMouseMove}
            onMouseUp={endInteraction}
            onMouseLeave={endInteraction}
          />
        )}

        <div ref={mainRef} style={{ width: "100%", height: isFullscreen ? "100%" : compact ? "320px" : "380px" }} />
        
        {/* Dynamic Legend Overlays */}
        {(!compact || isFullscreen) && <div ref={indValuesRef} className="absolute top-2 left-4 z-50 flex flex-col gap-1 pointer-events-none">
          <div className="flex gap-2 bg-black/40 p-1.5 rounded border border-gray-800">
            <span className="text-[9px] font-bold text-gray-500 uppercase tracking-widest">Aguardando dados...</span>
          </div>
        </div>}

        {compact && !chartData.isLoading && !hasCandles && (
          <div aria-live="polite" className="pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center gap-2 bg-[#0d1117]/90 px-6 text-center">
            <span className="text-[11px] font-black uppercase tracking-[0.22em] text-white/55">Sem candles carregados</span>
            <span className="text-[10px] leading-relaxed text-white/35">Não houve retorno de candles para {symbol.split(":")[0]} em {market}. Tente trocar o mercado ou timeframe.</span>
          </div>
        )}
      </div>

      {/* ── RSI Panel ─────────────────────────────────────────────────────── */}
      {(!compact || isFullscreen) && showRSI && (
        <div style={{ borderTop: `1px solid ${CHART_THEME.border}` }}>
          <div style={{ padding: "4px 14px", display: "flex", alignItems: "center", gap: "8px", background: "#0d1117" }}>
            <span style={{ fontSize: "10px", fontWeight: 700, color: "#4fc3f7", letterSpacing: "0.5px" }}>RSI (14)</span>
          </div>
          <div ref={rsiRef} style={{ width: "100%", height: "100px" }} />
        </div>
      )}

      {/* ── MACD Panel ────────────────────────────────────────────────────── */}
      {(!compact || isFullscreen) && showMACD && (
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
      {(!compact || isFullscreen) && showVolume && (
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

  if (isFullscreen) {
    return createPortal(desktopContent, document.body);
  }
  return <>{desktopContent}{simulationAction}</>;
}
