import React, { useState, useEffect } from 'react';
import { 
  History, TrendingUp, TrendingDown, Clock, Info, 
  Shield, Target, BrainCircuit, Zap, BarChart3,
  ExternalLink, ChevronRight, Activity, Database
} from 'lucide-react';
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
        <div className="w-16 h-16 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
        <p className="text-white/40 font-black uppercase tracking-widest text-[10px]">Consultando registros institucionais...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 max-w-5xl mx-auto pb-20">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 px-4">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 rounded-lg bg-primary/20 text-primary">
              <Database size={20} />
            </div>
            <span className="text-[10px] font-black uppercase tracking-[0.3em] text-primary">Audit Log</span>
          </div>
          <h2 className="text-4xl font-black uppercase tracking-tighter leading-none">Bebel History</h2>
          <p className="text-white/40 text-[10px] font-bold uppercase tracking-widest mt-2">Transparência total em cada execução automatizada</p>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="text-right hidden md:block">
            <p className="text-[10px] font-black text-white/30 uppercase">Total Operações</p>
            <p className="text-xl font-black number-mono">{trades.length}</p>
          </div>
          <button 
            onClick={fetchHistory}
            className="p-3 rounded-2xl bg-white/5 border border-white/10 hover:bg-white/10 transition-all flex items-center gap-2 group"
          >
            <Clock size={18} className="text-primary group-hover:rotate-180 transition-transform duration-500" />
            <span className="text-[10px] font-black uppercase hidden sm:inline">Sincronizar</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 px-2">
        {trades.length > 0 ? trades.map((trade) => (
          <div key={trade._id} className="relative overflow-hidden group">
            {/* Linha de Tendência Lateral */}
            <div className={cn(
              "absolute left-0 top-0 bottom-0 w-1.5 z-10",
              trade.type === 'LONG' ? "bg-primary shadow-[0_0_15px_rgba(0,255,156,0.5)]" : "bg-accent shadow-[0_0_15px_rgba(255,41,117,0.5)]"
            )} />

            <div className="glass-premium p-8 border border-white/5 hover:border-white/20 transition-all ml-1 bg-gradient-to-r from-white/[0.02] to-transparent">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8">
                
                {/* Cabeçalho do Card */}
                <div className="flex items-center gap-6">
                  <div className={cn(
                    "w-16 h-16 rounded-3xl flex items-center justify-center shadow-2xl relative",
                    trade.type === 'LONG' ? "bg-primary/10 text-primary" : "bg-accent/10 text-accent"
                  )}>
                    {trade.type === 'LONG' ? <TrendingUp size={32} /> : <TrendingDown size={32} />}
                    <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-lg bg-black border border-white/10 flex items-center justify-center">
                       <Zap size={12} className={trade.type === 'LONG' ? "text-primary" : "text-accent"} />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center gap-3">
                      <h3 className="text-3xl font-black tracking-tight">{trade.symbol.replace('/USDT', '')}</h3>
                      <div className="flex items-center gap-2">
                        <span className={cn(
                          "text-[9px] font-black px-2 py-0.5 rounded-full border uppercase tracking-tighter",
                          trade.mode === 'REAL' ? "bg-primary text-black border-primary" : "bg-white/5 text-white/40 border-white/10"
                        )}>
                          {trade.mode === 'REAL' ? 'LIVE ACCOUNT' : 'SIMULATION'}
                        </span>
                        <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/30 uppercase tracking-tighter">
                          {trade.side?.toUpperCase()}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <Clock size={10} className="text-white/20" />
                      <p className="text-[10px] text-white/30 font-bold uppercase tracking-widest">
                        {new Date(trade.timestamp).toLocaleString('pt-BR')}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Grid de Métricas */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-8 flex-1 lg:max-w-3xl lg:px-12">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 opacity-30 mb-1">
                      <Activity size={10} />
                      <p className="text-[8px] font-black uppercase tracking-widest">Entrada</p>
                    </div>
                    <p className="text-lg font-black number-mono">{formatCurrency(trade.entryPrice)}</p>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 opacity-30 mb-1">
                      <Shield size={10} />
                      <p className="text-[8px] font-black uppercase tracking-widest">Stop Loss</p>
                    </div>
                    <p className="text-lg font-black number-mono text-accent/80">
                      {trade.stopLoss ? formatCurrency(trade.stopLoss) : 'N/D'}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 opacity-30 mb-1">
                      <Target size={10} />
                      <p className="text-[8px] font-black uppercase tracking-widest">Alvo Principal</p>
                    </div>
                    <p className="text-lg font-black number-mono text-primary/80">
                      {trade.takeProfit ? formatCurrency(trade.takeProfit) : 'N/D'}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 opacity-30 mb-1">
                      <BrainCircuit size={10} />
                      <p className="text-[8px] font-black uppercase tracking-widest">Elite Score</p>
                    </div>
                    <div className="flex items-center gap-2">
                       <p className="text-lg font-black number-mono">{trade.score}/10</p>
                       <div className="h-1.5 w-12 bg-white/5 rounded-full overflow-hidden">
                          <div 
                            className="h-full bg-primary" 
                            style={{ width: `${(trade.score / 10) * 100}%` }}
                          />
                       </div>
                    </div>
                  </div>
                </div>

                {/* Status Badge */}
                <div className="flex lg:flex-col items-center lg:items-end justify-between gap-4">
                  <div className={cn(
                    "px-6 py-3 rounded-2xl text-[10px] font-black uppercase tracking-[0.2em] border",
                    trade.status === 'OPEN' 
                      ? "bg-primary/5 text-primary border-primary/20 animate-pulse" 
                      : "bg-white/5 text-white/20 border-white/10"
                  )}>
                    {trade.status === 'OPEN' ? '🟢 Operação Ativa' : '⚪ Arquivado'}
                  </div>
                  {trade.orderId && (
                    <div className="flex items-center gap-1 text-[8px] font-mono text-white/20">
                      ID: {trade.orderId.slice(-8)}
                    </div>
                  )}
                </div>
              </div>

              {/* Racional Detalhado - O Diferencial */}
              <div className="mt-8 pt-8 border-t border-white/5 relative">
                <div className="absolute top-0 left-0 w-8 h-[1px] bg-primary/40" />
                
                <div className="flex flex-col md:flex-row gap-6">
                  <div className="w-full md:w-48 shrink-0">
                    <div className="flex items-center gap-2 mb-2">
                      <BrainCircuit size={14} className="text-primary" />
                      <p className="text-[10px] font-black text-white/40 uppercase tracking-[0.2em]">Racional IA</p>
                    </div>
                    <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/5">
                       <p className="text-[10px] font-bold text-white/60 leading-tight">
                         Análise Smart Money detectada pelo motor Alpha Spark.
                       </p>
                    </div>
                  </div>

                  <div className="flex-1 space-y-4">
                    <div className="p-6 rounded-[32px] bg-black/40 border border-white/5 relative overflow-hidden group/rationale">
                      <div className="absolute top-0 right-0 p-4 opacity-0 group-hover/rationale:opacity-100 transition-opacity">
                         <BarChart3 size={14} className="text-white/20" />
                      </div>
                      
                      <p className="text-sm text-white/90 leading-relaxed font-medium">
                        <span className="text-primary font-black mr-2">CONTEXTO:</span>
                        {trade.reason || 'Sinal institucional baseado em confluência SMC e fluxo de volume.'}
                      </p>
                      
                      {/* Tags de Confluência Extras baseadas no texto */}
                      <div className="flex flex-wrap gap-2 mt-4">
                        {trade.reason?.includes('BOS') && <span className="px-2 py-1 rounded-lg bg-primary/10 text-primary text-[8px] font-black uppercase">Structure Break</span>}
                        {trade.reason?.includes('Order Block') && <span className="px-2 py-1 rounded-lg bg-amber-500/10 text-amber-500 text-[8px] font-black uppercase">OB Interest</span>}
                        {trade.reason?.includes('Liquidez') && <span className="px-2 py-1 rounded-lg bg-blue-500/10 text-blue-500 text-[8px] font-black uppercase">Liq Sweep</span>}
                        <span className="px-2 py-1 rounded-lg bg-white/5 text-white/30 text-[8px] font-black uppercase">H1 Timeframe</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )) : (
          <div className="glass-premium p-24 text-center space-y-6">
             <div className="w-20 h-20 rounded-[32px] bg-white/5 border border-white/10 flex items-center justify-center mx-auto">
                <History size={40} className="text-white/10" />
             </div>
             <div>
               <h4 className="text-xl font-black uppercase tracking-tight">Vigilância em Curso</h4>
               <p className="text-white/30 text-xs mt-2 max-w-sm mx-auto leading-relaxed">
                 A Bebel está monitorando o fluxo institucional. Nenhuma operação executada nas últimas 24h atendeu aos critérios de elite.
               </p>
             </div>
             <button onClick={fetchHistory} className="text-primary text-[10px] font-black uppercase tracking-widest hover:underline">
               Verificar Novamente
             </button>
          </div>
        )}
      </div>
    </div>
  );
};
