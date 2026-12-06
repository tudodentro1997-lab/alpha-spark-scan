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
import { useRealMarketData } from "@/hooks/useRealMarketData";
import { BTCCompassChart } from "@/components/BTCCompassChart";
import { generateBTCCompassProjection } from "@/utils/projection";
import { detectSupportResistance } from "@/utils/supportResistance";
import { calculateRSIArray, calculateATR, calculateVolumeRatio } from "@/utils/indicators";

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
  atr?: number;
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
  if (typeof value !== "number" || !Number.isFinite(value)) return "Indisponível";
  return `$${value >= 1000 ? Math.round(value).toLocaleString("pt-BR") : value.toFixed(4)}`;
}

function percent(value?: number | null) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "Indisponível";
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
      name: "Sem padrão dominante",
      status: "Dados limitados",
      type: "neutral",
      explanation: "Ainda faltam candles suficientes para desenhar um padrão confiável.",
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
      name: "Compressão abaixo da resistência",
      status: "Aguardando rompimento",
      type: "squeeze_long",
      explanation: "O BTC está comprimido perto da borda superior. Se romper com fechamento e volume, favorece continuação de alta.",
    };
  }
  if (compressed && bearishPressure) {
    return {
      name: "Compressão sobre suporte",
      status: "Aguardando perda do suporte",
      type: "squeeze_short",
      explanation: "O BTC está pressionando a parte baixa do range. A perda do suporte pode acelerar a queda.",
    };
  }
  if (status === "BULLISH" && impulsePct > 1 && strength >= 55) {
    return {
      name: "Pullback de continuação",
      status: "Em desenvolvimento",
      type: "bull_flag",
      explanation: "A estrutura ainda favorece alta, mas o ideal é buscar entrada em pullback ou rompimento confirmado.",
    };
  }
  if (status === "BEARISH" && impulsePct < -1 && strength >= 55) {
    return {
      name: "Pullback de continuação bearish",
      status: "Em desenvolvimento",
      type: "bear_flag",
      explanation: "A estrutura favorece queda. Repique fraco contra a tendência pode virar nova pernada de baixa.",
    };
  }

  return {
    name: "Range técnico",
    status: "Sem confirmação",
    type: "range",
    explanation: "O BTC está sem padrão dominante forte. O melhor é esperar rompimento, reteste ou perda clara de uma borda.",
  };
}

function getLevelData(candles: NormalizedCandle[]) {
  const recent = candles.slice(-36);
  const last = recent[recent.length - 1];
  if (!last) return { support: 0, resistance: 0, high: 0, low: 0, changePct: 0 };
  const levels = detectSupportResistance(recent);
  const changePct = recent.length > 1 ? ((last.close - recent[0].open) / Math.max(recent[0].open, 1)) * 100 : 0;
  return { support: levels.support, resistance: levels.resistance, high: levels.resistance, low: levels.support, changePct };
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

export const BTCMacroCompass = ({ vitals }: { vitals?: { price?: number; longShortRatio?: number; openInterest?: number; fundingRate?: number } }) => {
  const [data, setData] = useState<CompassData | null>(null);
  const [timeframe, setTimeframe] = useState<CompassTimeframe>("4h");
  const [loading, setLoading] = useState(true);
  const [analysisStep, setAnalysisStep] = useState(0);

  // Hook customizado com dados em tempo real e fallbacks resilientes
  const {
    candles,
    loading: candlesLoading,
    source: marketSource
  } = useRealMarketData(timeframe, candleLimitFor(timeframe));

  useEffect(() => {
    let alive = true;

    const loadCompass = async (force = false) => {
      const cached = readFreshCache<CompassData & { success?: boolean }>(COMPASS_CACHE_KEY);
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
  const strengthValue = Number(data?.summary?.strength);
  const strengthLabel = !Number.isFinite(strengthValue)
    ? "Indisponível"
    : strengthValue >= 70
      ? "Alta"
      : strengthValue >= 40
        ? "Moderada"
        : "Baixa";
  
  const lastPrice = candles[candles.length - 1]?.close || vitals?.price || data?.timeframes?.daily?.lastClose || 0;

  const projection = useMemo(() => {
    const support = selectedData?.support || levels.support;
    const resistance = selectedData?.resistance || levels.resistance;
    const atr = selectedData?.atr || calculateATR(analysisCandles, 14) || lastPrice * 0.015;
    const volumeRatio = selectedData?.volumeRatio || calculateVolumeRatio(analysisCandles);
    const rsiValues = calculateRSIArray(analysisCandles, 14);
    const rsiVal = rsiValues[rsiValues.length - 1] ?? 50;

    return generateBTCCompassProjection(
      analysisCandles,
      timeframe,
      support,
      resistance,
      selectedStatus,
      atr,
      volumeRatio,
      rsiVal
    );
  }, [analysisCandles, selectedData, selectedStatus, levels.support, levels.resistance, lastPrice, timeframe]);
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
        <span className="text-[10px] uppercase font-black tracking-widest text-[#8B9CAD]">Atualizando a leitura do Bitcoin...</span>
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
              Leitura por timeframe com estrutura, EMAs, RSI, MACD, volume relativo, região de interesse, confirmação e invalidação calculados apenas com candles fechados. A confluência é qualitativa e não representa probabilidade de retorno.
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
              <span className="block text-[9px] font-black text-[#8B9CAD] uppercase tracking-widest">Confluência</span>
              <strong className={cn("text-sm font-black", tone.text)}>{strengthLabel}</strong>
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
          <BTCCompassChart
            candles={analysisCandles}
            status={selectedStatus}
            pattern={pattern}
            projection={projection}
            source={marketSource}
            timeframeLabel={timeframeLabel(timeframe)}
          />
        )}

        <div className="mt-5 rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.055] to-white/[0.02] p-5">
          <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-5">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 mb-2">
                <ShieldAlert size={16} className={projection.direction === "SHORT" ? "text-rose-400" : projection.direction === "LONG" ? "text-emerald-400" : "text-amber-300"} />
                <h4 className="text-[10px] font-black uppercase tracking-[0.22em] text-[#8B9CAD]">
                  BTC {timeframeLabel(timeframe)} · {selectedReading?.status === "CENARIO_ATIVO" ? "Cenário ativo" : "Em observação"}
                </h4>
              </div>
              <h3 className="text-xl font-black text-white leading-tight">{projection.scenario}</h3>
              <p className="mt-2 text-sm text-[#8B9CAD] leading-relaxed">{projection.explanation}</p>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-2 xl:min-w-[460px]">
              <ProjectionMetric label="Região de interesse" value={selectedReading?.interestZone ? `${formatPrice(selectedReading.interestZone.low)} - ${formatPrice(selectedReading.interestZone.high)}` : `${formatPrice(levels.support)} - ${formatPrice(levels.resistance)}`} tone="text-sky-300" />
              <ProjectionMetric label="Alvo condicional" value={formatPrice(projection.target)} tone={projection.direction === "SHORT" ? "text-rose-400" : projection.direction === "LONG" ? "text-emerald-400" : "text-amber-300"} />
              <ProjectionMetric label="Invalidação" value={formatPrice(projection.invalidation)} tone="text-white" />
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
                  <p className="text-xs text-white/80 leading-relaxed">{selectedReading?.action || 'Aguarde confirmação na leitura oficial antes de decidir.'}</p>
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
                title="Padrão detectado"
                value={pattern.name}
                subtitle={`Status: ${pattern.status}`}
                toneClass="text-sky-300"
              />
              <InfoBlock
                icon={Activity}
                title="O que está acontecendo"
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
            <div className="rounded-lg border border-white/10 bg-black/20 p-3 text-[11px] text-[#8B9CAD]">
              <span className="block text-[9px] font-black uppercase tracking-widest text-[#8B9CAD]/70">Viés do cenário</span>
              <strong className={cn("mt-1 block", status === "BULLISH" ? "text-emerald-400" : status === "BEARISH" ? "text-rose-400" : "text-amber-300")}>
                {status === "BULLISH" ? "Comprador" : status === "BEARISH" ? "Vendedor" : "Neutro"}
              </strong>
              <p className="mt-1 leading-relaxed">Classificação técnica baseada nos indicadores; não é probabilidade nem previsão de retorno.</p>
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { label: "Razão de contas compradas/vendidas", value: typeof vitals?.longShortRatio === "number" ? vitals.longShortRatio.toFixed(2) : "Indisponível", color: "text-emerald-400" },
            { label: "Contratos em aberto (BTC)", value: typeof vitals?.openInterest === "number" ? vitals.openInterest.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) : "Indisponível", color: "text-sky-300" },
            { label: "Funding", value: typeof vitals?.fundingRate === "number" ? `${(vitals.fundingRate * 100).toFixed(4)}%` : "Indisponível", color: "text-amber-300" },
            { label: `RSI ${timeframeLabel(timeframe)}`, value: typeof selectedData?.rsi === "number" ? selectedData.rsi.toFixed(1) : "Indisponível", color: "text-white" },
            { label: `Estrutura ${timeframeLabel(timeframe)}`, value: selectedData?.structure || "Indisponível", color: selectedTone.text },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-white/10 bg-black/25 p-3">
              <span className="block text-[8px] font-black uppercase tracking-widest text-[#8B9CAD]">{item.label}</span>
              <strong className={cn("text-xs font-black tabular-nums", item.color)}>{item.value}</strong>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[10px] leading-relaxed text-[#8B9CAD]/65">
          Funding e razão de contas descrevem dados observados na fonte; não confirmam direção nem probabilidade de liquidação.
        </p>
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
              O Nexus está coletando os candles do BTC e desenhando a leitura macro. Isso pode levar alguns segundos na primeira abertura do dia.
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
