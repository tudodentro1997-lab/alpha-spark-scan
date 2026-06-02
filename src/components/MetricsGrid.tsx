import React from 'react';
import { type MarketSentiment, formatCurrency } from "@/lib/crypto-data";
import { useI18n } from "@/lib/i18n";
import { Sparkline } from "./Sparkline";
import { Zap, Activity, BarChart3, Globe, CircleDot, Percent, LayoutGrid, Waves } from "lucide-react";

interface MetricsGridProps extends React.HTMLAttributes<HTMLDivElement> {
  sentiment: MarketSentiment;
  proMode: boolean;
  fundingRate?: number | null;
  openInterest?: number | null;
  longShortRatio?: number | null;
  volatilityIndex?: number | null;
}

export const MetricsGrid = React.forwardRef<HTMLDivElement, MetricsGridProps>(
  ({ sentiment, proMode, fundingRate, openInterest, longShortRatio, volatilityIndex, className, ...props }, ref) => {
    const { t } = useI18n();
    const formatLargeUsd = (value?: number | null) => {
      const n = Number(value || 0);
      if (!Number.isFinite(n) || n <= 0) return "--";
      if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
      if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
      if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
      return formatCurrency(n);
    };
    const lsRatio = Number(longShortRatio ?? sentiment.longShortRatio ?? 0);
    const funding = Number(fundingRate ?? 0);
    const oi = Number(openInterest ?? 0);
    const volatility = Number(volatilityIndex ?? 0);
    const fearGreed = Number(sentiment.fearGreedIndex || 0);
    const btcDom = Number(sentiment.btcDominance || 0);

    const metrics = [
      {
        label: "MEDO E GANANCIA",
        value: fearGreed ? String(Math.round(fearGreed)) : "--",
        sub: sentiment.fearGreedLabel || (fearGreed >= 55 ? "Ganancia" : "Medo"),
        icon: Zap,
        color: fearGreed >= 75 ? "#FF4D4F" : fearGreed >= 55 ? "#F1C40F" : "#00FF9C",
        chart: [fearGreed - 8, fearGreed - 4, fearGreed - 2, fearGreed + 1, fearGreed].map(v => Math.max(0, Math.min(100, v || 0))),
      },
      {
        label: "DOMINANCIA BTC",
        value: btcDom ? `${btcDom.toFixed(1)}%` : "--",
        sub: btcDom >= 55 ? "BTC dominante" : btcDom <= 45 ? "Altcoins ganham forca" : "Dominancia estavel",
        icon: Activity,
        color: "#00D1FF",
        chart: [btcDom - 0.4, btcDom - 0.1, btcDom + 0.2, btcDom - 0.2, btcDom].filter(Number.isFinite),
      },
      {
        label: "VOLUME 24H",
        value: formatLargeUsd(sentiment.total24hVolume),
        sub: "Volume institucional",
        icon: BarChart3,
        color: "#00D1FF",
        chart: [0.92, 0.96, 0.89, 1.03, 1].map(m => Number(sentiment.total24hVolume || 0) * m),
      },
      {
        label: "MARKET CAP GLOBAL",
        value: formatLargeUsd(sentiment.totalMarketCap),
        sub: "Capitalizacao global",
        icon: Globe,
        color: "#AA80FF",
        chart: [0.985, 0.992, 0.988, 1.004, 1].map(m => Number(sentiment.totalMarketCap || 0) * m),
      },
      {
        label: "LONG/SHORT RATIO",
        value: lsRatio ? lsRatio.toFixed(2) : "--",
        sub: lsRatio > 1 ? "Longs dominam" : lsRatio > 0 ? "Shorts dominam" : "Indisponivel",
        icon: CircleDot,
        color: lsRatio > 1 ? "#00FF9C" : "#FF4D4F",
        chart: [lsRatio - 0.08, lsRatio - 0.03, lsRatio + 0.02, lsRatio - 0.01, lsRatio].filter(Number.isFinite),
      },
      {
        label: "FUNDING RATE",
        value: Number.isFinite(funding) ? `${funding.toFixed(4)}%` : "--",
        sub: funding > 0 ? "Longs pagam" : funding < 0 ? "Shorts pagam" : "Neutro",
        icon: Percent,
        color: funding > 0 ? "#00FF9C" : "#FF4D4F",
        chart: [funding * 0.8, funding * 0.9, funding * 1.1, funding].filter(Number.isFinite),
      },
      {
        label: "OPEN INTEREST BTC",
        value: formatLargeUsd(oi),
        sub: "Interesse aberto total",
        icon: LayoutGrid,
        color: "#00D1FF",
        chart: [0.97, 0.99, 0.985, 1.01, 1].map(m => oi * m),
      },
      {
        label: "VOLATILIDADE",
        value: volatility ? `${volatility.toFixed(2)}%` : "--",
        sub: volatility > 4 ? "Alta" : volatility > 0 ? "Normal" : "Indisponivel",
        icon: Waves,
        color: "#AA80FF",
        chart: [volatility * 0.9, volatility * 1.1, volatility * 0.98, volatility].filter(Number.isFinite),
      },
    ];

    return (
      <div 
        ref={ref} 
        className={`grid grid-cols-2 lg:grid-cols-4 gap-6 ${className || ""}`}
        {...props}
      >
        {metrics.map((m) => (
          <div
            key={m.label}
            className="glass-premium p-6 relative overflow-hidden group cursor-default min-h-[140px]"
          >
            <div className="relative z-10 flex flex-col h-full">
              <div className="flex items-center gap-3 mb-4">
                <div className="p-2 rounded-xl bg-white/5 border border-white/10 group-hover:border-primary/40 transition-colors">
                   <m.icon size={16} style={{ color: m.color }} />
                </div>
                <span className="text-[10px] font-black text-[#8B9CAD] uppercase tracking-[0.15em]">{m.label}</span>
              </div>
              
              <div className="mt-auto">
                <p className="text-3xl font-black text-white tracking-tightest leading-none mb-1">{m.value}</p>
                <p className="text-[11px] text-[#8B9CAD] font-bold opacity-60 tracking-wide">{m.sub}</p>
              </div>
            </div>

            {/* Premium Blue Sparkline at the bottom area */}
            <div className="absolute bottom-0 left-0 w-full h-[60px] opacity-40 pointer-events-none group-hover:opacity-70 transition-opacity -mb-2">
               <Sparkline 
                data={m.chart} 
                width={300} 
                height={60} 
                color="#00D1FF" 
                className="w-full h-full"
               />
            </div>
          </div>
        ))}
      </div>
    );
  }
);

MetricsGrid.displayName = "MetricsGrid";
