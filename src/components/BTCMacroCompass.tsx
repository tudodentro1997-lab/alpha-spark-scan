import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  Compass,
  Eye,
  Layers,
  LineChart,
  ShieldAlert,
  Target,
  TrendingDown,
  TrendingUp,
  Zap,
} from "lucide-react";
import { authFetch, fetchCandles, getApiBaseUrl } from "@/lib/exchange-hub-api";
import { cn } from "@/lib/utils";

const API_BASE = getApiBaseUrl();
const MACRO_CACHE_VERSION = "v2";
const COMPASS_CACHE_KEY = `alpha_spark_btc_macro_compass_${MACRO_CACHE_VERSION}`;
const COMPASS_REFRESH_MS = 15 * 60 * 1000;
const MACRO_ANALYSIS_STEPS = [
  "Coletando candles macro do BTC",
  "Analisando tendência 4H, diária, semanal e mensal",
  "Buscando suporte, resistência e zonas de defesa",
  "Procurando padrões gráficos relevantes",
  "Calculando projeção e possível zona de fundo",
  "Montando leitura visual do BTC Compass",
];

type DirectionStatus = "BULLISH" | "BEARISH" | "NEUTRAL";
type CompassTimeframe = "4h" | "1d" | "1w" | "1M";

interface TimeframeReading {
  title: string;
  bias: "LONG" | "SHORT" | "NEUTRO";
  status: "CENARIO_ATIVO" | "EM_OBSERVACAO";
  narrative: string;
  interestZone: { low: number; high: number };
  confirmation: string;
  invalidation: number | null;
  target: number | null;
  action: string;
  risk: string;
  evidence: Array<{ label: string; value: string }>;
}

interface RawCandle {
  time?: number;
  openTime?: number;
  closeTime?: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface TimeframeData {
  label: string;
  timeframe: string;
  lastClose: number;
  direction: string;
  strength: number;
  bullScore: number;
  bearScore: number;
  rsi: number;
  macd: { value: number; signal: number; histogram: number };
  ema: { ema21: number; ema50: number; ema200: number };
  volume: string;
  volumeRatio: number;
  structure: string;
  structureDetails: string;
  support: number;
  resistance: number;
  reading?: TimeframeReading;
  bullishScenario?: ScenarioData;
  bearishScenario?: ScenarioData;
}

interface ScenarioData {
  state: string;
  quality: number;
  trigger: number;
  target: number;
  invalidation: number;
  met: boolean;
  condition: string;
  rationale: string;
}

interface CompassData {
  generatedAt?: string;
  summary: {
    direction: string;
    strength: number;
    bullScore: number;
    bearScore: number;
    status: DirectionStatus | string;
    explanation: string;
  };
  timeframes: { fourHour: TimeframeData; daily: TimeframeData; weekly: TimeframeData; monthly: TimeframeData };
  requirements: {
    bullish: { label: string; met: boolean }[];
    bearish: { label: string; met: boolean }[];
  };
  scenario: {
    primary: string;
    probability: { bullish: number; bearish: number; neutral: number };
    invalidation: string;
  };
  altcoins: string;
}

interface NormalizedCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

function candlesCacheKey(timeframe: CompassTimeframe) {
  return `alpha_spark_btc_macro_candles_${MACRO_CACHE_VERSION}_${timeframe}`;
}

function readFreshCache<T>(key: string, maxAgeMs = COMPASS_REFRESH_MS): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Number.isFinite(parsed?.updatedAt) || Date.now() - parsed.updatedAt > maxAgeMs) return null;
    return parsed.data ?? null;
  } catch {
    return null;
  }
}

function writeFreshCache<T>(key: string, data: T) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify({
      updatedAt: Date.now(),
      data,
    }));
  } catch {
    // Local storage can fail in private mode; the panel should still work.
  }
}

function candleLimitFor(timeframe: CompassTimeframe) {
  if (timeframe === "1M") return 120;
  if (timeframe === "1w") return 180;
  return timeframe === "4h" ? 220 : 180;
}

function timeframeDataKey(timeframe: CompassTimeframe): keyof CompassData["timeframes"] {
  if (timeframe === "4h") return "fourHour";
  if (timeframe === "1d") return "daily";
  if (timeframe === "1w") return "weekly";
  return "monthly";
}

function timeframeLabel(timeframe: CompassTimeframe) {
  if (timeframe === "4h") return "4H";
  if (timeframe === "1d") return "Diário";
  if (timeframe === "1w") return "Semanal";
  return "Mensal";
}

function directionStatus(direction?: string) {
  if (direction === "ALTA") return "BULLISH";
  if (direction === "BAIXA") return "BEARISH";
  return "NEUTRAL";
}

function normalizeCandle(candle: RawCandle, index: number): NormalizedCandle {
  return {
    time: Number(candle.time ?? candle.openTime ?? candle.closeTime ?? index),
    open: Number(candle.open),
    high: Number(candle.high),
    low: Number(candle.low),
    close: Number(candle.close),
    volume: Number(candle.volume || 0),
  };
}

function currentPeriodStart(timeframe: CompassTimeframe, now = new Date()) {
  if (timeframe === "4h") {
    const fourHourStart = Math.floor(now.getUTCHours() / 4) * 4;
    return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), fourHourStart);
  }
  if (timeframe === "1d") {
    return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  }
  if (timeframe === "1w") {
    const daysSinceMonday = (now.getUTCDay() + 6) % 7;
    return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysSinceMonday);
  }
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
}

function closedCandles(candles: NormalizedCandle[], timeframe: CompassTimeframe) {
  const last = candles[candles.length - 1];
  if (!last) return candles;
  const lastOpenTime = last.time < 1_000_000_000_000 ? last.time * 1000 : last.time;
  return lastOpenTime >= currentPeriodStart(timeframe) ? candles.slice(0, -1) : candles;
}

function formatPrice(value?: number | null) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "N/A";
  return `$${value >= 1000 ? Math.round(value).toLocaleString("pt-BR") : value.toFixed(4)}`;
}

function percent(value?: number | null) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "--";
  return `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function statusTone(status: string) {
  if (status === "BULLISH") return { text: "text-emerald-400", border: "border-emerald-400/25", bg: "bg-emerald-400/10", hex: "#22c55e", label: "Alta" };
  if (status === "BEARISH") return { text: "text-rose-400", border: "border-rose-400/25", bg: "bg-rose-400/10", hex: "#fb7185", label: "Baixa" };
  return { text: "text-amber-300", border: "border-amber-300/25", bg: "bg-amber-300/10", hex: "#facc15", label: "Lateral" };
}

function inferPattern(candles: NormalizedCandle[], status: string, strength: number) {
  if (candles.length < 24) {
    return {
      name: "Sem padrao dominante",
      status: "Dados limitados",
      type: "neutral",
      explanation: "Ainda faltam candles suficientes para desenhar um padrao confiavel.",
    };
  }

  const recent = candles.slice(-28);
  const first = recent[0];
  const last = recent[recent.length - 1];
  const highs = recent.map((c) => c.high);
  const lows = recent.map((c) => c.low);
  const high = Math.max(...highs);
  const low = Math.min(...lows);
  const rangePct = ((high - low) / Math.max(last.close, 1)) * 100;
  const impulsePct = ((last.close - first.close) / Math.max(first.close, 1)) * 100;
  const upperHalfCloses = recent.filter((c) => c.close > low + (high - low) * 0.62).length;
  const lowerHalfCloses = recent.filter((c) => c.close < low + (high - low) * 0.38).length;
  const compressed = rangePct < 3.2;
  const bullishPressure = upperHalfCloses > recent.length * 0.52;
  const bearishPressure = lowerHalfCloses > recent.length * 0.52;

  if (compressed && bullishPressure) {
    return {
      name: "Compressao abaixo da resistencia",
      status: "Aguardando rompimento",
      type: "squeeze_long",
      explanation: "O BTC esta comprimido perto da borda superior. Se romper com fechamento e volume, favorece continuacao de alta.",
    };
  }
  if (compressed && bearishPressure) {
    return {
      name: "Compressao sobre suporte",
      status: "Aguardando perda do suporte",
      type: "squeeze_short",
      explanation: "O BTC esta pressionando a parte baixa do range. A perda do suporte pode acelerar a queda.",
    };
  }
  if (status === "BULLISH" && impulsePct > 1 && strength >= 55) {
    return {
      name: "Pullback de continuacao",
      status: "Em desenvolvimento",
      type: "bull_flag",
      explanation: "A estrutura ainda favorece alta, mas o ideal e buscar entrada em pullback ou rompimento confirmado.",
    };
  }
  if (status === "BEARISH" && impulsePct < -1 && strength >= 55) {
    return {
      name: "Pullback de continuacao bearish",
      status: "Em desenvolvimento",
      type: "bear_flag",
      explanation: "A estrutura favorece queda. Repique fraco contra a tendencia pode virar nova pernada de baixa.",
    };
  }

  return {
    name: "Range tecnico",
    status: "Sem confirmacao",
    type: "range",
    explanation: "O BTC esta sem padrao dominante forte. O melhor e esperar rompimento, reteste ou perda clara de uma borda.",
  };
}

function getLevelData(candles: NormalizedCandle[]) {
  const recent = candles.slice(-36);
  const last = recent[recent.length - 1];
  if (!last) return { support: 0, resistance: 0, high: 0, low: 0, changePct: 0 };
  const support = Math.min(...recent.map((c) => c.low));
  const resistance = Math.max(...recent.map((c) => c.high));
  const changePct = recent.length > 1 ? ((last.close - recent[0].open) / Math.max(recent[0].open, 1)) * 100 : 0;
  return { support, resistance, high: resistance, low: support, changePct };
}

function nearestBelow(values: Array<number | undefined | null>, price: number) {
  return values
    .map(Number)
    .filter((value) => Number.isFinite(value) && value > 0 && value < price)
    .sort((a, b) => b - a)[0];
}

function nearestAbove(values: Array<number | undefined | null>, price: number) {
  return values
    .map(Number)
    .filter((value) => Number.isFinite(value) && value > price)
    .sort((a, b) => a - b)[0];
}

function buildMacroProjection(candles: NormalizedCandle[], data: CompassData | null, status: string, selected?: TimeframeData) {
  const lastPrice = candles[candles.length - 1]?.close || data?.timeframes?.daily?.lastClose || 0;
  const levels = getLevelData(candles);
  const supports = [
    levels.support,
    data?.timeframes?.daily?.support,
    data?.timeframes?.weekly?.support,
    data?.timeframes?.monthly?.support,
  ];
  const resistances = [
    levels.resistance,
    data?.timeframes?.daily?.resistance,
    data?.timeframes?.weekly?.resistance,
    data?.timeframes?.monthly?.resistance,
  ];
  const macroLow = candles.length ? Math.min(...candles.slice(-120).map((c) => c.low)) : lastPrice * 0.82;
  const macroHigh = candles.length ? Math.max(...candles.slice(-120).map((c) => c.high)) : lastPrice * 1.18;
  const bearProb = Number(data?.scenario?.probability?.bearish ?? data?.summary?.bearScore ?? 0);
  const bullProb = Number(data?.scenario?.probability?.bullish ?? data?.summary?.bullScore ?? 0);

  if (!lastPrice) {
    return {
      title: "Projecao indisponivel",
      bias: "Aguardando dados",
      primaryTarget: 0,
      bottomLow: 0,
      bottomHigh: 0,
      invalidation: 0,
      confirmation: "Aguardando candles macro suficientes.",
      narrative: "Sem preco atual e sem candles suficientes para calcular uma zona macro confiavel.",
      confidence: 0,
      direction: "neutral",
    };
  }

  if (selected?.reading) {
    const reading = selected.reading;
    const direction = reading.bias === "LONG" ? "bullish" : reading.bias === "SHORT" ? "bearish" : "neutral";
    const fallbackTarget = direction === "bullish" ? selected.resistance : direction === "bearish" ? selected.support : lastPrice;
    const fallbackInvalidation = direction === "bullish" ? selected.support : direction === "bearish" ? selected.resistance : selected.resistance;
    return {
      title: reading.title,
      bias: reading.bias,
      primaryTarget: reading.target || fallbackTarget,
      bottomLow: reading.interestZone.low,
      bottomHigh: reading.interestZone.high,
      invalidation: reading.invalidation || fallbackInvalidation,
      confirmation: reading.confirmation,
      narrative: reading.narrative,
      confidence: selected.strength,
      direction,
    };
  }

  if (status === "BEARISH" || bearProb > bullProb + 12) {
    const firstSupport = nearestBelow(supports, lastPrice) || lastPrice * 0.88;
    const deepSupport = nearestBelow([data?.timeframes?.monthly?.support, data?.timeframes?.weekly?.support, macroLow, lastPrice * 0.7], firstSupport * 0.995) || firstSupport * 0.82;
    const bottomMid = Math.min(firstSupport, deepSupport);
    const invalidation = nearestAbove(resistances, lastPrice) || lastPrice * 1.08;
    return {
      title: "Cenario de queda ate suporte macro",
      bias: "Risco de queda dominante",
      primaryTarget: firstSupport,
      bottomLow: bottomMid * 0.975,
      bottomHigh: bottomMid * 1.035,
      invalidation,
      confirmation: "Possivel fundo so ganha peso com defesa da zona, sweep de liquidez e recuperacao acima da media/estrutura diaria.",
      narrative: `Se o BTC perder a defesa atual, a leitura macro projeta primeiro ${formatPrice(firstSupport)}. A zona de fundo provavel fica perto de ${formatPrice(bottomMid)}, mas precisa de resposta compradora clara para confirmar fim de tendencia.`,
      confidence: Math.max(35, Math.min(88, bearProb || data?.summary?.strength || 50)),
      direction: "bearish",
    };
  }

  if (status === "BULLISH" || bullProb > bearProb + 12) {
    const firstResistance = nearestAbove(resistances, lastPrice) || lastPrice * 1.1;
    const extension = nearestAbove([data?.timeframes?.monthly?.resistance, data?.timeframes?.weekly?.resistance, macroHigh, lastPrice * 1.22], firstResistance * 1.005) || firstResistance * 1.12;
    const invalidation = nearestBelow(supports, lastPrice) || lastPrice * 0.92;
    return {
      title: "Cenario de continuacao ate resistencia macro",
      bias: "Alta ainda tem vantagem",
      primaryTarget: firstResistance,
      bottomLow: invalidation * 0.985,
      bottomHigh: invalidation * 1.025,
      invalidation,
      confirmation: "Continuidade fica mais forte com fechamento acima da resistencia, reteste segurando e volume/OI acompanhando.",
      narrative: `Enquanto o BTC respeitar a estrutura, o alvo macro mais proximo fica em ${formatPrice(firstResistance)}. A extensao possivel fica perto de ${formatPrice(extension)} se houver rompimento confirmado.`,
      confidence: Math.max(35, Math.min(88, bullProb || data?.summary?.strength || 50)),
      direction: "bullish",
    };
  }

  const lower = nearestBelow(supports, lastPrice) || lastPrice * 0.92;
  const upper = nearestAbove(resistances, lastPrice) || lastPrice * 1.08;
  return {
    title: "Cenario lateral entre zonas macro",
    bias: "Aguardar definicao",
    primaryTarget: lower,
    bottomLow: lower * 0.985,
    bottomHigh: lower * 1.025,
    invalidation: upper,
    confirmation: "O fim da lateralizacao depende de rompimento confirmado de uma borda e reteste sem rejeicao forte.",
    narrative: `O BTC esta entre suporte macro em ${formatPrice(lower)} e resistencia em ${formatPrice(upper)}. A melhor leitura e esperar uma das bordas resolver.`,
    confidence: Math.max(28, Math.min(70, data?.summary?.strength || 42)),
    direction: "neutral",
  };
}

function BTCCompassChart({
  candles,
  status,
  pattern,
  projection,
}: {
  candles: NormalizedCandle[];
  status: string;
  pattern: ReturnType<typeof inferPattern>;
  projection: ReturnType<typeof buildMacroProjection>;
}) {
  const chartCandles = candles.slice(-54);
  const tone = statusTone(status);

  if (chartCandles.length < 6) {
    return (
      <div className="h-[340px] rounded-2xl border border-white/10 bg-black/30 flex items-center justify-center">
        <div className="text-center">
          <BarChart3 className="mx-auto mb-3 text-white/20" size={38} />
          <p className="text-xs font-bold text-white/50">Candles do BTC indisponiveis no momento.</p>
        </div>
      </div>
    );
  }

  const width = 960;
  const height = 360;
  const padX = 34;
  const padY = 28;
  const volumeHeight = 54;
  const priceHeight = height - volumeHeight - padY * 1.6;
  const projectionPrices = [projection.primaryTarget, projection.bottomLow, projection.bottomHigh, projection.invalidation]
    .filter((value) => Number.isFinite(value) && value > 0);
  const highs = [...chartCandles.map((c) => c.high), ...projectionPrices];
  const lows = [...chartCandles.map((c) => c.low), ...projectionPrices];
  const maxPrice = Math.max(...highs);
  const minPrice = Math.min(...lows);
  const priceRange = Math.max(maxPrice - minPrice, maxPrice * 0.002);
  const maxVolume = Math.max(...chartCandles.map((c) => c.volume), 1);
  const xStep = (width - padX * 2) / Math.max(chartCandles.length - 1, 1);
  const bodyWidth = Math.max(4, Math.min(11, xStep * 0.58));
  const y = (price: number) => padY + ((maxPrice - price) / priceRange) * priceHeight;
  const x = (index: number) => padX + index * xStep;
  const { support, resistance } = getLevelData(chartCandles);
  const supportY = y(support);
  const resistanceY = y(resistance);
  const last = chartCandles[chartCandles.length - 1];
  const first = chartCandles[0];
  const midIndex = Math.floor(chartCandles.length / 2);
  const trendColor = last.close >= first.open ? "#22c55e" : "#fb7185";
  const trajectory = chartCandles.map((c, i) => `${x(i)},${y(c.close)}`).join(" ");
  const upperStart = y(Math.max(...chartCandles.slice(0, midIndex).map((c) => c.high)));
  const upperEnd = y(Math.max(...chartCandles.slice(midIndex).map((c) => c.high)));
  const lowerStart = y(Math.min(...chartCandles.slice(0, midIndex).map((c) => c.low)));
  const lowerEnd = y(Math.min(...chartCandles.slice(midIndex).map((c) => c.low)));
  const patternIsBear = pattern.type.includes("short") || pattern.type.includes("bear");
  const patternColor = patternIsBear ? "#fb7185" : pattern.type === "range" ? "#38bdf8" : "#22c55e";
  const projectionColor = projection.direction === "bearish" ? "#fb7185" : projection.direction === "bullish" ? "#22c55e" : "#facc15";
  const projectionY = y(projection.primaryTarget);
  const bottomTopY = y(projection.bottomHigh);
  const bottomBottomY = y(projection.bottomLow);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#050912]">
      <div className="absolute left-4 top-4 z-10 flex flex-wrap gap-2">
        <span className={cn("rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-widest", tone.bg, tone.border, tone.text)}>
          {tone.label}
        </span>
        <span className="rounded-full border border-sky-400/20 bg-sky-400/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-sky-300">
          {pattern.status}
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="h-[340px] w-full">
        <defs>
          <linearGradient id="btc-chart-bg" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#101827" />
            <stop offset="100%" stopColor="#050912" />
          </linearGradient>
          <linearGradient id="range-zone" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor={patternColor} stopOpacity="0.04" />
            <stop offset="50%" stopColor={patternColor} stopOpacity="0.16" />
            <stop offset="100%" stopColor={patternColor} stopOpacity="0.04" />
          </linearGradient>
          <filter id="soft-glow">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <rect width={width} height={height} fill="url(#btc-chart-bg)" />

        {[0.2, 0.4, 0.6, 0.8].map((p) => (
          <line key={p} x1={padX} x2={width - padX} y1={padY + priceHeight * p} y2={padY + priceHeight * p} stroke="rgba(255,255,255,0.06)" strokeDasharray="5 7" />
        ))}

        <rect x={padX} y={resistanceY} width={width - padX * 2} height={Math.max(8, supportY - resistanceY)} fill="url(#range-zone)" opacity={pattern.type === "range" ? 1 : 0.65} />
        <line x1={padX} x2={width - padX} y1={resistanceY} y2={resistanceY} stroke="#fb7185" strokeWidth="1.5" strokeDasharray="7 6" />
        <line x1={padX} x2={width - padX} y1={supportY} y2={supportY} stroke="#22c55e" strokeWidth="1.5" strokeDasharray="7 6" />
        {projection.primaryTarget > 0 && (
          <>
            <rect
              x={padX}
              y={Math.min(bottomTopY, bottomBottomY)}
              width={width - padX * 2}
              height={Math.max(8, Math.abs(bottomBottomY - bottomTopY))}
              fill={projectionColor}
              opacity="0.12"
            />
            <line x1={padX} x2={width - padX} y1={projectionY} y2={projectionY} stroke={projectionColor} strokeWidth="2" strokeDasharray="10 7" opacity="0.9" />
            <text x={padX + 8} y={projectionY - 8} fill={projectionColor} fontSize="12" fontWeight="900">
              Projecao {formatPrice(projection.primaryTarget)}
            </text>
            <text x={padX + 8} y={Math.min(bottomTopY, bottomBottomY) + 16} fill={projectionColor} fontSize="11" fontWeight="900">
              Zona possivel de fundo
            </text>
          </>
        )}

        <text x={width - padX - 4} y={resistanceY - 7} fill="#fb7185" fontSize="12" fontWeight="800" textAnchor="end">
          Resist. {formatPrice(resistance)}
        </text>
        <text x={width - padX - 4} y={supportY + 16} fill="#22c55e" fontSize="12" fontWeight="800" textAnchor="end">
          Suporte {formatPrice(support)}
        </text>

        <line x1={x(0)} y1={upperStart} x2={x(chartCandles.length - 1)} y2={upperEnd} stroke={patternColor} strokeWidth="2" opacity="0.72" />
        <line x1={x(0)} y1={lowerStart} x2={x(chartCandles.length - 1)} y2={lowerEnd} stroke={patternColor} strokeWidth="2" opacity="0.72" />
        <polyline points={trajectory} fill="none" stroke={trendColor} strokeWidth="2.5" opacity="0.72" filter="url(#soft-glow)" />

        {chartCandles.map((c, i) => {
          const bullish = c.close >= c.open;
          const color = bullish ? "#00D4A1" : "#FB7185";
          const candleX = x(i);
          const openY = y(c.open);
          const closeY = y(c.close);
          const highY = y(c.high);
          const lowY = y(c.low);
          const top = Math.min(openY, closeY);
          const candleHeight = Math.max(2, Math.abs(closeY - openY));
          const volH = (c.volume / maxVolume) * volumeHeight;
          return (
            <g key={`${c.time}-${i}`}>
              <line x1={candleX} x2={candleX} y1={highY} y2={lowY} stroke={color} strokeWidth="1.4" opacity="0.85" />
              <rect x={candleX - bodyWidth / 2} y={top} width={bodyWidth} height={candleHeight} rx="1.5" fill={color} opacity="0.9" />
              <rect x={candleX - bodyWidth / 2} y={height - padY - volH} width={bodyWidth} height={volH} rx="1" fill={color} opacity="0.22" />
            </g>
          );
        })}

        <g>
          <circle cx={x(chartCandles.length - 1)} cy={y(last.close)} r="5" fill={tone.hex} filter="url(#soft-glow)" />
          <line x1={x(chartCandles.length - 1)} x2={width - padX} y1={y(last.close)} y2={y(last.close)} stroke={tone.hex} strokeDasharray="3 5" opacity="0.72" />
          <text x={width - padX - 4} y={y(last.close) - 10} fill={tone.hex} fontSize="13" fontWeight="900" textAnchor="end">
            BTC {formatPrice(last.close)}
          </text>
        </g>

        <g transform={`translate(${padX + 8}, ${height - 22})`}>
          <text fill="#8B9CAD" fontSize="10" fontWeight="800">Volume</text>
        </g>
      </svg>
    </div>
  );
}

export const BTCMacroCompass = ({ vitals }: { vitals?: any }) => {
  const [data, setData] = useState<CompassData | null>(null);
  const [candles, setCandles] = useState<NormalizedCandle[]>([]);
  const [timeframe, setTimeframe] = useState<CompassTimeframe>("4h");
  const [loading, setLoading] = useState(true);
  const [candlesLoading, setCandlesLoading] = useState(false);
  const [analysisStep, setAnalysisStep] = useState(0);

  useEffect(() => {
    let alive = true;

    const loadCompass = async (force = false) => {
      const cached = readFreshCache<any>(COMPASS_CACHE_KEY);
      if (!force && cached?.success) {
        setData(cached);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const compassRes = await authFetch(`${API_BASE}/bot/btc-macro-compass`).then((res) => res.json());
        if (!alive) return;
        if (compassRes?.success) {
          setData(compassRes);
          writeFreshCache(COMPASS_CACHE_KEY, compassRes);
        }
      } catch (e) {
        console.error("Erro ao carregar BTC Compass:", e);
      } finally {
        if (alive) setLoading(false);
      }
    };

    loadCompass();
    const refreshInterval = window.setInterval(() => loadCompass(true), COMPASS_REFRESH_MS);

    return () => {
      alive = false;
      window.clearInterval(refreshInterval);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    const key = candlesCacheKey(timeframe);

    const loadCandles = async (force = false) => {
      const cached = readFreshCache<NormalizedCandle[]>(key);
      if (!force && Array.isArray(cached) && cached.length) {
        setCandles(cached);
        setCandlesLoading(false);
        return;
      }

      if (!force) setCandles([]);
      setCandlesLoading(true);
      try {
        const candleRes = await fetchCandles("BTCUSDT", timeframe, candleLimitFor(timeframe));
        if (!alive) return;
        const normalized = Array.isArray(candleRes)
          ? candleRes.map(normalizeCandle).filter((c) => Number.isFinite(c.close))
          : [];
        setCandles(normalized);
        if (normalized.length) writeFreshCache(key, normalized);
      } catch (e) {
        console.error(`Erro ao carregar candles BTC ${timeframe}:`, e);
      } finally {
        if (alive) setCandlesLoading(false);
      }
    };

    loadCandles();
    const refreshInterval = window.setInterval(() => loadCandles(true), COMPASS_REFRESH_MS);

    return () => {
      alive = false;
      window.clearInterval(refreshInterval);
    };
  }, [timeframe]);

  useEffect(() => {
    if (!loading && !candlesLoading) {
      setAnalysisStep(0);
      return;
    }

    const interval = window.setInterval(() => {
      setAnalysisStep((step) => (step + 1) % MACRO_ANALYSIS_STEPS.length);
    }, 1100);

    return () => window.clearInterval(interval);
  }, [loading, candlesLoading]);

  const status = (data?.summary?.status || "NEUTRAL").toUpperCase();
  const tone = statusTone(status);
  const selectedData = data?.timeframes?.[timeframeDataKey(timeframe)];
  const selectedStatus = directionStatus(selectedData?.direction);
  const selectedTone = statusTone(selectedStatus);
  const selectedReading = selectedData?.reading;
  const analysisCandles = useMemo(() => closedCandles(candles, timeframe), [candles, timeframe]);
  const levels = useMemo(() => getLevelData(analysisCandles), [analysisCandles]);
  const pattern = useMemo(() => inferPattern(analysisCandles, selectedStatus, Number(selectedData?.strength || 0)), [analysisCandles, selectedStatus, selectedData?.strength]);
  const projection = useMemo(() => buildMacroProjection(analysisCandles, data, selectedStatus, selectedData), [analysisCandles, data, selectedStatus, selectedData]);
  const lastPrice = candles[candles.length - 1]?.close || vitals?.price || data?.timeframes?.daily?.lastClose || 0;
  const changePct = levels.changePct;
  const trendText = selectedStatus === "BULLISH" ? "Tendência do timeframe favorece compras seletivas." : selectedStatus === "BEARISH" ? "Tendência do timeframe exige cautela com longs." : "Timeframe sem direção clara; evitar perseguir candle.";
  const operationalBias = selectedStatus === "BULLISH"
    ? "Buscar pullback ou rompimento confirmado. Evitar compra atrasada no topo da vela."
    : selectedStatus === "BEARISH"
      ? "Priorizar protecao e shorts apenas onde permitido. Spot publico deve aguardar suporte ou reversao."
      : "Aguardar rompimento de borda, reteste ou sweep claro antes de confiar no movimento.";

  if (loading && !data) {
    return (
      <div className="glass-premium p-8 flex flex-col items-center justify-center min-h-[420px]">
        <Compass className="animate-spin text-primary/40 mb-4" size={40} />
        <span className="text-[10px] uppercase font-black tracking-widest text-[#8B9CAD]">Calibrando BTC Compass...</span>
      </div>
    );
  }

  return (
    <section className="glass-premium overflow-hidden border border-white/10 bg-[#070B12]/85">
      <div className="p-5 lg:p-6 border-b border-white/10">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Compass size={18} className={tone.text} />
              <h3 className="text-[11px] font-black uppercase tracking-[0.28em] text-[#8B9CAD]">BTC Compass</h3>
            </div>
            <h2 className="text-2xl md:text-3xl font-black text-white tracking-tight">Leitura visual e estrutural do Bitcoin</h2>
            <p className="mt-2 text-xs text-[#8B9CAD] max-w-2xl">
              Leitura por timeframe com estrutura, EMAs, RSI, MACD, volume relativo, região de interesse, confirmação e invalidação calculados apenas com candles fechados.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 min-w-full xl:min-w-[520px]">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <span className="block text-[9px] font-black text-[#8B9CAD] uppercase tracking-widest">Preco BTC</span>
              <strong className="text-sm font-black text-white tabular-nums">{formatPrice(lastPrice)}</strong>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <span className="block text-[9px] font-black text-[#8B9CAD] uppercase tracking-widest">Movimento</span>
              <strong className={cn("text-sm font-black tabular-nums", changePct >= 0 ? "text-emerald-400" : "text-rose-400")}>{percent(changePct)}</strong>
            </div>
            <div className={cn("rounded-xl border p-3", tone.bg, tone.border)}>
              <span className="block text-[9px] font-black text-[#8B9CAD] uppercase tracking-widest">Status</span>
              <strong className={cn("text-sm font-black uppercase", tone.text)}>{tone.label}</strong>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <span className="block text-[9px] font-black text-[#8B9CAD] uppercase tracking-widest">Forca</span>
              <strong className={cn("text-sm font-black tabular-nums", tone.text)}>{Math.round(data?.summary?.strength || 0)}%</strong>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {([
            { value: "4h", label: "4H" },
            { value: "1d", label: "Diário" },
            { value: "1w", label: "Semanal" },
            { value: "1M", label: "Mensal" },
          ] as Array<{ value: CompassTimeframe; label: string }>).map((tf) => (
            <button
              key={tf.value}
              type="button"
              onClick={() => setTimeframe(tf.value)}
              disabled={candlesLoading && timeframe === tf.value}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-[10px] font-black uppercase tracking-widest transition-colors disabled:cursor-wait disabled:opacity-70",
                timeframe === tf.value
                  ? "border-primary/40 bg-primary/15 text-primary"
                  : "border-white/10 bg-white/[0.03] text-[#8B9CAD] hover:border-white/20 hover:text-white"
              )}
            >
              {tf.label}
            </button>
          ))}
          <div className="ml-auto hidden sm:flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-[#8B9CAD]/70">
            <Eye size={13} />
            {candlesLoading ? "Atualizando candles macro..." : "Nexus Overlay"}
          </div>
        </div>
      </div>

      <div className="p-4 lg:p-6">
        {candlesLoading || analysisCandles.length === 0 ? (
          <MacroAnalysisLoading timeframe={timeframe} activeStep={analysisStep} />
        ) : (
          <BTCCompassChart candles={analysisCandles} status={selectedStatus} pattern={pattern} projection={projection} />
        )}

        <div className="mt-5 rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.055] to-white/[0.02] p-5">
          <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-5">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 mb-2">
                <ShieldAlert size={16} className={projection.direction === "bearish" ? "text-rose-400" : projection.direction === "bullish" ? "text-emerald-400" : "text-amber-300"} />
                <h4 className="text-[10px] font-black uppercase tracking-[0.22em] text-[#8B9CAD]">
                  BTC {timeframeLabel(timeframe)} · {selectedReading?.status === "CENARIO_ATIVO" ? "Cenário ativo" : "Em observação"}
                </h4>
              </div>
              <h3 className="text-xl font-black text-white leading-tight">{projection.title}</h3>
              <p className="mt-2 text-sm text-[#8B9CAD] leading-relaxed">{projection.narrative}</p>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 xl:min-w-[560px]">
              <ProjectionMetric label="Região de interesse" value={`${formatPrice(projection.bottomLow)} - ${formatPrice(projection.bottomHigh)}`} tone="text-sky-300" />
              <ProjectionMetric label="Alvo condicional" value={selectedReading?.target ? formatPrice(selectedReading.target) : "Aguardar rompimento"} tone={projection.direction === "bearish" ? "text-rose-400" : projection.direction === "bullish" ? "text-emerald-400" : "text-amber-300"} />
              <ProjectionMetric label="Invalidação" value={selectedReading?.invalidation ? formatPrice(selectedReading.invalidation) : "Fora do range"} tone="text-white" />
              <ProjectionMetric label="Força técnica" value={`${Math.round(selectedData?.strength || 0)}%`} tone={selectedTone.text} />
            </div>
          </div>

          {selectedReading?.evidence?.length ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {selectedReading.evidence.map((item) => (
                <div key={item.label} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                  <span className="text-[8px] font-black uppercase tracking-widest text-[#8B9CAD]">{item.label}</span>
                  <strong className="ml-2 text-[11px] font-black text-white">{item.value}</strong>
                </div>
              ))}
            </div>
          ) : null}

          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-xl border border-primary/20 bg-primary/[0.05] p-4">
              <div className="flex items-start gap-3">
                <Target size={15} className="mt-0.5 text-primary shrink-0" />
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-primary mb-1">O que precisa acontecer</p>
                  <p className="text-xs text-white/80 leading-relaxed">{selectedReading?.action || projection.confirmation}</p>
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-amber-300/20 bg-amber-300/[0.04] p-4">
              <div className="flex items-start gap-3">
                <ShieldAlert size={15} className="mt-0.5 text-amber-300 shrink-0" />
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-amber-300 mb-1">Risco principal</p>
                  <p className="text-xs text-white/80 leading-relaxed">{selectedReading?.risk || "O cenário depende de confirmação por fechamento de candle."}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <InfoBlock
                icon={Layers}
                title="Padrao detectado"
                value={pattern.name}
                subtitle={`Status: ${pattern.status}`}
                toneClass="text-sky-300"
              />
              <InfoBlock
                icon={Activity}
                title="O que esta acontecendo"
                value={pattern.explanation}
                subtitle={data?.summary?.explanation || trendText}
                toneClass={selectedTone.text}
              />
              <InfoBlock
                icon={LineChart}
                title="Contexto estrutural"
                value={`Tendência ${timeframeLabel(timeframe)}: ${selectedTone.label} | Suporte: ${formatPrice(selectedData?.support || levels.support)} | Resistência: ${formatPrice(selectedData?.resistance || levels.resistance)}`}
                subtitle={trendText}
                toneClass="text-amber-300"
              />
              <InfoBlock
                icon={Target}
                title="Vies operacional"
                value={selectedReading?.action || operationalBias}
                subtitle={selectedReading?.invalidation ? `Invalidação: ${formatPrice(selectedReading.invalidation)}` : "Sem entrada enquanto o range não for resolvido."}
                toneClass="text-primary"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-primary/15 bg-primary/[0.04] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Zap size={16} className="text-primary" />
              <h4 className="text-[10px] font-black uppercase tracking-widest text-primary">Impacto no mercado</h4>
            </div>
            <p className="text-sm font-black text-white leading-relaxed">
              {data?.altcoins || (status === "BULLISH"
                ? "BTC forte tende a favorecer continuacao nas altcoins com bom volume."
                : status === "BEARISH"
                  ? "BTC fraco aumenta risco geral e pode travar compras em altcoins."
                  : "BTC lateral pode deixar altcoins seletivas, com maior risco de falso rompimento.")}
            </p>
            <div className="space-y-2 text-[11px] text-[#8B9CAD]">
              <div className="flex items-center justify-between gap-3">
                <span>Prob. alta</span>
                <strong className="text-emerald-400">{data?.scenario?.probability?.bullish ?? data?.summary?.bullScore ?? 0}%</strong>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>Prob. baixa</span>
                <strong className="text-rose-400">{data?.scenario?.probability?.bearish ?? data?.summary?.bearScore ?? 0}%</strong>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>Contexto neutro</span>
                <strong className="text-amber-300">{data?.scenario?.probability?.neutral ?? 0}%</strong>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { label: "L/S Ratio", value: vitals?.longShortRatio ? vitals.longShortRatio.toFixed(2) : "N/A", color: "text-emerald-400" },
            { label: "Open Interest", value: vitals?.openInterest ? `$${(vitals.openInterest / 1e9).toFixed(1)}B` : "N/A", color: "text-sky-300" },
            { label: "Funding", value: vitals?.fundingRate ? `${(vitals.fundingRate * 100).toFixed(4)}%` : "N/A", color: "text-amber-300" },
            { label: `RSI ${timeframeLabel(timeframe)}`, value: selectedData?.rsi ? selectedData.rsi.toFixed(1) : "N/A", color: "text-white" },
            { label: `Estrutura ${timeframeLabel(timeframe)}`, value: selectedData?.structure || "N/A", color: selectedTone.text },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-white/10 bg-black/25 p-3">
              <span className="block text-[8px] font-black uppercase tracking-widest text-[#8B9CAD]">{item.label}</span>
              <strong className={cn("text-xs font-black tabular-nums", item.color)}>{item.value}</strong>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

function InfoBlock({
  icon: Icon,
  title,
  value,
  subtitle,
  toneClass,
}: {
  icon: React.ElementType;
  title: string;
  value: string;
  subtitle?: string;
  toneClass: string;
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/20 p-4">
      <div className="flex items-center gap-2 mb-3">
        <Icon size={14} className={toneClass} />
        <span className="text-[9px] font-black uppercase tracking-widest text-[#8B9CAD]">{title}</span>
      </div>
      <p className="text-sm font-black text-white leading-snug">{value}</p>
      {subtitle && <p className="mt-2 text-[11px] leading-relaxed text-[#8B9CAD]">{subtitle}</p>}
    </div>
  );
}

function MacroAnalysisLoading({ timeframe, activeStep }: { timeframe: CompassTimeframe; activeStep: number }) {
  const selectedTimeframeLabel = timeframeLabel(timeframe);
  const progress = ((activeStep + 1) / MACRO_ANALYSIS_STEPS.length) * 100;

  return (
    <div className="relative min-h-[340px] overflow-hidden rounded-2xl border border-white/10 bg-[#050912] p-6">
      <div className="absolute inset-0 opacity-45">
        <div className="absolute left-[-10%] top-[-30%] h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute right-[-10%] bottom-[-30%] h-72 w-72 rounded-full bg-sky-500/10 blur-3xl" />
      </div>

      <div className="relative z-10 flex min-h-[292px] flex-col justify-between">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-5">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-primary">
              <Activity size={13} className="animate-pulse" />
              BTC {selectedTimeframeLabel}
            </div>
            <h3 className="mt-5 text-2xl font-black text-white">Montando leitura macro do Bitcoin</h3>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#8B9CAD]">
              O Alpha Spark está coletando os candles do BTC e desenhando a leitura macro. Isso pode levar alguns segundos na primeira abertura do dia.
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 min-w-[220px]">
            <span className="text-[9px] font-black uppercase tracking-widest text-[#8B9CAD]">Etapa atual</span>
            <p className="mt-2 text-sm font-black text-white leading-snug">{MACRO_ANALYSIS_STEPS[activeStep]}</p>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary via-sky-300 to-emerald-400 transition-all duration-500"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {MACRO_ANALYSIS_STEPS.map((step, index) => {
            const isDone = index < activeStep;
            const isActive = index === activeStep;
            return (
              <div
                key={step}
                className={cn(
                  "rounded-xl border p-3 transition-all",
                  isActive ? "border-primary/35 bg-primary/10 text-white" : isDone ? "border-emerald-400/20 bg-emerald-400/5 text-white/75" : "border-white/10 bg-black/20 text-[#8B9CAD]"
                )}
              >
                <div className="flex items-center gap-2">
                  <div
                    className={cn(
                      "flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-black",
                      isActive ? "bg-primary text-black animate-pulse" : isDone ? "bg-emerald-400 text-black" : "bg-white/10 text-white/40"
                    )}
                  >
                    {isDone ? "✓" : index + 1}
                  </div>
                  <span className="text-[10px] font-black uppercase tracking-widest leading-tight">{step}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ProjectionMetric({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/25 p-3">
      <span className="block text-[8px] font-black uppercase tracking-widest text-[#8B9CAD]">{label}</span>
      <strong className={cn("mt-1 block text-xs font-black leading-tight tabular-nums", tone)}>{value}</strong>
    </div>
  );
}
