import { useState, useEffect, useCallback } from "react";
import { useI18n } from "@/lib/i18n";
import { runFullAnalysis, type FullMarketAnalysis } from "@/lib/market-analysis";
import { fetchPrice, getApiBaseUrl } from "@/lib/exchange-hub-api";
import { Droplets, Zap, Target, TrendingUp, TrendingDown, AlertTriangle, RefreshCw, BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

function ScoreBadge({ score, label }: { score: number; label: string }) {
  const color =
    score >= 60 ? "text-success bg-success/15 border-success/30" :
    score <= 40 ? "text-destructive bg-destructive/15 border-destructive/30" :
    "text-warning bg-warning/15 border-warning/30";

  return (
    <div className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-sm font-bold ${color}`}>
      <span className="text-lg">{score}</span>
      <span className="text-[10px] font-medium opacity-80">/100</span>
      <span className="text-[10px] font-semibold uppercase ml-1">{label}</span>
    </div>
  );
}

function LiquidityBar({ longPct, shortPct }: { longPct: number; shortPct: number }) {
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between text-[10px] font-semibold">
        <span className="text-success">LONG {longPct.toFixed(1)}%</span>
        <span className="text-destructive">SHORT {shortPct.toFixed(1)}%</span>
      </div>
      <div className="h-3 rounded-full overflow-hidden flex bg-secondary/50">
        <div
          className="h-full bg-gradient-to-r from-success to-success/70 transition-all duration-500"
          style={{ width: `${longPct}%` }}
        />
        <div
          className="h-full bg-gradient-to-l from-destructive to-destructive/70 transition-all duration-500"
          style={{ width: `${shortPct}%` }}
        />
      </div>
    </div>
  );
}

function ScoreBreakdown({ breakdown }: { breakdown: FullMarketAnalysis["tradeScore"]["breakdown"] }) {
  const { t } = useI18n();
  const items = [
    { label: t("trend"), value: breakdown.trend, max: 20, icon: TrendingUp },
    { label: t("rsi"), value: breakdown.rsi, max: 15, icon: BarChart3 },
    { label: t("volume"), value: breakdown.volume, max: 15, icon: BarChart3 },
    { label: t("liquidity"), value: breakdown.liquidity, max: 20, icon: Droplets },
    { label: t("funding"), value: breakdown.fundingRate, max: 15, icon: Zap },
    { label: t("sweep"), value: breakdown.sweep, max: 15, icon: AlertTriangle },
  ];

  return (
    <div className="grid grid-cols-3 gap-2">
      {items.map(item => {
        const pct = (item.value / item.max) * 100;
        const color = pct >= 70 ? "bg-success" : pct <= 35 ? "bg-destructive" : "bg-warning";
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <item.icon size={10} />
              <span>{item.label}</span>
            </div>
            <div className="h-1.5 rounded-full bg-secondary/50 overflow-hidden">
              <div className={`h-full rounded-full ${color} transition-all duration-500`} style={{ width: `${pct}%` }} />
            </div>
            <span className="text-[10px] font-mono text-foreground">{item.value}/{item.max}</span>
          </div>
        );
      })}
    </div>
  );
}

function ActionIcon({ type }: { type: string }) {
  switch (type) {
    case "LONG": return <TrendingUp size={14} className="text-success" />;
    case "SHORT": return <TrendingDown size={14} className="text-destructive" />;
    case "AVOID": return <AlertTriangle size={14} className="text-destructive" />;
    default: return <Target size={14} className="text-warning" />;
  }
}

type LiquidationLevel = {
  price: number;
  amount: number;
  side: "LONGS" | "SHORTS";
  distancePct: number;
  intensity: number;
  label: string;
};

function formatCompactUsd(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "$0";
  if (value >= 1e9) return `$${(value / 1e9).toFixed(value >= 10e9 ? 1 : 2)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(value >= 100e6 ? 0 : 1)}M`;
  if (value >= 1e3) return `$${(value / 1e3).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

function formatPrice(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "$--";
  if (value >= 1000) return `$${value.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
  if (value >= 10) return `$${value.toFixed(2)}`;
  if (value >= 1) return `$${value.toFixed(3)}`;
  return `$${value.toFixed(5)}`;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function estimateLiquidationAmount(
  targetPrice: number,
  currentPrice: number,
  analysis: FullMarketAnalysis | null
) {
  if (!analysis || !currentPrice || !targetPrice) return 0;
  const openInterest = Number(analysis.openInterest || 0);
  const oiUsd = openInterest > 1e8 ? openInterest : openInterest * currentPrice;
  const fallbackOi = currentPrice >= 1000 ? 8_000_000_000 : 800_000_000;
  const notionalOi = oiUsd > 0 ? oiUsd : fallbackOi;
  const above = targetPrice > currentPrice;
  const sideRatio = above ? analysis.liquidity.shortRatio : analysis.liquidity.longRatio;
  const distancePct = Math.abs(targetPrice - currentPrice) / currentPrice;
  const distanceWeight = clamp(1 - distancePct * 5.2, 0.14, 0.92);
  const funding = Number(analysis.fundingRate || 0);
  const fundingBias = above
    ? clamp(1 - funding * 10, 0.8, 1.35)
    : clamp(1 + funding * 10, 0.8, 1.35);
  const roundStep = currentPrice >= 50000 ? 1000 : currentPrice >= 1000 ? 100 : currentPrice >= 10 ? 5 : 0.01;
  const roundBonus = Math.abs(targetPrice / roundStep - Math.round(targetPrice / roundStep)) < 0.02 ? 1.28 : 1;
  const leverageMultiplier = 2.9;
  return notionalOi * (sideRatio / 100) * (0.035 + distanceWeight * 0.18) * leverageMultiplier * fundingBias * roundBonus;
}

function buildLiquidationLevels(currentPrice: number, analysis: FullMarketAnalysis | null, symbol: string): LiquidationLevel[] {
  if (!currentPrice || !analysis) return [];
  const offsets = [-0.12, -0.08, -0.05, -0.035, -0.02, -0.01, 0.01, 0.02, 0.035, 0.05, 0.08, 0.12];
  const prices = offsets.map((offset) => currentPrice * (1 + offset));
  if (symbol === "BTCUSDT") prices.push(90000);

  const uniquePrices = Array.from(new Set(prices.map((price) => Number(price.toFixed(currentPrice >= 1000 ? 0 : 5)))));
  const rawLevels = uniquePrices
    .filter((price) => price > 0 && Math.abs(price - currentPrice) / currentPrice >= 0.004)
    .map((price) => {
      const amount = estimateLiquidationAmount(price, currentPrice, analysis);
      const side = price > currentPrice ? "SHORTS" : "LONGS";
      const distancePct = Math.abs(price - currentPrice) / currentPrice;
      return {
        price,
        amount,
        side,
        distancePct,
        intensity: 0,
        label: price > currentPrice ? "Shorts liquidados acima" : "Longs liquidados abaixo",
      };
    });

  const maxAmount = Math.max(...rawLevels.map((level) => level.amount), 1);
  return rawLevels
    .map((level) => ({ ...level, intensity: clamp(level.amount / maxAmount, 0.08, 1) }))
    .sort((a, b) => b.price - a.price);
}

async function fetchRealLiquidationHeatmap(symbol: string) {
  try {
    const response = await fetch(`${getApiBaseUrl()}/market/liquidation-heatmap/${symbol}?range=3d`, {
      headers: { 'Bypass-Tunnel-Reminder': 'true' },
    });
    const json = await response.json();
    return json?.data || null;
  } catch {
    return null;
  }
}

function buildRealLiquidationLevels(currentPrice: number, heatmap: any): LiquidationLevel[] {
  const levels = Array.isArray(heatmap?.levels) ? heatmap.levels : [];
  if (!currentPrice || levels.length === 0) return [];
  const normalized = levels
    .map((item: any) => {
      const price = Number(item.price);
      const amount = Number(item.amount);
      if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(amount) || amount <= 0) return null;
      const side = price > currentPrice ? "SHORTS" : "LONGS";
      return {
        price,
        amount,
        side,
        distancePct: Math.abs(price - currentPrice) / currentPrice,
        intensity: 0,
        label: side === "SHORTS" ? "Shorts liquidados acima" : "Longs liquidados abaixo",
      };
    })
    .filter(Boolean);
  const maxAmount = Math.max(...normalized.map((level: any) => level.amount), 1);
  return normalized
    .map((level: any) => ({ ...level, intensity: clamp(level.amount / maxAmount, 0.08, 1) }))
    .sort((a: any, b: any) => b.price - a.price);
}

function HeatRow({ level }: { level: LiquidationLevel }) {
  const isAbove = level.side === "SHORTS";
  const color = isAbove ? "rgba(255, 77, 79," : "rgba(0, 255, 156,";
  const heat = 0.18 + level.intensity * 0.72;

  return (
    <div className="grid grid-cols-[82px_1fr_86px] items-center gap-3 rounded-lg border border-white/5 bg-white/[0.025] px-3 py-2">
      <div>
        <p className="font-mono text-xs font-black text-white">{formatPrice(level.price)}</p>
        <p className="mt-0.5 text-[8px] font-black uppercase tracking-widest text-white/35">
          {(level.distancePct * 100).toFixed(1)}%
        </p>
      </div>
      <div className="relative h-7 overflow-hidden rounded-md bg-black/40">
        <div
          className="absolute inset-y-0 rounded-md"
          style={{
            [isAbove ? "right" : "left"]: 0,
            width: `${Math.max(12, level.intensity * 100)}%`,
            background: `linear-gradient(90deg, ${color}0.08), ${color}${heat}))`,
            boxShadow: `0 0 ${10 + level.intensity * 24}px ${color}${0.18 + level.intensity * 0.28})`,
          }}
        />
        <div className="relative z-10 flex h-full items-center justify-between px-2">
          <span className={`text-[9px] font-black uppercase tracking-widest ${isAbove ? "text-rose-200" : "text-emerald-200"}`}>
            {level.side}
          </span>
          <span className="text-[9px] font-bold text-white/45">{level.label}</span>
        </div>
      </div>
      <p className={`text-right font-mono text-xs font-black ${isAbove ? "text-rose-300" : "text-emerald-300"}`}>
        {formatCompactUsd(level.amount)}
      </p>
    </div>
  );
}

export function LiquidityMap({ defaultSymbol = "BTCUSDT", compact = false }: { defaultSymbol?: string; compact?: boolean } = {}) {
  const { t } = useI18n();
  const [analysis, setAnalysis] = useState<FullMarketAnalysis | null>(null);
  const [currentPrice, setCurrentPrice] = useState(0);
  const [heatmap, setHeatmap] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [symbol, setSymbol] = useState(defaultSymbol);

  const symbols = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT"];
  const realLevels = buildRealLiquidationLevels(currentPrice, heatmap);
  const levels = realLevels.length > 0 ? realLevels : buildLiquidationLevels(currentPrice, analysis, symbol);
  const aboveLevels = levels.filter((level) => level.price > currentPrice);
  const belowLevels = levels.filter((level) => level.price < currentPrice);
  const sourceIsReal = heatmap?.isReal && realLevels.length > 0;
  const sourceLabel = sourceIsReal ? heatmap.provider || "Fonte real" : "Estimativa Alpha Spark";
  const target90kReal = symbol === "BTCUSDT"
    ? realLevels.find((level) => Math.abs(level.price - 90000) / 90000 <= 0.012)?.amount
    : 0;
  const target90kAmount = symbol === "BTCUSDT" && currentPrice
    ? target90kReal || estimateLiquidationAmount(90000, currentPrice, analysis)
    : 0;
  const oiUsd = analysis?.openInterest && currentPrice
    ? (Number(analysis.openInterest) > 1e8 ? Number(analysis.openInterest) : Number(analysis.openInterest) * currentPrice)
    : 0;

  const analyze = useCallback(async (sym: string) => {
    setLoading(true);
    try {
      const [result, priceResult, heatmapResult] = await Promise.all([
        runFullAnalysis(sym, "futures"),
        fetchPrice(sym),
        fetchRealLiquidationHeatmap(sym),
      ]);
      setAnalysis(result);
      setCurrentPrice(Number(priceResult?.price || 0));
      setHeatmap(heatmapResult);
    } catch (err) {
      console.error("Analysis error:", err);
      toast.error(t("no_analysis_available"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    analyze(symbol);
    const interval = setInterval(() => analyze(symbol), 30000);
    return () => clearInterval(interval);
  }, [symbol, analyze]);

  return (
    <div className="space-y-4">
      {/* Symbol selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Droplets size={16} className="text-cyan-300" />
            <h3 className="text-[11px] font-black uppercase tracking-[0.22em] text-white/55">Mapa de liquidacoes</h3>
          </div>
          <p className="mt-1 text-xs text-white/40">
            {sourceIsReal ? `Heatmap real via ${sourceLabel}.` : "Heatmap estimado por nivel de preco, OI, funding e Long/Short Ratio."}
          </p>
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
        {symbols.map(sym => (
          <button
            key={sym}
            onClick={() => { setSymbol(sym); analyze(sym); }}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all duration-200 ${
              symbol === sym
                ? "bg-primary text-primary-foreground shadow-sm"
                : "bg-secondary/50 text-muted-foreground hover:text-foreground border border-border/30"
            }`}
          >
            {sym.replace("USDT", "")}
          </button>
        ))}
        <button
          onClick={() => analyze(symbol)}
          disabled={loading}
          className="px-2 py-1.5 rounded-lg bg-secondary/50 text-muted-foreground hover:text-foreground border border-border/30 transition-all"
        >
          <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
        </button>
        </div>
      </div>

      {loading && !analysis ? (
        <div className="glass-card p-8 flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      ) : analysis ? (
        <div className="glass-card overflow-hidden border border-cyan-300/10 bg-[#060912]/85">
          <div className="grid gap-0 xl:grid-cols-[1fr_280px]">
            <div className="p-4 md:p-5">
              <div className="mb-4 grid gap-3 md:grid-cols-4">
                <div className="rounded-xl border border-white/10 bg-white/[0.035] p-3">
                  <p className="text-[9px] font-black uppercase tracking-widest text-white/35">Preco atual</p>
                  <p className="mt-1 font-mono text-lg font-black text-white">{formatPrice(currentPrice)}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.035] p-3">
                  <p className="text-[9px] font-black uppercase tracking-widest text-white/35">Open Interest</p>
                  <p className="mt-1 font-mono text-lg font-black text-cyan-200">{formatCompactUsd(oiUsd)}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.035] p-3">
                  <p className="text-[9px] font-black uppercase tracking-widest text-white/35">Dominancia</p>
                  <p className="mt-1 text-sm font-black text-white">{analysis.liquidity.dominantSide}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.035] p-3">
                  <p className="text-[9px] font-black uppercase tracking-widest text-white/35">Zona provavel</p>
                  <p className="mt-1 text-sm font-black text-amber-200">{analysis.liquidity.liquidityZone}</p>
                </div>
              </div>

              <div className="space-y-2 rounded-2xl border border-white/10 bg-black/30 p-3">
                {aboveLevels.map((level) => <HeatRow key={`${level.price}-above`} level={level} />)}
                <div className="my-2 flex items-center gap-3 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-3 py-2">
                  <div className="h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_14px_rgba(103,232,249,0.8)]" />
                  <p className="font-mono text-xs font-black text-cyan-100">PRECO ATUAL {formatPrice(currentPrice)}</p>
                  <div className="h-px flex-1 bg-cyan-300/20" />
                  <p className="text-[9px] font-black uppercase tracking-widest text-cyan-100/70">referencia</p>
                </div>
                {belowLevels.map((level) => <HeatRow key={`${level.price}-below`} level={level} />)}
              </div>
            </div>

            <aside className="border-t border-white/10 bg-white/[0.025] p-4 md:p-5 xl:border-l xl:border-t-0">
              <div className="space-y-4">
                <div className="rounded-2xl border border-amber-300/20 bg-amber-300/10 p-4">
                  <p className="text-[9px] font-black uppercase tracking-widest text-amber-200/70">Exemplo rapido</p>
                  <p className="mt-2 text-sm font-black text-white">Se BTC bater 90K</p>
                  <p className="mt-1 font-mono text-2xl font-black text-amber-200">{formatCompactUsd(target90kAmount)}</p>
                  <p className="mt-2 text-[10px] leading-5 text-white/45">
                    {sourceIsReal ? `Fonte: ${sourceLabel}.` : "Estimativa ate conectar CoinGlass ou Hyblock no servidor."}
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-[9px] font-black uppercase tracking-widest text-white/35">Long x Short</p>
                    <ScoreBadge score={analysis.tradeScore.total} label={analysis.tradeScore.label} />
                  </div>
                  <div className="mt-4">
                    <LiquidityBar longPct={analysis.liquidity.longRatio} shortPct={analysis.liquidity.shortRatio} />
                  </div>
                  <p className="mt-4 text-[11px] leading-5 text-white/50">{analysis.liquidity.interpretation}</p>
                </div>

                {!compact && (
                  <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
                    <div className="mb-3 flex items-center gap-2">
                      <Target size={15} className="text-primary" />
                      <h3 className="text-sm font-semibold text-foreground">{t("trade_score")}</h3>
                    </div>
                    <ScoreBreakdown breakdown={analysis.tradeScore.breakdown} />
                  </div>
                )}
              </div>
            </aside>
          </div>

          {!compact && (
            <div className="border-t border-white/10 p-4 md:p-5">
              {/* Trade Score Card */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Target size={15} className="text-primary" />
                <h3 className="text-sm font-semibold text-foreground">{t("trade_score")}</h3>
              </div>
              <ScoreBadge score={analysis.tradeScore.total} label={analysis.tradeScore.label} />
            </div>
                <ScoreBreakdown breakdown={analysis.tradeScore.breakdown} />
              </div>

          {/* Liquidity Map Card */}
          <div className="glass-card p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Droplets size={15} className="text-accent" />
              <h3 className="text-sm font-semibold text-foreground">{t("liquidity_map")}</h3>
            </div>
            <LiquidityBar longPct={analysis.liquidity.longRatio} shortPct={analysis.liquidity.shortRatio} />
            <p className="text-[11px] text-muted-foreground leading-relaxed">{analysis.liquidity.interpretation}</p>

            {/* Derivatives data */}
            <div className="grid grid-cols-3 gap-2">
              {analysis.fundingRate !== null && (
                <div className="bg-secondary/30 rounded-lg p-2 text-center">
                  <span className="text-[9px] text-muted-foreground block">{t("funding")}</span>
                  <span className={`text-xs font-bold ${analysis.fundingRate > 0 ? "text-success" : "text-destructive"}`}>
                    {analysis.fundingRate.toFixed(4)}%
                  </span>
                </div>
              )}
              {analysis.openInterest !== null && (
                <div className="bg-secondary/30 rounded-lg p-2 text-center">
                  <span className="text-[9px] text-muted-foreground block">OI</span>
                  <span className="text-xs font-bold text-foreground">
                    {analysis.openInterest > 1000 ? `${(analysis.openInterest / 1000).toFixed(1)}K` : analysis.openInterest.toFixed(0)}
                  </span>
                </div>
              )}
              {analysis.longShortRatio !== null && (
                <div className="bg-secondary/30 rounded-lg p-2 text-center">
                  <span className="text-[9px] text-muted-foreground block">L/S Ratio</span>
                  <span className={`text-xs font-bold ${analysis.longShortRatio > 1 ? "text-success" : "text-destructive"}`}>
                    {analysis.longShortRatio.toFixed(2)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Sweep Detection */}
          <div className="glass-card p-4 space-y-2">
            <div className="flex items-center gap-2">
              <Zap size={15} className={analysis.sweep.detected ? "text-warning" : "text-muted-foreground"} />
              <h3 className="text-sm font-semibold text-foreground">{t("sweep_detection")}</h3>
              {analysis.sweep.detected && (
                <span className="text-[9px] px-2 py-0.5 rounded-full bg-warning/20 text-warning border border-warning/30 font-bold">
                  {t("detected")}
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">{analysis.sweep.description}</p>
            {analysis.sweep.details.length > 0 && (
              <ul className="space-y-1">
                {analysis.sweep.details.map((d, i) => (
                  <li key={i} className="text-[10px] text-foreground/70 flex items-center gap-1.5">
                    <div className="w-1 h-1 rounded-full bg-warning" />
                    {d}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Interpretation Card */}
          <div className="glass-card p-4 space-y-3 border-l-2 border-primary">
            <div className="flex items-center gap-2">
              <ActionIcon type={analysis.interpretation.actionType} />
              <h3 className="text-sm font-semibold text-foreground">{t("interpretation")}</h3>
            </div>
            <div className="space-y-2 text-[11px] leading-relaxed">
              <div>
                <span className="text-muted-foreground">{t("scenario_label")}</span>
                <span className="text-foreground">{analysis.interpretation.scenario}</span>
              </div>
              <div>
                <span className="text-muted-foreground">{t("direction_label")}</span>
                <span className="text-foreground">{analysis.interpretation.direction}</span>
              </div>
              <div>
                <span className="text-muted-foreground">{t("risk_label")}</span>
                <span className="text-foreground">{analysis.interpretation.risk}</span>
              </div>
              <div className={`p-2 rounded-lg ${
                analysis.interpretation.actionType === "LONG" ? "bg-success/10 border border-success/20" :
                analysis.interpretation.actionType === "SHORT" ? "bg-destructive/10 border border-destructive/20" :
                analysis.interpretation.actionType === "AVOID" ? "bg-destructive/10 border border-destructive/20" :
                "bg-warning/10 border border-warning/20"
              }`}>
                <span className="text-muted-foreground">{t("action_label")}</span>
                <span className="font-semibold text-foreground">{analysis.interpretation.action}</span>
              </div>
            </div>
          </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
