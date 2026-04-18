import React from 'react';
import { Activity, Zap, TrendingUp, TrendingDown, Info } from 'lucide-react';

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
    <header className="flex items-center justify-between mb-4 bg-[#0B0F14]/80 backdrop-blur-md p-4 rounded-xl border border-gray-800 shadow-2xl">
      <div className="flex items-center gap-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center border border-primary/30 relative">
            <Zap size={20} className="text-primary" />
            <div className="absolute inset-0 rounded-xl border border-primary/40 animate-pulse opacity-20" />
          </div>
          <div>
            <h1 className="text-2xl font-black tracking-tighter text-white font-mono">{symbol}</h1>
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]'}`}></span>
              <span className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">{isLive ? 'SYSTEM_ACTIVE' : 'OFFLINE'}</span>
            </div>
          </div>
        </div>

        <div className="h-10 w-[1px] bg-gray-800 mx-1" />

        <div className="space-y-1">
          <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">Price</p>
          <div className="flex items-baseline gap-2">
            <h2 className="text-2xl font-mono font-bold text-white transition-all duration-200 animate-in fade-in zoom-in-95">
              ${formatValue(price)}
            </h2>
            <span className={`text-xs font-bold flex items-center ${change24h >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              {change24h >= 0 ? <TrendingUp size={12} className="mr-1" /> : <TrendingDown size={12} className="mr-1" />}
              {Math.abs(change24h).toFixed(2)}%
            </span>
          </div>
        </div>

        <div className="space-y-1 hidden md:block">
          <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">24h Volume</p>
          <h2 className="text-sm font-mono font-bold text-gray-300">
            ${(volume24h / 1e9).toFixed(2)}B
          </h2>
        </div>
      </div>

      <div className="flex items-center gap-6">
        <div className="bg-black/40 border border-gray-800 rounded-xl p-2 px-4 flex items-center gap-4">
          <div className="space-y-0.5">
            <p className="text-[9px] font-bold text-gray-500 uppercase flex items-center gap-1">
              Fear & Greed <Info size={10} className="opacity-50" />
            </p>
            <div className="flex items-center gap-2">
              <span className={`text-sm font-black font-mono ${sentiment.color}`}>{fearAndGreed}</span>
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-tight">{sentiment.text}</span>
            </div>
          </div>
          <div className="w-24 h-1.5 bg-gray-800 rounded-full overflow-hidden">
             <div 
               className={`h-full transition-all duration-1000 ease-out bg-gradient-to-r from-red-500 via-amber-500 to-emerald-500`}
               style={{ width: `${fearAndGreed}%` }}
             />
          </div>
        </div>
        
        <div className="flex items-center gap-3">
          <button className="p-2 hover:bg-white/5 rounded-lg transition-colors text-gray-400">
            <Activity size={18} />
          </button>
        </div>
      </div>
    </header>
  );
};
