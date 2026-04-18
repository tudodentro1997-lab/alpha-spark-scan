import React from 'react';
import { TrendingUp, TrendingDown, ChevronRight } from 'lucide-react';

interface Mover {
  symbol: string;
  change: number;
}

interface GainerLoserListProps {
  gainers: Mover[];
  losers: Mover[];
}

export const GainerLoserList: React.FC<GainerLoserListProps> = ({ gainers, losers }) => {
  return (
    <div className="glass-premium p-6">
      <div className="flex items-center justify-between mb-6 border-b border-white/5 pb-4">
        <div className="flex items-center gap-2">
          <TrendingUp size={16} className="text-primary" />
          <h3 className="text-[11px] font-black text-muted-foreground uppercase tracking-[0.2em]">Principais Movimentações</h3>
        </div>
        <button className="text-[10px] font-black text-primary hover:text-primary/80 uppercase tracking-widest flex items-center gap-1 transition-colors">
          VER TODOS <ChevronRight size={12} />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-8">
        {/* GAINERS */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 mb-4">
             <div className="w-5 h-5 rounded bg-primary/10 flex items-center justify-center">
                <TrendingUp size={12} className="text-primary" />
             </div>
             <span className="text-[10px] font-black text-primary uppercase tracking-widest">Ganhadores</span>
          </div>
          {gainers.slice(0, 3).map((coin, idx) => (
            <div key={coin.symbol} className="flex items-center justify-between group cursor-pointer hover:bg-white/[0.02] p-2 rounded-lg transition-colors">
              <div className="flex items-center gap-3">
                <span className="text-[10px] font-bold text-muted-foreground/40">{idx + 1}</span>
                <div className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center border border-primary/30">
                   <span className="text-[9px] font-black">{coin.symbol[0]}</span>
                </div>
                <span className="text-xs font-black text-foreground/90">{coin.symbol}</span>
              </div>
              <span className="text-[11px] font-black text-primary">+{coin.change.toFixed(2)}%</span>
            </div>
          ))}
        </div>

        {/* LOSERS */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 mb-4">
             <div className="w-5 h-5 rounded bg-destructive/10 flex items-center justify-center">
                <TrendingDown size={12} className="text-destructive" />
             </div>
             <span className="text-[10px] font-black text-destructive uppercase tracking-widest">Perdedores</span>
          </div>
          {losers.slice(0, 3).map((coin, idx) => (
            <div key={coin.symbol} className="flex items-center justify-between group cursor-pointer hover:bg-white/[0.02] p-2 rounded-lg transition-colors">
              <div className="flex items-center gap-3">
                <span className="text-[10px] font-bold text-muted-foreground/40">{idx + 1}</span>
                <div className="w-6 h-6 rounded-full bg-destructive/20 flex items-center justify-center border border-destructive/30">
                   <span className="text-[9px] font-black">{coin.symbol[0]}</span>
                </div>
                <span className="text-xs font-black text-foreground/90">{coin.symbol}</span>
              </div>
              <span className="text-[11px] font-black text-destructive">-{Math.abs(coin.change).toFixed(2)}%</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
