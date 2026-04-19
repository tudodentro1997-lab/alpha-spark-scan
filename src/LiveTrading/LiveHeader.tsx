import React from 'react';
import { Activity, Zap, TrendingUp, TrendingDown, Info } from 'lucide-react';
import { useIsMobile } from '../hooks/use-mobile';
import { cn } from '../lib/utils';

interface LiveHeaderProps {
  symbol: string;
  price: number;
  change24h: number;
  volume24h: number;
  fearAndGreed: number;
  isLive: boolean;
}

export const LiveHeader: React.FC<LiveHeaderProps> = ({ 
  symbol, 
  price, 
  change24h, 
  volume24h, 
  fearAndGreed,
  isLive 
}) => {
  const isMobile = useIsMobile();
  const formatValue = (val: number) => {
    return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const getSentimentText = (val: number) => {
    if (val > 75) return { text: "Extreme Greed", color: "text-emerald-400" };
    if (val > 55) return { text: "Greed", color: "text-emerald-500" };
    if (val > 45) return { text: "Neutral", color: "text-gray-400" };
    if (val > 25) return { text: "Fear", color: "text-amber-500" };
    return { text: "Extreme Fear", color: "text-red-500" };
  };

  const sentiment = getSentimentText(fearAndGreed);

  return (
    <header className={cn(
      "flex items-center justify-between bg-[#0B0F14]/80 backdrop-blur-md border border-gray-800 shadow-2xl transition-all",
      isMobile ? "mb-2 p-3 rounded-none border-x-0" : "mb-4 p-4 rounded-xl"
    )}>
      <div className={cn("flex items-center", isMobile ? "gap-3" : "gap-6")}>
        <div className="flex items-center gap-3">
          <div className={cn("rounded-xl bg-primary/20 flex items-center justify-center border border-primary/30 relative", isMobile ? "w-8 h-8" : "w-10 h-10")}>
            <Zap size={isMobile ? 16 : 20} className="text-primary" />
            <div className="absolute inset-0 rounded-xl border border-primary/40 animate-pulse opacity-20" />
          </div>
          <div>
            <h1 className={cn("font-black tracking-tighter text-white font-mono leading-none", isMobile ? "text-lg" : "text-2xl")}>{symbol}</h1>
            <div className="flex items-center gap-2 mt-1">
              <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]'}`}></span>
              <span className="text-[8px] text-gray-500 font-bold uppercase tracking-widest">{isLive ? 'ACTIVE' : 'OFFLINE'}</span>
            </div>
          </div>
        </div>

        {!isMobile && <div className="h-10 w-[1px] bg-gray-800 mx-1" />}

        <div className="space-y-0.5">
          {!isMobile && <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">Price</p>}
          <div className="flex items-baseline gap-2">
            <h2 className={cn("font-mono font-bold text-white transition-all duration-200 animate-in fade-in zoom-in-95 leading-none", isMobile ? "text-lg" : "text-2xl")}>
              ${formatValue(price)}
            </h2>
            <span className={`text-[10px] font-bold flex items-center ${change24h >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              {change24h >= 0 ? <TrendingUp size={10} className="mr-0.5" /> : <TrendingDown size={10} className="mr-0.5" />}
              {Math.abs(change24h).toFixed(2)}%
            </span>
          </div>
        </div>

        {!isMobile && (
          <div className="space-y-1">
            <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">24h Volume</p>
            <h2 className="text-sm font-mono font-bold text-gray-300">
              ${(volume24h / 1e9).toFixed(2)}B
            </h2>
          </div>
        )}
      </div>

      <div className="flex items-center gap-4">
        <div className={cn("bg-black/40 border border-gray-800 rounded-xl flex items-center transition-all", isMobile ? "p-1.5 px-2" : "p-2 px-4 gap-4")}>
          <div className="space-y-0.5">
            <p className="text-[8px] font-black text-gray-500 uppercase flex items-center gap-1 leading-none">
              F&G {!isMobile && <Info size={8} className="opacity-50" />}
            </p>
            <div className="flex items-center gap-2">
              <span className={`text-xs font-black font-mono leading-none ${sentiment.color}`}>{fearAndGreed}</span>
              {!isMobile && <span className="text-[9px] font-bold text-gray-400 uppercase tracking-tight">{sentiment.text}</span>}
            </div>
          </div>
          {!isMobile && (
            <div className="w-24 h-1 bg-gray-800 rounded-full overflow-hidden">
               <div 
                 className={`h-full transition-all duration-1000 ease-out bg-gradient-to-r from-red-500 via-amber-500 to-emerald-500`}
                 style={{ width: `${fearAndGreed}%` }}
               />
            </div>
          )}
        </div>
        
        {!isMobile && (
          <div className="flex items-center gap-3">
            <button className="p-2 hover:bg-white/5 rounded-lg transition-colors text-gray-400">
              <Activity size={18} />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
  );
};
