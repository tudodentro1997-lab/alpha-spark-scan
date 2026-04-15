import React from 'react';
import { type MarketSentiment, formatCurrency } from "@/lib/crypto-data";
import { useI18n } from "@/lib/i18n";
import { Gauge, Activity, BarChart3, DollarSign, TrendingUp, TrendingDown, Percent, Waves, CandlestickChart } from "lucide-react";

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

    const fearGreedColor =
      sentiment.fearGreedIndex <= 25 ? "text-destructive"
      : sentiment.fearGreedIndex <= 45 ? "text-warning"
      : sentiment.fearGreedIndex <= 55 ? "text-muted-foreground"
      : "text-success";

    const fmt = (v: number | null | undefined, fn: (n: number) => string) =>
      v != null ? fn(v) : 'Indisponível';

    const lsrValue = longShortRatio ?? sentiment.longShortRatio;

    const baseMetrics = [
      {
        label: t("fear_greed"),
        value: sentiment.fearGreedIndex.toString(),
        sub: sentiment.fearGreedLabel,
        icon: Gauge,
        color: fearGreedColor,
        priority: 1,
      },
      {
        label: t("btc_dominance"),
        value: `${sentiment.btcDominance}%`,
        icon: Activity,
        color: "text-primary",
        priority: 1,
      },
      {
        label: t("volume_24h"),
        value: formatCurrency(sentiment.total24hVolume),
        icon: BarChart3,
        color: "text-accent",
        priority: 2,
      },
      {
        label: t("market_cap"),
        value: formatCurrency(sentiment.totalMarketCap),
        icon: DollarSign,
        color: "text-primary",
        priority: 2,
      },
      {
        label: t("long_short"),
        value: lsrValue != null ? lsrValue.toFixed(2) : 'Indisponível',
        sub: lsrValue != null ? (lsrValue > 1 ? t("longs_dominate") : t("shorts_dominate")) : undefined,
        icon: lsrValue != null && lsrValue > 1 ? TrendingUp : TrendingDown,
        color: lsrValue != null ? (lsrValue > 1 ? "text-success" : "text-destructive") : "text-muted-foreground",
        priority: 3,
      },
      {
        label: t("funding_rate"),
        value: fmt(fundingRate, (v) => `${(v * 100).toFixed(4)}%`),
        sub: fundingRate != null ? (fundingRate > 0 ? "Longs pagam" : "Shorts pagam") : undefined,
        icon: Percent,
        color: fundingRate != null ? (fundingRate > 0 ? "text-success" : "text-destructive") : "text-muted-foreground",
        priority: 3,
      },
    ];

    const proMetrics = [
      {
        label: t("open_interest"),
        value: fmt(openInterest, (v) => formatCurrency(v)),
        icon: CandlestickChart,
        color: "text-accent",
        priority: 4,
      },
      {
        label: t("volatility"),
        value: volatilityIndex != null ? `${volatilityIndex}` : 'Indisponível',
        sub: volatilityIndex != null ? (volatilityIndex > 60 ? t("high") : volatilityIndex > 35 ? "Moderada" : t("low")) : undefined,
        icon: Waves,
        color: volatilityIndex != null ? (volatilityIndex > 60 ? "text-destructive" : volatilityIndex > 35 ? "text-warning" : "text-success") : "text-muted-foreground",
        priority: 4,
      },
    ];

    const metrics = proMode ? [...baseMetrics, ...proMetrics] : baseMetrics;

    return (
      <div 
        ref={ref} 
        className={`grid grid-cols-2 gap-2 ${className || ""}`}
        {...props}
      >
        {metrics.map((m) => (
          <div
            key={m.label}
            className={`glass-card p-3 transition-all duration-200 hover:border-primary/30 ${
              m.priority === 1 ? "ring-1 ring-border/30" : ""
            }`}
          >
            <div className="flex items-center gap-1.5 mb-1">
              <m.icon size={13} className={m.color} />
              <span className="text-[11px] text-muted-foreground truncate">{m.label}</span>
            </div>
            <p className={`text-xl font-bold number-mono ${m.color} leading-tight`}>{m.value}</p>
            {m.sub && <p className="text-[10px] text-muted-foreground mt-0.5">{m.sub}</p>}
          </div>
        ))}
      </div>
    );
  }
);

MetricsGrid.displayName = "MetricsGrid";
