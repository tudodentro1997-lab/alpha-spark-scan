import React from 'react';
import { Activity, Zap, TrendingUp, TrendingDown, Info, Shield } from 'lucide-react';
import { useIsMobile } from '../hooks/use-mobile';
import { cn } from '../lib/utils';

interface LiveHeaderProps {
  symbol: string;
  price: number;
  change24h: number;
  volume24h: number;
  fearAndGreed: number;
  connectionStatus: 'connecting' | 'connected' | 'offline';
  market: 'spot' | 'futures';
}

export const LiveHeader: React.FC<LiveHeaderProps> = ({ 
  symbol, 
  price, 
  change24h, 
  volume24h, 
  fearAndGreed,
  connectionStatus,
  market
}) => {
  const isMobile = useIsMobile();
  const formatValue = (val: number) => {
    return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const getSentimentText = (val: number) => {
    if (val > 75) return { text: "Ganancia extrema", color: "text-emerald-400" };
    if (val > 55) return { text: "Ganancia", color: "text-emerald-500" };
    if (val > 45) return { text: "Neutro", color: "text-gray-400" };
    if (val > 25) return { text: "Medo", color: "text-amber-500" };
    return { text: "Medo extremo", color: "text-red-500" };
  };

  const sentiment = getSentimentText(fearAndGreed);
  const isLive = connectionStatus === 'connected';
  const statusText = isLive
    ? 'Tempo real conectado'
    : connectionStatus === 'connecting'
      ? 'Conectando ao mercado'
      : 'Tempo real desconectado';

  return (
    <header className={cn(
      "flex items-center justify-between bg-[#0B0F14]/90 backdrop-blur-3xl border border-white/5 shadow-[0_20px_50px_rgba(0,0,0,0.5)] transition-all relative overflow-hidden",
      isMobile ? "mb-2 p-4 rounded-none" : "mb-6 p-5 rounded-[24px]"
    )}>
      {/* Decorative Glow */}
      <div className="absolute top-0 left-0 w-full h-[1px] bg-gradient-to-r from-transparent via-primary/40 to-transparent opacity-50" />
      
      <div className={cn("flex items-center", isMobile ? "gap-4" : "gap-10")}>
        <div className="flex items-center gap-4">
          <div className={cn("rounded-2xl bg-secondary border border-white/10 flex items-center justify-center relative group overflow-hidden", isMobile ? "w-10 h-10" : "w-14 h-14")}>
            <Zap size={isMobile ? 20 : 28} className="text-primary z-10 drop-shadow-[0_0_10px_rgba(0,255,156,0.5)]" />
            <div className="absolute inset-0 bg-primary/10 opacity-0 group-hover:opacity-100 transition-opacity" />
            <div className="absolute inset-0 rounded-2xl border border-primary/20 animate-pulse opacity-30" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className={cn("font-black tracking-tightest text-white uppercase font-heading leading-none", isMobile ? "text-xl" : "text-3xl")}>{symbol}</h1>
              {!isMobile && (
                 <div className="px-2 py-0.5 rounded-md bg-primary/10 border border-primary/20 text-[9px] font-black text-primary uppercase tracking-widest">
                   {market === 'futures' ? 'Futuros' : 'Spot'} ao vivo
                 </div>
              )}
            </div>
            <div className="flex items-center gap-2 mt-1.5">
              <div className={cn("flex items-center gap-1.5 px-2 py-0.5 rounded-full", isLive ? 'bg-emerald-500/10' : 'bg-red-500/10')}>
                <div className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`}></div>
                <span className={cn("text-[8px] font-black uppercase tracking-[0.1em]", isLive ? 'text-emerald-500' : connectionStatus === 'connecting' ? 'text-amber-500' : 'text-red-500')}>{statusText}</span>
              </div>
            </div>
          </div>
        </div>

        {!isMobile && <div className="h-12 w-[1px] bg-white/5 mx-2" />}

        <div className="space-y-1">
          {!isMobile && <p className="text-[10px] font-black text-white/20 uppercase tracking-[0.2em]">Cotacao ao vivo</p>}
          <div className="flex items-baseline gap-3">
            <h2 className={cn("font-mono font-black text-white transition-all duration-200 leading-none tracking-tighter", isMobile ? "text-xl" : "text-4xl")}>
              ${formatValue(price)}
            </h2>
            <div className={cn("flex items-center gap-1 px-2 py-1 rounded-lg", change24h >= 0 ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400')}>
              {change24h >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
              <span className="text-[11px] font-black font-mono">{Math.abs(change24h).toFixed(2)}%</span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-6">
        {/* BTC Market Guard Indicator */}
        {!isMobile && (
          <div className="flex flex-col items-end gap-1">
             <p className="text-[9px] font-black text-white/20 uppercase tracking-widest">Filtro do BTC</p>
             <div className="flex items-center gap-2 bg-black/40 px-3 py-1.5 rounded-xl border border-white/5">
                <Shield size={12} className="text-primary" />
                <span className="text-[10px] font-black text-white">Estrutura de alta</span>
             </div>
          </div>
        )}

        <div className={cn("bg-secondary border border-white/10 rounded-2xl flex items-center transition-all shadow-xl", isMobile ? "p-2 px-3" : "p-3 px-6 gap-6")}>
          <div className="space-y-1">
            <p className="text-[9px] font-black text-white/30 uppercase flex items-center gap-1 leading-none tracking-widest">
              Medo e Ganancia {!isMobile && <Info size={10} className="opacity-30" />}
            </p>
            <div className="flex items-center gap-3">
              <span className={`text-lg font-black font-mono leading-none ${sentiment.color}`}>{fearAndGreed}</span>
              {!isMobile && <span className="text-[10px] font-black text-white/60 uppercase tracking-tight">{sentiment.text}</span>}
            </div>
          </div>
          {!isMobile && (
            <div className="w-32 h-1.5 bg-black/40 rounded-full overflow-hidden border border-white/5 p-[1px]">
               <div 
                 className={`h-full rounded-full transition-all duration-1000 ease-out bg-gradient-to-r from-red-500 via-amber-500 to-emerald-500 shadow-[0_0_10px_rgba(0,255,156,0.3)]`}
                 style={{ width: `${fearAndGreed}%` }}
               />
            </div>
          )}
        </div>
        
        {!isMobile && (
          <button className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 hover:bg-white/10 transition-all flex items-center justify-center text-white/40 hover:text-white">
            <Activity size={20} />
          </button>
        )}
      </div>
    </header>
  );
};
