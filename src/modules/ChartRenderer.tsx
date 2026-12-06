import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTheme } from 'next-themes';
import { createPortal } from 'react-dom';
import { matchesKronosChartAnchor, sameKronosSymbol } from '@/lib/kronos-identity';
import {
  createChart,
  CandlestickData,
  HistogramData,
  IChartApi,
  ISeriesApi,
  LineData,
  LineStyle,
  SeriesMarker,
  Time,
  type IPriceLine,
} from 'lightweight-charts';
import {
  ArrowUpRight,
  Baseline,
  BarChart3,
  Box,
  Brain,
  ChartCandlestick,
  Copy,
  Eye,
  EyeOff,
  GitCommit,
  Layers,
  Lock,
  Magnet,
  Maximize2,
  Minimize2,
  MousePointer2,
  MoveHorizontal,
  Pencil,
  Ruler,
  Sparkles,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Unlock,
  X,
} from 'lucide-react';
import { TradeSignal } from '../engines/SignalEngine';
import type { IndicatorData } from '../engines/IndicatorsEngine';
import type { LucideIcon } from 'lucide-react';
import type { ChartEmaHistory, ChartIndicatorHistory, ChartIndicatorSettings, OfficialChartAnalysis } from '../lib/chart-types';
import type { ValidationMapScenario, ZoneAnnotation } from '../lib/validation-map-annotations';
import { Kline, detectFVGs, FVG, calculateVolumeProfile, VolumeProfileResult } from '../engines/utils';
import { matchingIndicatorSnapshot, officialPoints } from '../lib/official-indicator-snapshot';
import { useOfficialIndicatorSnapshot } from '../hooks/useOfficialIndicatorSnapshot';
import { cn } from '../lib/utils';
import { useIsMobile } from '../hooks/use-mobile';
import { toast } from 'sonner';
import { fetchChartLayout, saveChartLayout } from '../lib/exchange-hub-api';
import { formatAssetPrice, getChartPriceFormat } from '../lib/price-format';
import {
  CONDITIONAL_STYLE,
  buildChartAnnotations,
  type ChartAnnotations,
} from '../lib/validation-map-annotations';

type Market = 'spot' | 'futures';
type ChartStyle = 'candles' | 'bars' | 'line' | 'area';
type DrawingTool =
  | 'cursor'
  | 'trendline'
  | 'ray'
  | 'extendedline'
  | 'hline'
  | 'vline'
  | 'channel'
  | 'rectangle'
  | 'support'
  | 'resistance'
  | 'fibonacci'
  | 'fibextension'
  | 'measure'
  | 'arrow'
  | 'long'
  | 'short'
  | 'brush'
  | 'text';

interface ChartPoint {
  time: number;
  price: number;
}

interface Drawing {
  id: string;
  type: DrawingTool;
  points: ChartPoint[];
  color: string;
  width: number;
  dashed: boolean;
  lineStyle?: LineStyleOption;
  opacity: number;
  text?: string;
  locked?: boolean;
  source?: string;
  tradePlan?: {
    direction: 'LONG' | 'SHORT';
    entry: number;
    stopLoss: number;
    targets: { tp1?: number; tp2?: number; tp3?: number };
    riskReward?: { tp1?: number; tp2?: number; tp3?: number };
    invalidation: string;
    reason: string;
  };
}

type LineStyleOption = 'solid' | 'dashed' | 'dotted';

interface ToolStylePreference {
  color: string;
  width: number;
  lineStyle: LineStyleOption;
  opacity: number;
}

interface IndicatorVisibility {
  rsi?: boolean;
  macd?: boolean;
  volume?: boolean;
  ema9?: boolean;
  ema21?: boolean;
  ema50?: boolean;
  ema200?: boolean;
  vwap?: boolean;
  bb?: boolean;
  fvg?: boolean;
  vp?: boolean;
}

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
  symbol: string;
  timeframe: string;
  market: Market;
  officialAnalysis?: OfficialChartAnalysis;
  kronos?: import('../components/KronosScenarios').KronosResult | null;
  showKronos?: boolean;
  indicatorVisibility?: IndicatorVisibility;
  indicatorSettings?: ChartIndicatorSettings;
  onTimeframeChange?: (timeframe: string) => void;
  onOpenIndicators?: () => void;
  chartAlerts?: Array<{
    id: string;
    price: number;
    color?: string;
  }>;
}

export interface ChartRendererRef {
  updateTick: (kline: Kline) => void;
  addSignal: (signal: TradeSignal) => void;
  setData: (historicalData: Kline[], emaData: ChartEmaHistory, indData: ChartIndicatorHistory) => void;
  toggleNexusOverlay: () => void;
  openDrawingTools: () => void;
  clearDrawings: () => void;
}

const TOOL_SECTIONS: Array<{ title: string; accent: string; tools: Array<{ tool: DrawingTool; icon: LucideIcon; label: string }> }> = [
  {
    title: 'Linhas',
    accent: '#38BDF8',
    tools: [
    { tool: 'cursor', icon: MousePointer2, label: 'Selecionar e mover' },
    { tool: 'trendline', icon: TrendingUp, label: 'Linha de tendencia' },
    { tool: 'ray', icon: ArrowUpRight, label: 'Raio de tendencia' },
    { tool: 'extendedline', icon: MoveHorizontal, label: 'Linha infinita' },
    { tool: 'hline', icon: MoveHorizontal, label: 'Linha horizontal' },
    { tool: 'vline', icon: Baseline, label: 'Linha vertical' },
    { tool: 'channel', icon: Layers, label: 'Canal paralelo' },
  ],
  },
  {
    title: 'Zonas',
    accent: '#00D4A1',
    tools: [
    { tool: 'rectangle', icon: Box, label: 'Retangulo' },
    { tool: 'support', icon: TrendingUp, label: 'Zona de suporte' },
    { tool: 'resistance', icon: TrendingDown, label: 'Zona de resistencia' },
    { tool: 'fibonacci', icon: GitCommit, label: 'Fibonacci' },
    { tool: 'fibextension', icon: Target, label: 'Fibonacci extensao' },
  ],
  },
  {
    title: 'Trade',
    accent: '#FACC15',
    tools: [
    { tool: 'long', icon: TrendingUp, label: 'Risco retorno LONG' },
    { tool: 'short', icon: TrendingDown, label: 'Risco retorno SHORT' },
    { tool: 'measure', icon: Ruler, label: 'Regua de preco' },
    { tool: 'arrow', icon: ArrowUpRight, label: 'Seta' },
    { tool: 'brush', icon: Pencil, label: 'Desenho livre' },
    { tool: 'text', icon: Baseline, label: 'Texto' },
  ],
  },
];

const COLOR_OPTIONS = ['#00D4A1', '#38BDF8', '#FACC15', '#FB7185', '#F97316', '#F8FAFC'];
const TOOL_STYLE_STORAGE_KEY = 'alpha_live_pro_tool_preferences:v1';
const DEFAULT_TOOL_STYLE: ToolStylePreference = { color: '#00D4A1', width: 2, lineStyle: 'solid', opacity: 0.16 };
const DEFAULT_TOOL_STYLES: Partial<Record<DrawingTool, ToolStylePreference>> = {
  trendline: { color: '#00D4A1', width: 2, lineStyle: 'dashed', opacity: 0.16 },
  ray: { color: '#38BDF8', width: 2, lineStyle: 'dashed', opacity: 0.16 },
  extendedline: { color: '#38BDF8', width: 2, lineStyle: 'dashed', opacity: 0.16 },
  hline: { color: '#FACC15', width: 2, lineStyle: 'solid', opacity: 0.16 },
  channel: { color: '#38BDF8', width: 2, lineStyle: 'dashed', opacity: 0.14 },
  support: { color: '#00D4A1', width: 2, lineStyle: 'solid', opacity: 0.18 },
  resistance: { color: '#FB7185', width: 2, lineStyle: 'solid', opacity: 0.18 },
  fibonacci: { color: '#FACC15', width: 1, lineStyle: 'dotted', opacity: 0.12 },
  fibextension: { color: '#FACC15', width: 1, lineStyle: 'dotted', opacity: 0.12 },
  measure: { color: '#FACC15', width: 2, lineStyle: 'dashed', opacity: 0.12 },
  short: { color: '#FB7185', width: 2, lineStyle: 'solid', opacity: 0.16 },
  long: { color: '#00D4A1', width: 2, lineStyle: 'solid', opacity: 0.16 },
  arrow: { color: '#FACC15', width: 2, lineStyle: 'solid', opacity: 0.16 },
  brush: { color: '#F8FAFC', width: 2, lineStyle: 'solid', opacity: 0.16 },
  text: { color: '#F8FAFC', width: 2, lineStyle: 'solid', opacity: 0.16 },
};

function getDefaultToolStyle(tool: DrawingTool): ToolStylePreference {
  return { ...DEFAULT_TOOL_STYLE, ...(DEFAULT_TOOL_STYLES[tool] || {}) };
}

function strokeDasharrayFor(lineStyle?: LineStyleOption, dashed?: boolean) {
  if (lineStyle === 'dotted') return '2 5';
  if (lineStyle === 'dashed' || dashed) return '6 4';
  return undefined;
}

function clampPopoverPosition(x: number, y: number) {
  if (typeof window === 'undefined') return { x, y };
  return {
    x: Math.max(12, Math.min(x + 10, window.innerWidth - 292)),
    y: Math.max(12, Math.min(y + 10, window.innerHeight - 330)),
  };
}
const TOOL_HINTS: Record<DrawingTool, string> = {
  cursor: 'Selecione, mova e ajuste desenhos.',
  trendline: 'Arraste entre dois pontos da tendência.',
  ray: 'Linha que continua para frente a partir do ponto inicial.',
  extendedline: 'Linha infinita atravessando todo o gráfico.',
  hline: 'Marque suporte, resistência, alvo ou alerta de preço.',
  vline: 'Marque candle, horário, notícia ou evento.',
  channel: 'Desenhe a inclinação do canal e a faixa paralela.',
  rectangle: 'Marque range, acumulação ou zona de interesse.',
  support: 'Marque zona onde compradores defenderam preço.',
  resistance: 'Marque zona onde vendedores defenderam preço.',
  fibonacci: 'Meça retrações do movimento.',
  fibextension: 'Projete alvos de extensão do movimento.',
  measure: 'Meça preço, percentual e tempo entre dois pontos.',
  long: 'Visualize risco e retorno para compra.',
  short: 'Visualize risco e retorno para venda.',
  arrow: 'Aponte rejeição, rompimento ou reteste.',
  brush: 'Desenho livre.',
  text: 'Anotação no gráfico.',
};

function id() {
  return `drawing_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function formatPrice(value: number) {
  return formatAssetPrice(value, { empty: '-' });
}

function formatDeltaPercent(start: number, end: number) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || start === 0) return '-';
  return `${(((end - start) / start) * 100).toFixed(2)}%`;
}

function numericPrice(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  const parsed = Number(String(value || '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export const ChartRenderer = React.memo(forwardRef<ChartRendererRef, ChartRendererProps>(({
  historicalData,
  emaData,
  indicatorsData,
  showRsi,
  showMacd,
  trend,
  symbol,
  timeframe,
  market,
  officialAnalysis,
  kronos,
  showKronos,
  indicatorVisibility,
  indicatorSettings,
  chartAlerts,
  onTimeframeChange,
  onOpenIndicators,
}, ref) => {
  const { theme } = useTheme();
  const isMobile = useIsMobile();
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const latestCandleRef = useRef<Kline | null>(null);
  const candlestickSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const barSeriesRef = useRef<ISeriesApi<'Bar'> | null>(null);
  const priceLineSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const areaSeriesRef = useRef<ISeriesApi<'Area'> | null>(null);
  const [chartStyle, setChartStyle] = useState<ChartStyle>(() => {
    try { const saved = localStorage.getItem('andros_live_chart_style_v1'); return saved === 'bars' || saved === 'line' || saved === 'area' ? saved : 'candles'; }
    catch { return 'candles'; }
  });
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const ema9SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema21SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema50SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema200SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const rsiSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const macdSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const macdLineSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const macdSignalSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const vwapSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bbUpperSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bbLowerSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bbBasisSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const kronosMedianRef = useRef<ISeriesApi<'Line'> | null>(null);
  const kronosP10Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const kronosP90Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const markersRef = useRef<SeriesMarker<Time>[]>([]);
  const nexusPriceLinesRef = useRef<IPriceLine[]>([]);

  const visibilityRef = useRef(indicatorVisibility);
  const settingsRef = useRef(indicatorSettings);
  const showRsiRef = useRef(showRsi);
  const showMacdRef = useRef(showMacd);

  useEffect(() => {
    visibilityRef.current = indicatorVisibility;
  }, [indicatorVisibility]);

  useEffect(() => {
    settingsRef.current = indicatorSettings;
  }, [indicatorSettings]);

  useEffect(() => {
    showRsiRef.current = showRsi;
    showMacdRef.current = showMacd;
  }, [showMacd, showRsi]);

  const [activeTool, setActiveTool] = useState<DrawingTool>('cursor');
  const [toolSettingsPopover, setToolSettingsPopover] = useState<{ tool: DrawingTool; x: number; y: number } | null>(null);
  const [toolPreferences, setToolPreferences] = useState<Record<string, ToolStylePreference>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const parsed = JSON.parse(window.localStorage.getItem(TOOL_STYLE_STORAGE_KEY) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);

  const undoStack = useRef<Drawing[][]>([]);
  const redoStack = useRef<Drawing[][]>([]);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  const setDrawingsWithHistory = useCallback((action: Drawing[] | ((current: Drawing[]) => Drawing[])) => {
    setDrawings((current) => {
      const resolved = typeof action === 'function' ? action(current) : action;
      if (JSON.stringify(current) !== JSON.stringify(resolved)) {
        undoStack.current.push(current.map(d => ({ ...d, points: d.points.map(p => ({ ...p })) })));
        redoStack.current = [];
      }
      return resolved;
    });
  }, []);

  const undo = useCallback(() => {
    if (undoStack.current.length === 0) return;
    const previous = undoStack.current.pop()!;
    setDrawings((current) => {
      redoStack.current.push(current.map(d => ({ ...d, points: d.points.map(p => ({ ...p })) })));
      return previous;
    });
  }, []);

  const redo = useCallback(() => {
    if (redoStack.current.length === 0) return;
    const next = redoStack.current.pop()!;
    setDrawings((current) => {
      undoStack.current.push(current.map(d => ({ ...d, points: d.points.map(p => ({ ...p })) })));
      return next;
    });
  }, []);
  const [isMagnetActive, setIsMagnetActive] = useState(false);
  const [showDrawings, setShowDrawings] = useState(true);
  const [showNexusOverlay, setShowNexusOverlay] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showMobileTools, setShowMobileTools] = useState(false);
  const ohlcContainerRef = useRef<HTMLDivElement>(null);
  const indValuesRef = useRef<HTMLDivElement>(null);
  const [fvgs, setFvgs] = useState<FVG[]>([]);
  const [, setViewportRevision] = useState(0);

  const [hoveredDrawingId, setHoveredDrawingId] = useState<string | null>(null);
  const [isPlacingDrawing, setIsPlacingDrawing] = useState(false);
  const clickStartPosRef = useRef<{ x: number; y: number } | null>(null);

  const loadedSymbol = useRef('');
  const toolHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  
  const vpData = useMemo(() => {
    if (!indicatorVisibility?.vp || historicalData.length === 0) return null;
    let targetCandles = historicalData;
    if (indicatorSettings?.vp?.type === 'session') {
      const lastDay = new Date(historicalData[historicalData.length - 1].time).getUTCDate();
      const sessionStartIndex = historicalData.findIndex(k => new Date(k.time).getUTCDate() === lastDay);
      if (sessionStartIndex !== -1) targetCandles = historicalData.slice(sessionStartIndex);
    }
    return calculateVolumeProfile(targetCandles, 80, indicatorSettings?.vp?.valueArea || 70);
  }, [indicatorVisibility?.vp, indicatorSettings?.vp, historicalData]);



  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const storageKey = useMemo(
    () => `alpha_live_pro_drawings:v2:${market}:${symbol}:${timeframe}`,
    [market, symbol, timeframe]
  );
  const loadedStorageKey = useRef('');
  const drawingRef = useRef<{ id: string } | null>(null);
  const editingRef = useRef<{
    id: string;
    mode: 'move' | 'point';
    index?: number;
    start: ChartPoint;
    original: ChartPoint[];
  } | null>(null);

  const selectedDrawing = drawings.find((drawing) => drawing.id === selectedDrawingId) || null;
  const rawOfficialScore = officialAnalysis?.confidenceScore;
  const officialScore = rawOfficialScore !== undefined && rawOfficialScore !== null && Number.isFinite(Number(rawOfficialScore))
    ? Number(rawOfficialScore)
    : null;
  const officialSignal = String(officialAnalysis?.rawSignal || officialAnalysis?.signal || '').trim().toUpperCase();
  const hasOfficialSignal = Boolean(officialSignal && (
    officialAnalysis?.rawSignal ||
    (officialAnalysis?.symbol && officialAnalysis.symbol !== '---' && officialAnalysis.symbol.toUpperCase() === symbol.toUpperCase()) ||
    (officialScore !== null && officialScore > 0)
  ));
  const officialPatterns = officialAnalysis?.detectedPatterns || officialAnalysis?.patterns || [];
  const validationMap = officialAnalysis?.validationMap || officialAnalysis?.result?.validationMap || officialAnalysis?.detailedAnalysis?.validationMap || null;
  const validationMapAnnotations = useMemo(
    () => (showNexusOverlay ? buildChartAnnotations(validationMap) : null),
    [showNexusOverlay, validationMap]
  );
  const activeToolLabel = TOOL_SECTIONS.flatMap((section) => section.tools).find((item) => item.tool === activeTool)?.label || 'Selecionar';
  const activeToolHint = TOOL_HINTS[activeTool] || TOOL_HINTS.cursor;
  const openToolSettings = useCallback((tool: DrawingTool, x: number, y: number) => {
    setActiveTool(tool);
    setToolSettingsPopover({ tool, ...clampPopoverPosition(x, y) });
  }, []);
  const cancelToolHold = useCallback(() => {
    if (toolHoldTimerRef.current) {
      clearTimeout(toolHoldTimerRef.current);
      toolHoldTimerRef.current = null;
    }
  }, []);
  const getToolStyle = useCallback((tool: DrawingTool): ToolStylePreference => ({
    ...getDefaultToolStyle(tool),
    ...(toolPreferences[tool] || {}),
  }), [toolPreferences]);
  const updateToolPreference = useCallback((tool: DrawingTool, changes: Partial<ToolStylePreference>) => {
    setToolPreferences((current) => {
      const nextStyle = { ...getDefaultToolStyle(tool), ...(current[tool] || {}), ...changes };
      return { ...current, [tool]: nextStyle };
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(TOOL_STYLE_STORAGE_KEY, JSON.stringify(toolPreferences));
  }, [toolPreferences]);

  useEffect(() => () => cancelToolHold(), [cancelToolHold]);

  useEffect(() => {
    let active = true;
    const loadFromServer = async () => {
      try {
        const layout = await fetchChartLayout(symbol, market, timeframe);
        if (active) {
          setDrawings(layout?.drawings || []);
          loadedSymbol.current = symbol;
          setSelectedDrawingId(null);
          undoStack.current = [];
          redoStack.current = [];
        }
      } catch (error) {
        console.error("Failed to load drawings from server", error);
        setDrawings([]);
      }
    };
    
    if (symbol) {
      loadFromServer();
    }
    return () => { active = false; };
  }, [symbol, market, timeframe]);

  useEffect(() => {
    if (loadedSymbol.current !== symbol) return;
    if (!symbol) return;

    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = setTimeout(() => {
      saveChartLayout(symbol, { 
        timeframe, 
        indicators: indicatorVisibility, 
        drawings,
        officialAnalysis,
        indicatorVisibility,
        indicatorSettings,
        chartAlerts
      }, market)
        .catch(console.error);
    }, 1500);

    return () => {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, [drawings, symbol, market, timeframe, indicatorVisibility]);

  const getSnapPoint = useCallback((time: number, price: number) => {
    if (!isMagnetActive) return { time, price };
    
    const candidates: number[] = [];
    let closestCandleTime = time;
    
    // 1. OHLC of the nearest candle
    if (historicalData.length > 0) {
      const candle = historicalData.reduce((previous, current) => (
        Math.abs(current.time / 1000 - time) < Math.abs(previous.time / 1000 - time) ? current : previous
      ));
      candidates.push(candle.open, candle.high, candle.low, candle.close);
      closestCandleTime = candle.time / 1000;
    }
    
    // 2. Current price (last candle close)
    if (historicalData.length > 0) {
      candidates.push(historicalData[historicalData.length - 1].close);
    }
    
    // 3. Support/Resistance levels from officialAnalysis
    if (officialAnalysis) {
      const supports = officialAnalysis.supports || [];
      const resistances = officialAnalysis.resistances || [];
      const entry = officialAnalysis.entryPrice || officialAnalysis.tradeStrategy?.entry;
      const stop = officialAnalysis.stopLoss || officialAnalysis.tradeStrategy?.stopLoss;
      const target1 = officialAnalysis.takeProfit1 || officialAnalysis.tradeStrategy?.takeProfit;
      const target2 = officialAnalysis.takeProfit2 || officialAnalysis.tradeStrategy?.takeProfit2;
      const target3 = officialAnalysis.takeProfit3 || officialAnalysis.tradeStrategy?.takeProfit3;
      
      supports.forEach((s) => { if (typeof s === 'number') candidates.push(s); });
      resistances.forEach((r) => { if (typeof r === 'number') candidates.push(r); });
      if (typeof entry === 'number') candidates.push(entry);
      if (typeof stop === 'number') candidates.push(stop);
      if (typeof target1 === 'number') candidates.push(target1);
      if (typeof target2 === 'number') candidates.push(target2);
      if (typeof target3 === 'number') candidates.push(target3);
      
      // Validation map scenario levels
      const validationMap = officialAnalysis.validationMap || officialAnalysis.result?.validationMap || officialAnalysis.detailedAnalysis?.validationMap;
      if (validationMap) {
        const longRetest = validationMap.longScenario?.retestZone || validationMap.longScenario?.suggestedEntryZone;
        const shortRetest = validationMap.shortScenario?.retestZone || validationMap.shortScenario?.suggestedEntryZone;
        if (longRetest) {
          if (typeof longRetest.min === 'number') candidates.push(longRetest.min);
          if (typeof longRetest.max === 'number') candidates.push(longRetest.max);
        }
        if (shortRetest) {
          if (typeof shortRetest.min === 'number') candidates.push(shortRetest.min);
          if (typeof shortRetest.max === 'number') candidates.push(shortRetest.max);
        }
        const longStop = validationMap.longScenario?.stopLoss;
        const shortStop = validationMap.shortScenario?.stopLoss;
        if (typeof longStop === 'number') candidates.push(longStop);
        if (typeof shortStop === 'number') candidates.push(shortStop);
        
        const longTargets = validationMap.longScenario?.targets || {};
        const shortTargets = validationMap.shortScenario?.targets || {};
        Object.values(longTargets).forEach((t) => { if (typeof t === 'number') candidates.push(t); });
        Object.values(shortTargets).forEach((t) => { if (typeof t === 'number') candidates.push(t); });
      }
    }
    
    // Find closest candidate
    if (candidates.length === 0) return { time, price };
    
    const snappedPrice = candidates.reduce((previous, current) => (
      Math.abs(current - price) < Math.abs(previous - price) ? current : previous
    ));
    
    // Only snap if within 2% of the price delta
    const priceDeltaPct = Math.abs(snappedPrice - price) / price;
    if (priceDeltaPct < 0.02) {
      return { time: closestCandleTime, price: snappedPrice };
    }
    
    return { time, price };
  }, [historicalData, isMagnetActive, officialAnalysis]);

  const pointFromMouseEvent = useCallback((event: React.MouseEvent): ChartPoint | null => {
    if (!chartContainerRef.current || !chartRef.current || !candlestickSeriesRef.current) return null;
    const bounds = chartContainerRef.current.getBoundingClientRect();
    const time = chartRef.current.timeScale().coordinateToTime(event.clientX - bounds.left);
    const price = candlestickSeriesRef.current.coordinateToPrice(event.clientY - bounds.top);
    if (time === null || price === null) return null;
    return getSnapPoint(Number(time), price);
  }, [getSnapPoint]);

  useEffect(() => {
    const container = chartContainerRef.current;
    if (!container) return;
    let disposed = false;
    const isLight = theme === 'light';
    const initialWidth = Math.max(container.clientWidth || container.getBoundingClientRect().width || 0, 1);
    const initialHeight = Math.max(container.clientHeight || container.getBoundingClientRect().height || 0, 1);
    const chart = createChart(container, {
      width: initialWidth,
      height: initialHeight,
      layout: {
        background: { color: isLight ? '#F8FAFC' : '#0B1016' },
        textColor: isLight ? '#334155' : '#94A3B8',
        fontFamily: 'Inter, sans-serif'
      },
      grid: {
        vertLines: { color: isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(51, 65, 85, 0.22)' },
        horzLines: { color: isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(51, 65, 85, 0.22)' },
      },
      crosshair: {
        mode: 0,
        vertLine: { color: isLight ? '#94A3B8' : '#64748B', labelBackgroundColor: isLight ? '#64748B' : '#111827' },
        horzLine: { color: isLight ? '#94A3B8' : '#64748B', labelBackgroundColor: isLight ? '#64748B' : '#111827' },
      },
      timeScale: { borderColor: isLight ? '#E2E8F0' : '#1E293B', borderVisible: !isMobile, timeVisible: true, secondsVisible: false },
      rightPriceScale: { borderColor: isLight ? '#E2E8F0' : '#1E293B', borderVisible: !isMobile, scaleMargins: { top: 0.08, bottom: 0.25 } },
      // Keep ownership of resize scheduling in React. The library's autoSize
      // observer can otherwise paint a disposed canvas when this component is
      // moved into/out of the fullscreen portal on Android WebViews.
      autoSize: false,
    });
    chartRef.current = chart;
    candlestickSeriesRef.current = chart.addCandlestickSeries({
      upColor: '#00D4A1',
      downColor: '#F43F5E',
      borderVisible: false,
      wickUpColor: '#00D4A1',
      wickDownColor: '#F43F5E',
    });
    barSeriesRef.current = chart.addBarSeries({ upColor: '#00D4A1', downColor: '#F43F5E', visible: false });
    priceLineSeriesRef.current = chart.addLineSeries({ color: '#38BDF8', lineWidth: 2, visible: false });
    areaSeriesRef.current = chart.addAreaSeries({ lineColor: '#38BDF8', topColor: 'rgba(56,189,248,0.25)', bottomColor: 'rgba(56,189,248,0.02)', lineWidth: 2, visible: false });
    volumeSeriesRef.current = chart.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: '' });
    volumeSeriesRef.current.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    ema9SeriesRef.current = chart.addLineSeries({ color: '#FACC15', lineWidth: 1, title: isMobile ? '' : 'EMA 9' });
    ema21SeriesRef.current = chart.addLineSeries({ color: '#38BDF8', lineWidth: 1, title: isMobile ? '' : 'EMA 21' });
    ema50SeriesRef.current = chart.addLineSeries({ color: '#F97316', lineWidth: 2, title: isMobile ? '' : 'EMA 50' });
    ema200SeriesRef.current = chart.addLineSeries({ color: '#A78BFA', lineWidth: 2, title: isMobile ? '' : 'EMA 200' });
    rsiSeriesRef.current = chart.addLineSeries({ color: '#C084FC', lineWidth: 2, priceScaleId: 'rsi-pane', title: 'RSI' });
    chart.priceScale('rsi-pane').applyOptions({ scaleMargins: { top: 0.7, bottom: 0.1 }, borderVisible: false });
    macdSeriesRef.current = chart.addHistogramSeries({ priceScaleId: 'macd-pane', title: 'MACD' });
    macdLineSeriesRef.current = chart.addLineSeries({ color: '#38BDF8', lineWidth: 1, priceScaleId: 'macd-pane' });
    macdSignalSeriesRef.current = chart.addLineSeries({ color: '#FB7185', lineWidth: 1, priceScaleId: 'macd-pane' });
    chart.priceScale('macd-pane').applyOptions({ scaleMargins: { top: 0.84, bottom: 0 }, borderVisible: false });

    vwapSeriesRef.current = chart.addLineSeries({ color: '#EAB308', lineWidth: 2, title: 'VWAP' });
    bbUpperSeriesRef.current = chart.addLineSeries({ color: 'rgba(56, 189, 248, 0.6)', lineWidth: 1, title: 'BB Upper' });
    bbLowerSeriesRef.current = chart.addLineSeries({ color: 'rgba(56, 189, 248, 0.6)', lineWidth: 1, title: 'BB Lower' });
    bbBasisSeriesRef.current = chart.addLineSeries({ color: 'rgba(56, 189, 248, 0.3)', lineWidth: 1, title: 'BB Basis' });
    kronosMedianRef.current = chart.addLineSeries({ color: '#f9c74f', lineWidth: 2, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false });
    kronosP10Ref.current = chart.addLineSeries({ color: 'rgba(249,199,79,0.5)', lineWidth: 1, lineStyle: LineStyle.Dotted, priceLineVisible: false, lastValueVisible: false });
    kronosP90Ref.current = chart.addLineSeries({ color: 'rgba(249,199,79,0.5)', lineWidth: 1, lineStyle: LineStyle.Dotted, priceLineVisible: false, lastValueVisible: false });

    chart.subscribeCrosshairMove((parameter) => {
      const ohlcContainer = ohlcContainerRef.current;
      const indValuesContainer = indValuesRef.current;

      if (!parameter.time || !candlestickSeriesRef.current) {
        if (ohlcContainer) {
          const latest = latestCandleRef.current;
          ohlcContainer.innerHTML = latest ? `
            <span>O <b class="text-white">${formatPrice(latest.open)}</b></span>
            <span>H <b class="text-emerald-400">${formatPrice(latest.high)}</b></span>
            <span>L <b class="text-rose-400">${formatPrice(latest.low)}</b></span>
            <span>C <b class="${latest.close >= latest.open ? 'text-emerald-400' : 'text-rose-400'}">${formatPrice(latest.close)}</b></span>
          ` : '';
        }
        if (indValuesContainer) {
          indValuesContainer.innerHTML = `
            <div class="rounded bg-[#090D12]/70 border border-white/10 px-2 py-1 text-[9px] font-bold text-white/40 uppercase">Sem candle selecionado</div>
          `;
        }
        return;
      }

      const candle = parameter.seriesData.get(candlestickSeriesRef.current) as CandlestickData | undefined;
      const volume = volumeSeriesRef.current ? parameter.seriesData.get(volumeSeriesRef.current) as HistogramData | undefined : undefined;
      if (candle && ohlcContainer) {
        ohlcContainer.innerHTML = `
          <span>O <b class="text-white">${formatPrice(candle.open)}</b></span>
          <span>H <b class="text-emerald-400">${formatPrice(candle.high)}</b></span>
          <span>L <b class="text-rose-400">${formatPrice(candle.low)}</b></span>
          <span>C <b class="${candle.close >= candle.open ? 'text-emerald-400' : 'text-rose-400'}">${formatPrice(candle.close)}</b></span>
          ${volume && Number.isFinite(volume.value) ? `<span>Vol <b class="text-white">${Number(volume.value).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</b></span>` : ''}
        `;
      } else if (ohlcContainer) {
        ohlcContainer.innerHTML = '';
      }

      if (indValuesContainer) {
        const vis = visibilityRef.current || {};
        const setts = settingsRef.current || {};

        const ema9Period = setts.ema9?.period ?? 9;
        const ema21Period = setts.ema21?.period ?? 21;
        const ema50Period = setts.ema50?.period ?? 50;
        const ema200Period = setts.ema200?.period ?? 200;

        const ema9 = vis.ema9 !== false ? parameter.seriesData.get(ema9SeriesRef.current!) as LineData : null;
        const ema21 = vis.ema21 !== false ? parameter.seriesData.get(ema21SeriesRef.current!) as LineData : null;
        const ema50 = vis.ema50 !== false ? parameter.seriesData.get(ema50SeriesRef.current!) as LineData : null;
        const ema200 = vis.ema200 !== false ? parameter.seriesData.get(ema200SeriesRef.current!) as LineData : null;
        const rsi = showRsiRef.current && vis.rsi !== false ? parameter.seriesData.get(rsiSeriesRef.current!) as LineData : null;
        const macd = showMacdRef.current && vis.macd !== false ? parameter.seriesData.get(macdLineSeriesRef.current!) as LineData : null;

        const emaParts = [
          ema9 && `<span class="text-[9px] font-bold text-[#FACC15]">EMA${ema9Period} ${formatPrice(Number(ema9.value || 0))}</span>`,
          ema21 && `<span class="text-[9px] font-bold text-[#38BDF8]">EMA${ema21Period} ${formatPrice(Number(ema21.value || 0))}</span>`,
          ema50 && `<span class="text-[9px] font-bold text-[#F97316]">EMA${ema50Period} ${formatPrice(Number(ema50.value || 0))}</span>`,
          ema200 && `<span class="text-[9px] font-bold text-[#A78BFA]">EMA${ema200Period} ${formatPrice(Number(ema200.value || 0))}</span>`,
        ].filter(Boolean);

        const oscParts = [
          rsi && `<span class="text-[9px] font-bold text-[#C084FC]">RSI ${Number(rsi.value || 0).toFixed(2)}</span>`,
          macd && `<span class="text-[9px] font-bold text-[#38BDF8]">MACD ${Number(macd.value || 0).toFixed(4)}</span>`,
        ].filter(Boolean);

        let html = '';
        if (emaParts.length > 0) {
          html += `
            <div class="flex gap-2 rounded bg-[#090D12]/85 border border-white/10 px-2 py-1">
              ${emaParts.join('')}
            </div>
          `;
        }
        if (oscParts.length > 0) {
          html += `
            <div class="flex gap-2 rounded bg-[#090D12]/85 border border-white/10 px-2 py-1">
              ${oscParts.join('')}
            </div>
          `;
        }

        indValuesContainer.innerHTML = html;
      }
    });
    chart.timeScale().subscribeVisibleTimeRangeChange(() => {
      if (!disposed) setViewportRevision((revision) => revision + 1);
    });

    let resizeFrame: number | null = null;
    const resizeChart = () => {
      if (disposed) return;
      const rect = container.getBoundingClientRect();
      const width = Math.floor(container.clientWidth || rect.width || 0);
      const height = Math.floor(container.clientHeight || rect.height || 0);
      if (width < 2 || height < 2) return;
      try {
        chart.resize(width, height);
      } catch (error) {
        // A browser can deliver one last resize notification during teardown.
        // Ignore only that lifecycle race; never surface it as an app crash.
        if (!disposed) console.warn('[CHART] Resize ignorado durante ciclo de vida:', error);
      }
    };
    const scheduleResize = () => {
      if (disposed) return;
      if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => {
        resizeFrame = null;
        resizeChart();
      });
    };
    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(scheduleResize)
      : null;
    resizeObserver?.observe(container);
    window.addEventListener('resize', scheduleResize);
    window.addEventListener('orientationchange', scheduleResize);
    window.addEventListener('pageshow', scheduleResize);
    const recoveryTimers = [0, 100, 300, 700].map((delay) => window.setTimeout(scheduleResize, delay));
    scheduleResize();

    return () => {
      disposed = true;
      resizeObserver?.disconnect();
      recoveryTimers.forEach((timer) => window.clearTimeout(timer));
      if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
      window.removeEventListener('resize', scheduleResize);
      window.removeEventListener('orientationchange', scheduleResize);
      window.removeEventListener('pageshow', scheduleResize);
      if (chartRef.current === chart) chartRef.current = null;
      if (candlestickSeriesRef.current) candlestickSeriesRef.current = null;
      barSeriesRef.current = null;
      priceLineSeriesRef.current = null;
      areaSeriesRef.current = null;
      volumeSeriesRef.current = null;
      ema9SeriesRef.current = null;
      ema21SeriesRef.current = null;
      ema50SeriesRef.current = null;
      ema200SeriesRef.current = null;
      rsiSeriesRef.current = null;
      macdSeriesRef.current = null;
      macdLineSeriesRef.current = null;
      macdSignalSeriesRef.current = null;
      vwapSeriesRef.current = null;
      bbUpperSeriesRef.current = null;
      bbLowerSeriesRef.current = null;
      bbBasisSeriesRef.current = null;
      kronosMedianRef.current = null;
      kronosP10Ref.current = null;
      kronosP90Ref.current = null;
      markersRef.current = [];
      nexusPriceLinesRef.current = [];
      try {
        chart.remove();
      } catch (error) {
        // Cleanup must remain idempotent during route changes and HMR.
        console.warn('[CHART] Instância já descartada durante cleanup:', error);
      }
    };
  // The chart must survive fullscreen portal moves. Theme, mobile options,
  // data and overlays are updated by the effects below without recreating it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const candles = chartStyle === 'candles';
    candlestickSeriesRef.current?.applyOptions({ upColor: candles ? '#00D4A1' : 'transparent', downColor: candles ? '#F43F5E' : 'transparent', wickUpColor: candles ? '#00D4A1' : 'transparent', wickDownColor: candles ? '#F43F5E' : 'transparent', priceLineVisible: candles });
    barSeriesRef.current?.applyOptions({ visible: chartStyle === 'bars' });
    priceLineSeriesRef.current?.applyOptions({ visible: chartStyle === 'line' });
    areaSeriesRef.current?.applyOptions({ visible: chartStyle === 'area' });
    try { localStorage.setItem('andros_live_chart_style_v1', chartStyle); } catch { /* preference is optional */ }
  }, [chartStyle]);

  useEffect(() => {
    const resize = () => {
      if (!chartRef.current || !chartContainerRef.current) return;
      chartRef.current.applyOptions({
        width: chartContainerRef.current.clientWidth,
        height: chartContainerRef.current.clientHeight,
      });
    };
    window.addEventListener('resize', resize);
    const timer = setTimeout(resize, 80);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', resize);
    };
  }, [isFullscreen]);

  useEffect(() => {
    if (!chartRef.current) return;
    const isLight = theme === 'light';
    chartRef.current.applyOptions({
      layout: {
        background: { color: isLight ? '#F8FAFC' : '#0B1016' },
        textColor: isLight ? '#334155' : '#94A3B8',
      },
      grid: {
        vertLines: { color: isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(51, 65, 85, 0.22)' },
        horzLines: { color: isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(51, 65, 85, 0.22)' },
      },
      crosshair: {
        vertLine: { color: isLight ? '#94A3B8' : '#64748B', labelBackgroundColor: isLight ? '#64748B' : '#111827' },
        horzLine: { color: isLight ? '#94A3B8' : '#64748B', labelBackgroundColor: isLight ? '#64748B' : '#111827' },
      },
      timeScale: { borderColor: isLight ? '#E2E8F0' : '#1E293B', borderVisible: !isMobile },
      rightPriceScale: { borderColor: isLight ? '#E2E8F0' : '#1E293B', borderVisible: !isMobile },
    });
  }, [theme, isMobile]);

  useEffect(() => {
    rsiSeriesRef.current?.applyOptions({ visible: showRsi });
    macdSeriesRef.current?.applyOptions({ visible: showMacd });
    macdLineSeriesRef.current?.applyOptions({ visible: showMacd });
    macdSignalSeriesRef.current?.applyOptions({ visible: showMacd });
    
    vwapSeriesRef.current?.applyOptions({ visible: indicatorVisibility?.vwap !== false });
    bbUpperSeriesRef.current?.applyOptions({ visible: indicatorVisibility?.bb === true });
    bbLowerSeriesRef.current?.applyOptions({ visible: indicatorVisibility?.bb === true });
    bbBasisSeriesRef.current?.applyOptions({ visible: indicatorVisibility?.bb === true });

    ema9SeriesRef.current?.applyOptions({ visible: indicatorVisibility?.ema9 !== false });
    ema21SeriesRef.current?.applyOptions({ visible: indicatorVisibility?.ema21 !== false });
    ema50SeriesRef.current?.applyOptions({ visible: indicatorVisibility?.ema50 !== false });
    ema200SeriesRef.current?.applyOptions({ visible: indicatorVisibility?.ema200 !== false });
  }, [indicatorVisibility, showMacd, showRsi]);

  useEffect(() => {
    const ema9Period = indicatorSettings?.ema9?.period ?? 9;
    const ema21Period = indicatorSettings?.ema21?.period ?? 21;
    const ema50Period = indicatorSettings?.ema50?.period ?? 50;
    const ema200Period = indicatorSettings?.ema200?.period ?? 200;

    ema9SeriesRef.current?.applyOptions({ title: isMobile ? '' : `EMA ${ema9Period}` });
    ema21SeriesRef.current?.applyOptions({ title: isMobile ? '' : `EMA ${ema21Period}` });
    ema50SeriesRef.current?.applyOptions({ title: isMobile ? '' : `EMA ${ema50Period}` });
    ema200SeriesRef.current?.applyOptions({ title: isMobile ? '' : `EMA ${ema200Period}` });
  }, [indicatorSettings, isMobile]);

  useEffect(() => {
    if (!candlestickSeriesRef.current) return;
    nexusPriceLinesRef.current.forEach((line) => candlestickSeriesRef.current?.removePriceLine(line));
    nexusPriceLinesRef.current = [];
    if (!showNexusOverlay || !officialAnalysis) return;

    const addLevel = (value: unknown, title: string, color: string, style = LineStyle.Dashed) => {
      const price = numericPrice(value);
      if (!price) return;
      const line = candlestickSeriesRef.current?.createPriceLine({
        price,
        title,
        color,
        lineStyle: style,
        lineWidth: 1,
        axisLabelVisible: !isMobile,
      });
      if (line) nexusPriceLinesRef.current.push(line);
    };

    (officialAnalysis.supports || []).slice(0, 2).forEach((price: number, index: number) => addLevel(price, `Suporte ${index + 1}`, '#0EA574'));
    (officialAnalysis.resistances || []).slice(0, 2).forEach((price: number, index: number) => addLevel(price, `Resistencia ${index + 1}`, '#E11D48'));
    addLevel(officialAnalysis.entryPrice || officialAnalysis.tradeStrategy?.entry, 'Entrada Nexus', '#38BDF8', LineStyle.Solid);
    addLevel(officialAnalysis.stopLoss || officialAnalysis.tradeStrategy?.stopLoss, 'Invalida', '#F43F5E', LineStyle.Solid);
    addLevel(officialAnalysis.takeProfit1 || officialAnalysis.tradeStrategy?.takeProfit, 'Alvo 1', '#10B981', LineStyle.Solid);
    addLevel(officialAnalysis.takeProfit2 || officialAnalysis.tradeStrategy?.takeProfit2, 'Alvo 2', '#22C55E');
    addLevel(officialAnalysis.takeProfit3 || officialAnalysis.tradeStrategy?.takeProfit3, 'Alvo 3', '#84CC16');
  }, [isFullscreen, officialAnalysis, showNexusOverlay, isMobile]);

  const confirmedSnapshot = useOfficialIndicatorSnapshot(symbol, market, timeframe, officialAnalysis?.chartIndicatorSnapshot, indicatorSettings);
  useEffect(() => {
    const matches = kronos && kronos.identity.timeframe === timeframe && kronos.identity.market === market &&
      sameKronosSymbol(kronos.identity.symbol, confirmedSnapshot?.symbol || '') && confirmedSnapshot?.exchange === kronos.identity.exchange &&
      matchesKronosChartAnchor(confirmedSnapshot, kronos) && Date.now() < kronos.validUntil;
    const step = ({ '5m': 300, '15m': 900, '1h': 3600, '4h': 14400 } as Record<string, number>)[timeframe];
    const points = showKronos && matches && step ? kronos.summary.trajectory : [];
    const range = chartRef.current?.timeScale().getVisibleRange();
    for (const [ref, field] of [[kronosMedianRef, 'median'], [kronosP10Ref, 'p10'], [kronosP90Ref, 'p90']] as const) {
      ref.current?.setData(points.map((point, index) => ({ time: (kronos!.lastClosedAt / 1000 + index * step) as Time, value: point[field] })));
    }
    if (range) chartRef.current?.timeScale().setVisibleRange(range);
  }, [kronos, showKronos, timeframe, market, symbol, confirmedSnapshot]);
  const applyConfirmedIndicators = useCallback(() => {
    const snapshot = confirmedSnapshot;
    const points = (key: string) => officialPoints(snapshot, key);
    ema9SeriesRef.current?.setData(points('ema9'));
    ema21SeriesRef.current?.setData(points('ema21'));
    ema50SeriesRef.current?.setData(points('ema50'));
    ema200SeriesRef.current?.setData(points('ema200'));

    rsiSeriesRef.current?.setData(points('rsi'));
    macdSeriesRef.current?.setData(points('macdHistogram').map(p => ({ ...p, color: p.value >= 0 ? 'rgba(0,212,161,0.55)' : 'rgba(244,63,94,0.55)' })));
    macdLineSeriesRef.current?.setData(points('macd'));
    macdSignalSeriesRef.current?.setData(points('macdSignal'));
    vwapSeriesRef.current?.setData(points('vwap'));
    bbUpperSeriesRef.current?.setData(points('bbUpper'));
    bbLowerSeriesRef.current?.setData(points('bbLower'));
    bbBasisSeriesRef.current?.setData(points('bbMiddle'));
  }, [confirmedSnapshot]);
  useEffect(() => { applyConfirmedIndicators(); }, [applyConfirmedIndicators, isFullscreen]);
  const handleSetData = (candles: Kline[], emas: ChartEmaHistory, indicatorSet: ChartIndicatorHistory) => {
    if (!candlestickSeriesRef.current || !volumeSeriesRef.current) return;
    latestCandleRef.current = candles.at(-1) || null;
    if (latestCandleRef.current && ohlcContainerRef.current) {
      const candle = latestCandleRef.current;
      ohlcContainerRef.current.innerHTML = `
        <span>O <b class="text-white">${formatPrice(candle.open)}</b></span>
        <span>H <b class="text-emerald-400">${formatPrice(candle.high)}</b></span>
        <span>L <b class="text-rose-400">${formatPrice(candle.low)}</b></span>
        <span>C <b class="${candle.close >= candle.open ? 'text-emerald-400' : 'text-rose-400'}">${formatPrice(candle.close)}</b></span>
      `;
    }
    const priceFormat = getChartPriceFormat(candles[candles.length - 1]?.close);
    [
      candlestickSeriesRef.current,
      barSeriesRef.current,
      priceLineSeriesRef.current,
      areaSeriesRef.current,
      ema9SeriesRef.current,
      ema21SeriesRef.current,
      ema50SeriesRef.current,
      ema200SeriesRef.current,
      vwapSeriesRef.current,
      bbUpperSeriesRef.current,
      bbLowerSeriesRef.current,
      bbBasisSeriesRef.current,
    ].forEach((series) => series?.applyOptions({ priceFormat }));
    candlestickSeriesRef.current.setData(candles.map((candle) => ({
      time: (candle.time / 1000) as Time,
      open: candle.open,
      high: candle.high,
      low: candle.low,
      close: candle.close,
    })));
    barSeriesRef.current?.setData(candles.map(c => ({ time: (c.time / 1000) as Time, open: c.open, high: c.high, low: c.low, close: c.close })));
    const closePoints = candles.map(c => ({ time: (c.time / 1000) as Time, value: c.close }));
    priceLineSeriesRef.current?.setData(closePoints);
    areaSeriesRef.current?.setData(closePoints);
    volumeSeriesRef.current.setData(indicatorSet?.volumes || []);
    applyConfirmedIndicators();

    setFvgs(detectFVGs(candles));


    markersRef.current = [];
    candlestickSeriesRef.current.setMarkers([]);
    chartRef.current?.timeScale().fitContent();
  };

  useEffect(() => {
    if (historicalData.length && chartRef.current) handleSetData(historicalData, emaData, indicatorsData);
  }, [historicalData, isFullscreen]);

  useImperativeHandle(ref, () => ({
    updateTick(kline) {
      if (confirmedSnapshot?.exchange && confirmedSnapshot.exchange !== 'binance') return;
      if (!candlestickSeriesRef.current) return;
      latestCandleRef.current = kline;
      const time = (kline.time / 1000) as Time;
      candlestickSeriesRef.current.update({ time, open: kline.open, high: kline.high, low: kline.low, close: kline.close });
      barSeriesRef.current?.update({ time, open: kline.open, high: kline.high, low: kline.low, close: kline.close });
      priceLineSeriesRef.current?.update({ time, value: kline.close });
      areaSeriesRef.current?.update({ time, value: kline.close });
      volumeSeriesRef.current?.update({
        time,
        value: kline.volume,
        color: kline.close >= kline.open ? 'rgba(0,212,161,0.38)' : 'rgba(244,63,94,0.38)',
      });
    },
    addSignal(signal) {
      const marker: SeriesMarker<Time> = {
        time: (signal.timestamp / 1000) as Time,
        position: signal.type === 'LONG' ? 'belowBar' : 'aboveBar',
        color: signal.type === 'LONG' ? '#00D4A1' : '#F43F5E',
        shape: signal.type === 'LONG' ? 'arrowUp' : 'arrowDown',
        text: `Prévia ${signal.type === 'LONG' ? 'de compra' : 'de venda'}`,
      };
      markersRef.current.push(marker);
      candlestickSeriesRef.current?.setMarkers(markersRef.current);
    },
    setData(candles, emas, indicators) {
      handleSetData(candles, emas, indicators);
    },
    toggleNexusOverlay() {
      setShowNexusOverlay((current) => !current);
    },
    openDrawingTools() {
      setShowMobileTools(true);
    },
    clearDrawings() {
      if (window.confirm('Apagar todos os desenhos deste ativo e timeframe?')) {
        setDrawingsWithHistory([]);
        setSelectedDrawingId(null);
      }
    },
  }));

  const beginDrawing = (event: React.MouseEvent) => {
    if (activeTool === 'cursor') return;
    cancelToolHold();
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
          const direction = drawing.type.toUpperCase() as 'LONG' | 'SHORT';
          const targetDiff = Math.abs(target.price - entry.price);
          const stopDiff = Math.abs(entry.price - stopPrice);
          const rr = stopDiff > 0 ? targetDiff / stopDiff : 1.5;
          return {
            ...drawing,
            points: [entry, target, { time: target.time, price: stopPrice }],
            tradePlan: {
              direction,
              entry: entry.price,
              stopLoss: stopPrice,
              targets: {
                tp1: target.price,
                tp2: direction === 'LONG' ? entry.price + targetDiff * 1.5 : entry.price - targetDiff * 1.5,
                tp3: direction === 'LONG' ? entry.price + targetDiff * 2.0 : entry.price - targetDiff * 2.0,
              },
              riskReward: {
                tp1: rr,
                tp2: rr * 1.5,
                tp3: rr * 2.0,
              },
              invalidation: direction === 'LONG' ? 'Perda do suporte' : 'Superação da resistência',
              reason: 'Alinhamento de estrutura manual'
            }
          };
        }
        return {
          ...drawing,
          points: drawing.type === 'brush' ? [...drawing.points, point] : [drawing.points[0], point]
        };
      }));
      drawingRef.current = null;
      setIsPlacingDrawing(false);
      setActiveTool('cursor');
      return;
    }

    const style = getToolStyle(activeTool);
    const drawing: Drawing = {
      id: id(),
      type: activeTool,
      points: activeTool === 'text' || activeTool === 'hline' || activeTool === 'vline' ? [point] : (activeTool === 'long' || activeTool === 'short' ? [point, point, { time: point.time, price: point.price * 0.995 }] : [point, point]),
      color: style.color,
      width: style.width,
      dashed: style.lineStyle !== 'solid',
      lineStyle: style.lineStyle,
      opacity: style.opacity,
      text: activeTool === 'text' ? 'Anotacao' : undefined,
    };
    
    // Add tradePlan for long/short tools initially
    if (activeTool === 'long' || activeTool === 'short') {
      const direction = activeTool.toUpperCase() as 'LONG' | 'SHORT';
      drawing.tradePlan = {
        direction,
        entry: point.price,
        stopLoss: point.price * (direction === 'LONG' ? 0.995 : 1.005),
        targets: {
          tp1: point.price * (direction === 'LONG' ? 1.015 : 0.985)
        },
        riskReward: {
          tp1: 3.0
        },
        invalidation: direction === 'LONG' ? 'Perda do suporte' : 'Superação da resistência',
        reason: 'Alinhamento de estrutura manual'
      };
    }

    setDrawingsWithHistory((current) => [...current, drawing]);
    setSelectedDrawingId(drawing.id);
    if (activeTool === 'text' || activeTool === 'hline' || activeTool === 'vline') {
      setActiveTool('cursor');
      return;
    }
    drawingRef.current = { id: drawing.id };
  };

  const beginEditing = (event: React.MouseEvent, drawing: Drawing, pointIndex?: number) => {
    if (activeTool !== 'cursor' || drawing.locked) return;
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
          const direction = drawing.type.toUpperCase() as 'LONG' | 'SHORT';
          const targetDiff = Math.abs(target.price - entry.price);
          const stopDiff = Math.abs(entry.price - stopPrice);
          const rr = stopDiff > 0 ? targetDiff / stopDiff : 1.5;
          return {
            ...drawing,
            points: [entry, target, { time: target.time, price: stopPrice }],
            tradePlan: {
              direction,
              entry: entry.price,
              stopLoss: stopPrice,
              targets: {
                tp1: target.price,
                tp2: direction === 'LONG' ? entry.price + targetDiff * 1.5 : entry.price - targetDiff * 1.5,
                tp3: direction === 'LONG' ? entry.price + targetDiff * 2.0 : entry.price - targetDiff * 2.0,
              },
              riskReward: {
                tp1: rr,
                tp2: rr * 1.5,
                tp3: rr * 2.0,
              },
              invalidation: direction === 'LONG' ? 'Perda do suporte' : 'Superação da resistência',
              reason: 'Alinhamento de estrutura manual'
            }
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
        const updatedPoints = drawing.points.map((original, index) => index === edit.index ? point : original);
        let tradePlanUpdate = {};
        if (drawing.type === 'long' || drawing.type === 'short') {
          const entry = updatedPoints[0].price;
          const target = updatedPoints[1].price;
          const stop = updatedPoints[2]?.price ?? entry;
          const direction = drawing.type.toUpperCase() as 'LONG' | 'SHORT';
          const targetDiff = Math.abs(target - entry);
          const stopDiff = Math.abs(entry - stop);
          const rr = stopDiff > 0 ? targetDiff / stopDiff : 0;
          tradePlanUpdate = {
            tradePlan: {
              direction,
              entry,
              stopLoss: stop,
              targets: {
                tp1: target,
                tp2: direction === 'LONG' ? entry + targetDiff * 1.5 : entry - targetDiff * 1.5,
                tp3: direction === 'LONG' ? entry + targetDiff * 2.0 : entry - targetDiff * 2.0,
              },
              riskReward: {
                tp1: rr,
                tp2: rr * 1.5,
                tp3: rr * 2.0,
              },
              invalidation: drawing.tradePlan?.invalidation || (direction === 'LONG' ? 'Perda do suporte' : 'Superação da resistência'),
              reason: drawing.tradePlan?.reason || 'Alinhamento de estrutura manual'
            }
          };
        }
        return { ...drawing, points: updatedPoints, ...tradePlanUpdate };
      }
      const deltaTime = point.time - edit.start.time;
      const deltaPrice = point.price - edit.start.price;
      const updatedPoints = edit.original.map((original) => ({ time: original.time + deltaTime, price: original.price + deltaPrice }));
      let tradePlanUpdate = {};
      if (drawing.type === 'long' || drawing.type === 'short') {
        const entry = updatedPoints[0].price;
        const target = updatedPoints[1].price;
        const stop = updatedPoints[2]?.price ?? entry;
        const direction = drawing.type.toUpperCase() as 'LONG' | 'SHORT';
        const targetDiff = Math.abs(target - entry);
        const stopDiff = Math.abs(entry - stop);
        const rr = stopDiff > 0 ? targetDiff / stopDiff : 0;
        tradePlanUpdate = {
          tradePlan: {
            direction,
            entry,
            stopLoss: stop,
            targets: {
              tp1: target,
              tp2: direction === 'LONG' ? entry + targetDiff * 1.5 : entry - targetDiff * 1.5,
              tp3: direction === 'LONG' ? entry + targetDiff * 2.0 : entry - targetDiff * 2.0,
            },
            riskReward: {
              tp1: rr,
              tp2: rr * 1.5,
              tp3: rr * 2.0,
            },
            invalidation: drawing.tradePlan?.invalidation || (direction === 'LONG' ? 'Perda do suporte' : 'Superação da resistência'),
            reason: drawing.tradePlan?.reason || 'Alinhamento de estrutura manual'
          }
        };
      }
      return {
        ...drawing,
        points: updatedPoints,
        ...tradePlanUpdate
      };
    }));
  };

  const endInteraction = (event?: React.MouseEvent) => {
    if (drawingRef.current || editingRef.current) {
      // Save history snapshot on interaction end
      undoStack.current.push(drawings.map(d => ({ ...d, points: d.points.map(p => ({ ...p })) })));
      redoStack.current = [];
    }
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
      setActiveTool('cursor');
    }
    editingRef.current = null;
  };

  const handleDrawingDoubleClick = (drawing: Drawing) => {
    if (drawing.type === 'text' && !drawing.locked) {
      setEditingTextId(drawing.id);
    }
  };

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;

      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedDrawingId) {
        setDrawingsWithHistory((current) => current.filter((drawing) => drawing.id !== selectedDrawingId));
        setSelectedDrawingId(null);
      }
      if (event.key === 'Escape') {
        if (isPlacingDrawing && drawingRef.current) {
          const targetId = drawingRef.current.id;
          setDrawingsWithHistory((current) => current.filter((d) => d.id !== targetId));
        }
        drawingRef.current = null;
        editingRef.current = null;
        setIsPlacingDrawing(false);
        setActiveTool('cursor');
        setEditingTextId(null);
      }

      if (event.altKey) {
        switch (event.key.toLowerCase()) {
          case 't': event.preventDefault(); setActiveTool('trendline'); break;
          case 'h': event.preventDefault(); setActiveTool('hline'); break;
          case 'v': event.preventDefault(); setActiveTool('vline'); break;
          case 'f': event.preventDefault(); setActiveTool('fibonacci'); break;
          case 'r': event.preventDefault(); setActiveTool('rectangle'); break;
          case 'm': event.preventDefault(); setActiveTool('measure'); break;
        }
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd' && selectedDrawingId) {
        event.preventDefault();
        duplicateSelected();
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        undo();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedDrawingId, selectedDrawing, drawings, isPlacingDrawing, undo, redo]);

  const updateSelected = (changes: Partial<Drawing>) => {
    if (!selectedDrawingId) return;
    setDrawingsWithHistory((current) => current.map((drawing) => drawing.id === selectedDrawingId ? { ...drawing, ...changes } : drawing));
  };

  const updateSelectedTradePlan = (key: string, value: string) => {
    if (!selectedDrawing || !selectedDrawingId) return;
    if (selectedDrawing.type !== 'long' && selectedDrawing.type !== 'short') return;
    
    const tp = { ...(selectedDrawing.tradePlan || {
      direction: selectedDrawing.type.toUpperCase() as 'LONG' | 'SHORT',
      entry: selectedDrawing.points[0].price,
      stopLoss: selectedDrawing.points[2]?.price ?? selectedDrawing.points[0].price * 0.995,
      targets: {
        tp1: selectedDrawing.points[1].price,
        tp2: selectedDrawing.points[1].price,
        tp3: selectedDrawing.points[1].price,
      },
      riskReward: {},
      invalidation: '',
      reason: ''
    }) };
    
    const points = selectedDrawing.points.map(p => ({ ...p }));
    
    if (key === 'direction') {
      tp.direction = value as 'LONG' | 'SHORT';
      selectedDrawing.type = value.toLowerCase() as 'long' | 'short';
    } else if (key === 'entry') {
      tp.entry = Number(value);
      points[0].price = Number(value);
    } else if (key === 'stopLoss') {
      tp.stopLoss = Number(value);
      if (!points[2]) points[2] = { ...points[0] };
      points[2].price = Number(value);
    } else if (key === 'tp1') {
      if (!tp.targets) tp.targets = {};
      tp.targets.tp1 = Number(value);
      points[1].price = Number(value);
    } else if (key === 'tp2') {
      if (!tp.targets) tp.targets = {};
      tp.targets.tp2 = Number(value);
    } else if (key === 'tp3') {
      if (!tp.targets) tp.targets = {};
      tp.targets.tp3 = Number(value);
    } else if (key === 'invalidation') {
      tp.invalidation = value;
    } else if (key === 'reason') {
      tp.reason = value;
    }
    
    const targetDiff = Math.abs((tp.targets?.tp1 ?? points[1].price) - (tp.entry ?? points[0].price));
    const stopDiff = Math.abs((tp.entry ?? points[0].price) - (tp.stopLoss ?? points[2]?.price ?? (tp.entry * 0.995)));
    const rr1 = stopDiff > 0 ? targetDiff / stopDiff : 0;
    
    tp.riskReward = {
      tp1: rr1,
      tp2: tp.targets?.tp2 ? Math.abs(tp.targets.tp2 - tp.entry) / stopDiff : rr1 * 1.5,
      tp3: tp.targets?.tp3 ? Math.abs(tp.targets.tp3 - tp.entry) / stopDiff : rr1 * 2.0,
    };
    
    updateSelected({
      type: selectedDrawing.type,
      points,
      tradePlan: tp
    });
  };

  const notifyNoValidScenario = () => {
    toast.info('Mapa IA em espera', {
      description: 'Nenhum cenário validado para desenhar agora. Aguarde rompimento, reteste ou confirmação.',
      duration: 5000,
    });
  };

  const generateAIDrawings = () => {
    const valMap = officialAnalysis?.validationMap || officialAnalysis?.result?.validationMap || officialAnalysis?.detailedAnalysis?.validationMap || null;
    const hasLong = Boolean(valMap?.longScenario?.enabled && valMap.longScenario.scenarioQuality !== 'INVALID');
    const hasShort = Boolean(valMap?.shortScenario?.enabled && valMap.shortScenario.scenarioQuality !== 'INVALID');

    if (!valMap || (!hasLong && !hasShort)) {
      notifyNoValidScenario();
      setDrawingsWithHistory((current) => current.filter((d) => d.source !== 'andros_ai'));
      return;
    }
    
    setDrawingsWithHistory((current) => {
      const manualDrawings = current.filter((d) => d.source !== 'andros_ai');
      
      const newAIDrawings: Drawing[] = [];
      
      const addScenarioDrawings = (scenario: ValidationMapScenario, direction: 'LONG' | 'SHORT') => {
        if (!scenario || !scenario.enabled || scenario.scenarioQuality === 'INVALID') return;
        
        const entry = scenario.retestZone?.max || scenario.suggestedEntryZone?.max || valMap.currentPrice;
        const target = scenario.targets?.tp1 || (direction === 'LONG' ? entry * 1.02 : entry * 0.98);
        const stop = scenario.stopLoss || (direction === 'LONG' ? entry * 0.995 : entry * 1.005);
        
        const color = direction === 'LONG' ? '#00D4A1' : '#F43F5E';
        
        const points = [
          { time: historicalData[historicalData.length - 1]?.time / 1000 || Date.now() / 1000, price: entry },
          { time: (historicalData[historicalData.length - 1]?.time / 1000 || Date.now() / 1000) + 3600 * 5, price: target },
          { time: historicalData[historicalData.length - 1]?.time / 1000 || Date.now() / 1000, price: stop }
        ];
        
        const setupDrawing: Drawing = {
          id: `ai_setup_${direction}_${Date.now()}`,
          type: direction.toLowerCase() as 'long' | 'short',
          points,
          color,
          width: 2,
          dashed: false,
          opacity: 0.15,
          source: 'andros_ai',
          tradePlan: {
            direction,
            entry,
            stopLoss: stop,
            targets: {
              tp1: scenario.targets?.tp1 || target,
              tp2: scenario.targets?.tp2,
              tp3: scenario.targets?.tp3,
            },
            riskReward: {
              tp1: scenario.riskReward?.tp1 || 1.5,
              tp2: scenario.riskReward?.tp2,
              tp3: scenario.riskReward?.tp3,
            },
            invalidation: scenario.invalidationCondition || (direction === 'LONG' ? 'Perda do suporte de reteste' : 'Superação da resistência de reteste'),
            reason: scenario.title || `${direction} via Mapa IA`
          }
        };
        
        newAIDrawings.push(setupDrawing);
        
        const retestMin = scenario.retestZone?.min || scenario.suggestedEntryZone?.min;
        const retestMax = scenario.retestZone?.max || scenario.suggestedEntryZone?.max;
        if (retestMin && retestMax) {
          const t1 = historicalData[historicalData.length - 10]?.time / 1000 || (Date.now() / 1000 - 36000);
          const t2 = historicalData[historicalData.length - 1]?.time / 1000 || (Date.now() / 1000);
          
          newAIDrawings.push({
            id: `ai_retest_zone_${direction}_${Date.now()}`,
            type: 'rectangle',
            points: [
              { time: t1, price: retestMax },
              { time: t2, price: retestMin }
            ],
            color,
            width: 1,
            dashed: true,
            lineStyle: 'dashed',
            opacity: 0.1,
            source: 'andros_ai',
            text: `ZONA DE RETESTE ${direction}`
          });
        }
      };
      
      if (hasLong) addScenarioDrawings(valMap.longScenario, 'LONG');
      if (hasShort) addScenarioDrawings(valMap.shortScenario, 'SHORT');
      
      const contextZones = valMap.marketContext?.relevantZones || [];
      contextZones.forEach((zone, i: number) => {
        const top = zone.top;
        const bottom = zone.bottom;
        if (top && bottom) {
          const t1 = historicalData[historicalData.length - 20]?.time / 1000 || (Date.now() / 1000 - 72000);
          const t2 = historicalData[historicalData.length - 1]?.time / 1000 || (Date.now() / 1000);
          const role = zone.role || 'support';
          
          newAIDrawings.push({
            id: `ai_zone_${role}_${i}_${Date.now()}`,
            type: role === 'support' ? 'support' : 'resistance',
            points: [
              { time: t1, price: top },
              { time: t2, price: bottom }
            ],
            color: role === 'support' ? '#00D4A1' : '#F43F5E',
            width: 1,
            dashed: false,
            opacity: 0.08,
            source: 'andros_ai'
          });
        }
      });
      
      return [...manualDrawings, ...newAIDrawings];
    });
  };

  const duplicateSelected = () => {
    if (!selectedDrawing) return;
    const timeOffset = Math.max(60, Math.abs((selectedDrawing.points[1]?.time || selectedDrawing.points[0].time) - selectedDrawing.points[0].time) * 0.08);
    const priceOffset = Math.max(Math.abs(selectedDrawing.points[0].price) * 0.002, Math.abs((selectedDrawing.points[1]?.price || selectedDrawing.points[0].price) - selectedDrawing.points[0].price) * 0.08);
    const copy: Drawing = {
      ...selectedDrawing,
      id: id(),
      locked: false,
      points: selectedDrawing.points.map((point) => ({ time: point.time + timeOffset, price: point.price + priceOffset })),
    };
    setDrawingsWithHistory((current) => [...current, copy]);
    setSelectedDrawingId(copy.id);
  };

  const handleToolPointerDown = (event: React.PointerEvent<HTMLButtonElement>, tool: DrawingTool) => {
    setActiveTool(tool);
    setToolSettingsPopover(null);
    cancelToolHold();
    const startX = event.clientX;
    const startY = event.clientY;
    toolHoldTimerRef.current = setTimeout(() => {
      toolHoldTimerRef.current = null;
      openToolSettings(tool, startX, startY);
    }, 3000);
  };

  const handleToolClick = (event: React.MouseEvent<HTMLButtonElement>, tool: DrawingTool) => {
    event.preventDefault();
    cancelToolHold();
    setActiveTool(tool);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setShowMobileTools(false);
    }
  };

  const toCoordinates = (drawing: Drawing) => {
    if (!chartRef.current || !candlestickSeriesRef.current) return [];
    return drawing.points.map((point) => ({
      x: chartRef.current!.timeScale().timeToCoordinate(point.time as Time),
      y: candlestickSeriesRef.current!.priceToCoordinate(point.price),
    })).filter((point) => point.x !== null && point.y !== null);
  };

  const priceToY = (price: number) => {
    if (!candlestickSeriesRef.current) return null;
    return candlestickSeriesRef.current.priceToCoordinate(price);
  };

  const renderValidationMapLayer = (annotations: ChartAnnotations | null) => {
    if (!annotations || !chartContainerRef.current || !candlestickSeriesRef.current) return null;

    const chartWidth = Math.max(chartContainerRef.current.clientWidth || 0, 1);
    const chartHeight = Math.max(chartContainerRef.current.clientHeight || 0, 1);
    const leftX = 64;
    const rightX = Math.max(leftX + 120, chartWidth - 72);
    const zoneStartX = Math.max(leftX, chartWidth * 0.48);
    const labelX = Math.min(rightX - 8, zoneStartX + 12);

    const zoneColor = (color: string | undefined) => color === 'red' ? '#F43F5E' : '#10B981';
    const renderZone = (zone: ZoneAnnotation & { color?: string }, key: string, fallbackColor: string, dashed = true) => {
      const yTop = priceToY(zone.top);
      const yBottom = priceToY(zone.bottom);
      if (yTop === null || yBottom === null) return null;
      const y = Math.min(yTop, yBottom);
      const height = Math.max(2, Math.abs(yBottom - yTop));
      const opacity = Number(zone.opacity ?? 0.25);
      return (
        <g key={key} pointerEvents="none">
          <rect
            x={zoneStartX}
            y={y}
            width={Math.max(80, rightX - zoneStartX)}
            height={height}
            rx="5"
            fill={fallbackColor}
            opacity={Math.max(0.05, opacity * 0.28)}
          />
          <rect
            x={zoneStartX}
            y={y}
            width={Math.max(80, rightX - zoneStartX)}
            height={height}
            rx="5"
            fill="none"
            stroke={fallbackColor}
            strokeWidth="1"
            strokeDasharray={dashed ? CONDITIONAL_STYLE.strokeDasharray : undefined}
            opacity={opacity}
          />
          {zone.label && (
            <text x={labelX} y={Math.max(12, y - 6)} fill={fallbackColor} fontSize="10" fontWeight="800">
              {zone.label}
            </text>
          )}
        </g>
      );
    };

    const renderLine = (line: { price: number; style?: string }, key: string, color: string, title: string, opacity = 0.55) => {
      const y = priceToY(line.price);
      if (y === null) return null;
      return (
        <g key={key} pointerEvents="none">
          <line
            x1={leftX}
            y1={y}
            x2={rightX}
            y2={y}
            stroke={color}
            strokeWidth="1.2"
            strokeDasharray={line.style === 'dashed' ? CONDITIONAL_STYLE.strokeDasharray : undefined}
            opacity={opacity}
          />
          <text x={rightX - 6} y={Math.max(12, y - 5)} textAnchor="end" fill={color} fontSize="9" fontWeight="800">
            {title}
          </text>
        </g>
      );
    };

    return (
      <g pointerEvents="none">
        {renderLine(annotations.currentPriceLine, 'validation-current-price', '#94A3B8', annotations.currentPriceLine.label, 0.42)}
        {annotations.resistanceLines.map((zone, index) => renderZone(zone, `validation-resistance-${index}`, '#F43F5E', true))}
        {annotations.supportLines.map((zone, index) => renderZone(zone, `validation-support-${index}`, '#10B981', true))}
        {annotations.retestZones.map((zone, index) => renderZone(zone, `validation-retest-${zone.direction}-${index}`, zoneColor(zone.color), true))}
        {annotations.conditionalProjections.map((projection, index) => {
          const fromY = priceToY(projection.fromPrice);
          const toY = priceToY(projection.toPrice);
          if (fromY === null || toY === null) return null;
          const color = projection.direction === 'LONG' ? '#10B981' : '#F43F5E';
          return (
            <g key={`validation-projection-${projection.direction}-${index}`} pointerEvents="none">
              <line
                x1={zoneStartX + 16}
                y1={fromY}
                x2={rightX - 28}
                y2={toY}
                stroke={color}
                strokeWidth="1.4"
                strokeDasharray={CONDITIONAL_STYLE.strokeDasharray}
                opacity={projection.opacity}
                markerEnd={`url(#validation-map-arrow-${projection.direction.toLowerCase()})`}
              />
            </g>
          );
        })}
        {annotations.targetLines.map((target, index) => renderLine(
          target,
          `validation-target-${target.direction}-${target.level}-${index}`,
          target.direction === 'LONG' ? '#22C55E' : '#F43F5E',
          `${target.level}${target.riskReward ? ` ${target.riskReward.toFixed(1)}R` : ''}`,
          target.opacity
        ))}
        {annotations.stopLines.map((stop, index) => renderLine(stop, `validation-stop-${stop.direction}-${index}`, '#F43F5E', `${stop.direction} STOP`, stop.opacity))}
        {annotations.labels.map((label, index) => {
          const y = priceToY(label.anchor.price);
          if (y === null) return null;
          const offset = label.anchor.position === 'above' ? -22 : label.anchor.position === 'below' ? 22 : 0;
          const badgeY = Math.min(Math.max(10, y + offset), chartHeight - 22);
          const fill = label.style === 'wait-badge' ? '#0B1117' : '#071018';
          const stroke = label.style === 'wait-badge' ? 'rgba(148,163,184,0.34)' : 'rgba(56,189,248,0.34)';
          return (
            <g key={`validation-label-${index}`} pointerEvents="none">
              <rect x={leftX} y={badgeY - 11} width={Math.min(220, chartWidth - leftX - 16)} height="22" rx="7" fill={fill} stroke={stroke} opacity="0.92" />
              <text x={leftX + 10} y={badgeY + 4} fill="#CBD5E1" fontSize="9" fontWeight="800">
                {label.text}
              </text>
            </g>
          );
        })}
      </g>
    );
  };

  const renderNexusRiskOverlay = () => {
    if (!showNexusOverlay || !officialAnalysis || !chartContainerRef.current || !candlestickSeriesRef.current) return null;
    const entry = numericPrice(officialAnalysis.entryPrice || officialAnalysis.tradeStrategy?.entry);
    const stop = numericPrice(officialAnalysis.stopLoss || officialAnalysis.tradeStrategy?.stopLoss);
    const target = numericPrice(officialAnalysis.takeProfit1 || officialAnalysis.tradeStrategy?.takeProfit);
    if (!entry || !stop || !target) return null;
    const entryY = candlestickSeriesRef.current.priceToCoordinate(entry);
    const stopY = candlestickSeriesRef.current.priceToCoordinate(stop);
    const targetY = candlestickSeriesRef.current.priceToCoordinate(target);
    if (entryY === null || stopY === null || targetY === null) return null;

    const chartWidth = Math.max(chartContainerRef.current.clientWidth || 0, 1);
    const startX = Math.max(90, chartWidth * 0.58);
    const width = Math.max(170, chartWidth - startX - 18);
    const isLong = target > entry;
    const rewardColor = isLong ? '#10B981' : '#F43F5E';
    const riskColor = isLong ? '#F43F5E' : '#10B981';
    const rr = Math.abs(target - entry) / Math.max(Math.abs(entry - stop), entry * 0.0001);
    const labelX = startX + 10;

    return (
      <g pointerEvents="none">
        <rect
          x={startX}
          y={Math.min(entryY, targetY)}
          width={width}
          height={Math.max(2, Math.abs(entryY - targetY))}
          fill={rewardColor}
          opacity="0.13"
          rx="4"
        />
        <rect
          x={startX}
          y={Math.min(entryY, stopY)}
          width={width}
          height={Math.max(2, Math.abs(entryY - stopY))}
          fill={riskColor}
          opacity="0.12"
          rx="4"
        />
        <line x1={startX} y1={entryY} x2={startX + width} y2={entryY} stroke="#38BDF8" strokeWidth="2" />
        <line x1={startX} y1={targetY} x2={startX + width} y2={targetY} stroke={rewardColor} strokeWidth="1.5" strokeDasharray="6 4" />
        <line x1={startX} y1={stopY} x2={startX + width} y2={stopY} stroke={riskColor} strokeWidth="1.5" strokeDasharray="6 4" />
        {!isMobile && (
          <>
            <rect x={startX} y={Math.min(targetY, stopY) - 32} width={width} height="26" rx="6" fill="#071018" stroke="rgba(56,189,248,0.35)" opacity="0.96" />
            <text x={labelX} y={Math.min(targetY, stopY) - 14} fill="#E2E8F0" fontSize="10" fontWeight="800">
              Nexus mapa: entrada {formatPrice(entry)} | R:R {rr.toFixed(2)}
            </text>
            <text x={labelX} y={entryY - 6} fill="#38BDF8" fontSize="10" fontWeight="800">ENTRADA</text>
            <text x={labelX} y={targetY - 6} fill={rewardColor} fontSize="10" fontWeight="800">ALVO</text>
            <text x={labelX} y={stopY - 6} fill={riskColor} fontSize="10" fontWeight="800">INVALIDA</text>
          </>
        )}
      </g>
    );
  };

  const renderFVGOverlay = () => {
    if (!indicatorVisibility?.fvg || !chartRef.current || !candlestickSeriesRef.current) return null;
    const timeScale = chartRef.current.timeScale();
    const chartWidth = Math.max(chartContainerRef.current?.clientWidth || 0, 1);

    return (
      <g pointerEvents="none">
        {fvgs.map(fvg => {
          const x1 = timeScale.timeToCoordinate((fvg.time / 1000) as Time);
          const yTop = candlestickSeriesRef.current?.priceToCoordinate(fvg.top);
          const yBottom = candlestickSeriesRef.current?.priceToCoordinate(fvg.bottom);
          let x2 = fvg.endTime ? timeScale.timeToCoordinate((fvg.endTime / 1000) as Time) : chartWidth;
          
          if (x1 === null || yTop === null || yBottom === null) return null;
          if (x2 === null) x2 = chartWidth;
          
          const width = Math.max(2, x2 - x1);
          const height = Math.abs(yBottom - yTop);
          const y = Math.min(yTop, yBottom);
          
          const color = fvg.type === 'bullish' ? '#10B981' : '#F43F5E';
          const opacity = fvg.mitigated ? "0.05" : "0.15";

          return (
            <g key={fvg.id}>
              <rect
                x={x1}
                y={y}
                width={width}
                height={Math.max(1, height)}
                fill={color}
                opacity={opacity}
              />
              {!fvg.mitigated && (
                <rect
                  x={x1}
                  y={y}
                  width={width}
                  height={Math.max(1, height)}
                  fill="none"
                  stroke={color}
                  strokeWidth="1"
                  strokeDasharray="4 4"
                  opacity="0.3"
                />
              )}
            </g>
          );
        })}
      </g>
    );
  };

  const renderVolumeProfileOverlay = () => {
    if (!vpData || !chartContainerRef.current || !candlestickSeriesRef.current) return null;
    const chartWidth = Math.max(chartContainerRef.current.clientWidth || 0, 1);
    const maxVolume = Math.max(...vpData.bins.map(b => b.totalVolume));
    
    // Align to right edge
    const startX = chartWidth;
    const maxWidth = Math.min(250, chartWidth * 0.3); // max 250px or 30% of chart

    return (
      <g pointerEvents="none">
        {vpData.bins.map((bin, i) => {
          const yTop = candlestickSeriesRef.current?.priceToCoordinate(bin.priceEnd);
          const yBottom = candlestickSeriesRef.current?.priceToCoordinate(bin.priceStart);
          if (yTop === null || yBottom === null) return null;

          const height = Math.abs(yBottom - yTop);
          const y = Math.min(yTop, yBottom);
          if (bin.totalVolume === 0) return null;
          const barWidth = (bin.totalVolume / maxVolume) * maxWidth;
          
          const upWidth = (bin.upVolume / bin.totalVolume) * barWidth;
          const downWidth = (bin.downVolume / bin.totalVolume) * barWidth;

          const inValueArea = bin.priceStart >= vpData.val && bin.priceEnd <= vpData.vah;
          const opacity = inValueArea ? "0.6" : "0.2";

          return (
            <g key={`vp_${i}`}>
              <rect x={startX - barWidth} y={y} width={downWidth} height={Math.max(1, height - 1)} fill="#EAB308" opacity={opacity} />
              <rect x={startX - barWidth + downWidth} y={y} width={upWidth} height={Math.max(1, height - 1)} fill="#38BDF8" opacity={opacity} />
            </g>
          );
        })}
        {(() => {
          const pocY = candlestickSeriesRef.current?.priceToCoordinate(vpData.poc);
          if (pocY === null) return null;
          return <line x1={startX - maxWidth} y1={pocY} x2={startX} y2={pocY} stroke="#F43F5E" strokeWidth="2" strokeDasharray="4 4" />;
        })()}
      </g>
    );
  };

  const renderDrawing = (drawing: Drawing) => {
    const coordinates = toCoordinates(drawing);
    if (!coordinates.length) return null;
    const selected = drawing.id === selectedDrawingId;
    const hovered = drawing.id === hoveredDrawingId;
    const strokeDasharray = strokeDasharrayFor(drawing.lineStyle, drawing.dashed);
    
    const eventProps = {
      onMouseDown: (event: React.MouseEvent) => beginEditing(event, drawing),
      onMouseEnter: () => activeTool === 'cursor' && setHoveredDrawingId(drawing.id),
      onMouseLeave: () => activeTool === 'cursor' && setHoveredDrawingId(null),
      onDoubleClick: () => handleDrawingDoubleClick(drawing),
      style: { 
        pointerEvents: activeTool === 'cursor' ? 'all' : 'none', 
        cursor: drawing.locked ? 'not-allowed' : (selected ? 'grabbing' : 'grab') 
      } as React.CSSProperties,
    };
    
    const first = coordinates[0];
    const second = coordinates[1] || coordinates[0];
    const width = Math.max(1, drawing.width);
    const chartWidth = Math.max(chartContainerRef.current?.clientWidth || 0, 1);
    const chartHeight = Math.max(chartContainerRef.current?.clientHeight || 0, 1);
    const x = Math.min(first.x, second.x);
    const y = Math.min(first.y, second.y);
    const boxWidth = Math.abs(first.x - second.x);
    const boxHeight = Math.abs(first.y - second.y);
    
    const currentOpacity = hovered || selected ? Math.min(1, drawing.opacity + 0.3) : drawing.opacity;
    const currentWidth = hovered || selected ? width + 1.5 : width;
    
    let graphic: React.ReactNode = null;
    const projectLine = (mode: 'ray' | 'extendedline') => {
      const dx = second.x - first.x;
      const dy = second.y - first.y;
      if (Math.abs(dx) < 0.0001) {
        return mode === 'ray'
          ? { x1: first.x, y1: first.y, x2: first.x, y2: second.y >= first.y ? chartHeight : 0 }
          : { x1: first.x, y1: 0, x2: first.x, y2: chartHeight };
      }
      const slope = dy / dx;
      if (mode === 'ray') {
        const endX = second.x >= first.x ? chartWidth : 0;
        return { x1: first.x, y1: first.y, x2: endX, y2: first.y + slope * (endX - first.x) };
      }
      return { x1: 0, y1: first.y + slope * (0 - first.x), x2: chartWidth, y2: first.y + slope * (chartWidth - first.x) };
    };

    if (drawing.type === 'trendline') {
      graphic = (
        <g>
          <line
            x1={first.x} y1={first.y} x2={second.x} y2={second.y}
            stroke="transparent" strokeWidth="14"
            style={{ pointerEvents: activeTool === 'cursor' ? 'all' : 'none', cursor: drawing.locked ? 'not-allowed' : (selected ? 'grabbing' : 'grab') }}
            onMouseDown={(event) => beginEditing(event, drawing)}
            onMouseEnter={() => activeTool === 'cursor' && setHoveredDrawingId(drawing.id)}
            onMouseLeave={() => activeTool === 'cursor' && setHoveredDrawingId(null)}
            onDoubleClick={() => handleDrawingDoubleClick(drawing)}
          />
          <line
            x1={first.x} y1={first.y} x2={second.x} y2={second.y}
            stroke={drawing.color} strokeWidth={currentWidth} strokeDasharray={strokeDasharray}
            opacity={currentOpacity} style={{ pointerEvents: 'none' }}
          />
        </g>
      );
    } else if (drawing.type === 'ray' || drawing.type === 'extendedline') {
      const projected = projectLine(drawing.type);
      graphic = (
        <g>
          <line
            {...projected}
            stroke="transparent" strokeWidth="14"
            style={{ pointerEvents: activeTool === 'cursor' ? 'all' : 'none', cursor: drawing.locked ? 'not-allowed' : (selected ? 'grabbing' : 'grab') }}
            onMouseDown={(event) => beginEditing(event, drawing)}
            onMouseEnter={() => activeTool === 'cursor' && setHoveredDrawingId(drawing.id)}
            onMouseLeave={() => activeTool === 'cursor' && setHoveredDrawingId(null)}
            onDoubleClick={() => handleDrawingDoubleClick(drawing)}
          />
          <line
            {...projected}
            stroke={drawing.color} strokeWidth={currentWidth} strokeDasharray={strokeDasharray}
            opacity={currentOpacity} style={{ pointerEvents: 'none' }}
          />
          <circle cx={first.x} cy={first.y} r="3.5" fill={drawing.color} opacity="0.82" style={{ pointerEvents: 'none' }} />
        </g>
      );
    } else if (drawing.type === 'hline') {
      graphic = (
        <g>
          <line
            x1="0" y1={first.y} x2="100%" y2={first.y}
            stroke="transparent" strokeWidth="14"
            style={{ pointerEvents: activeTool === 'cursor' ? 'all' : 'none', cursor: drawing.locked ? 'not-allowed' : (selected ? 'grabbing' : 'grab') }}
            onMouseDown={(event) => beginEditing(event, drawing)}
            onMouseEnter={() => activeTool === 'cursor' && setHoveredDrawingId(drawing.id)}
            onMouseLeave={() => activeTool === 'cursor' && setHoveredDrawingId(null)}
            onDoubleClick={() => handleDrawingDoubleClick(drawing)}
          />
          <line
            x1="0" y1={first.y} x2="100%" y2={first.y}
            stroke={drawing.color} strokeWidth={currentWidth} strokeDasharray={strokeDasharray}
            opacity={currentOpacity} style={{ pointerEvents: 'none' }}
          />
          <rect x={chartWidth - 106} y={first.y - 11} width="100" height="20" rx="5" fill="#090D12" stroke={drawing.color} strokeWidth={hovered || selected ? 2 : 1} opacity="0.94" style={{ pointerEvents: 'none' }} />
          <text x={chartWidth - 98} y={first.y + 3} fill={drawing.color} fontSize="10" fontWeight="800" style={{ pointerEvents: 'none' }}>{formatPrice(drawing.points[0].price)}</text>
        </g>
      );
    } else if (drawing.type === 'vline') {
      graphic = (
        <g>
          <line
            x1={first.x} y1="0" x2={first.x} y2="100%"
            stroke="transparent" strokeWidth="14"
            style={{ pointerEvents: activeTool === 'cursor' ? 'all' : 'none', cursor: drawing.locked ? 'not-allowed' : (selected ? 'grabbing' : 'grab') }}
            onMouseDown={(event) => beginEditing(event, drawing)}
            onMouseEnter={() => activeTool === 'cursor' && setHoveredDrawingId(drawing.id)}
            onMouseLeave={() => activeTool === 'cursor' && setHoveredDrawingId(null)}
            onDoubleClick={() => handleDrawingDoubleClick(drawing)}
          />
          <line
            x1={first.x} y1="0" x2={first.x} y2="100%"
            stroke={drawing.color} strokeWidth={currentWidth} strokeDasharray={strokeDasharray}
            opacity={currentOpacity} style={{ pointerEvents: 'none' }}
          />
        </g>
      );
    } else if (drawing.type === 'channel') {
      const offset = Math.max(20, boxHeight * 0.35);
      graphic = (
        <g {...eventProps}>
          <path d={`M ${first.x} ${first.y} L ${second.x} ${second.y} L ${second.x} ${second.y + offset} L ${first.x} ${first.y + offset} Z`} fill={drawing.color} opacity={currentOpacity} />
          <line x1={first.x} y1={first.y} x2={second.x} y2={second.y} stroke={drawing.color} strokeWidth={currentWidth} />
          <line x1={first.x} y1={first.y + offset} x2={second.x} y2={second.y + offset} stroke={drawing.color} strokeWidth={currentWidth} />
        </g>
      );
    } else if (['rectangle', 'support', 'resistance'].includes(drawing.type)) {
      graphic = (
        <g {...eventProps}>
          <rect x={x} y={y} width={boxWidth} height={boxHeight} fill={drawing.color} opacity={currentOpacity} />
          <rect x={x} y={y} width={boxWidth} height={boxHeight} fill="none" stroke={drawing.color} strokeWidth={currentWidth} strokeDasharray={strokeDasharray} />
          {drawing.type !== 'rectangle' && <text x={x + 6} y={y + 14} fill={drawing.color} fontSize="10" fontWeight="700">{drawing.type === 'support' ? 'SUPORTE' : 'RESISTÊNCIA'}</text>}
        </g>
      );
    } else if (drawing.type === 'arrow') {
      graphic = (
        <g>
          <line
            x1={first.x} y1={first.y} x2={second.x} y2={second.y}
            stroke="transparent" strokeWidth="14"
            style={{ pointerEvents: activeTool === 'cursor' ? 'all' : 'none', cursor: drawing.locked ? 'not-allowed' : (selected ? 'grabbing' : 'grab') }}
            onMouseDown={(event) => beginEditing(event, drawing)}
            onMouseEnter={() => activeTool === 'cursor' && setHoveredDrawingId(drawing.id)}
            onMouseLeave={() => activeTool === 'cursor' && setHoveredDrawingId(null)}
            onDoubleClick={() => handleDrawingDoubleClick(drawing)}
          />
          <line
            x1={first.x} y1={first.y} x2={second.x} y2={second.y}
            stroke={drawing.color} strokeWidth={currentWidth}
            opacity={currentOpacity} style={{ pointerEvents: 'none' }}
            markerEnd="url(#live-pro-arrow)"
          />
        </g>
      );
    } else if (drawing.type === 'brush') {
      graphic = (
        <g>
          <path
            d={coordinates.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ')}
            fill="none" stroke="transparent" strokeWidth="16"
            style={{ pointerEvents: activeTool === 'cursor' ? 'all' : 'none', cursor: drawing.locked ? 'not-allowed' : (selected ? 'grabbing' : 'grab') }}
            onMouseDown={(event) => beginEditing(event, drawing)}
            onMouseEnter={() => activeTool === 'cursor' && setHoveredDrawingId(drawing.id)}
            onMouseLeave={() => activeTool === 'cursor' && setHoveredDrawingId(null)}
            onDoubleClick={() => handleDrawingDoubleClick(drawing)}
            strokeLinecap="round" strokeLinejoin="round"
          />
          <path
            d={coordinates.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ')}
            fill="none" stroke={drawing.color} strokeWidth={currentWidth}
            opacity={currentOpacity} style={{ pointerEvents: 'none' }}
            strokeLinecap="round" strokeLinejoin="round"
          />
        </g>
      );
    } else if (drawing.type === 'text') {
      const isEditing = editingTextId === drawing.id;
      graphic = isEditing ? (
        <foreignObject x={first.x} y={first.y - 14} width="160" height="28" style={{ pointerEvents: 'all' }}>
          <input
            autoFocus
            defaultValue={drawing.text || 'Anotacao'}
            onBlur={(e) => {
              const newText = e.target.value.trim() || 'Anotacao';
              setDrawingsWithHistory((current) => current.map((d) => d.id === drawing.id ? { ...d, text: newText } : d));
              setEditingTextId(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const newText = e.currentTarget.value.trim() || 'Anotacao';
                setDrawingsWithHistory((current) => current.map((d) => d.id === drawing.id ? { ...d, text: newText } : d));
                setEditingTextId(null);
              } else if (e.key === 'Escape') {
                setEditingTextId(null);
              }
            }}
            className="w-full h-full text-xs font-bold px-1 rounded border outline-none bg-[#090D12]"
            style={{
              color: drawing.color,
              borderColor: drawing.color,
            }}
          />
        </foreignObject>
      ) : (
        <text 
          {...eventProps} 
          x={first.x} y={first.y} 
          fill={drawing.color} fontSize="12" fontWeight="700"
          opacity={hovered || selected ? 1 : 0.82}
        >
          {drawing.text || 'Anotacao'}
        </text>
      );
    } else if (drawing.type === 'fibonacci' || drawing.type === 'fibextension') {
      const levels = drawing.type === 'fibextension'
        ? [0, 0.618, 1, 1.272, 1.618, 2, 2.618]
        : [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
      graphic = (
        <g {...eventProps}>
          {levels.map((level) => {
            const price = drawing.points[0].price + (drawing.points[1].price - drawing.points[0].price) * level;
            const levelY = candlestickSeriesRef.current?.priceToCoordinate(price);
            return levelY === null ? null : (
              <g key={`${drawing.id}_${level}`}>
                <line 
                  x1={first.x} y1={levelY} x2={chartWidth} y2={levelY} 
                  stroke={drawing.color} 
                  strokeWidth={level === 0.618 ? 2.2 : 1.2} 
                  strokeDasharray={level === 0.618 ? undefined : '4 3'} 
                  opacity={level === 0.618 ? 0.9 : 0.6}
                />
                <text x={first.x + 6} y={levelY - 4} fill={drawing.color} fontSize="9" fontWeight={level === 0.618 ? 'bold' : 'normal'} opacity="0.8">
                  {level.toFixed(3)} ({formatPrice(price)})
                </text>
              </g>
            );
          })}
        </g>
      );
    } else if (drawing.type === 'measure') {
      const delta = drawing.points[1].price - drawing.points[0].price;
      const timeDeltaMinutes = Math.abs(drawing.points[1].time - drawing.points[0].time) / 60;
      
      const t1 = drawing.points[0].time;
      const t2 = drawing.points[1].time;
      const minT = Math.min(t1, t2) * 1000;
      const maxT = Math.max(t1, t2) * 1000;
      const barCount = historicalData.filter(k => k.time >= minT && k.time <= maxT).length;
      
      let timeString = '';
      if (timeDeltaMinutes < 60) {
        timeString = `${timeDeltaMinutes.toFixed(0)}m`;
      } else if (timeDeltaMinutes < 1440) {
        timeString = `${(timeDeltaMinutes / 60).toFixed(1)}h`;
      } else {
        timeString = `${(timeDeltaMinutes / 1440).toFixed(1)}d`;
      }
      
      const barsLabel = `${barCount} barras (${timeString})`;
      const priceLabel = `${delta >= 0 ? '+' : ''}${formatPrice(delta)} (${formatDeltaPercent(drawing.points[0].price, drawing.points[1].price)})`;
      
      const midX = (first.x + second.x) / 2;
      const midY = (first.y + second.y) / 2;
      const badgeWidth = 160;
      const badgeHeight = 36;
      const badgeX = midX - badgeWidth / 2;
      const badgeY = midY - badgeHeight / 2;

      graphic = (
        <g {...eventProps}>
          <rect x={x} y={y} width={boxWidth || 1} height={boxHeight || 1} fill={drawing.color} opacity={0.12} stroke={drawing.color} strokeWidth="1.5" rx="3" />
          <line x1={first.x} y1={first.y} x2={second.x} y2={second.y} stroke={drawing.color} strokeWidth={width} strokeDasharray="4 4" />
          
          <g transform={`translate(${badgeX}, ${badgeY})`}>
            <rect width={badgeWidth} height={badgeHeight} rx="8" fill="#090D12" stroke={drawing.color} strokeWidth="1.5" opacity="0.95" />
            <text x={badgeWidth / 2} y="15" fill="#FFFFFF" fontSize="10" fontWeight="900" textAnchor="middle">
              {priceLabel}
            </text>
            <text x={badgeWidth / 2} y="27" fill={drawing.color} fontSize="9" fontWeight="700" textAnchor="middle" opacity="0.85">
              {barsLabel}
            </text>
          </g>
        </g>
      );
    } else if (drawing.type === 'long' || drawing.type === 'short') {
      const isLong = drawing.type === 'long';
      const entry = drawing.tradePlan?.entry ?? drawing.points[0].price;
      const target = drawing.tradePlan?.targets?.tp1 ?? drawing.points[1].price;
      const stop = drawing.tradePlan?.stopLoss ?? drawing.points[2]?.price ?? (isLong ? entry * 0.995 : entry * 1.005);
      const tp2 = drawing.tradePlan?.targets?.tp2 ?? (isLong ? entry + Math.abs(target - entry) * 1.5 : entry - Math.abs(target - entry) * 1.5);
      const tp3 = drawing.tradePlan?.targets?.tp3 ?? (isLong ? entry + Math.abs(target - entry) * 2.0 : entry - Math.abs(target - entry) * 2.0);

      const entryY = candlestickSeriesRef.current?.priceToCoordinate(entry);
      const targetY = candlestickSeriesRef.current?.priceToCoordinate(target);
      const stopY = candlestickSeriesRef.current?.priceToCoordinate(stop);
      const tp2Y = tp2 !== undefined && tp2 !== null ? candlestickSeriesRef.current?.priceToCoordinate(tp2) : null;
      const tp3Y = tp3 !== undefined && tp3 !== null ? candlestickSeriesRef.current?.priceToCoordinate(tp3) : null;

      const zoneWidth = Math.max(boxWidth, 180);

      if (entryY !== null && targetY !== null && stopY !== null) {
        const targetDiff = Math.abs(target - entry);
        const stopDiff = Math.abs(entry - stop);
        const rr = stopDiff > 0 ? (targetDiff / stopDiff).toFixed(2) : '0.00';
        
        const targetPercent = (((target - entry) / entry) * 100).toFixed(2);
        const stopPercent = (((stop - entry) / entry) * 100).toFixed(2);
        const tp2Percent = (((tp2 - entry) / entry) * 100).toFixed(2);
        const tp3Percent = (((tp3 - entry) / entry) * 100).toFixed(2);

        // Gain Zone rectangle should span to the highest target (tp3 if valid, else tp1)
        const highestTargetY = tp3Y !== null ? tp3Y : targetY;
        const gainZoneHeight = Math.abs(entryY - highestTargetY);
        const gainZoneY = Math.min(entryY, highestTargetY);

        const lossZoneHeight = Math.abs(entryY - stopY);
        const lossZoneY = Math.min(entryY, stopY);

        graphic = (
          <g {...eventProps}>
            {/* Profit Zone (Green) */}
            <rect x={x} y={gainZoneY} width={zoneWidth} height={gainZoneHeight} fill="#10B981" opacity={0.14} />
            {/* Loss Zone (Red) */}
            <rect x={x} y={lossZoneY} width={zoneWidth} height={lossZoneHeight} fill="#F43F5E" opacity={0.14} />

            {/* Entry Line */}
            <line x1={x} y1={entryY} x2={x + zoneWidth} y2={entryY} stroke={drawing.color} strokeWidth={2.2} />
            <text x={x + 6} y={entryY - 5} fill={drawing.color} fontSize="9" fontWeight="950">
              ENTRADA: {formatPrice(entry)}
            </text>

            {/* Stop Loss Line */}
            <line x1={x} y1={stopY} x2={x + zoneWidth} y2={stopY} stroke="#F43F5E" strokeWidth={1.5} strokeDasharray="4,3" />
            <text x={x + 6} y={stopY > entryY ? stopY + 11 : stopY - 5} fill="#F43F5E" fontSize="9" fontWeight="800">
              STOP: {formatPrice(stop)} ({stopPercent}%)
            </text>

            {/* TP1 Line */}
            <line x1={x} y1={targetY} x2={x + zoneWidth} y2={targetY} stroke="#10B981" strokeWidth={1.5} strokeDasharray="4,3" />
            <text x={x + 6} y={targetY > entryY ? targetY + 11 : targetY - 5} fill="#10B981" fontSize="9" fontWeight="800">
              TP1: {formatPrice(target)} ({targetPercent}%)
            </text>

            {/* TP2 Line */}
            {tp2Y !== null && (
              <>
                <line x1={x} y1={tp2Y} x2={x + zoneWidth} y2={tp2Y} stroke="#10B981" strokeWidth={1.2} strokeDasharray="5,4" opacity={0.8} />
                <text x={x + 6} y={tp2Y > entryY ? tp2Y + 11 : tp2Y - 5} fill="#10B981" fontSize="9" fontWeight="800" opacity={0.85}>
                  TP2: {formatPrice(tp2)} ({tp2Percent}%)
                </text>
              </>
            )}

            {/* TP3 Line */}
            {tp3Y !== null && (
              <>
                <line x1={x} y1={tp3Y} x2={x + zoneWidth} y2={tp3Y} stroke="#10B981" strokeWidth={1.2} strokeDasharray="5,4" opacity={0.6} />
                <text x={x + 6} y={tp3Y > entryY ? tp3Y + 11 : tp3Y - 5} fill="#10B981" fontSize="9" fontWeight="800" opacity={0.7}>
                  TP3: {formatPrice(tp3)} ({tp3Percent}%)
                </text>
              </>
            )}

            {/* RR & Info Badge */}
            <g transform={`translate(${x + zoneWidth - 95}, ${entryY - 10})`}>
              <rect width={90} height={20} rx="6" fill="#090D12" stroke={drawing.color} strokeWidth="1.2" opacity="0.95" />
              <text x="45" y="13" fill="#FFFFFF" fontSize="9" fontWeight="950" textAnchor="middle">
                R:R (TP1) {rr}
              </text>
            </g>

            {/* Invalidation Label */}
            {drawing.tradePlan?.invalidation && (
              <text x={x + 6} y={stopY > entryY ? stopY + 22 : stopY - 15} fill="#EF4444" fontSize="8" fontWeight="bold" opacity="0.75">
                Veto: {drawing.tradePlan.invalidation}
              </text>
            )}

            {/* Reason / Justification Label */}
            {drawing.tradePlan?.reason && (
              <text x={x + 6} y={entryY + 12} fill="#94A3B8" fontSize="8" fontWeight="bold" opacity="0.75">
                Motivo: {drawing.tradePlan.reason}
              </text>
            )}
          </g>
        );
      }
    }

    return (
      <g key={drawing.id}>
        {graphic}
        {selected && !drawing.locked && drawing.type !== 'brush' && drawing.points.map((point, index) => {
          const coordinate = coordinates[index];
          if (!coordinate) return null;
          return (
            <g key={`${drawing.id}_handle_${index}`}>
              <circle
                cx={coordinate.x}
                cy={coordinate.y}
                r="12"
                fill="transparent"
                style={{ pointerEvents: 'all', cursor: 'crosshair' }}
                onMouseDown={(event) => beginEditing(event, drawing, index)}
              />
              <circle
                cx={coordinate.x}
                cy={coordinate.y}
                r="4.5"
                fill="#090D12"
                stroke={drawing.color}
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
          );
        })}
      </g>
    );
  };

  const chartWorkspace = (
    <div className={cn(
      'relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#050A12]',
      isMobile ? 'border-0' : 'border border-[#24313D]',
      isFullscreen
        ? 'fixed inset-0 z-[9999] h-[100dvh]'
        : cn(isMobile ? 'min-h-[180px] rounded-[16px]' : 'min-h-[320px] rounded-[18px]')
    )}>
      <div className="z-50 border-b border-[#24313D] bg-[#080D13] px-2.5 py-2 sm:px-3">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className={cn('h-2 w-2 shrink-0 rounded-full', historicalData.length ? 'bg-[#20D5A1]' : 'bg-[#EAC15A]')} />
            <div className="min-w-0 truncate text-[10px] font-bold tracking-[0.04em] text-[#E8EDF2]">
              {symbol} <span className="text-[#718094]">· {timeframe.toLowerCase().endsWith('m') ? timeframe.slice(0, -1) : timeframe.toUpperCase()} · BINANCE</span>
            </div>
            {hasOfficialSignal && (
              <span className={cn('hidden shrink-0 text-[9px] font-bold uppercase sm:inline', officialSignal.includes('LONG') ? 'text-[#20D5A1]' : officialSignal.includes('SHORT') ? 'text-[#F04B68]' : 'text-[#EAC15A]')}>
                {officialSignal.includes('LONG') ? 'LONG' : officialSignal.includes('SHORT') ? 'SHORT' : 'AGUARDAR'}{officialScore === null ? '' : ` · ${officialScore}`}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button type="button" title="Tela cheia" aria-label="Expandir gráfico" onClick={() => setIsFullscreen((current) => !current)} className="rounded-lg p-2 text-white/65 transition hover:bg-white/[0.06] hover:text-white">
              {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
            <button type="button" onClick={() => setChartStyle('candles')} aria-label="Exibir candles" aria-pressed={chartStyle === 'candles'} title="Candles" className={cn('rounded-lg p-2 transition hover:bg-white/[0.06]', chartStyle === 'candles' ? 'text-[#EAC15A]' : 'text-white/60 hover:text-white')}>
              <ChartCandlestick size={15} />
            </button>
            <button type="button" onClick={onOpenIndicators} aria-label="Abrir indicadores" title="Indicadores" className="rounded-lg p-2 text-white/60 transition hover:bg-white/[0.06] hover:text-white">
              <BarChart3 size={15} />
            </button>
          </div>
        </div>
        <div ref={ohlcContainerRef} aria-label="Valores do candle selecionado" className="mt-1 flex min-h-3.5 min-w-0 items-center gap-x-2.5 overflow-x-auto whitespace-nowrap text-[8px] font-mono font-medium text-[#96A5B7] sm:text-[9px]" />
      </div>

      <div className="flex min-h-0 flex-1 relative overflow-hidden">
        {showMobileTools && (
          <button
            type="button"
            aria-label="Fechar ferramentas"
            className="absolute inset-0 z-[56] bg-black/55 backdrop-blur-[2px] md:hidden"
            onClick={() => setShowMobileTools(false)}
          />
        )}

        <aside className={cn(
          'z-[60] flex flex-col border-r border-white/10 bg-[#050910]',
          'hidden w-[128px] shrink-0 md:flex',
          showMobileTools && 'absolute inset-y-2 left-2 !flex w-[min(300px,calc(100%-16px))] overflow-hidden rounded-2xl border border-white/12 shadow-[0_24px_80px_rgba(0,0,0,0.72)] md:static md:w-[128px] md:rounded-none md:border-y-0 md:border-l-0 md:shadow-none'
        )}>
          <div className="flex items-center gap-2 border-b border-white/10 p-2.5 md:block md:p-3">
            <div className="flex h-9 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary shadow-[0_0_24px_rgba(0,212,161,0.12)] md:w-full">
              <Sparkles size={16} />
            </div>
            <div className="flex-1 text-left text-[9px] font-black uppercase tracking-[0.18em] text-white/55 md:mt-2 md:text-center md:text-[8px] md:text-white/35">Ferramentas</div>
            <button type="button" onClick={() => setShowMobileTools(false)} className="rounded-lg p-2 text-white/55 hover:bg-white/5 md:hidden" aria-label="Fechar ferramentas">
              <X size={16} />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1 px-2.5 pt-2" aria-label="Ações do desenho">
            <button type="button" onClick={generateAIDrawings} aria-label="Gerar mapa IA no gráfico" title="Gerar mapa IA no gráfico" className="flex h-8 items-center justify-center rounded-lg border border-[#80652B]/50 bg-[#EAC15A]/[0.06] text-[#EAC15A] hover:bg-[#EAC15A]/[0.12]">
              <Sparkles size={14} />
            </button>
            <button type="button" onClick={() => setIsMagnetActive((current) => !current)} aria-label={isMagnetActive ? 'Desativar imã nos candles' : 'Ativar imã nos candles'} aria-pressed={isMagnetActive} title={isMagnetActive ? 'Imã ativo' : 'Imantar nos candles'} className={cn('flex h-8 items-center justify-center rounded-lg border hover:bg-white/[0.06]', isMagnetActive ? 'border-[#EAC15A]/55 bg-[#EAC15A]/[0.08] text-[#EAC15A]' : 'border-white/[0.08] text-white/55')}>
              <Magnet size={14} />
            </button>
            <button type="button" onClick={() => setShowDrawings((current) => !current)} aria-label={showDrawings ? 'Ocultar desenhos' : 'Mostrar desenhos'} aria-pressed={showDrawings} title={showDrawings ? 'Ocultar desenhos' : 'Mostrar desenhos'} className="flex h-8 items-center justify-center rounded-lg border border-white/[0.08] text-white/55 hover:bg-white/[0.06]">
              {showDrawings ? <Eye size={14} /> : <EyeOff size={14} />}
            </button>
          </div>

          <div className="live-pro-tool-scroll flex-1 overflow-y-auto px-2.5 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {TOOL_SECTIONS.map((section) => (
              <section key={section.title} className="mb-3 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
                <div className="mb-2 flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: section.accent }} />
                  <span className="text-[8px] font-black uppercase tracking-[0.14em] text-white/45">{section.title}</span>
                  <span className="h-px flex-1 bg-white/10" />
                </div>
                <div className="grid grid-cols-4 gap-1.5 md:grid-cols-2">
                  {section.tools.map(({ tool, icon: Icon, label }) => {
                    const isActive = activeTool === tool;
                    return (
                      <button
                        key={tool}
                        title={label}
                        aria-label={label}
                        onPointerDown={(event) => handleToolPointerDown(event, tool)}
                        onPointerUp={cancelToolHold}
                        onPointerLeave={cancelToolHold}
                        onPointerCancel={cancelToolHold}
                        onPointerMove={cancelToolHold}
                        onContextMenu={(event) => {
                          event.preventDefault();
                          cancelToolHold();
                          openToolSettings(tool, event.clientX, event.clientY);
                        }}
                        onClick={(event) => handleToolClick(event, tool)}
                        className={cn(
                          'relative flex h-11 w-full items-center justify-center rounded-xl border transition-all md:h-9',
                          isActive
                            ? 'border-primary/60 bg-primary text-[#06110D] shadow-[0_0_18px_rgba(0,212,161,0.28)]'
                            : 'border-white/[0.06] bg-[#0B1016] text-white/48 hover:border-white/18 hover:bg-white/[0.055] hover:text-white'
                        )}
                      >
                        {isActive && <span className="absolute left-1 top-1 h-1.5 w-1.5 rounded-full bg-[#06110D]/75" />}
                        <Icon size={17} strokeWidth={isActive ? 2.8 : 2.1} />
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>

          <div className="border-t border-white/10 p-2">
            <div className="rounded-xl border border-white/10 bg-[#0B1016] px-2 py-2 text-center">
              <div className="text-[7px] font-black uppercase tracking-[0.16em] text-primary">Ferramenta ativa</div>
              <div className="mt-1 text-[9px] font-bold leading-tight text-white/65 md:text-[8px]">{activeToolLabel}</div>
            </div>
          </div>
        </aside>

        {toolSettingsPopover && (() => {
          const style = getToolStyle(toolSettingsPopover.tool);
          const toolLabel = TOOL_SECTIONS.flatMap((section) => section.tools).find((item) => item.tool === toolSettingsPopover.tool)?.label || 'Ferramenta';
          return (
            <div
              className="fixed z-[10001] w-[268px] rounded-2xl border border-white/12 bg-[#070B10]/96 p-3 shadow-[0_24px_80px_rgba(0,0,0,0.58)] backdrop-blur-xl"
              style={{ left: toolSettingsPopover.x, top: toolSettingsPopover.y }}
              onPointerDown={(event) => event.stopPropagation()}
            >
              <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                  <div className="text-[8px] font-black uppercase tracking-[0.18em] text-primary">Padrão da ferramenta</div>
                  <div className="mt-1 text-[12px] font-black text-white">{toolLabel}</div>
                </div>
                <button
                  onClick={() => setToolSettingsPopover(null)}
                  className="rounded-lg border border-white/10 px-2 py-1 text-[10px] font-black text-white/50 hover:bg-white/5 hover:text-white"
                >
                  OK
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <div className="mb-1.5 text-[9px] font-black uppercase tracking-wider text-white/40">Cor</div>
                  <div className="flex flex-wrap gap-1.5">
                    {COLOR_OPTIONS.map((color) => (
                      <button
                        key={color}
                        onClick={() => updateToolPreference(toolSettingsPopover.tool, { color })}
                        className={cn('h-7 w-7 rounded-full border-2 transition-transform hover:scale-105', style.color === color ? 'border-white' : 'border-white/10')}
                        style={{ backgroundColor: color }}
                        aria-label={`Cor ${color}`}
                      />
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="mb-1.5 text-[9px] font-black uppercase tracking-wider text-white/40">Espessura</div>
                    <div className="flex gap-1">
                      {[1, 2, 3, 4].map((width) => (
                        <button
                          key={width}
                          onClick={() => updateToolPreference(toolSettingsPopover.tool, { width })}
                          className={cn('h-8 flex-1 rounded-lg border text-[11px] font-black', style.width === width ? 'border-primary bg-primary/15 text-primary' : 'border-white/10 text-white/45 hover:bg-white/5')}
                        >
                          {width}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1.5 text-[9px] font-black uppercase tracking-wider text-white/40">Opacidade</div>
                    <div className="flex gap-1">
                      {[0.1, 0.18, 0.3].map((opacity) => (
                        <button
                          key={opacity}
                          onClick={() => updateToolPreference(toolSettingsPopover.tool, { opacity })}
                          className={cn('h-8 flex-1 rounded-lg border text-[10px] font-black', Math.abs(style.opacity - opacity) < 0.01 ? 'border-primary bg-primary/15 text-primary' : 'border-white/10 text-white/45 hover:bg-white/5')}
                        >
                          {Math.round(opacity * 100)}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[9px] font-black uppercase tracking-wider text-white/40">Linha</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['solid', 'dashed', 'dotted'] as LineStyleOption[]).map((lineStyle) => (
                      <button
                        key={lineStyle}
                        onClick={() => updateToolPreference(toolSettingsPopover.tool, { lineStyle })}
                        className={cn('rounded-lg border px-2 py-2 text-[10px] font-black uppercase', style.lineStyle === lineStyle ? 'border-primary bg-primary/15 text-primary' : 'border-white/10 text-white/45 hover:bg-white/5')}
                      >
                        {lineStyle === 'solid' ? 'Cheia' : lineStyle === 'dashed' ? 'Tracej.' : 'Pontos'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <p className="mt-3 rounded-xl bg-white/[0.035] px-3 py-2 text-[10px] leading-relaxed text-white/42">
                Clique na ferramenta para usar. Segure por 3s para ajustar esse padrão.
              </p>
            </div>
          );
        })()}

        <main
          className="relative min-w-0 flex-1"
          onMouseMove={handleMouseMove}
          onMouseUp={endInteraction}
          onMouseLeave={endInteraction}
        >
          {showNexusOverlay && officialAnalysis && (
            <div className="pointer-events-none absolute right-2 top-14 z-40 hidden max-w-[calc(100%-16px)] rounded-md border border-primary/20 bg-[#081218]/90 p-2.5 backdrop-blur-md md:block sm:right-16 sm:top-3 sm:max-w-[265px] sm:p-3">
              <div className="flex items-center gap-2 text-[9px] uppercase font-black tracking-widest text-primary">
                <Target size={12} /> Leitura Nexus
              </div>
              <p className="mt-2 text-[11px] font-bold text-white">
                {officialAnalysis.setup?.name || officialAnalysis.signalReason || 'Monitorando estrutura'}
              </p>
              <p className="mt-1 hidden text-[10px] leading-relaxed text-white/55 sm:block">
                {officialAnalysis.executionBlockers?.[0] || officialAnalysis.detailedAnalysis?.operationalPlan?.requiredConfirmation || 'Zonas oficiais exibidas no gráfico.'}
              </p>
            </div>
          )}

          <div className="pointer-events-none absolute bottom-3 left-3 z-40 hidden max-w-[340px] rounded-xl border border-white/10 bg-[#090D12]/88 px-3 py-2 shadow-2xl backdrop-blur-md md:block">
            <div className="flex items-center gap-2">
              <span className={cn('h-2 w-2 rounded-full', activeTool === 'cursor' ? 'bg-white/35' : 'bg-primary shadow-[0_0_14px_rgba(0,212,161,0.55)]')} />
              <span className="text-[9px] font-black uppercase tracking-[0.18em] text-white/58">{activeToolLabel}</span>
            </div>
            <p className="mt-1 text-[10px] leading-relaxed text-white/45">{activeToolHint}</p>
          </div>

          {selectedDrawing && (
            <div className="absolute bottom-[88px] left-1/2 z-50 flex max-w-[calc(100%-28px)] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-white/12 bg-[#070B10]/94 p-2 shadow-[0_18px_70px_rgba(0,0,0,0.48)] backdrop-blur-xl">
              <span className="rounded-lg bg-white/[0.045] px-2 py-1 text-[8px] font-black uppercase tracking-wider text-white/50">{selectedDrawing.type}</span>
              {COLOR_OPTIONS.map((color) => (
                <button
                  key={color}
                  onClick={() => updateSelected({ color })}
                  className={cn('h-6 w-6 rounded-full border-2 transition-transform hover:scale-105', selectedDrawing.color === color ? 'border-white' : 'border-transparent')}
                  style={{ backgroundColor: color }}
                  title="Alterar cor"
                />
              ))}
              {[1, 2, 3].map((lineWidth) => (
                <button
                  key={lineWidth}
                  onClick={() => updateSelected({ width: lineWidth })}
                  className={cn('h-7 w-7 rounded-lg border text-[10px] font-bold', selectedDrawing.width === lineWidth ? 'border-primary bg-primary/15 text-primary' : 'border-white/10 text-white/45 hover:bg-white/5')}
                  title={`Espessura ${lineWidth}`}
                >
                  {lineWidth}
                </button>
              ))}
              {(['solid', 'dashed', 'dotted'] as LineStyleOption[]).map((lineStyle) => (
                <button
                  key={lineStyle}
                  onClick={() => updateSelected({ lineStyle, dashed: lineStyle !== 'solid' })}
                  className={cn('rounded-lg border px-2 py-1.5 text-[9px] font-black uppercase', (selectedDrawing.lineStyle || (selectedDrawing.dashed ? 'dashed' : 'solid')) === lineStyle ? 'border-primary bg-primary/15 text-primary' : 'border-white/10 text-white/45 hover:bg-white/5')}
                >
                  {lineStyle === 'solid' ? 'Cheia' : lineStyle === 'dashed' ? 'Tracej.' : 'Pontos'}
                </button>
              ))}
              {[0.1, 0.18, 0.3].map((opacity) => (
                <button
                  key={opacity}
                  onClick={() => updateSelected({ opacity })}
                  className={cn('rounded-lg border px-2 py-1.5 text-[9px] font-black', Math.abs(selectedDrawing.opacity - opacity) < 0.01 ? 'border-primary bg-primary/15 text-primary' : 'border-white/10 text-white/45 hover:bg-white/5')}
                  title={`Opacidade ${Math.round(opacity * 100)}%`}
                >
                  {Math.round(opacity * 100)}%
                </button>
              ))}
              {selectedDrawing.type === 'text' && (
                <input
                  value={selectedDrawing.text || ''}
                  onChange={(event) => updateSelected({ text: event.target.value })}
                  className="h-7 w-32 rounded border border-white/10 bg-white/5 px-2 text-[11px] text-white outline-none"
                  placeholder="Texto"
                />
              )}
              <button title={selectedDrawing.locked ? 'Destravar' : 'Travar'} onClick={() => updateSelected({ locked: !selectedDrawing.locked })} className="p-1.5 text-white/55">
                {selectedDrawing.locked ? <Lock size={14} /> : <Unlock size={14} />}
              </button>
              <button title="Duplicar desenho" onClick={duplicateSelected} className="p-1.5 text-white/55 hover:text-white">
                <Copy size={14} />
              </button>
              <button
                title="Fechar painel"
                onClick={() => setSelectedDrawingId(null)}
                className="rounded-lg border border-white/10 px-2 py-1.5 text-[9px] font-black text-white/45 hover:bg-white/5 hover:text-white"
              >
                OK
              </button>
              <button
                title="Excluir desenho"
                onClick={() => {
                  setDrawings((current) => current.filter((drawing) => drawing.id !== selectedDrawing.id));
                  setSelectedDrawingId(null);
                }}
                className="p-1.5 text-rose-400"
              >
                <Trash2 size={14} />
              </button>
            </div>
          )}

          {showNexusOverlay && validationMapAnnotations && (
            <svg
              className="absolute inset-0 pointer-events-none w-full h-full"
              style={{ zIndex: CONDITIONAL_STYLE.zIndex }}
              data-validation-map-layer="conditional"
            >
              <defs>
                <marker id="validation-map-arrow-long" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0,0 L8,4 L0,8" fill="none" stroke="#10B981" strokeWidth="1.4" />
                </marker>
                <marker id="validation-map-arrow-short" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0,0 L8,4 L0,8" fill="none" stroke="#F43F5E" strokeWidth="1.4" />
                </marker>
              </defs>
              {renderValidationMapLayer(validationMapAnnotations)}
            </svg>
          )}

          {showDrawings && (
            <svg className="absolute inset-0 pointer-events-none w-full h-full" style={{ zIndex: 30 }}>
              <defs>
                <marker id="live-pro-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0,0 L8,4 L0,8" fill="none" stroke="#00D4A1" strokeWidth="1.5" />
                </marker>
              </defs>
              {renderNexusRiskOverlay()}
              {renderFVGOverlay()}
              {renderVolumeProfileOverlay()}
              {showDrawings && drawings.map((drawing) => <React.Fragment key={drawing.id}>{renderDrawing(drawing)}</React.Fragment>)}
            </svg>
          )}

          {activeTool !== 'cursor' && (
            <div
              className="absolute inset-0 z-40 cursor-crosshair"
              onMouseDown={beginDrawing}
              onMouseMove={handleMouseMove}
              onMouseUp={endInteraction}
            />
          )}

          <div className="flex flex-1 min-h-0 relative w-full h-full">
            <div ref={chartContainerRef} className="flex-1 h-full min-w-0" />
            
            {selectedDrawing && (
              <div className="w-80 border-l border-white/10 bg-[#090D12]/95 p-4 overflow-y-auto z-40 flex flex-col gap-4 animate-in slide-in-from-right duration-300 text-white select-text">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-primary">Propriedades do Desenho</span>
                  <button onClick={() => setSelectedDrawingId(null)} className="text-white/40 hover:text-white text-xs">Fechar</button>
                </div>
                
                <div className="flex flex-col gap-1">
                  <label className="text-[9px] font-bold text-white/40 uppercase">Tipo</label>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-white/80">{selectedDrawing.type}</span>
                </div>

                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-white/60">Bloqueado</span>
                    <button 
                      onClick={() => updateSelected({ locked: !selectedDrawing.locked })}
                      className={cn("px-2 py-1 rounded text-[9px] font-bold uppercase border transition-colors", selectedDrawing.locked ? "bg-red-500/20 border-red-500/30 text-red-400" : "bg-white/5 border-white/10 text-white/60 hover:bg-white/10")}
                    >
                      {selectedDrawing.locked ? "Sim" : "Não"}
                    </button>
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold text-white/60">Estilo</span>
                    <div className="grid grid-cols-3 gap-1">
                      {(['solid', 'dashed', 'dotted'] as const).map((style) => (
                        <button
                          key={style}
                          onClick={() => updateSelected({ lineStyle: style, dashed: style !== 'solid' })}
                          className={cn("py-1 rounded text-[8px] font-black uppercase border transition-colors", (selectedDrawing.lineStyle || (selectedDrawing.dashed ? 'dashed' : 'solid')) === style ? "bg-[#00D4A1]/20 border-[#00D4A1]/30 text-[#00D4A1]" : "bg-white/5 border-white/10 text-white/50 hover:bg-white/10")}
                        >
                          {style}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {(selectedDrawing.type === 'long' || selectedDrawing.type === 'short') && (() => {
                  const tp = selectedDrawing.tradePlan || {
                    direction: selectedDrawing.type.toUpperCase() as 'LONG' | 'SHORT',
                    entry: selectedDrawing.points[0].price,
                    stopLoss: selectedDrawing.points[2]?.price ?? selectedDrawing.points[0].price * 0.995,
                    targets: {
                      tp1: selectedDrawing.points[1].price,
                      tp2: selectedDrawing.points[1].price,
                      tp3: selectedDrawing.points[1].price,
                    },
                    riskReward: {},
                    invalidation: '',
                    reason: ''
                  };

                  const targetDiff = Math.abs((tp.targets?.tp1 ?? selectedDrawing.points[1].price) - (tp.entry ?? selectedDrawing.points[0].price));
                  const stopDiff = Math.abs((tp.entry ?? selectedDrawing.points[0].price) - (tp.stopLoss ?? selectedDrawing.points[2]?.price ?? (tp.entry * 0.995)));
                  const rr1 = stopDiff > 0 ? (targetDiff / stopDiff).toFixed(2) : '0.00';
                  const rr2 = stopDiff > 0 && tp.targets?.tp2 ? (Math.abs(tp.targets.tp2 - tp.entry) / stopDiff).toFixed(2) : '0.00';
                  const rr3 = stopDiff > 0 && tp.targets?.tp3 ? (Math.abs(tp.targets.tp3 - tp.entry) / stopDiff).toFixed(2) : '0.00';

                  return (
                    <div className="flex flex-col gap-3.5 border-t border-white/10 pt-3">
                      <span className="text-[10px] font-black uppercase tracking-wider text-[#00D4A1]">Plano de Trade</span>
                      
                      <div className="flex flex-col gap-1">
                        <label className="text-[9px] font-bold text-white/40 uppercase">Direção</label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button 
                            onClick={() => updateSelectedTradePlan('direction', 'LONG')}
                            className={cn("py-1 rounded text-[9px] font-bold border transition-colors", tp.direction === 'LONG' ? "bg-emerald-500/20 border-emerald-500/30 text-emerald-400" : "bg-white/5 border-white/10 text-white/60 hover:bg-white/10")}
                          >
                            LONG
                          </button>
                          <button 
                            onClick={() => updateSelectedTradePlan('direction', 'SHORT')}
                            className={cn("py-1 rounded text-[9px] font-bold border transition-colors", tp.direction === 'SHORT' ? "bg-rose-500/20 border-rose-500/30 text-rose-400" : "bg-white/5 border-white/10 text-white/60 hover:bg-white/10")}
                          >
                            SHORT
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label className="text-[9px] font-bold text-white/40 uppercase">Entrada</label>
                        <input 
                          type="number"
                          step="any"
                          value={tp.entry || ''}
                          onChange={(e) => updateSelectedTradePlan('entry', e.target.value)}
                          className="w-full h-8 px-2 rounded bg-white/5 border border-white/10 text-xs font-bold text-white focus:border-primary/50 outline-none"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label className="text-[9px] font-bold text-rose-400 uppercase">Stop Loss</label>
                        <input 
                          type="number"
                          step="any"
                          value={tp.stopLoss || ''}
                          onChange={(e) => updateSelectedTradePlan('stopLoss', e.target.value)}
                          className="w-full h-8 px-2 rounded bg-white/5 border border-white/10 text-xs font-bold text-rose-400 focus:border-rose-500/50 outline-none"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-[9px] font-bold text-emerald-400 uppercase">Take Profit 1</label>
                          <span className="text-[8px] font-black text-white/40">R:R {rr1}</span>
                        </div>
                        <input 
                          type="number"
                          step="any"
                          value={tp.targets?.tp1 || ''}
                          onChange={(e) => updateSelectedTradePlan('tp1', e.target.value)}
                          className="w-full h-8 px-2 rounded bg-white/5 border border-white/10 text-xs font-bold text-emerald-400 focus:border-emerald-500/50 outline-none"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-[9px] font-bold text-emerald-400/80 uppercase">Take Profit 2 (Opcional)</label>
                          <span className="text-[8px] font-black text-white/40">R:R {rr2}</span>
                        </div>
                        <input 
                          type="number"
                          step="any"
                          value={tp.targets?.tp2 || ''}
                          onChange={(e) => updateSelectedTradePlan('tp2', e.target.value)}
                          className="w-full h-8 px-2 rounded bg-white/5 border border-white/10 text-xs font-bold text-emerald-400/80 focus:border-emerald-500/50 outline-none"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-[9px] font-bold text-emerald-400/60 uppercase">Take Profit 3 (Opcional)</label>
                          <span className="text-[8px] font-black text-white/40">R:R {rr3}</span>
                        </div>
                        <input 
                          type="number"
                          step="any"
                          value={tp.targets?.tp3 || ''}
                          onChange={(e) => updateSelectedTradePlan('tp3', e.target.value)}
                          className="w-full h-8 px-2 rounded bg-white/5 border border-white/10 text-xs font-bold text-emerald-400/60 focus:border-emerald-500/50 outline-none"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label className="text-[9px] font-bold text-white/40 uppercase">Regra de Invalidação (Veto)</label>
                        <textarea 
                          value={tp.invalidation || ''}
                          onChange={(e) => updateSelectedTradePlan('invalidation', e.target.value)}
                          rows={2}
                          className="w-full px-2 py-1 rounded bg-white/5 border border-white/10 text-xs text-white focus:border-primary/50 outline-none resize-none"
                          placeholder="Ex: Fechamento abaixo do suporte"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label className="text-[9px] font-bold text-white/40 uppercase">Justificativa do Trade</label>
                        <textarea 
                          value={tp.reason || ''}
                          onChange={(e) => updateSelectedTradePlan('reason', e.target.value)}
                          rows={2}
                          className="w-full px-2 py-1 rounded bg-white/5 border border-white/10 text-xs text-white focus:border-primary/50 outline-none resize-none"
                          placeholder="Ex: Divergência alcista no RSI + OB"
                        />
                      </div>
                    </div>
                  );
                })()}

                {selectedDrawing.type === 'text' && (
                  <div className="flex flex-col gap-1.5 border-t border-white/10 pt-3">
                    <label className="text-[9px] font-bold text-white/40 uppercase">Anotação</label>
                    <textarea 
                      value={selectedDrawing.text || ''}
                      onChange={(e) => updateSelected({ text: e.target.value })}
                      rows={3}
                      className="w-full px-2 py-1.5 rounded bg-white/5 border border-white/10 text-xs text-white focus:border-primary/50 outline-none resize-none"
                      placeholder="Conteúdo da anotação..."
                    />
                  </div>
                )}

                <div className="mt-auto border-t border-white/10 pt-3 flex flex-col gap-2">
                  <button
                    onClick={() => {
                      setDrawingsWithHistory((current) => current.filter((d) => d.id !== selectedDrawing.id));
                      setSelectedDrawingId(null);
                    }}
                    className="w-full h-9 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Trash2 size={13} />
                    <span>Excluir Desenho</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div ref={indValuesRef} className="pointer-events-none absolute left-2 top-14 z-20 flex max-w-[calc(100%-16px)] flex-col gap-1 sm:left-3 sm:top-3" />
        </main>
      </div>
      <div className="z-50 flex min-h-[44px] items-center justify-between gap-1 border-t border-[#24313D] bg-[#080D13] px-2 py-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Período do gráfico">
          {['1m', '5m', '15m', '1h', '4h', '1d'].map((item) => {
            const selected = timeframe.toLowerCase() === item;
            return <button key={item} type="button" onClick={() => onTimeframeChange?.(item)} aria-pressed={selected} className={cn('h-8 min-w-9 shrink-0 rounded-lg border px-2 text-[9px] font-semibold transition-colors', selected ? 'border-[#EAC15A] bg-[#EAC15A]/15 text-[#EAC15A]' : 'border-transparent text-[#96A5B7] hover:border-white/10 hover:bg-white/[0.04] hover:text-white')}>{item === '1d' ? '1D' : item}</button>;
          })}
        </div>
        <select aria-label="Tipo de gráfico" title="Tipo de gráfico" value={chartStyle} onChange={event => setChartStyle(event.target.value as ChartStyle)} className="h-8 max-w-[112px] shrink-0 rounded-lg border border-[#24313D] bg-[#101923] px-2 text-[10px] font-semibold text-white/85 outline-none focus:border-[#EAC15A]/60">
          <option value="candles">Candles</option><option value="bars">Barras</option><option value="line">Linha</option><option value="area">Área</option>
        </select>
      </div>
    </div>
  );

  return isFullscreen && typeof document !== 'undefined'
    ? createPortal(chartWorkspace, document.body)
    : chartWorkspace;
}));

ChartRenderer.displayName = 'ChartRenderer';
