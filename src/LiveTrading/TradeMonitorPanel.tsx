import React, { useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, RefreshCw, ShieldCheck, TrendingUp } from 'lucide-react';
import { cn } from '../lib/utils';
import { authFetch, getApiBaseUrl } from '../lib/exchange-hub-api';

interface MonitorSignal {
  key: string;
  label: string;
  weight: number;
  structural?: boolean;
  timeframe?: string | null;
}

interface TradeMonitor {
  healthScore?: number;
  previousHealthScore?: number | null;
  state?: string;
  reversalProbability?: number;
  continuationProbability?: number;
  trendStrength?: number;
  protectionReason?: string;
  summary?: string;
  categoryScores?: Record<string, number>;
  reversalSignals?: MonitorSignal[];
  continuationSignals?: MonitorSignal[];
  recommendedActions?: string[];
  lastCheckedAt?: string;
  currentPrice?: number;
  rMultiple?: number;
}

interface MonitorTrade {
  id: string;
  symbol: string;
  type: 'LONG' | 'SHORT';
  mode: 'REAL' | 'TEST';
  entryPrice: number;
  stopLoss?: number;
  takeProfit?: number;
  takeProfit2?: number;
  takeProfit3?: number;
  monitorActionCount?: number;
  monitorLastActionAt?: string;
  reentryBlockedUntil?: string;
  monitor?: TradeMonitor;
  isManual?: boolean;
  autoManage?: boolean;
}

interface TradeMonitorPanelProps {
  symbol?: string;
  className?: string;
  compact?: boolean;
}

const pct = (value?: number) => `${Math.round(Number(value || 0))}%`;

const scoreColor = (score: number) => {
  if (score >= 80) return 'text-emerald-300';
  if (score >= 60) return 'text-sky-300';
  if (score >= 40) return 'text-amber-300';
  return 'text-red-300';
};

const barColor = (score: number) => {
  if (score >= 80) return 'bg-emerald-400';
  if (score >= 60) return 'bg-sky-400';
  if (score >= 40) return 'bg-amber-400';
  return 'bg-red-400';
};

const formatPrice = (value?: number) => {
  const n = Number(value || 0);
  if (!Number.isFinite(n) || n === 0) return '--';
  if (n >= 100) return n.toFixed(2);
  if (n >= 1) return n.toFixed(4);
  return n.toFixed(6);
};

const normalizeBase = (symbol?: string) => (
  String(symbol || '')
    .toUpperCase()
    .replace(':USDT', '')
    .replace('/', '')
    .replace('USDT', '')
);

const metricClass = "min-w-0 rounded-lg border border-white/10 bg-white/[0.03] p-3";

export const TradeMonitorPanel: React.FC<TradeMonitorPanelProps> = ({ symbol, className, compact = false }) => {
  const [trades, setTrades] = useState<MonitorTrade[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const fetchStatus = async () => {
      try {
        const response = await authFetch(`${getApiBaseUrl()}/bot/trade-monitor`, {
          headers: { 'Bypass-Tunnel-Reminder': 'true' }
        });
        const data = await response.json();
        if (!response.ok || data.success === false) {
          throw new Error(data.error || 'Falha ao buscar TradeMonitorEngine.');
        }
        if (active) {
          setTrades(Array.isArray(data.trades) ? data.trades : []);
          setError(null);
        }
      } catch (err: any) {
        if (active) setError(err?.message || 'Falha ao buscar TradeMonitorEngine.');
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchStatus();
    const timer = window.setInterval(fetchStatus, 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const orderedTrades = useMemo(() => {
    const selected = normalizeBase(symbol);
    return [...trades].sort((a, b) => {
      const aMatch = normalizeBase(a.symbol) === selected ? 0 : 1;
      const bMatch = normalizeBase(b.symbol) === selected ? 0 : 1;
      return aMatch - bMatch;
    });
  }, [symbol, trades]);

  const handleToggleManagement = async (tradeId: string, currentVal: boolean) => {
    const newVal = !currentVal;
    try {
      const response = await authFetch(`${getApiBaseUrl()}/bot/trades/${tradeId}/toggle-management`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Bypass-Tunnel-Reminder': 'true'
        },
        body: JSON.stringify({ autoManage: newVal })
      });
      const data = await response.json();
      if (response.ok && data.success) {
        setTrades(prevTrades => 
          prevTrades.map(t => t.id === tradeId ? { ...t, autoManage: newVal } : t)
        );
      } else {
        console.error('Falha ao alternar gestão de stops:', data.error);
      }
    } catch (err) {
      console.error('Erro de conexão ao alternar gestão de stops:', err);
    }
  };

  return (
    <section
      className={cn(
        "w-full rounded-lg border border-white/10 bg-[#0B0F14]/95 p-4 text-gray-100 shadow-xl",
        compact ? "space-y-3" : "space-y-4",
        className
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <ShieldCheck size={16} className="shrink-0 text-primary" />
          <h3 className="truncate text-[10px] font-black uppercase tracking-[0.24em] text-white">
            Nexus Trade Monitor
          </h3>
        </div>
        <div className="flex shrink-0 items-center gap-2 text-[9px] font-bold uppercase tracking-widest text-white/35">
          <RefreshCw size={12} className={cn(loading && "animate-spin")} />
          15s
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-400/20 bg-red-500/10 p-3 text-[11px] font-semibold text-red-200">
          {error}
        </div>
      )}

      {!error && orderedTrades.length === 0 && (
        <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4 text-[11px] font-semibold text-white/45">
          {loading ? 'Carregando leitura dos trades...' : 'Nenhum trade aberto monitorado agora.'}
        </div>
      )}

      <div className="space-y-3">
        {orderedTrades.map((trade) => {
          const monitor = trade.monitor || {};
          const score = Number(monitor.healthScore ?? 0);
          const state = monitor.state || 'Aguardando leitura';
          const reversal = Number(monitor.reversalProbability ?? 0);
          const continuation = Number(monitor.continuationProbability ?? 0);
          const trendStrength = Number(monitor.trendStrength ?? 0);
          const reason = monitor.protectionReason || monitor.summary || 'Aguardando primeira leitura do motor.';
          const topSignals = (monitor.reversalSignals?.length ? monitor.reversalSignals : monitor.continuationSignals || []).slice(0, 3);

          return (
            <article key={trade.id} className="rounded-lg border border-white/10 bg-white/[0.04] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={cn(
                      "rounded-md px-2 py-1 text-[9px] font-black uppercase tracking-widest",
                      trade.type === 'LONG' ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-300"
                    )}>
                      {trade.type}
                    </span>
                    <span className="truncate font-mono text-xs font-black text-white">{trade.symbol}</span>
                    {trade.isManual && (
                      <span className="rounded bg-indigo-500/15 text-indigo-300 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-widest animate-pulse shrink-0">
                        MANUAL
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[10px] font-semibold uppercase tracking-widest text-white/35">
                    {trade.mode} | Entrada {formatPrice(trade.entryPrice)} | SL {formatPrice(trade.stopLoss)}
                  </p>
                  <p className="mt-1 text-[10px] font-semibold uppercase tracking-widest text-white/25">
                    TP1 {formatPrice(trade.takeProfit)} | TP2 {formatPrice(trade.takeProfit2)} | TP3 {formatPrice(trade.takeProfit3)}
                  </p>
                </div>
                <div className="text-right">
                  <p className={cn("text-2xl font-black leading-none", scoreColor(score))}>{score || '--'}</p>
                  <p className="mt-1 text-[9px] font-black uppercase tracking-widest text-white/35">Health</p>
                </div>
              </div>

              <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
                <div className={cn("h-full rounded-full transition-all", barColor(score))} style={{ width: `${Math.max(4, score)}%` }} />
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2">
                <div className={metricClass}>
                  <div className="flex items-center gap-1 text-[9px] font-black uppercase tracking-widest text-white/35">
                    <AlertTriangle size={11} /> Reversao
                  </div>
                  <p className={cn("mt-2 text-sm font-black", reversal >= 70 ? "text-red-300" : "text-white")}>{pct(reversal)}</p>
                </div>
                <div className={metricClass}>
                  <div className="flex items-center gap-1 text-[9px] font-black uppercase tracking-widest text-white/35">
                    <TrendingUp size={11} /> Continuacao
                  </div>
                  <p className={cn("mt-2 text-sm font-black", continuation >= 70 ? "text-emerald-300" : "text-white")}>{pct(continuation)}</p>
                </div>
                <div className={metricClass}>
                  <div className="flex items-center gap-1 text-[9px] font-black uppercase tracking-widest text-white/35">
                    <Activity size={11} /> Tendencia
                  </div>
                  <p className="mt-2 text-sm font-black text-white">{pct(trendStrength)}</p>
                </div>
              </div>

              <div className="mt-3 rounded-lg border border-white/10 bg-black/25 p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[9px] font-black uppercase tracking-widest text-white/35">Estado do trade</p>
                  <p className={cn("text-[10px] font-black uppercase tracking-widest", scoreColor(score))}>{state}</p>
                </div>
                <p className="mt-2 text-[11px] font-semibold leading-relaxed text-white/70">{reason}</p>
              </div>

              {topSignals.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {topSignals.map((item) => (
                    <span key={`${trade.id}-${item.key}`} className="rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-white/45">
                      {item.label}
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-3 flex items-center justify-between border-t border-white/5 pt-3">
                <div className="flex flex-col">
                  <span className="text-[9px] font-black uppercase tracking-widest text-white/50">
                    Gestão de Stops pelo Nexus
                  </span>
                  <span className="text-[8px] text-white/30 font-medium">
                    {trade.autoManage !== false ? 'Nexus gerencia ativamente' : 'Nexus apenas monitora'}
                  </span>
                </div>
                <button
                  onClick={() => handleToggleManagement(trade.id, trade.autoManage !== false)}
                  className={cn(
                    "relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full border border-white/10 transition-colors duration-200 ease-in-out focus:outline-none",
                    trade.autoManage !== false ? "bg-primary" : "bg-white/5"
                  )}
                >
                  <span
                    className={cn(
                      "pointer-events-none inline-block h-3 w-3 transform rounded-full bg-black shadow transition duration-200 ease-in-out",
                      trade.autoManage !== false ? "translate-x-3" : "translate-x-0"
                    )}
                  />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
