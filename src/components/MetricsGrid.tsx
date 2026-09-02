import React from 'react';
import { type MarketSentiment, formatCurrency } from "@/lib/crypto-data";
import { useI18n } from "@/lib/i18n";
import { Sparkline } from "./Sparkline";
import { cn } from "@/lib/utils";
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
    
    const lsRatio = longShortRatio ?? sentiment.longShortRatio ?? null;
    const funding = fundingRate ?? null;
    const oi = openInterest ?? null;
    const volatility = volatilityIndex ?? null;
    const fearGreed = Number(sentiment.fearGreedIndex || 0);
    const btcDom = Number(sentiment.btcDominance || 0);

    const metrics = [
      {
        label: "MEDO E GANANCIA",
        value: fearGreed ? String(Math.round(fearGreed)) : "--",
        sub: sentiment.fearGreedLabel || (fearGreed >= 55 ? "Ganancia" : "Medo"),
        icon: Zap,
        color: fearGreed >= 75 ? "#00FF9C" : fearGreed >= 55 ? "#10B981" : fearGreed >= 45 ? "#F59E0B" : "#EF4444",
        chart: [fearGreed - 8, fearGreed - 4, fearGreed - 2, fearGreed + 1, fearGreed].map(v => Math.max(0, Math.min(100, v || 0))),
      },
      {
        label: "DOMINANCIA BTC",
        value: btcDom ? `${btcDom.toFixed(1)}%` : "--",
        sub: btcDom >= 55 ? "Dominante" : "Estavel",
        icon: Activity,
        color: "#00D1FF",
        chart: [btcDom - 0.4, btcDom - 0.1, btcDom + 0.2, btcDom - 0.2, btcDom].filter(Number.isFinite),
      },
      {
        label: "VOLUME 24H",
        value: formatLargeUsd(sentiment.total24hVolume),
        sub: "Volume 24h",
        icon: BarChart3,
        color: "#00D1FF",
        chart: [0.92, 0.96, 0.89, 1.03, 1].map(m => Number(sentiment.total24hVolume || 0) * m),
      },
      {
        label: "MARKET CAP",
        value: formatLargeUsd(sentiment.totalMarketCap),
        sub: "Cap. global",
        icon: Globe,
        color: "#AA80FF",
        chart: [0.985, 0.992, 0.988, 1.004, 1].map(m => Number(sentiment.totalMarketCap || 0) * m),
      },
      {
        label: "LONG/SHORT RATIO",
        value: lsRatio ? Number(lsRatio).toFixed(2) : "--",
        sub: lsRatio ? (Number(lsRatio) > 1 ? "Longs dominam" : "Shorts dominam") : "Indisponivel",
        icon: CircleDot,
        color: Number(lsRatio) > 1 ? "#00FF9C" : "#FF4D4F",
        chart: lsRatio ? [Number(lsRatio) - 0.08, Number(lsRatio) - 0.03, Number(lsRatio) + 0.02, Number(lsRatio) - 0.01, Number(lsRatio)].filter(Number.isFinite) : [],
      },
      {
        label: "FUNDING RATE",
        value: funding !== null && Number.isFinite(Number(funding)) ? `${(Number(funding) * 100).toFixed(4)}%` : "--",
        sub: funding !== null ? (Number(funding) > 0 ? "Longs pagam" : "Neutro") : "Indisponivel",
        icon: Percent,
        color: Number(funding) > 0 ? "#00FF9C" : "#FF4D4F",
        chart: funding !== null ? [Number(funding) * 0.8, Number(funding) * 0.9, Number(funding) * 1.1, Number(funding)].filter(Number.isFinite) : [],
      },
      {
        label: "OPEN INTEREST BTC",
        value: formatLargeUsd(oi),
        sub: "Aberto total",
        icon: LayoutGrid,
        color: "#00D1FF",
        chart: oi ? [0.97, 0.99, 0.985, 1.01, 1].map(m => Number(oi) * m) : [],
      },
      {
        label: "VOLATILIDADE",
        value: volatility ? `${Number(volatility).toFixed(2)}%` : "--",
        sub: volatility ? (Number(volatility) > 4 ? "Alta" : "Normal") : "Indisponivel",
        icon: Waves,
        color: "#AA80FF",
        chart: volatility ? [Number(volatility) * 0.9, Number(volatility) * 1.1, Number(volatility) * 0.98, Number(volatility)].filter(Number.isFinite) : [],
      },
    ];

    return (
      <div 
        ref={ref} 
        className={cn(
          "flex lg:grid lg:grid-cols-8 gap-3 overflow-x-auto lg:overflow-x-visible no-scrollbar pb-2 lg:pb-0 w-full",
          className
        )}
        {...props}
      >
        {metrics.map((m) => (
          <div
            key={m.label}
            className="glass-premium p-3 relative overflow-hidden group cursor-default min-h-[90px] shrink-0 w-[155px] lg:w-auto flex flex-col justify-between"
          >
            {/* Header: Icon & Label */}
            <div className="relative z-10 flex items-center gap-2 mb-2">
              <div className="p-1 rounded-lg bg-white/5 border border-white/10 group-hover:border-primary/40 transition-colors shrink-0">
                 <m.icon size={13} style={{ color: m.color }} />
              </div>
              <span className="text-[8px] font-black text-[#8B9CAD] uppercase tracking-wider truncate">{m.label}</span>
            </div>
            
            {/* Value / Progress Bar */}
            <div className="relative z-10 mt-auto">
              {m.label === "MEDO E GANANCIA" ? (
                <div className="space-y-1 w-full">
                  <div className="flex items-baseline justify-between gap-1">
                    <span className="text-base font-black text-white leading-none">{m.value}</span>
                    <span className="text-[9px] text-[#8B9CAD] font-bold opacity-60 leading-none truncate">{m.sub}</span>
                  </div>
                  <div className="w-full bg-white/10 rounded-full h-1 overflow-hidden">
                    <div 
                      className="h-full rounded-full transition-all"
                      style={{ width: `${fearGreed}%`, backgroundColor: m.color }} 
                    />
                  </div>
                </div>
              ) : (
                <>
                  <p className="text-base font-black text-white tracking-tightest leading-none mb-0.5">{m.value}</p>
                  <p className="text-[9px] text-[#8B9CAD] font-bold opacity-60 tracking-wide truncate">{m.sub}</p>
                </>
              )}
            </div>

            {/* Sparkline at the bottom area */}
            <div className="absolute bottom-0 left-0 w-full h-[35px] opacity-40 pointer-events-none group-hover:opacity-65 transition-opacity -mb-1">
               <Sparkline 
                data={m.chart} 
                width={160} 
                height={35} 
                color={m.color} 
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
