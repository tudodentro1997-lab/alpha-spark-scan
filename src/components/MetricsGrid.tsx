import { type MarketSentiment, formatCurrency } from "@/lib/crypto-data";
import { useI18n } from "@/lib/i18n";
import { Gauge, Activity, BarChart3, DollarSign, TrendingUp, TrendingDown, Percent, LineChart, Waves, CandlestickChart } from "lucide-react";

interface MetricsGridProps {
  sentiment: MarketSentiment;
  proMode: boolean;
}

export function MetricsGrid({ sentiment, proMode }: MetricsGridProps) {
  const { t } = useI18n();

  const fearGreedColor =
    sentiment.fearGreedIndex <= 25 ? "text-destructive"
    : sentiment.fearGreedIndex <= 45 ? "text-warning"
    : sentiment.fearGreedIndex <= 55 ? "text-muted-foreground"
    : "text-success";

  // Mock pro metrics
  const fundingRate = 0.0087;
  const openInterest = 18_500_000_000;
  const volatilityIndex = 42;
  const rsiGlobal = 58;
  const macdTrend = "Bullish";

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
      value: sentiment.longShortRatio.toFixed(2),
      sub: sentiment.longShortRatio > 1 ? t("longs_dominate") : t("shorts_dominate"),
      icon: sentiment.longShortRatio > 1 ? TrendingUp : TrendingDown,
      color: sentiment.longShortRatio > 1 ? "text-success" : "text-destructive",
      priority: 3,
    },
    {
      label: t("funding_rate"),
      value: `${(fundingRate * 100).toFixed(4)}%`,
      sub: fundingRate > 0 ? "Longs pagam" : "Shorts pagam",
      icon: Percent,
      color: fundingRate > 0 ? "text-success" : "text-destructive",
      priority: 3,
    },
  ];

  const proMetrics = [
    {
      label: t("open_interest"),
      value: formatCurrency(openInterest),
      icon: CandlestickChart,
      color: "text-accent",
      priority: 4,
    },
    {
      label: t("volatility"),
      value: `${volatilityIndex}`,
      sub: volatilityIndex > 60 ? t("high") : volatilityIndex > 35 ? "Moderada" : t("low"),
      icon: Waves,
      color: volatilityIndex > 60 ? "text-destructive" : volatilityIndex > 35 ? "text-warning" : "text-success",
      priority: 4,
    },
    {
      label: t("rsi"),
      value: rsiGlobal.toString(),
      sub: rsiGlobal > 70 ? "Sobrecomprado" : rsiGlobal < 30 ? "Sobrevendido" : t("neutral"),
      icon: LineChart,
      color: rsiGlobal > 70 ? "text-destructive" : rsiGlobal < 30 ? "text-success" : "text-muted-foreground",
      priority: 5,
    },
    {
      label: t("macd"),
      value: macdTrend,
      icon: TrendingUp,
      color: macdTrend === "Bullish" ? "text-success" : "text-destructive",
      priority: 5,
    },
  ];

  const metrics = proMode ? [...baseMetrics, ...proMetrics] : baseMetrics;

  return (
    <div className="grid grid-cols-2 gap-2">
      {metrics.map((m, i) => (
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
