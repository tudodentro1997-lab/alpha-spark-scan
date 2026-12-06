import React, { useState, useEffect } from 'react';
import { 
  History, TrendingUp, TrendingDown, Clock, 
  Activity, Database, Download, BarChart2, PieChart, Percent, Target, Trash2
} from 'lucide-react';
import { toast } from 'sonner';
import { formatCurrency } from '@/lib/crypto-data';
import { authFetch } from '@/lib/exchange-hub-api';
import { cn } from '@/lib/utils';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

interface PerformanceMetrics {
  winRate: number;
  wins: number;
  losses: number;
  totalPnl: number;
  profitFactor: number;
  mathExpectancy: number;
  totalTrades: number;
  avgWin: number;
  avgLoss: number;
}

interface PerformanceTrade {
  tradeId: string;
  exitTime: string;
  symbol: string;
  side: string;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  pnl: number;
  pnlPercentage: number;
  exitType: string;
  isManualTrade?: boolean;
}

export const NexusHistory = () => {
  const [activeTab, setActiveTab] = useState<'overview' | 'history'>('overview');
  const [metrics, setMetrics] = useState<PerformanceMetrics>(null);
  const [equityData, setEquityData] = useState<Array<{ date: string; equity: number }>>([]);
  const [trades, setTrades] = useState<PerformanceTrade[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [metricsRes, equityRes, historyRes] = await Promise.all([
        authFetch('/api/performance/metrics'),
        authFetch('/api/performance/equity-curve'),
        authFetch('/api/performance/history')
      ]);

      const metricsData = await metricsRes.json();
      const equityData = await equityRes.json();
      const historyData = await historyRes.json();

      if (metricsData.success) setMetrics(metricsData.data);
      if (equityData.success) setEquityData(equityData.data);
      if (historyData.success) setTrades(historyData.data);
    } catch (err) {
      console.error("Erro ao buscar performance:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const exportToCSV = () => {
    if (!trades || trades.length === 0) return;
    const headers = ['Data', 'Par', 'Lado', 'Preço Entrada', 'Preço Saída', 'Qtd', 'PnL ($)', 'PnL (%)', 'Tipo Saída', 'Origem'];
    const csvRows = [headers.join(',')];

    trades.forEach(t => {
      const row = [
        new Date(t.exitTime).toLocaleString('pt-BR').replace(',', ''),
        t.symbol,
        t.side,
        t.entryPrice,
        t.exitPrice,
        t.quantity,
        t.pnl.toFixed(4),
        t.pnlPercentage.toFixed(2),
        t.exitType,
        t.isManualTrade ? 'Manual' : 'Bot'
      ];
      csvRows.push(row.join(','));
    });

    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('hidden', '');
    a.setAttribute('href', url);
    a.setAttribute('download', `trade_history_${new Date().getTime()}.csv`);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };
  
  const handleResetHistory = async () => {
    if (!window.confirm('🚨 VOCÊ TEM CERTEZA? Isso apagará TODO o histórico de trades permanentemente.')) return;
    
    try {
      const res = await authFetch('/api/performance/reset-history', {
        method: 'DELETE'
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Histórico resetado com sucesso!');
        fetchData();
      } else {
        toast.error('Falha ao resetar histórico.');
      }
    } catch (err) {
      console.error(err);
      toast.error('Erro de conexão ao tentar resetar.');
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-20 space-y-4">
        <div className="w-16 h-16 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
        <p className="text-white/40 font-black uppercase tracking-widest text-[10px]">Calculando performance institucional...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 max-w-none w-full pb-20">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 px-4">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 rounded-lg bg-primary/20 text-primary">
              <Database size={20} />
            </div>
            <span className="text-[10px] font-black uppercase tracking-[0.3em] text-primary">Performance Dashboard</span>
          </div>
          <h2 className="text-4xl font-black uppercase tracking-tighter leading-none">Nexus Analytics</h2>
          <p className="text-white/40 text-[10px] font-bold uppercase tracking-widest mt-2">Métricas de Performance Real integradas via API</p>
        </div>
        
        <div className="flex items-center gap-2">
          <button 
            onClick={() => setActiveTab('overview')}
            className={cn(
              "px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all",
              activeTab === 'overview' ? "bg-primary text-black" : "bg-white/5 hover:bg-white/10"
            )}
          >
            Overview
          </button>
          <button 
            onClick={() => setActiveTab('history')}
            className={cn(
              "px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all",
              activeTab === 'history' ? "bg-primary text-black" : "bg-white/5 hover:bg-white/10"
            )}
          >
            Histórico Real
          </button>
          <button 
            onClick={fetchData}
            className="p-2.5 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 transition-all flex items-center justify-center group ml-2"
          >
            <Clock size={16} className="text-primary group-hover:rotate-180 transition-transform duration-500" />
          </button>
        </div>
      </div>

      {activeTab === 'overview' && metrics && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4 px-4">
            <div className="glass-premium p-6 border border-white/5 relative overflow-hidden">
              <div className="absolute top-0 right-0 p-4 opacity-10">
                <Percent size={40} />
              </div>
              <p className="text-[10px] font-black text-white/40 uppercase tracking-widest mb-2">Win Rate</p>
              <p className={cn("text-3xl font-black number-mono", metrics.winRate >= 50 ? "text-primary" : "text-accent")}>
                {metrics.winRate.toFixed(1)}%
              </p>
              <p className="text-xs text-white/30 mt-1">{metrics.wins} W / {metrics.losses} L</p>
            </div>
            
            <div className="glass-premium p-6 border border-white/5 relative overflow-hidden">
              <div className="absolute top-0 right-0 p-4 opacity-10">
                <Activity size={40} />
              </div>
              <p className="text-[10px] font-black text-white/40 uppercase tracking-widest mb-2">PnL Total</p>
              <p className={cn("text-3xl font-black number-mono", metrics.totalPnl >= 0 ? "text-primary" : "text-accent")}>
                ${metrics.totalPnl.toFixed(2)}
              </p>
              <p className="text-xs text-white/30 mt-1">Líquido Realizado</p>
            </div>

            <div className="glass-premium p-6 border border-white/5 relative overflow-hidden">
              <div className="absolute top-0 right-0 p-4 opacity-10">
                <BarChart2 size={40} />
              </div>
              <p className="text-[10px] font-black text-white/40 uppercase tracking-widest mb-2">Profit Factor</p>
              <p className="text-3xl font-black number-mono text-white">
                {metrics.profitFactor.toFixed(2)}
              </p>
              <p className="text-xs text-white/30 mt-1">Bruto Ganho / Bruto Perdido</p>
            </div>

            <div className="glass-premium p-6 border border-white/5 relative overflow-hidden">
              <div className="absolute top-0 right-0 p-4 opacity-10">
                <Target size={40} />
              </div>
              <p className="text-[10px] font-black text-white/40 uppercase tracking-widest mb-2">Expectativa</p>
              <p className={cn("text-3xl font-black number-mono", metrics.mathExpectancy >= 0 ? "text-primary" : "text-accent")}>
                ${metrics.mathExpectancy.toFixed(2)}
              </p>
              <p className="text-xs text-white/30 mt-1">Por Operação</p>
            </div>

            <div className="glass-premium p-6 border border-white/5 relative overflow-hidden col-span-2 md:col-span-4 lg:col-span-1">
              <p className="text-[10px] font-black text-white/40 uppercase tracking-widest mb-2">Total de Operações</p>
              <p className="text-3xl font-black number-mono text-white">
                {metrics.totalTrades}
              </p>
              <div className="flex gap-4 mt-2">
                 <p className="text-xs text-primary">{formatCurrency(metrics.avgWin)}/w</p>
                 <p className="text-xs text-accent">{formatCurrency(metrics.avgLoss)}/l</p>
              </div>
            </div>
          </div>

          {/* Equity Curve Chart */}
          <div className="px-4">
            <div className="glass-premium p-6 border border-white/5">
              <h3 className="text-sm font-black uppercase tracking-widest mb-6 flex items-center gap-2">
                <TrendingUp size={16} className="text-primary" /> Curva de Capital (PnL Acumulado)
              </h3>
              <div className="h-[400px] w-full">
                {equityData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={equityData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="colorPnl" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#00FF9C" stopOpacity={0.3}/>
                          <stop offset="95%" stopColor="#00FF9C" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
                      <XAxis 
                        dataKey="date" 
                        tickFormatter={(val) => new Date(val).toLocaleDateString('pt-BR', { month: 'short', day: 'numeric' })}
                        stroke="#ffffff30"
                        fontSize={10}
                        tickMargin={10}
                      />
                      <YAxis 
                        stroke="#ffffff30" 
                        fontSize={10}
                        tickFormatter={(val) => `$${val}`}
                        domain={['auto', 'auto']}
                      />
                      <Tooltip 
                        contentStyle={{ backgroundColor: '#000000ef', borderColor: '#ffffff20', borderRadius: '8px' }}
                        itemStyle={{ color: '#fff', fontSize: '12px' }}
                        labelStyle={{ color: '#ffffff80', fontSize: '10px', marginBottom: '4px' }}
                        formatter={(value: number) => [`$${value.toFixed(2)}`, 'PnL Acumulado']}
                        labelFormatter={(label) => new Date(label).toLocaleString('pt-BR')}
                      />
                      <Area type="monotone" dataKey="pnl" stroke="#00FF9C" fillOpacity={1} fill="url(#colorPnl)" />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex items-center justify-center h-full text-white/20 text-sm font-bold uppercase">
                    Aguardando dados suficientes para gerar a curva
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'history' && (
        <div className="px-4">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-sm font-black uppercase tracking-widest text-white/50">Registro Completo de Operações</h3>
            <div className="flex items-center gap-2">
              <button 
                onClick={handleResetHistory}
                className="flex items-center gap-2 px-4 py-2 bg-accent/10 border border-accent/20 rounded-xl hover:bg-accent/20 transition-colors text-[10px] font-black uppercase text-accent"
              >
                <Trash2 size={14} /> Resetar Histórico
              </button>
              <button 
                onClick={exportToCSV}
                className="flex items-center gap-2 px-4 py-2 bg-white/5 border border-white/10 rounded-xl hover:bg-white/10 transition-colors text-[10px] font-black uppercase"
              >
                <Download size={14} /> Exportar CSV
              </button>
            </div>
          </div>

          <div className="glass-premium rounded-2xl border border-white/5 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-white/5 text-[10px] uppercase font-black tracking-widest text-white/50">
                    <th className="p-4 border-b border-white/5 whitespace-nowrap">Data / Hora</th>
                    <th className="p-4 border-b border-white/5">Ativo</th>
                    <th className="p-4 border-b border-white/5">Lado</th>
                    <th className="p-4 border-b border-white/5 text-right">Entrada</th>
                    <th className="p-4 border-b border-white/5 text-right">Saída</th>
                    <th className="p-4 border-b border-white/5 text-center">Saída Por</th>
                    <th className="p-4 border-b border-white/5 text-right">PnL Real ($)</th>
                  </tr>
                </thead>
                <tbody>
                  {trades.length > 0 ? trades.map((trade) => (
                    <tr key={trade.tradeId} className="border-b border-white/5 hover:bg-white/[0.02] transition-colors group">
                      <td className="p-4 text-xs text-white/70 whitespace-nowrap">
                        {new Date(trade.exitTime).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                      </td>
                      <td className="p-4 font-bold text-white">{trade.symbol}</td>
                      <td className="p-4">
                        <span className={cn(
                          "px-2 py-1 rounded text-[10px] font-black uppercase",
                          trade.side === 'LONG' ? "bg-primary/10 text-primary" : "bg-accent/10 text-accent"
                        )}>
                          {trade.side}
                        </span>
                      </td>
                      <td className="p-4 text-right font-mono text-sm">{formatCurrency(trade.entryPrice)}</td>
                      <td className="p-4 text-right font-mono text-sm">{formatCurrency(trade.exitPrice)}</td>
                      <td className="p-4 text-center">
                        <span className={cn(
                          "px-2 py-1 border rounded text-[10px] font-black uppercase",
                          trade.exitType === 'TP' ? "border-primary text-primary" : 
                          trade.exitType === 'SL' ? "border-accent text-accent" : 
                          "border-white/20 text-white/50"
                        )}>
                          {trade.exitType}
                        </span>
                        {trade.isManualTrade && (
                          <span className="block text-[8px] text-white/30 uppercase mt-1">Manual</span>
                        )}
                      </td>
                      <td className="p-4 text-right font-black font-mono">
                        <span className={trade.pnl >= 0 ? "text-primary" : "text-accent"}>
                          {trade.pnl > 0 ? '+' : ''}{trade.pnl.toFixed(2)}
                        </span>
                        <span className="block text-[10px] text-white/30 font-normal mt-0.5">
                          {trade.pnlPercentage.toFixed(2)}%
                        </span>
                      </td>
                    </tr>
                  )) : (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-white/30 text-xs font-bold uppercase">
                        Nenhum trade fechado registrado até o momento.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
