import { type MarketSentiment, formatCompact, formatCurrency } from "@/lib/crypto-data";
import { Activity, BarChart3, TrendingUp, TrendingDown, Gauge, DollarSign } from "lucide-react";

interface SentimentDashboardProps {
  sentiment: MarketSentiment;
}

export function SentimentDashboard({ sentiment }: SentimentDashboardProps) {
  const fearGreedColor =
    sentiment.fearGreedIndex <= 25
      ? "text-destructive"
      : sentiment.fearGreedIndex <= 45
      ? "text-warning"
      : sentiment.fearGreedIndex <= 55
      ? "text-muted-foreground"
      : sentiment.fearGreedIndex <= 75
      ? "text-success"
      : "text-success";

  const stats = [
    {
      label: "Fear & Greed",
      value: sentiment.fearGreedIndex.toString(),
      sub: sentiment.fearGreedLabel,
      icon: Gauge,
      color: fearGreedColor,
    },
    {
      label: "Dominância BTC",
      value: `${sentiment.btcDominance}%`,
      icon: Activity,
      color: "text-primary",
    },
    {
      label: "Market Cap Total",
      value: formatCurrency(sentiment.totalMarketCap),
      icon: DollarSign,
      color: "text-accent",
    },
    {
      label: "Volume 24h",
      value: formatCurrency(sentiment.total24hVolume),
      icon: BarChart3,
      color: "text-primary",
    },
    {
      label: "Long/Short Ratio",
      value: sentiment.longShortRatio.toFixed(2),
      sub: sentiment.longShortRatio > 1 ? "Longs dominam" : "Shorts dominam",
      icon: sentiment.longShortRatio > 1 ? TrendingUp : TrendingDown,
      color: sentiment.longShortRatio > 1 ? "text-success" : "text-destructive",
    },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
      {stats.map((stat) => (
        <div key={stat.label} className="glass-card p-4">
          <div className="flex items-center gap-2 mb-2">
            <stat.icon size={16} className={stat.color} />
            <span className="text-xs text-muted-foreground">{stat.label}</span>
          </div>
          <p className={`text-xl font-bold number-mono ${stat.color}`}>{stat.value}</p>
          {stat.sub && <p className="text-xs text-muted-foreground mt-1">{stat.sub}</p>}
        </div>
      ))}
    </div>
  );
}
