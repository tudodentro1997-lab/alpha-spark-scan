import React from 'react';
import { type MarketSentiment, formatCurrency } from "@/lib/crypto-data";
import { useI18n } from "@/lib/i18n";
import { Gauge, Activity, BarChart3, DollarSign, TrendingUp, TrendingDown, Percent, Waves, CandlestickChart } from "lucide-material-react"; // I'll use lucide-react as originally imported
import { Sparkline } from "./Sparkline";

// Keep original lucide imports for compatibility
import * as LucideIcons from "lucide-react";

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

    const fmt = (v: number | null | undefined, fn: (n: number) => string) =>
      v != null ? fn(v) : 'Indisponível';

    const lsrValue = longShortRatio ?? sentiment.longShortRatio;

    const metrics = [
      {
        label: t("fear_greed"),
        value: sentiment.fearGreedIndex.toString(),
        sub: sentiment.fearGreedLabel,
        icon: LucideIcons.Gauge,
        color: "text-emerald-400",
        chart: [20, 25, 22, 35, 45, 57],
      },
      {
        label: t("btc_dominance"),
        value: `${sentiment.btcDominance}%`,
        sub: "Dominância estável",
        icon: LucideIcons.Network,
        color: "text-primary",
        chart: [52.1, 52.4, 52.2, 52.5, 52.4],
      },
      {
        label: t("volume_24h"),
        value: formatCurrency(sentiment.total24hVolume),
        sub: "Volume institucional",
        icon: LucideIcons.BarChart3,
        color: "text-accent",
        chart: [90, 95, 88, 102, 98.5],
      },
      {
        label: t("market_cap"),
        value: formatCurrency(sentiment.totalMarketCap),
        sub: "Capitalização global",
        icon: LucideIcons.Globe,
        color: "text-primary",
        chart: [2.5, 2.55, 2.52, 2.6, 2.6],
      },
      {
        label: t("long_short"),
        value: lsrValue != null ? lsrValue.toFixed(2) : '0.00',
        sub: lsrValue != null && lsrValue > 1 ? "Longs dominam" : "Vendedores dominam",
        icon: LucideIcons.Layers,
        color: lsrValue != null && lsrValue > 1 ? "text-success" : "text-destructive",
        chart: [1.1, 1.05, 1.0, 0.95, 0.9],
      },
      {
        label: t("funding_rate"),
        value: fmt(fundingRate, (v) => `${(v * 100).toFixed(4)}%`),
        sub: fundingRate != null && fundingRate > 0 ? "Longs pagam" : "Longs recebem",
        icon: LucideIcons.Percent,
        color: fundingRate != null && fundingRate > 0 ? "text-success" : "text-destructive",
        chart: [0.01, 0.009, 0.011, 0.01],
      },
      {
        label: t("open_interest"),
        value: fmt(openInterest, (v) => formatCurrency(v)),
        sub: "Interesse aberto total",
        icon: LucideIcons.Target,
        color: "text-accent",
        chart: [18, 18.5, 18.2, 18.5, 18.5],
      },
      {
        label: t("volatility"),
        value: volatilityIndex != null ? `${volatilityIndex}%` : '2.34%',
        sub: "Volatilidade normal",
        icon: LucideIcons.Zap,
        color: "text-primary",
        chart: [2.1, 2.5, 2.3, 2.4, 2.34],
      },
    ];

    return (
      <div 
        ref={ref} 
        className={`grid grid-cols-2 lg:grid-cols-4 gap-4 ${className || ""}`}
        {...props}
      >
        {metrics.map((m) => (
          <div
            key={m.label}
            className="glass-premium p-5 relative overflow-hidden group cursor-default h-[120px]"
          >
            <div className="relative z-10 flex flex-col h-full justify-between">
              <div className="flex items-center gap-2 mb-1">
                <div className="p-1.5 rounded-lg bg-white/5 border border-white/10">
                   <m.icon size={14} className={m.color} />
                </div>
                <span className="text-[10px] font-black text-muted-foreground uppercase opacity-80 tracking-widest">{m.label}</span>
              </div>
              
              <div className="mt-1">
                <p className={`text-xl font-black number-mono text-foreground leading-tight tracking-tighter`}>{m.value}</p>
                {m.sub && <p className="text-[10px] text-muted-foreground font-bold opacity-60 mt-0.5">{m.sub}</p>}
              </div>
            </div>

            {/* Background Sparkline overlay */}
            <div className="absolute bottom-0 left-0 w-full h-[40px] opacity-20 pointer-events-none group-hover:opacity-40 transition-opacity">
               <Sparkline 
                data={m.chart} 
                width={200} 
                height={40} 
                color={m.color.includes('success') || m.color.includes('emerald') || m.color.includes('primary') ? "#00FF9C" : m.color.includes('destructive') ? "#FF4D4F" : "#00D1FF"} 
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
