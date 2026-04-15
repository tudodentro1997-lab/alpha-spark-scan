import React from 'react';
import { type MarketSentiment } from "@/lib/crypto-data";
import { useI18n } from "@/lib/i18n";
import { Brain } from "lucide-react";

interface SmartSummaryProps extends React.HTMLAttributes<HTMLDivElement> {
  sentiment: MarketSentiment;
}

export const SmartSummary = React.forwardRef<HTMLDivElement, SmartSummaryProps>(
  ({ sentiment, className, ...props }, ref) => {
    const { t } = useI18n();

    // Build dynamic analysis
    const trendText = sentiment.fearGreedIndex >= 65
      ? t("strong_uptrend")
      : sentiment.fearGreedIndex >= 50
      ? t("slight_uptrend")
      : sentiment.fearGreedIndex >= 40
      ? t("sideways")
      : t("slight_downtrend");

    const dominanceText = sentiment.btcDominance > 55
      ? `${t("btc_dominance")} ${t("high")} (${sentiment.btcDominance}%)`
      : sentiment.btcDominance > 45
      ? `${t("btc_dominance")} ${t("stable")} (${sentiment.btcDominance}%)`
      : `${t("btc_dominance")} ${t("low")} (${sentiment.btcDominance}%)`;

    const ratioText = sentiment.longShortRatio > 1
      ? t("longs_dominate")
      : t("shorts_dominate");

    const riskText = sentiment.fearGreedIndex >= 75
      ? t("high_correction_risk")
      : sentiment.fearGreedIndex >= 55
      ? t("moderate_correction_risk")
      : t("low_correction_risk");

    const trendColor = sentiment.fearGreedIndex >= 50 ? "text-success" : "text-destructive";
    const riskColor = sentiment.fearGreedIndex >= 75 ? "text-destructive" : sentiment.fearGreedIndex >= 55 ? "text-warning" : "text-success";
    const ratioColor = sentiment.longShortRatio > 1 ? "text-success" : "text-destructive";

    return (
      <div 
        ref={ref} 
        className={`glass-card p-3 relative overflow-hidden ${className || ""}`}
        {...props}
      >
        <div className="absolute inset-0 bg-gradient-to-r from-primary/5 via-transparent to-accent/5" />
        <div className="relative">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-6 h-6 rounded-lg gradient-bg-primary flex items-center justify-center">
              <Brain size={14} className="text-background" />
            </div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-primary">{t("smart_summary")}</span>
            <span className="ml-auto text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-full bg-primary/20 text-primary border border-primary/30">PRO</span>
          </div>
          <p className="text-[13px] leading-relaxed text-foreground/90">
            <span className={trendColor}>{trendText}</span>
            {". "}
            {dominanceText}
            {". "}
            <span className={ratioColor}>{ratioText}</span>
            {". "}
            <span className={riskColor}>{riskText}</span>
            {"."}
          </p>
        </div>
      </div>
    );
  }
);

SmartSummary.displayName = "SmartSummary";
