import React, { useState } from 'react';
import { TrendingUp, TrendingDown, ChevronRight, X, Search } from 'lucide-react';

interface Mover {
  symbol: string;
  change: number;
}

interface GainerLoserListProps {
  gainers: Mover[];
  losers: Mover[];
  onAnalyze?: (symbol: string) => void;
}

// ---- Modal: lista completa ----
const AllMoversModal: React.FC<{
  gainers: Mover[];
  losers: Mover[];
  onClose: () => void;
  onAnalyze?: (symbol: string) => void;
}> = ({ gainers, losers, onClose, onAnalyze }) => {
  const [tab, setTab] = useState<'gainers' | 'losers'>('gainers');
  const [search, setSearch] = useState('');

  const list = tab === 'gainers' ? gainers : losers;
  const filtered = list.filter(c =>
    c.symbol.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(8px)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#0B0F14] border border-white/10 rounded-2xl shadow-2xl overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-white/5">
          <h2 className="text-sm font-black text-white uppercase tracking-widest">
            Principais Movimentações
          </h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-white transition-colors p-1 rounded-lg hover:bg-white/5"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-white/5">
          <button
            onClick={() => setTab('gainers')}
            className={`flex-1 flex items-center justify-center gap-2 py-3 text-[11px] font-black uppercase tracking-widest transition-all ${
              tab === 'gainers'
                ? 'text-primary border-b-2 border-primary'
                : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            <TrendingUp size={12} /> Ganhadores ({gainers.length})
          </button>
          <button
            onClick={() => setTab('losers')}
            className={`flex-1 flex items-center justify-center gap-2 py-3 text-[11px] font-black uppercase tracking-widest transition-all ${
              tab === 'losers'
                ? 'text-destructive border-b-2 border-destructive'
                : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            <TrendingDown size={12} /> Perdedores ({losers.length})
          </button>
        </div>

        {/* Search */}
        <div className="px-4 pt-4">
          <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-xl px-3 py-2">
            <Search size={13} className="text-gray-500" />
            <input
              autoFocus
              type="text"
              placeholder="Buscar símbolo..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="bg-transparent text-xs text-white placeholder-gray-600 outline-none w-full font-mono"
            />
          </div>
        </div>

        {/* List */}
        <div className="overflow-y-auto max-h-80 p-4 space-y-1">
          {filtered.length === 0 ? (
            <p className="text-center text-xs text-gray-600 py-8">Nenhum resultado</p>
          ) : (
            filtered.map((coin, idx) => (
              <div
                key={coin.symbol}
                className="flex items-center justify-between p-3 rounded-xl hover:bg-white/[0.04] transition-colors cursor-pointer group"
              >
                <div className="flex items-center gap-3">
                  <span className="text-[10px] font-bold text-gray-600 w-5 text-right">{idx + 1}</span>
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center border text-[10px] font-black ${
                    tab === 'gainers'
                      ? 'bg-primary/10 border-primary/30 text-primary'
                      : 'bg-destructive/10 border-destructive/30 text-destructive'
                  }`}>
                    {coin.symbol[0]}
                  </div>
                  <span className="text-xs font-black text-white">{coin.symbol}</span>
                </div>
                <div className="flex items-center gap-4">
                  <span className={`text-xs font-black font-mono ${
                    tab === 'gainers' ? 'text-primary' : 'text-destructive'
                  }`}>
                    {tab === 'gainers' ? '+' : '-'}{Math.abs(coin.change).toFixed(2)}%
                  </span>
                  <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      onAnalyze?.(coin.symbol);
                      onClose();
                    }}
                    className="p-1.5 rounded-lg bg-primary/10 border border-primary/20 text-primary hover:bg-primary hover:text-black transition-all"
                    title="Analisar Agora"
                  >
                    <Search size={12} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-white/5 text-center">
          <span className="text-[10px] text-gray-600">
            {filtered.length} de {list.length} ativos
          </span>
        </div>
      </div>
    </div>
  );
};

// ---- Componente principal ----
export const GainerLoserList: React.FC<GainerLoserListProps> = ({ gainers, losers, onAnalyze }) => {
  const [showAll, setShowAll] = useState(false);

  return (
    <>
      <div className="glass-premium p-6">
        <div className="flex items-center justify-between mb-6 border-b border-white/5 pb-4">
          <div className="flex items-center gap-2">
            <TrendingUp size={16} className="text-primary" />
            <h3 className="text-[11px] font-black text-muted-foreground uppercase tracking-[0.2em]">Principais Movimentações</h3>
          </div>
          <button
            onClick={() => setShowAll(true)}
            className="text-[10px] font-black text-primary hover:text-primary/80 uppercase tracking-widest flex items-center gap-1 transition-colors hover:gap-2"
          >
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
            {gainers.slice(0, 5).map((coin, idx) => (
                <div 
                  key={coin.symbol}
                  className="flex items-center justify-between group cursor-pointer hover:bg-white/[0.02] p-2 rounded-lg transition-colors"
                  onClick={() => onAnalyze?.(coin.symbol)}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-[10px] font-bold text-muted-foreground/40">{idx + 1}</span>
                    <div className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center border border-primary/30">
                       <span className="text-[9px] font-black">{coin.symbol[0]}</span>
                    </div>
                    <span className="text-xs font-black text-foreground/90">{coin.symbol}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] font-black text-primary">+{coin.change.toFixed(2)}%</span>
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        onAnalyze?.(coin.symbol);
                      }}
                      className="md:opacity-0 md:group-hover:opacity-100 opacity-100 p-1.5 rounded-lg bg-primary/10 border border-primary/20 text-primary hover:bg-primary hover:text-black transition-all"
                    >
                      <Search size={10} />
                    </button>
                  </div>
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
            {losers.slice(0, 5).map((coin, idx) => (
                <div 
                  key={coin.symbol}
                  className="flex items-center justify-between group cursor-pointer hover:bg-white/[0.02] p-2 rounded-lg transition-colors"
                  onClick={() => onAnalyze?.(coin.symbol)}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-[10px] font-bold text-muted-foreground/40">{idx + 1}</span>
                    <div className="w-6 h-6 rounded-full bg-destructive/20 flex items-center justify-center border border-destructive/30">
                       <span className="text-[9px] font-black">{coin.symbol[0]}</span>
                    </div>
                    <span className="text-xs font-black text-foreground/90">{coin.symbol}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] font-black text-destructive">-{Math.abs(coin.change).toFixed(2)}%</span>
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        onAnalyze?.(coin.symbol);
                      }}
                      className="md:opacity-0 md:group-hover:opacity-100 opacity-100 p-1.5 rounded-lg bg-primary/10 border border-primary/20 text-primary hover:bg-primary hover:text-black transition-all"
                    >
                      <Search size={10} />
                    </button>
                  </div>
                </div>
            ))}
          </div>
        </div>
      </div>

      {showAll && (
        <AllMoversModal
          gainers={gainers}
          losers={losers}
          onClose={() => setShowAll(false)}
          onAnalyze={onAnalyze}
        />
      )}
    </>
  );
};
