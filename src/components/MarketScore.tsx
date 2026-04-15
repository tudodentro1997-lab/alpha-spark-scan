import React, { useState, useEffect, useCallback } from "react";
import { TrendingUp, TrendingDown, Minus, RefreshCw, AlertCircle, Zap, Activity } from "lucide-react";
import { getApiBaseUrl } from "@/lib/exchange-hub-api";

interface ScoreBreakdown {
  name: string;
  pts: number;
  max: number;
  label: string;
  color: "bullish" | "bearish" | "neutral";
}

interface MarketScoreData {
  score: number | null;
  signal: "LONG" | "SHORT" | "NEUTRO" | "INSUFFICIENT";
  breakdown: ScoreBreakdown[];
  insight: string;
  available: number;
  missing: number;
  rawData?: Record<string, any>;
  timestamp: number;
}

const API_BASE = getApiBaseUrl();

// ─── SVG Gauge ──────────────────────────────────────────────────────────────
function ScoreGauge({ score, signal }: { score: number; signal: string }) {
  const R = 54;
  const CX = 64;
  const CY = 64;
  const circumference = 2 * Math.PI * R;
  const fill = Math.max(0, Math.min(100, score));
  const offset = circumference - (fill / 100) * circumference;

  const trackColor = "rgba(255,255,255,0.06)";
  const arcColor =
    signal === "LONG"  ? "#22c55e" :
    signal === "SHORT" ? "#ef4444" :
                         "#f59e0b";

  return (
    <svg viewBox="0 0 128 128" className="w-44 h-44 drop-shadow-xl">
      <defs>
        <filter id="glow">
          <feGaussianBlur stdDeviation="3" result="coloredBlur" />
          <feMerge>
            <feMergeNode in="coloredBlur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <radialGradient id="bg-grad" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={arcColor} stopOpacity="0.08" />
          <stop offset="100%" stopColor="transparent" />
        </radialGradient>
      </defs>

      <circle cx={CX} cy={CY} r={R + 6} fill="url(#bg-grad)" />

      <circle
        cx={CX} cy={CY} r={R}
        fill="none"
        stroke={trackColor}
        strokeWidth={10}
      />

      <circle
        cx={CX} cy={CY} r={R}
        fill="none"
        stroke={arcColor}
        strokeWidth={10}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        style={{
          transform: `rotate(-90deg)`,
          transformOrigin: `${CX}px ${CY}px`,
          transition: "stroke-dashoffset 1.2s cubic-bezier(0.4, 0, 0.2, 1)",
          filter: "url(#glow)",
        }}
      />

      <text x={CX} y={CY - 6} textAnchor="middle" dominantBaseline="middle"
        fill="white" fontSize="26" fontWeight="800" fontFamily="monospace">
        {score}
      </text>
      <text x={CX} y={CY + 16} textAnchor="middle" dominantBaseline="middle"
        fill="rgba(255,255,255,0.45)" fontSize="9" fontWeight="600" letterSpacing="1">
        /100
      </text>
    </svg>
  );
}

// ─── Breakdown row ────────────────────────────────────────────────────────────
function BreakdownRow({ item }: { item: ScoreBreakdown }) {
  const pct = (item.pts / item.max) * 100;
  const barColor =
    item.color === "bullish" ? "bg-emerald-500" :
    item.color === "bearish" ? "bg-red-500" :
                               "bg-amber-400";

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-[11px] text-muted-foreground font-medium">{item.name}</span>
        <span className="text-[11px] font-bold text-foreground tabular-nums">
          {item.pts}<span className="text-muted-foreground font-normal">/{item.max}</span>
        </span>
      </div>
      <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${barColor} transition-all duration-700`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-[10px] text-muted-foreground leading-tight">{item.label}</p>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
export const MarketScore = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => {
    const [data, setData]       = useState<MarketScoreData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError]     = useState<string | null>(null);
    const [countdown, setCountdown] = useState(60);

    const fetchScore = useCallback(async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await fetch(`${API_BASE}/market/score`, {
          signal: AbortSignal.timeout(30_000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (!json.success) throw new Error(json.message || "Erro no servidor");
        setData(json.data);

        setCountdown(60);
      } catch (e: any) {
        setError(e.message || "Erro ao carregar Market Score");
      } finally {
        setLoading(false);
      }
    }, []);

    useEffect(() => {
      fetchScore();
      const interval = setInterval(fetchScore, 60_000);
      return () => clearInterval(interval);
    }, [fetchScore]);

    useEffect(() => {
      if (loading) return;
      const t = setInterval(() => setCountdown(c => c > 0 ? c - 1 : 0), 1000);
      return () => clearInterval(t);
    }, [loading]);

    const signalLabel =
      data?.signal === "LONG"  ? "BULLISH" :
      data?.signal === "SHORT" ? "BEARISH" :
      data?.signal === "NEUTRO"? "NEUTRO"  : "—";

    const signalColor =
      data?.signal === "LONG"  ? "text-emerald-400" :
      data?.signal === "SHORT" ? "text-red-400" :
                                 "text-amber-400";

    const SignalIcon =
      data?.signal === "LONG"  ? TrendingUp  :
      data?.signal === "SHORT" ? TrendingDown : Minus;

    const borderAccent =
      data?.signal === "LONG"  ? "border-l-emerald-500" :
      data?.signal === "SHORT" ? "border-l-red-500"     :
                                 "border-l-amber-400";

    if (loading && !data) {
      return (
        <div ref={ref} className={`glass-card p-5 flex flex-col items-center justify-center gap-3 min-h-[180px] ${className || ""}`} {...props}>
          <RefreshCw size={28} className="text-primary animate-spin" />
          <p className="text-sm text-muted-foreground">Calculando Market Score...</p>
          <p className="text-[10px] text-muted-foreground/60">Coletando dados reais de mercado</p>
        </div>
      );
    }

    if (data?.signal === "INSUFFICIENT") {
      return (
        <div ref={ref} className={`glass-card p-5 flex flex-col items-center justify-center gap-3 min-h-[180px] ${className || ""}`} {...props}>
          <AlertCircle size={28} className="text-destructive" />
          <p className="text-sm font-bold text-foreground">Dados insuficientes</p>
          <p className="text-[10px] text-muted-foreground">
            {data.missing} de 8 métricas indisponíveis
          </p>
          <button onClick={fetchScore} className="text-[10px] bg-primary text-primary-foreground px-3 py-1.5 rounded-lg font-bold">
            Tentar novamente
          </button>
        </div>
      );
    }

    if (error && !data) {
      return (
        <div ref={ref} className={`glass-card p-5 flex flex-col items-center justify-center gap-3 min-h-[180px] ${className || ""}`} {...props}>
          <AlertCircle size={28} className="text-destructive" />
          <p className="text-sm font-bold text-foreground">Servidor desconectado</p>
          <p className="text-[10px] text-muted-foreground">Inicie o servidor para ver o Market Score</p>
          <button onClick={fetchScore} className="text-[10px] bg-primary text-primary-foreground px-3 py-1.5 rounded-lg font-bold">
            Reconectar
          </button>
        </div>
      );
    }

    return (
      <div 
        ref={ref} 
        className={`glass-card border-l-4 ${borderAccent} overflow-hidden ${className || ""}`}
        {...props}
      >
        <div className="flex items-center justify-between px-4 pt-4 pb-2">
          <div className="flex items-center gap-2">
            <div className="w-7 s-7 rounded-lg bg-primary/10 flex items-center justify-center">
              <Zap size={14} className="text-primary" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground leading-tight">Market Score</h3>
              <p className="text-[10px] text-muted-foreground">Probabilidade direcional global</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {loading && <RefreshCw size={12} className="text-muted-foreground animate-spin" />}
            <div className="text-right">
              <p className="text-[10px] text-muted-foreground">Atualiza em</p>
              <p className="text-[11px] font-bold tabular-nums text-foreground">{countdown}s</p>
            </div>
            <button
              onClick={fetchScore}
              className="p-1.5 rounded-lg hover:bg-white/5 transition-colors"
              title="Atualizar agora"
            >
              <RefreshCw size={12} className="text-muted-foreground" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-0 divide-y md:divide-y-0 md:divide-x divide-white/5">
          <div className="flex flex-col items-center justify-center gap-3 p-5">
            {data && data.score !== null && (
              <ScoreGauge score={data.score} signal={data.signal} />
            )}

            <div className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full border ${
              data?.signal === "LONG"  ? "bg-emerald-500/10 border-emerald-500/30" :
              data?.signal === "SHORT" ? "bg-red-500/10 border-red-500/30" :
                                         "bg-amber-400/10 border-amber-400/30"
            }`}>
              <SignalIcon size={13} className={signalColor} />
              <span className={`text-sm font-black tracking-wider ${signalColor}`}>{signalLabel}</span>
            </div>

            <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500 inline-block" />0–30 Bear</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />31–69 Neutro</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />70+ Bull</span>
            </div>

            {data?.insight && (
              <div className="bg-white/[0.03] border border-white/5 rounded-xl p-3 w-full">
                <div className="flex items-start gap-2">
                  <Activity size={12} className="text-primary mt-0.5 shrink-0" />
                  <p className="text-[11px] text-muted-foreground leading-relaxed">{data.insight}</p>
                </div>
              </div>
            )}

            {data?.rawData?.isFallbackDerivatives && (
              <p className="text-[10px] text-amber-400/70 text-center">
                ⚠️ Derivativos indisponíveis — pontuação baseada em dados parciais
              </p>
            )}
          </div>

          <div className="p-4 space-y-3">
            <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-3">
              Composição do Score
            </p>
            {data?.breakdown.map((item) => (
              <BreakdownRow key={item.name} item={item} />
            ))}

            {data?.rawData && (
              <div className="pt-2 border-t border-white/5 grid grid-cols-2 gap-x-4 gap-y-1">
                {[
                  { k: "BTC Preço",    v: data.rawData.price       != null ? `$${Number(data.rawData.price).toLocaleString()}` : "—" },
                  { k: "Funding",      v: data.rawData.fundingRate  != null ? `${Number(data.rawData.fundingRate).toFixed(4)}%` : "Indisponível" },
                  { k: "RSI",          v: data.rawData.rsi          != null ? Number(data.rawData.rsi).toFixed(1) : "—" },
                  { k: "L/S Ratio",    v: data.rawData.longShortRatio != null ? Number(data.rawData.longShortRatio).toFixed(2) : "Indisponível" },
                  { k: "ADX",          v: data.rawData.adx          != null ? Number(data.rawData.adx).toFixed(0) : "—" },
                  { k: "OI",           v: data.rawData.openInterest != null ? `$${(Number(data.rawData.openInterest)/1e9).toFixed(1)}B` : "Indisponível" },
                ].map(({ k, v }) => (
                  <div key={k} className="flex justify-between">
                    <span className="text-[10px] text-muted-foreground">{k}</span>
                    <span className={`text-[10px] font-semibold tabular-nums ${v === "Indisponível" ? "text-muted-foreground/50" : "text-foreground"}`}>{v}</span>
                  </div>
                ))}
              </div>
            )}

            <p className="text-[9px] text-muted-foreground/40 pt-1">
              {data?.timestamp ? `Atualizado ${new Date(data.timestamp).toLocaleTimeString("pt-BR")}` : ""}
              {" · "}{data?.available ?? 0}/8 métricas ativas
            </p>
          </div>
        </div>
      </div>
    );
  }
);

MarketScore.displayName = "MarketScore";
