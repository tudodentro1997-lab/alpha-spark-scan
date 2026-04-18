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
        className={`glass-premium p-6 relative overflow-hidden h-full flex items-center ${className || ""}`}
        {...props}
      >
        <div className="relative flex items-start gap-5 w-full">
          <div className="shrink-0">
             <div className="w-14 h-14 rounded-2xl bg-[#00FF9C]/10 border border-[#00FF9C]/20 flex items-center justify-center relative shadow-[0_0_20px_rgba(0,255,156,0.1)]">
                <LucideIcons.Bot size={32} className="text-primary" />
                <div className="absolute -top-1 -right-1 w-3 h-3 bg-primary rounded-full border-2 border-[#11161D] animate-pulse" />
             </div>
          </div>
          
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-3">
              <span className="text-[11px] font-black uppercase tracking-[0.2em] text-muted-foreground">{t("smart_summary")}</span>
              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-lg bg-indigo-500 text-white shadow-lg shadow-indigo-500/10">PRO</span>
            </div>
            
            <div className="space-y-1.5">
              <p className="text-sm font-bold leading-relaxed">
                <span className={trendColor}>{trendText}</span>
                <span className="text-foreground/80 lowercase">. {dominanceText}.</span>
              </p>
              <p className="text-xs font-bold leading-relaxed">
                <span className={ratioColor}>{ratioText}</span>
                <span className="text-foreground/80 lowercase">. </span>
                <span className={riskColor}>{riskText}.</span>
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }
);

// We need to import LucideIcons if not present in scope
import * as LucideIcons from "lucide-react";

SmartSummary.displayName = "SmartSummary";
