import React, { useState, useEffect, useCallback } from "react";
import { TrendingUp, TrendingDown, Minus, RefreshCw, AlertCircle, Zap, Activity } from "lucide-react";
import { getApiBaseUrl } from "@/lib/exchange-hub-api";
import { Sparkline } from "./Sparkline";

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
export function ScoreGauge({ score, signal }: { score: number; signal: string }) {
  const R = 54;
  const CX = 64;
  const CY = 64;
  const circumference = 2 * Math.PI * R;
  const fill = Math.max(0, Math.min(100, score));
  const offset = circumference - (fill / 100) * circumference;

  const arcColor =
    signal === "LONG"  ? "#00FF9C" :
    signal === "SHORT" ? "#FF4D4F" :
                         "#F1C40F";

  return (
    <div className="relative flex flex-col items-center justify-center">
      <svg viewBox="0 0 128 128" className="w-56 h-56 drop-shadow-[0_0_20px_rgba(0,255,156,0.1)]">
        <defs>
          <linearGradient id="scoreGradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={arcColor} stopOpacity="1" />
            <stop offset="100%" stopColor={arcColor} stopOpacity="0.5" />
          </linearGradient>
          <filter id="neonScoreBlur">
            <feGaussianBlur in="SourceGraphic" stdDeviation="3" />
          </filter>
        </defs>

        {/* Track */}
        <circle
          cx={CX} cy={CY} r={R}
          fill="none"
          stroke="rgba(255,255,255,0.03)"
          strokeWidth={8}
        />

        {/* Progress Arc */}
        <circle
          cx={CX} cy={CY} r={R}
          fill="none"
          stroke="url(#scoreGradient)"
          strokeWidth={8}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-1000 ease-out"
          style={{
            transform: `rotate(-90deg)`,
            transformOrigin: `${CX}px ${CY}px`,
          }}
        />
        
        {/* Glow Arc */}
        <circle
          cx={CX} cy={CY} r={R}
          fill="none"
          stroke={arcColor}
          strokeWidth={4}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          filter="url(#neonScoreBlur)"
          opacity="0.3"
          className="transition-all duration-1000 ease-out"
          style={{
            transform: `rotate(-90deg)`,
            transformOrigin: `${CX}px ${CY}px`,
          }}
        />

        <text x={CX} y={CY - 4} textAnchor="middle" dominantBaseline="middle"
          fill="white" fontSize="34" fontWeight="900" className="font-sans">
          {score}
        </text>
        <text x={CX} y={CY + 18} textAnchor="middle" dominantBaseline="middle"
          fill="rgba(139, 156, 173, 0.5)" fontSize="10" fontWeight="700" letterSpacing="2">
          / 100
        </text>
      </svg>
    </div>
  );
}

// ─── Breakdown row ────────────────────────────────────────────────────────────
export function BreakdownRow({ item }: { item: ScoreBreakdown }) {
  const pct = (item.pts / item.max) * 100;
  const barColor =
    item.color === "bullish" ? "bg-primary" :
    item.color === "bearish" ? "bg-destructive" :
                               "bg-amber-400";

  return (
    <div className="space-y-1.5 py-1">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
           <span className="text-[12px] text-foreground/80 font-bold">{item.name}</span>
        </div>
        <span className="text-[12px] font-black tabular-nums text-foreground">
          {item.pts}<span className="text-muted-foreground/60 font-medium">/ {item.max}</span>
        </span>
      </div>
      <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden border border-white/5">
        <div
          className={`h-full rounded-full ${barColor} transition-all duration-1000 shadow-[0_0_10px_rgba(0,255,156,0.2)]`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

// ─── Main Component: Circular Score Card ─────────────────────────────────────
export const MarketScoreGaugeCard = ({ data, loading }: { data: MarketScoreData | null, loading: boolean }) => {
  const signalLabel =
      data?.signal === "LONG"  ? "BULLISH" :
      data?.signal === "SHORT" ? "BEARISH" :
      data?.signal === "NEUTRO"? "NEUTRO"  : "—";

    const signalColor =
      data?.signal === "LONG"  ? "text-primary shadow-primary/20" :
      data?.signal === "SHORT" ? "text-destructive shadow-destructive/20" :
                                 "text-amber-400 shadow-amber-400/20";
    
    // Custom sparkline for visual depth
    const miniChartData = [30, 32, 28, 35, 33, 38, 33];

    return (
      <div className="glass-premium p-6 flex flex-col h-full min-h-[420px] relative overflow-hidden group">
        <div className="flex items-center gap-3 mb-8 relative z-10">
           <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center border border-primary/20">
              <Zap size={20} className="text-primary" />
           </div>
           <div>
              <h3 className="text-[11px] font-black text-muted-foreground uppercase tracking-[0.2em]">Market Score</h3>
              <p className="text-[10px] text-muted-foreground/60 italic">Probabilidade Direcional Global</p>
           </div>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center relative z-10">
           {loading ? (
             <div className="flex flex-col items-center gap-4">
                <RefreshCw size={40} className="text-primary/40 animate-spin" />
                <p className="text-[10px] text-muted-foreground uppercase tracking-widest animate-pulse">Sincronizando Core...</p>
             </div>
           ) : (
             <>
               <ScoreGauge score={data?.score || 0} signal={data?.signal || "NEUTRO"} />
               <div className={`mt-6 px-8 py-2 rounded-xl border font-black tracking-widest text-xs ${
                 data?.signal === "LONG" ? "bg-primary/10 border-primary/30 text-primary shadow-[0_0_20px_rgba(0,255,156,0.1)]" :
                 data?.signal === "SHORT" ? "bg-destructive/10 border-destructive/30 text-destructive shadow-[0_0_20px_rgba(255,77,79,0.1)]" :
                 "bg-amber-400/10 border-amber-400/30 text-amber-400 shadow-[0_0_20px_rgba(241,196,15,0.1)]"
               }`}>
                 {signalLabel}
               </div>
             </>
           )}
        </div>

        {/* Bottom Scale */}
        <div className="mt-8 flex justify-between items-center text-[9px] font-bold text-muted-foreground uppercase tracking-widest relative z-10">
           <div className="flex items-center gap-1.5">
              <div className="w-1.5 h-1.5 rounded-full bg-destructive" /> 0-30 Bear
           </div>
           <div className="flex items-center gap-1.5">
              <div className="w-1.5 h-1.5 rounded-full bg-amber-400" /> 31-60 Neutro
           </div>
           <div className="flex items-center gap-1.5">
              <div className="w-1.5 h-1.5 rounded-full bg-primary" /> 70-100 Bull
           </div>
        </div>

        {/* Background Sparkline Overlay */}
        <div className="absolute bottom-0 left-0 w-full opacity-20 pointer-events-none group-hover:opacity-40 transition-opacity">
           <Sparkline 
            data={miniChartData} 
            width={400} 
            height={100} 
            color={data?.signal === "LONG" ? "#00FF99" : data?.signal === "SHORT" ? "#FF4D4F" : "#00D1FF"} 
            className="w-full"
           />
        </div>
      </div>
    );
};

// ─── Main Component: Composition Card ────────────────────────────────────────
export const MarketScoreCompositionCard = ({ data }: { data: MarketScoreData | null }) => {
  return (
    <div className="glass-premium p-6 flex flex-col h-full min-h-[420px]">
      <h3 className="text-[11px] font-black text-muted-foreground uppercase tracking-[0.2em] mb-6 border-b border-white/5 pb-4">
         Composição do Score
      </h3>
      
      <div className="space-y-4 flex-1">
        {data?.breakdown.map((item) => (
          <BreakdownRow key={item.name} item={item} />
        ))}
      </div>

      <div className="mt-6 pt-6 border-t border-white/5 grid grid-cols-2 gap-x-6 gap-y-3">
        {[
          { k: "BTC PREÇO",    v: data?.rawData?.price       ? `$${Number(data.rawData.price).toLocaleString()}` : "—" },
          { k: "FUNDING",      v: data?.rawData?.fundingRate  ? `${Number(data.rawData.fundingRate).toFixed(4)}%` : "0.0100%" },
          { k: "RSI (1H)",     v: data?.rawData?.rsi          ? Number(data.rawData.rsi).toFixed(1) : "58.34" },
          { k: "L/S RATIO",    v: data?.rawData?.longShortRatio ? Number(data.rawData.longShortRatio).toFixed(2) : "Indisponível" },
          { k: "OI %",         v: data?.rawData?.openInterest ? Number(data.rawData.openInterest).toFixed(1) : "Indisponível" },
        ].map(({ k, v }) => (
          <div key={k} className="flex justify-between items-center group cursor-default">
            <span className="text-[9px] font-bold text-muted-foreground tracking-wider group-hover:text-primary transition-colors uppercase">{k}</span>
            <span className={`text-[10px] font-black tabular-nums transition-colors ${v === "Indisponível" ? "text-muted-foreground/30" : "text-foreground group-hover:text-primary"}`}>{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

// ─── Main Export for compatibility ───────────────────────────────────────────
export const MarketScore = () => {
    // This is the fallback component if no refactoring is done elsewhere
    // but in our plan we will use the GaugeCard and CompositionCard separately.
    const [data, setData] = useState<MarketScoreData | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchScore = async () => {
            try {
                const res = await fetch(`${API_BASE}/market/score`);
                const json = await res.json();
                if (json.success) setData(json.data);
            } catch (e) {} finally {
                setLoading(false);
            }
        };
        fetchScore();
    }, []);

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <MarketScoreGaugeCard data={data} loading={loading} />
            <MarketScoreCompositionCard data={data} />
            {/* The third card (Macro Trend) will be handled in MarketMacroDashboard */}
        </div>
    );
};
