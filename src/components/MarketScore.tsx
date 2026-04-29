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
  const radius = 80;
  const strokeWidth = 12;
  const normalizedScore = Math.max(0, Math.min(100, score));
  
  // Converter 0-100 para -90 a 90 graus (meia-lua)
  const rotation = (normalizedScore / 100) * 180 - 90;
  
  const getSignalLabel = (sig: string) => {
    switch (sig) {
      case "LONG": return t("bull").toUpperCase();
      case "SHORT": return t("bear").toUpperCase();
      default: return t("neutral").toUpperCase();
    }
  };

  return (
    <div className="relative flex flex-col items-center justify-center pt-8">
      <svg width="240" height="140" viewBox="0 0 200 120" className="overflow-visible">
        <defs>
          <linearGradient id="gaugeGradient" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FF4D4F" />
            <stop offset="50%" stopColor="#F1C40F" />
            <stop offset="100%" stopColor="#00FF9C" />
          </linearGradient>
          <filter id="glow">
            <feGaussianBlur stdDeviation="3" result="coloredBlur" />
            <feMerge>
              <feMergeNode in="coloredBlur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Track (Fundo) */}
        <path
          d="M 20,100 A 80,80 0 0 1 180,100"
          fill="none"
          stroke="rgba(255,255,255,0.05)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />

        {/* Colored Arc */}
        <path
          d="M 20,100 A 80,80 0 0 1 180,100"
          fill="none"
          stroke="url(#gaugeGradient)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray="251.32" 
          strokeDashoffset="0"
          opacity="0.8"
        />

        {/* Ponteiro (Needle) */}
        <g 
          style={{ 
            transform: `rotate(${rotation}deg)`, 
            transformOrigin: '100px 100px',
            transition: 'transform 1.5s cubic-bezier(0.34, 1.56, 0.64, 1)'
          }}
        >
          {/* Sombra do ponteiro */}
          <line 
            x1="100" y1="100" x2="100" y2="30" 
            stroke="black" strokeWidth="4" strokeLinecap="round" opacity="0.3" 
            transform="translate(2, 2)"
          />
          {/* Ponteiro real */}
          <line 
            x1="100" y1="100" x2="100" y2="30" 
            stroke="white" strokeWidth="3" strokeLinecap="round"
            filter="url(#glow)"
          />
          <circle cx="100" cy="100" r="6" fill="white" filter="url(#glow)" />
          <circle cx="100" cy="100" r="3" fill="#1A1F26" />
        </g>

        {/* Labels numéricos */}
        <text x="15" y="115" fontSize="8" fill="#8B9CAD" fontWeight="black">0</text>
        <text x="95" y="15" fontSize="8" fill="#8B9CAD" fontWeight="black" textAnchor="middle">50</text>
        <text x="180" y="115" fontSize="8" fill="#8B9CAD" fontWeight="black">100</text>
      </svg>

      {/* Info Centralizada abaixo do ponteiro */}
      <div className="absolute top-[105px] flex flex-col items-center">
         <span className="text-4xl font-black text-white tracking-tighter leading-none mb-1">
           {score}
         </span>
         <div className={`px-3 py-0.5 rounded-full text-[9px] font-black tracking-widest uppercase border ${
           normalizedScore > 70 ? 'bg-primary/10 border-primary/20 text-primary' :
           normalizedScore < 30 ? 'bg-destructive/10 border-destructive/20 text-destructive' :
           'bg-[#F1C40F]/10 border-[#F1C40F]/20 text-[#F1C40F]'
         }`}>
           {getSignalLabel(signal)}
         </div>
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
  const rawData = data?.rawData || {};
  const breakdown = data?.breakdown || [];
  
  const getEmoji = (name: string) => {
    if (name.includes("Fear")) return "😀";
    if (name.includes("Dominance")) return "₿";
    if (name.includes("Tendência")) return "📈";
    if (name.includes("Macro")) return "🌐";
    return "🔗";
  };

  return (
    <div className="glass-premium p-6 flex flex-col h-full min-h-[440px]">
      <h3 className="text-[10px] font-black text-[#8B9CAD] uppercase tracking-[0.2em] mb-6">
         {t("score_composition")}
      </h3>
      
      <div className="space-y-4 flex-1">
        {breakdown.length > 0 ? breakdown.map((item: any) => (
          <BreakdownRow key={item.name} item={{ ...item, emoji: getEmoji(item.name) }} />
        )) : (
          <div className="flex flex-col items-center justify-center h-40 opacity-20">
            <RefreshCw className="animate-spin mb-2" />
            <span className="text-[10px] uppercase font-black">Carregando métricas...</span>
          </div>
        )}
      </div>

      <div className="mt-6 space-y-3">
        {[
          { k: `BTC ${t("price_label")}`,    v: rawData.price ? `$ ${Number(rawData.price).toLocaleString()}` : "$ --" },
          { k: t("funding_rate").toUpperCase(),      v: rawData.fundingRate ? `${(rawData.fundingRate * 100).toFixed(4)}%` : "0.0100%" },
          { k: "SP500 (24h)",  v: rawData.sp500 ? `${rawData.sp500 > 0 ? '+' : ''}${rawData.sp500}%` : "--" },
          { k: t("long_short").toUpperCase(),    v: rawData.longShortRatio ? rawData.longShortRatio.toFixed(2) : t("unavailable") },
          { k: "OI",           v: rawData.openInterest ? `$ ${(rawData.openInterest / 1e9).toFixed(1)}B` : t("unavailable") },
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


