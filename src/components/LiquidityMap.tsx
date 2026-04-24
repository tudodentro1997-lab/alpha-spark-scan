import { useState, useEffect, useCallback } from "react";
import { useI18n } from "@/lib/i18n";
import { runFullAnalysis, type FullMarketAnalysis } from "@/lib/market-analysis";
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

export function LiquidityMap() {
  const { t } = useI18n();
  const [analysis, setAnalysis] = useState<FullMarketAnalysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [symbol, setSymbol] = useState("BTCUSDT");

  const symbols = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT"];

  const analyze = useCallback(async (sym: string) => {
    setLoading(true);
    try {
      const result = await runFullAnalysis(sym, "futures");
      setAnalysis(result);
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
    <div className="space-y-3">
      {/* Symbol selector */}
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

      {loading && !analysis ? (
        <div className="glass-card p-8 flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      ) : analysis ? (
        <div className="space-y-3">
          {/* Trade Score Card */}
          <div className="glass-card p-4 space-y-3">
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
      ) : null}
    </div>
  );
}
