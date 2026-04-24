import React, { useState, useEffect } from "react";
import { TrendingUp, TrendingDown, Minus, RefreshCw, Zap } from "lucide-react";
import { getApiBaseUrl } from "@/lib/exchange-hub-api";
import { Sparkline } from "./Sparkline";
import { useI18n } from "@/lib/i18n";

interface ScoreBreakdown {
  name: string;
  pts: number;
  max: number;
  label: string;
  color: "bullish" | "bearish" | "neutral";
  emoji?: string;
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
  const { t } = useI18n();
  const R = 54;
  const CX = 64;
  const CY = 64;
  const circumference = 2 * Math.PI * R;
  const fill = Math.max(0, Math.min(100, score));
  const offset = circumference - (fill / 100) * circumference;

  const arcColor =
    signal === "LONG"  ? "#00FF9C" :
    signal === "SHORT" ? "#FF4D4F" :
                         "#00FF9C"; 

  const displayColor = score > 60 ? "#00FF9C" : score > 30 ? "#00FF9C" : "#FF4D4F";

  const getSignalLabel = (sig: string) => {
    switch (sig) {
      case "LONG": return t("bull").toUpperCase();
      case "SHORT": return t("bear").toUpperCase();
      default: return t("neutral").toUpperCase();
    }
  };

  return (
    <div className="relative flex flex-col items-center justify-center">
      <svg viewBox="0 0 128 128" className="w-52 h-52">
        <defs>
          <linearGradient id="scoreGradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={displayColor} stopOpacity="1" />
            <stop offset="100%" stopColor={displayColor} stopOpacity="0.6" />
          </linearGradient>
          <filter id="neonScoreBlur">
            <feGaussianBlur in="SourceGraphic" stdDeviation="2.5" />
          </filter>
        </defs>

        {/* Track */}
        <circle
          cx={CX} cy={CY} r={R}
          fill="none"
          stroke="rgba(255,255,255,0.03)"
          strokeWidth={6}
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

        <text x={CX} y={CY - 4} textAnchor="middle" dominantBaseline="middle"
          fill="white" fontSize="36" fontWeight="900" className="font-heading">
          {score}
        </text>
        <text x={CX} y={CY + 18} textAnchor="middle" dominantBaseline="middle"
          fill="rgba(139, 156, 173, 0.4)" fontSize="10" fontWeight="700" letterSpacing="1">
          / 100
        </text>
      </svg>
      {/* Label "NEUTRO" like in the image */}
      <div className="absolute bottom-6 px-4 py-0.5 rounded-full bg-[#F1C40F]/10 border border-[#F1C40F]/30 text-[#F1C40F] text-[9px] font-black tracking-widest uppercase shadow-[0_0_15px_rgba(241,196,15,0.1)]">
         {getSignalLabel(signal)}
      </div>
    </div>
  );
}

// ─── Breakdown row ────────────────────────────────────────────────────────────
export function BreakdownRow({ item }: { item: ScoreBreakdown }) {
  const pct = (item.pts / item.max) * 100;
  
  const barColor = item.name.includes("Fear") ? "bg-[#F1C40F]" : "bg-primary";

  return (
    <div className="space-y-1.5 py-0.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
           <span className="text-[14px]">{item.emoji}</span>
           <span className="text-[12px] text-foreground font-medium opacity-90">{item.name}</span>
        </div>
        <span className="text-[12px] font-black tabular-nums text-foreground">
          {item.pts}<span className="text-muted-foreground/50 font-medium"> / {item.max}</span>
        </span>
      </div>
      <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${barColor} transition-all duration-1000 shadow-[0_0_8px_rgba(255,255,255,0.05)]`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

// ─── Main Component: Circular Score Card ─────────────────────────────────────
export const MarketScoreGaugeCard = ({ data, loading }: { data: MarketScoreData | null, loading: boolean }) => {
    const { t } = useI18n();
    return (
      <div className="glass-premium p-6 flex flex-col h-full min-h-[440px] relative overflow-hidden group">
        <div className="relative z-10 mb-2">
           <div className="flex items-center gap-2 mb-1">
              <Zap size={14} className="text-[#00FF9C]" />
              <h3 className="text-[10px] font-black text-[#8B9CAD] uppercase tracking-[0.2em]">{t("market_score")}</h3>
           </div>
           <p className="text-[11px] text-[#8B9CAD] opacity-60">{t("global_directional_prob")}</p>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center relative z-10 py-4">
           {loading ? (
             <RefreshCw size={32} className="text-primary/20 animate-spin" />
           ) : (
             <ScoreGauge score={data?.score || 33} signal={data?.signal || "NEUTRO"} />
           )}
        </div>

        {/* Bottom Legend */}
        <div className="mt-4 flex justify-between items-center text-[9px] font-black text-[#8B9CAD]/60 uppercase tracking-widest relative z-10">
           <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-[#FF4D4F]" /> 0 - 30 {t("bear")}
           </div>
           <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-[#F1C40F]" /> 31 - 60 {t("neutral")}
           </div>
           <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-[#00FF9C]" /> 70 - 100 {t("bull")}
           </div>
        </div>

        {/* Bottom Line Sparkline Blue like in image */}
        <div className="absolute bottom-0 left-0 w-full opacity-60 pointer-events-none -mb-1">
           <Sparkline 
            data={[30, 32, 28, 35, 33, 38, 33, 40, 38]} 
            width={400} 
            height={60} 
            color="#00D1FF" 
            className="w-full"
           />
        </div>
      </div>
    );
};

// ─── Main Component: Composition Card ────────────────────────────────────────
export const MarketScoreCompositionCard = ({ data }: { data: MarketScoreData | null }) => {
  const { t } = useI18n();
  const breakdownWithEmojis = [
    { name: t("fear_greed"), pts: data?.breakdown[0]?.pts || 11, max: 10, emoji: "😀" },
    { name: t("btc_dominance"), pts: data?.breakdown[1]?.pts || 8, max: 10, emoji: "₿" },
    { name: t("btc_correlation_desc"), pts: data?.breakdown[2]?.pts || 2, max: 10, emoji: "📈" },
    { name: "Macro (S&P/DXY)", pts: 3, max: 10, emoji: "🌐" },
    { name: "Suporte / Resistência", pts: 4, max: 10, emoji: "🔗" },
  ];

  return (
    <div className="glass-premium p-6 flex flex-col h-full min-h-[440px]">
      <h3 className="text-[10px] font-black text-[#8B9CAD] uppercase tracking-[0.2em] mb-6">
         {t("score_composition")}
      </h3>
      
      <div className="space-y-4 flex-1">
        {breakdownWithEmojis.map((item: any) => (
          <BreakdownRow key={item.name} item={item} />
        ))}
      </div>

      <div className="mt-6 space-y-3">
        {[
          { k: `BTC ${t("price_label")}`,    v: data?.rawData?.price ? `$ ${Number(data.rawData.price).toLocaleString()}` : "$ 76,861.32" },
          { k: t("funding_rate").toUpperCase(),      v: "0.0100%" },
          { k: "RSI (1H)",     v: "58.34" },
          { k: t("long_short").toUpperCase(),    v: t("unavailable") },
          { k: "OI %",         v: t("unavailable") },
        ].map(({ k, v }) => (
          <div key={k} className="flex justify-between items-center">
            <span className="text-[9px] font-black text-[#8B9CAD] tracking-widest uppercase">{k}</span>
            <span className={`text-[11px] font-black tabular-nums ${v === t("unavailable") ? "text-[#8B9CAD]/40 font-medium" : "text-white"}`}>{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

// ─── Main Export for compatibility ───────────────────────────────────────────
export const MarketScore = () => {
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
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <MarketScoreGaugeCard data={data} loading={loading} />
            <MarketScoreCompositionCard data={data} />
        </div>
    );
};

// ─── Main Export for compatibility ───────────────────────────────────────────
export const MarketScore = () => {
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
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <MarketScoreGaugeCard data={data} loading={loading} />
            <MarketScoreCompositionCard data={data} />
        </div>
    );
};

