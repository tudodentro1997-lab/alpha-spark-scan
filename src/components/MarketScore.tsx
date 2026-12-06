import React, { useState, useEffect } from "react";
import { RefreshCw, Zap } from "lucide-react";
import { getApiBaseUrl } from "@/lib/exchange-hub-api";
import { useI18n } from "@/lib/i18n";

interface ScoreBreakdown {
  name: string;
  pts: number;
  max: number;
  label: string;
  color: "bullish" | "bearish" | "neutral";
  emoji?: string;
}

export interface MarketScoreData {
  score: number | null;
  signal: "LONG" | "SHORT" | "NEUTRO" | "INSUFFICIENT";
  breakdown: ScoreBreakdown[];
  insight: string;
  available: number;
  missing: number;
  rawData?: Record<string, number | null>;
  timestamp: number;
}

const API_BASE = getApiBaseUrl();

// ─── SVG Gauge ──────────────────────────────────────────────────────────────
function ScoreGauge({ score, signal }: { score: number; signal: string }) {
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
function BreakdownRow({ item }: { item: ScoreBreakdown }) {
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
export const MarketScoreGaugeCard = ({ data, loading, compact = false }: { data: MarketScoreData | null, loading: boolean, compact?: boolean }) => {
    const signal = data?.signal || "NEUTRO";
    const signalLabel = signal === "LONG" ? "Viés comprador" : signal === "SHORT" ? "Viés vendedor" : "Sem direção predominante";
    const marketInsight = !data
      ? "Aguarde novos dados para atualizar a leitura do mercado."
      : signal === "LONG"
        ? "Os indicadores usados nesta leitura apontam viés comprador. Confirme a estrutura e o risco antes de agir."
        : signal === "SHORT"
          ? "Os indicadores usados nesta leitura apontam viés vendedor. Confirme a estrutura e o risco antes de agir."
          : "Os dados atuais não mostram direção predominante. Aguardar também é uma decisão de gestão de risco.";
    const tone = signal === "LONG"
      ? "text-primary border-primary/25 bg-primary/10"
      : signal === "SHORT"
        ? "text-destructive border-destructive/25 bg-destructive/10"
        : "text-[#F1C40F] border-[#F1C40F]/25 bg-[#F1C40F]/10";

    if (compact) {
      return (
        <div className="glass-premium p-4 min-h-[168px] relative overflow-hidden">
          <div className="relative z-10 flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Zap size={13} className="text-[#00FF9C]" />
                <h3 className="text-[10px] font-black text-[#8B9CAD] uppercase tracking-[0.18em]">Contexto de mercado</h3>
              </div>
              <p className="text-[11px] text-[#8B9CAD]/70 leading-snug">Leitura simplificada de sentimento e tendência.</p>
            </div>
            <div className={`px-2.5 py-1 rounded-full border text-[9px] font-black uppercase tracking-widest ${tone}`}>
              {signalLabel}
            </div>
          </div>

          <div className="relative z-10 mt-5 min-h-12 flex items-center">
            {loading ? (
              <RefreshCw size={26} className="text-primary/30 animate-spin" />
            ) : (
              <p className="m-0 text-sm leading-relaxed text-white/75">{marketInsight}</p>
            )}
          </div>

          <p className="relative z-10 mt-3 text-[10px] leading-relaxed text-[#8B9CAD]/65">Índice técnico simplificado; não representa probabilidade nem previsão de retorno.</p>
        </div>
      );
    }

    return (
      <div className="glass-premium p-6 flex flex-col h-full min-h-[260px] relative overflow-hidden group">
        <div className="relative z-10 mb-2">
           <div className="flex items-center gap-2 mb-1">
              <Zap size={14} className="text-[#00FF9C]" />
              <h3 className="text-[10px] font-black text-[#8B9CAD] uppercase tracking-[0.2em]">Contexto de mercado</h3>
           </div>
           <p className="text-[11px] text-[#8B9CAD] opacity-60">Leitura simplificada de sentimento e tendência.</p>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center relative z-10 py-4 text-center">
          {loading ? <RefreshCw size={32} className="text-primary/20 animate-spin" /> : (
            <>
              <span className={`rounded-full border px-4 py-2 text-sm font-bold ${tone}`}>{signalLabel}</span>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-white/75">{marketInsight}</p>
            </>
          )}
        </div>
        <p className="relative z-10 text-center text-[10px] leading-relaxed text-[#8B9CAD]/65">Índice técnico simplificado; não representa probabilidade nem previsão de retorno.</p>
      </div>
    );
};

// ─── Main Component: Composition Card ────────────────────────────────────────
export const MarketScoreCompositionCard = ({ data }: { data: MarketScoreData | null }) => {
  const { t } = useI18n();
  const rawData = data?.rawData || {};
  const unavailable = t("unavailable");
  const formatPercent = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? `${value > 0 ? "+" : ""}${value.toFixed(2)}%` : unavailable;

  return (
    <div className="glass-premium p-6 flex flex-col h-full min-h-[440px]">
      <h3 className="text-[10px] font-black text-[#8B9CAD] uppercase tracking-[0.2em] mb-6">
         Contexto observado
      </h3>
      
      <p className="flex-1 text-sm leading-relaxed text-[#8B9CAD]">Os indicadores abaixo aparecem somente quando a fonte fornece dados atuais.</p>

      <div className="mt-6 space-y-3">
        {[
          { k: `BTC ${t("price_label")}`, v: typeof rawData.price === "number" && Number.isFinite(rawData.price) ? `$ ${rawData.price.toLocaleString("pt-BR")}` : unavailable },
          { k: t("funding_rate"), v: typeof rawData.fundingRate === "number" && Number.isFinite(rawData.fundingRate) ? `${(rawData.fundingRate * 100).toFixed(4)}%` : unavailable },
          { k: "S&P 500 (24h)", v: formatPercent(rawData.sp500) },
          { k: "Contas compradas/vendidas", v: typeof rawData.longShortRatio === "number" && Number.isFinite(rawData.longShortRatio) ? rawData.longShortRatio.toFixed(2) : unavailable },
          { k: "Open interest", v: typeof rawData.openInterest === "number" && Number.isFinite(rawData.openInterest) ? rawData.openInterest.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) : unavailable },
        ].map(({ k, v }) => (
          <div key={k} className="flex justify-between items-center">
            <span className="text-[9px] font-black text-[#8B9CAD] tracking-widest uppercase">{k}</span>
            <span className={`text-[11px] font-black tabular-nums ${v === unavailable ? "text-[#8B9CAD]/40 font-medium" : "text-white"}`}>{v}</span>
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
            } catch (e) { /* Optional operation: retain the existing fallback. */ } finally {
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
