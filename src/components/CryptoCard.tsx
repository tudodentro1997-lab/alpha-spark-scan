import { type CryptoAsset, formatCurrency } from "@/lib/crypto-data";
import { SignalBadge } from "./SignalBadge";
import { Sparkline } from "./Sparkline";
import { RiskIndicator } from "./RiskIndicator";
import { TrendingUp, TrendingDown } from "lucide-react";

interface CryptoCardProps {
  asset: CryptoAsset;
  onClick?: () => void;
}

export function CryptoCard({ asset, onClick }: CryptoCardProps) {
  const isPositive = asset.change24h >= 0;

  return (
    <div
      onClick={onClick}
      className="glass-card-hover p-5 cursor-pointer group"
    >
      <div className="flex items-start justify-between mb-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h3 className="text-lg font-bold text-foreground">{asset.symbol}</h3>
            <SignalBadge signal={asset.signal} size="sm" />
            <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
              asset.marketType === "futures" 
                ? "bg-amber-500/20 text-amber-400 border border-amber-500/30" 
                : "bg-sky-500/20 text-sky-400 border border-sky-500/30"
            }`}>
              {asset.marketType === "futures" ? "Futures" : "Spot"}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">{asset.name}</p>
        </div>
        <div className="text-right">
          <p className="text-lg font-bold number-mono text-foreground">{formatCurrency(asset.price)}</p>
          <div className={`flex items-center gap-1 text-sm number-mono justify-end ${isPositive ? "text-success" : "text-destructive"}`}>
            {isPositive ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
            <span>{isPositive ? "+" : ""}{asset.change24h.toFixed(2)}%</span>
          </div>
        </div>
      </div>

      <div className="flex items-end justify-between mb-3">
        <Sparkline data={asset.sparklineData} width={140} height={36} />
        <div className="text-right">
          <p className="text-xs text-muted-foreground mb-1">Mov. Potencial</p>
          <p className="text-sm font-semibold gradient-text-primary number-mono">
            ↑ {asset.potentialMove.toFixed(1)}%
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between pt-3 border-t border-border/50">
        <RiskIndicator level={asset.riskLevel} />
        <p className="text-xs text-muted-foreground max-w-[60%] truncate">
          {asset.signalReason}
        </p>
      </div>
    </div>
  );
}
