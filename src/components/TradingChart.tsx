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

// ─── Types ────────────────────────────────────────────────────────────────────

interface TradingChartProps {
  symbol: string;        // e.g. "BTCUSDT"
  market: MarketType;
  initialPrice?: number;
  entryPrice?: number;
  takeProfit?: number;
  stopLoss?: number;
}

type DrawingTool = "none" | "trendline" | "hline" | "rectangle";

interface Drawing {
  id: string;
  type: DrawingTool;
  points: { time: number; price: number }[];
  color: string;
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
  if (n == null) return "—";
  if (n >= 1000) return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (n >= 1) return n.toFixed(4);
  return n.toFixed(6);
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function TradingChart({ symbol, market, initialPrice, entryPrice, takeProfit, stopLoss }: TradingChartProps) {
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
  const [showLiquidations, setShowLiquidations] = useLocalStorage("chart_show_liquidations", true);
  const [activeTool, setActiveTool] = useState<DrawingTool>("none");
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [hoverOHLC, setHoverOHLC] = useState<{ o: number; h: number; l: number; c: number; v?: number; t?: string } | null>(null);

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

  // Drawing state
  const drawingRef = useRef<{ active: boolean; points: { time: number; price: number }[] }>({
    active: false,
    points: [],
  });
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Fetch data from hook
  const chartData = useTradingChart(symbol, interval, market);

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

    // Crosshair subscription for OHLC tooltip
    mainChart.subscribeCrosshairMove((param) => {
      if (param.time && candleSeriesRef.current) {
        const data = param.seriesData.get(candleSeriesRef.current) as CandlestickData | undefined;
        if (data) {
          setHoverOHLC({ o: data.open, h: data.high, l: data.low, c: data.close });
        }
      } else {
        setHoverOHLC(null);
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

  // ── Update data when chartData changes ──────────────────────────────────

  useEffect(() => {
    if (!candleSeriesRef.current || chartData.isLoading || chartData.candles.length === 0) return;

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

    // Clear existing price lines (not easily possible with current API, usually we store them)
    // For simplicity, we just add them once or when they change.
    
    if (entryPrice) {
      candleSeriesRef.current.createPriceLine({
        price: entryPrice,
        color: "#1f6feb",
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: "ENTRADA",
      });
    }

    if (takeProfit) {
      candleSeriesRef.current.createPriceLine({
        price: takeProfit,
        color: "#26a69a",
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "TP",
      });
    }

    if (stopLoss) {
      candleSeriesRef.current.createPriceLine({
        price: stopLoss,
        color: "#ef5350",
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "SL",
      });
    }
  }, [entryPrice, takeProfit, stopLoss]);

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

  // ── Reset first-load flag on interval change (triggers full reload + fitContent) ──
  useEffect(() => {
    isFirstLoad.current = true;
  }, [interval]);

  // ── Drawing tools helpers ────────────────────────────────────────────────

  const handleToolClick = (tool: DrawingTool) => {
    setActiveTool((prev) => (prev === tool ? "none" : tool));
  };

  const removeDrawing = (id: string) => {
    setDrawings((prev) => prev.filter((d) => d.id !== id));
  };

  // ─── Render ───────────────────────────────────────────────────────────────

  const displaySymbol = symbol.replace("USDT", "") + "/USDT";
  const priceColor = (chartData.lastChange ?? 0) >= 0 ? "#26a69a" : "#ef5350";

  if (isMobile) {
    return (
      <div className="flex flex-col w-full h-full" style={{ background: CHART_THEME.background }}>
        {/* Compact Mobile Top Bar */}
        <div className="flex items-center justify-between px-3 py-2 border-b border-white/5">
           <div className="flex items-center gap-2">
             <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">{interval}</span>
             <div className="w-1 h-1 rounded-full bg-white/10" />
             <span className={cn("text-xs font-black number-mono", chartData.isConnected ? "text-success" : "text-warning")}>
                {formatPrice(chartData.lastPrice ?? initialPrice)}
             </span>
           </div>
           
           <div className="flex gap-1">
             {["15m", "1h", "4h", "1d"].map((tf) => (
               <button
                 key={tf}
                 onClick={() => setInterval(tf as ChartInterval)}
                 className={cn(
                   "px-2 py-0.5 rounded text-[8px] font-black uppercase transition-all",
                   interval === tf ? "bg-primary text-black" : "text-white/40"
                 )}
               >
                 {tf}
               </button>
             ))}
           </div>
        </div>

        <div className="flex-1 relative">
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
    <div className="flex flex-col w-full" style={{ background: CHART_THEME.background, borderRadius: "8px", overflow: "hidden", border: `1px solid ${CHART_THEME.border}` }}>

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

        {/* Spacer */}
        <div style={{ flex: 1 }} />

        {/* EMA Toggles */}
        <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", alignItems: "center" }}>
          {[
            { key: "ema14", label: "EMA14", color: EMA_COLORS.ema14, value: showEMA14, set: setShowEMA14 },
            { key: "ema24", label: "EMA24", color: EMA_COLORS.ema24, value: showEMA24, set: setShowEMA24 },
            { key: "ema100", label: "EMA100", color: EMA_COLORS.ema100, value: showEMA100, set: setShowEMA100 },
            { key: "ema200", label: "EMA200", color: EMA_COLORS.ema200, value: showEMA200, set: setShowEMA200 },
            { key: "bb", label: "B. Bands", color: "#4fc3f7", value: showBB, set: setShowBB },
            { key: "vwap", label: "VWAP", color: "#f7c948", value: showVWAP, set: setShowVWAP },
          ].map((ema) => (
            <button
              key={ema.key}
              onClick={() => ema.set(!ema.value)}
              style={{
                display: "flex", alignItems: "center", gap: "4px",
                padding: "2px 7px", borderRadius: "4px",
                fontSize: "10px", fontWeight: 600, cursor: "pointer",
                border: `1px solid ${ema.value ? ema.color + "80" : "#21262d"}`,
                background: ema.value ? ema.color + "18" : "transparent",
                color: ema.value ? ema.color : "#555",
                transition: "all 0.15s",
              }}
            >
              <span style={{ width: "10px", height: "2px", background: ema.value ? ema.color : "#555", display: "inline-block", borderRadius: "1px" }} />
              {ema.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Second Bar: Panel Toggles + Tools ──────────────────────────────── */}
      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", padding: "6px 14px", borderBottom: `1px solid ${CHART_THEME.border}`, background: "#0d1117" }}>
        {/* Panel toggles */}
        <div style={{ display: "flex", alignItems: "center", gap: "6px", background: "rgba(0,0,0,0.2)", padding: "4px 8px", borderRadius: "8px" }}>
          <span style={{ fontSize: "10px", fontWeight: 800, color: "#475569", marginRight: "4px", letterSpacing: "1px" }}>PAINÉIS</span>
          {[
            { label: "RSI", value: showRSI, set: setShowRSI, tip: "Relative Strength Index" },
            { label: "MACD", value: showMACD, set: setShowMACD, tip: "Momentum & Trend" },
            { label: "Vol", value: showVolume, set: setShowVolume, tip: "Volume de Transações" },
            { label: "Liq", value: showLiquidations, set: setShowLiquidations, tip: "Liquidações em Tempo Real" },
          ].map((p) => (
            <button
              key={p.label}
              onClick={() => p.set(!p.value)}
              title={p.tip}
              style={{
                padding: "3px 10px", borderRadius: "6px",
                fontSize: "10px", fontWeight: 800, cursor: "pointer",
                border: "none",
                background: p.value ? "rgba(31, 111, 235, 0.15)" : "transparent",
                color: p.value ? "#3b82f6" : "#475569",
                transition: "all 0.2s",
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div style={{ width: "1px", height: "16px", background: "#21262d", margin: "0 4px" }} />

        {/* Drawing tools */}
        <span style={{ fontSize: "10px", color: "#6e7681", marginRight: "4px" }}>FERRAMENTAS</span>
        {[
          { tool: "trendline" as DrawingTool, label: "↗ Tendência" },
          { tool: "hline" as DrawingTool, label: "— Horizontal" },
          { tool: "rectangle" as DrawingTool, label: "▭ Retângulo" },
        ].map((t) => (
          <button
            key={t.tool}
            onClick={() => handleToolClick(t.tool)}
            style={{
              padding: "2px 8px", borderRadius: "4px",
              fontSize: "10px", fontWeight: 600, cursor: "pointer",
              border: `1px solid ${activeTool === t.tool ? "#f7c948" : "#21262d"}`,
              background: activeTool === t.tool ? "#f7c94818" : "transparent",
              color: activeTool === t.tool ? "#f7c948" : "#555",
              transition: "all 0.15s",
            }}
          >
            {t.label}
          </button>
        ))}

        {activeTool !== "none" && (
          <button
            onClick={() => setActiveTool("none")}
            style={{ padding: "2px 8px", borderRadius: "4px", fontSize: "10px", fontWeight: 600, cursor: "pointer", border: "1px solid #ef5350", background: "#ef535018", color: "#ef5350" }}
          >
            ✕ Cancelar
          </button>
        )}

        {drawings.length > 0 && (
          <button
            onClick={() => setDrawings([])}
            style={{ padding: "2px 8px", borderRadius: "4px", fontSize: "10px", cursor: "pointer", border: "1px solid #333", background: "transparent", color: "#8b949e", marginLeft: "auto" }}
          >
            Limpar desenhos ({drawings.length})
          </button>
        )}

        {/* OHLC Hover display */}
        {hoverOHLC && (
          <div style={{ marginLeft: "auto", display: "flex", gap: "10px", fontSize: "11px", fontVariantNumeric: "tabular-nums" }}>
            <span style={{ color: "#8b949e" }}>O <span style={{ color: "#c9d1d9" }}>{formatPrice(hoverOHLC.o)}</span></span>
            <span style={{ color: "#8b949e" }}>H <span style={{ color: "#26a69a" }}>{formatPrice(hoverOHLC.h)}</span></span>
            <span style={{ color: "#8b949e" }}>L <span style={{ color: "#ef5350" }}>{formatPrice(hoverOHLC.l)}</span></span>
            <span style={{ color: "#8b949e" }}>C <span style={{ color: hoverOHLC.c >= hoverOHLC.o ? "#26a69a" : "#ef5350" }}>{formatPrice(hoverOHLC.c)}</span></span>
          </div>
        )}
      </div>

      {/* ── Main Candlestick Chart ─────────────────────────────────────────── */}
      <div style={{ position: "relative" }}>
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
        <div ref={mainRef} style={{ width: "100%", height: "380px" }} />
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

      {/* ── Drawing Annotations ──────────────────────────────────────────── */}
      {activeTool !== "none" && (
        <div style={{ padding: "8px 14px", background: "#161b22", borderTop: `1px solid ${CHART_THEME.border}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "8px 12px", background: "#f7c94812", border: "1px solid #f7c94830", borderRadius: "6px" }}>
            <span style={{ fontSize: "14px" }}>✏️</span>
            <div>
              <p style={{ fontSize: "11px", fontWeight: 600, color: "#f7c948", margin: 0 }}>
                {activeTool === "trendline" ? "Linha de Tendência" : activeTool === "hline" ? "Linha Horizontal" : "Retângulo"} — Ativo
              </p>
              <p style={{ fontSize: "10px", color: "#8b949e", margin: 0 }}>
                {activeTool === "hline"
                  ? "As linhas de suporte/resistência são renderizadas automaticamente pelo lightweight-charts via priceLine API. Use o menu 'Suportes & Resistências' nos dados do ativo para referência."
                  : "As ferramentas de desenho interativo serão integradas via lightweight-charts Plugin API na próxima atualização. Por enquanto, as EMAs e indicadores são totalmente funcionais."
                }
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Spinner keyframe */}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
