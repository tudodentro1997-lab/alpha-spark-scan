
import React, { useState, useEffect } from "react";
import { TrendingUp, TrendingDown, Zap } from "lucide-react";
import { fetchMarketOverview, type MarketOverview } from "@/lib/exchange-hub-api";
import { useWebSocket } from "@/hooks/useWebSocket";
import { getApiBaseUrl } from "@/lib/exchange-hub-api";
import { cn } from "@/lib/utils";

export const MarketTicker: React.FC = () => {
  const [data, setData] = useState<MarketOverview | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    try {
      const overview = await fetchMarketOverview();
      setData(overview);
    } catch (err) {
      console.error("Ticker load error:", err);
    } finally {
      setLoading(false);
    }
  };

  useWebSocket<MarketOverview>({
    url: getApiBaseUrl().replace(/^http/, 'ws').replace('/api', '') + '/ws',
    onMessage: (msg) => {
      if (msg.type === "MARKET_OVERVIEW_UPDATE") {
        setData(msg.data);
      }
    },
    fallback: loadData,
    fallbackInterval: 30000
  });

  useEffect(() => {
    loadData();
  }, []);

  if (loading && !data) return null;

  const gainers = data?.topGainers || [];
  const losers = data?.topLosers || [];
  
  // Combine all items for the ticker
  const items = [
    { label: "MARKET CAP", value: data?.marketCap ? `$${(data.marketCap / 1e12).toFixed(2)}T` : "---", type: "info" },
    { label: "VOLUME 24H", value: data?.volume24h ? `$${(data.volume24h / 1e9).toFixed(2)}B` : "---", type: "info" },
    { label: "BTC DOM", value: data?.btcDominance ? `${data.btcDominance.toFixed(1)}%` : "---", type: "info" },
    ...gainers.map(g => ({ label: g.symbol, value: `+${g.change.toFixed(2)}%`, type: "gainer" })),
    ...losers.map(l => ({ label: l.symbol, value: `${l.change.toFixed(2)}%`, type: "loser" }))
  ];

  const displayItems = [...items, ...items];

  return (
    <div className="w-full bg-gradient-to-r from-[#0B0F14] via-[#0B0F14]/90 to-[#0B0F14] backdrop-blur-md border-b border-white/10 h-10 overflow-hidden flex items-center relative z-[60] shadow-2xl">
      <div className="flex items-center whitespace-nowrap animate-ticker hover:pause ml-28">
        {displayItems.map((item, idx) => (
          <div key={idx} className="flex items-center gap-2 px-8 border-r border-white/5 last:border-r-0 h-10">
            <span className="text-[10px] font-black text-[#8B9CAD] uppercase tracking-[0.2em]">{item.label}</span>
            <span className={cn(
              "text-[11px] font-black font-mono flex items-center gap-1.5",
              item.type === "gainer" ? "text-primary drop-shadow-[0_0_8px_rgba(0,255,156,0.3)]" : 
              item.type === "loser" ? "text-destructive drop-shadow-[0_0_8px_rgba(255,77,79,0.3)]" : 
              "text-white"
            )}>
              {item.type === "gainer" && <TrendingUp size={11} />}
              {item.type === "loser" && <TrendingDown size={11} />}
              {item.value}
            </span>
          </div>
        ))}
      </div>
      
      {/* Label fixo no início com design premium */}
      <div className="absolute left-0 top-0 bottom-0 px-5 bg-[#0B0F14] flex items-center gap-3 z-20 border-r border-white/10 shadow-[10px_0_20px_rgba(0,0,0,0.5)]">
         <div className="w-2 h-2 rounded-full bg-primary animate-pulse shadow-[0_0_8px_rgba(0,255,156,0.8)]" />
         <span className="text-[10px] font-black text-white uppercase tracking-[0.15em] italic">
           Market <span className="text-primary">Live</span>
         </span>
      </div>
    </div>
  );
};
