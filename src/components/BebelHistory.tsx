import React, { useState, useEffect } from 'react';
import { History, TrendingUp, TrendingDown, Clock, Info, Shield, Target } from 'lucide-react';
import { formatCurrency } from '@/lib/crypto-data';
import { cn } from '@/lib/utils';

export const BebelHistory = () => {
  const [trades, setTrades] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchHistory = async () => {
    try {
      const response = await fetch(`${window.location.origin}/api/bot/history`);
      const data = await response.json();
      if (data.success) {
        setTrades(data.trades);
      }
    } catch (err) {
      console.error("Erro ao buscar histórico:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
    const interval = setInterval(fetchHistory, 30000); // Atualiza a cada 30s
    return () => clearInterval(interval);
  }, []);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-20 space-y-4">
        <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin" />
        <p className="text-white/40 font-black uppercase tracking-widest text-xs">Acessando registros da Bebel...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-black uppercase tracking-tighter">Histórico de Operações</h2>
          <p className="text-white/40 text-xs font-bold uppercase tracking-widest mt-1">Registros permanentes da Bebel no MongoDB</p>
        </div>
        <button 
          onClick={fetchHistory}
          className="p-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 transition-all"
        >
          <Clock size={18} className="text-primary" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {trades.length > 0 ? trades.map((trade) => (
          <div key={trade._id} className="glass-premium p-6 border border-white/5 hover:border-white/20 transition-all group">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              {/* Ativo e Tipo */}
              <div className="flex items-center gap-4">
                <div className={cn(
                  "w-12 h-12 rounded-2xl flex items-center justify-center shadow-lg",
                  trade.type === 'LONG' ? "bg-success/20 text-success shadow-success/10" : "bg-destructive/20 text-destructive shadow-destructive/10"
                )}>
                  {trade.type === 'LONG' ? <TrendingUp size={24} /> : <TrendingDown size={24} />}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-xl font-black">{trade.symbol}</h3>
                    <span className={cn(
                      "text-[10px] font-black px-2 py-0.5 rounded border uppercase tracking-widest",
                      trade.mode === 'REAL' ? "bg-amber-500/10 text-amber-400 border-amber-500/20" : "bg-white/5 text-white/40 border-white/10"
                    )}>
                      {trade.mode}
                    </span>
                  </div>
                  <p className="text-[10px] text-white/40 font-bold uppercase tracking-widest mt-1">
                    {new Date(trade.timestamp).toLocaleString()}
                  </p>
                </div>
              </div>

              {/* Detalhes do Trade */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-8 flex-1 md:max-w-2xl px-0 md:px-8">
                <div>
                  <p className="text-[9px] font-black text-white/30 uppercase mb-1">Entrada</p>
                  <p className="text-sm font-bold number-mono">{formatCurrency(trade.entryPrice)}</p>
                </div>
                <div>
                  <p className="text-[9px] font-black text-white/30 uppercase mb-1">Proteção (SL)</p>
                  <p className="text-sm font-bold number-mono text-destructive">{trade.stopLoss ? formatCurrency(trade.stopLoss) : 'N/D'}</p>
                </div>
                <div>
                  <p className="text-[9px] font-black text-white/30 uppercase mb-1">Alvo (TP)</p>
                  <p className="text-sm font-bold number-mono text-success">{trade.takeProfit ? formatCurrency(trade.takeProfit) : 'N/D'}</p>
                </div>
                <div>
                  <p className="text-[9px] font-black text-white/30 uppercase mb-1">Confiança</p>
                  <p className="text-sm font-bold number-mono">{trade.score}%</p>
                </div>
              </div>

              {/* Status e Ação */}
              <div className="flex items-center gap-3">
                 <div className={cn(
                   "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border",
                   trade.status === 'OPEN' ? "bg-primary/10 text-primary border-primary/20 animate-pulse" : "bg-white/5 text-white/30 border-white/10"
                 )}>
                   {trade.status === 'OPEN' ? '🟢 Em Aberto' : '⚪ Finalizado'}
                 </div>
              </div>
            </div>

            {/* Motivo da Entrada (A "Melhoria") */}
            <div className="mt-6 pt-6 border-t border-white/5">
              <div className="flex items-start gap-3">
                <Info size={16} className="text-primary shrink-0 mt-0.5" />
                <div>
                  <p className="text-[10px] font-black text-white/40 uppercase tracking-[0.2em] mb-1">Racional da Bebel</p>
                  <p className="text-xs text-white/70 leading-relaxed italic">
                    "{trade.reason}"
                  </p>
                </div>
              </div>
            </div>
          </div>
        )) : (
          <div className="glass-premium p-20 text-center space-y-4">
             <History size={48} className="text-white/10 mx-auto" />
             <div>
               <p className="text-lg font-black uppercase">Nenhuma operação registrada</p>
               <p className="text-white/30 text-xs mt-1">A Bebel está aguardando o próximo sinal de elite para entrar.</p>
             </div>
          </div>
        )}
      </div>
    </div>
  );
};
