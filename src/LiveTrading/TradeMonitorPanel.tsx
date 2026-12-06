import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, RefreshCw, ShieldCheck } from 'lucide-react';
import { cn } from '../lib/utils';
import { authFetch, getApiBaseUrl } from '../lib/exchange-hub-api';
import { formatAssetPrice } from '../lib/price-format';
import { getUserFacingDecisionReason, getUserFacingErrorMessage } from '../lib/public-messages';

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

const publicTradeState = (state?: string) => {
  const labels: Record<string, string> = {
    FORTE: 'Estrutura favorável no momento',
    SAUDAVEL: 'Estrutura preservada',
    ENFRAQUECENDO: 'Atenção: estrutura perdendo força',
    'ALTO RISCO': 'Risco elevado',
    'REVERSAO PROVAVEL': 'Sinais de possível reversão',
    'DADOS INSUFICIENTES': 'Aguardando dados suficientes',
  };
  const normalized = String(state || '').trim().toUpperCase();
  return labels[normalized] || 'Acompanhamento em andamento';
};

const formatPrice = (value?: number) => {
  const n = Number(value || 0);
  if (!Number.isFinite(n) || n === 0) return '--';
  return formatAssetPrice(n);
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
          throw new Error(data.error || 'Falha ao atualizar o acompanhamento.');
        }
        if (active) {
          setTrades(Array.isArray(data.trades) ? data.trades : []);
          setError(null);
        }
      } catch (err: unknown) {
        if (active) setError(getUserFacingErrorMessage(err, 'Não foi possível atualizar o acompanhamento agora.'));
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
        setError(getUserFacingErrorMessage(data.error, 'Não foi possível atualizar a gestão de risco.'));
      }
    } catch (err) {
      setError(getUserFacingErrorMessage(err, 'Não foi possível atualizar a gestão de risco agora.'));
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
            Acompanhamento de operações
          </h3>
        </div>
        <div className="flex shrink-0 items-center gap-2 text-[9px] font-bold uppercase tracking-widest text-white/35">
          <RefreshCw size={12} className={cn(loading && "animate-spin")} />
          Atualização automática
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-400/20 bg-red-500/10 p-3 text-[11px] font-semibold text-red-200">
          {error}
        </div>
      )}

      {!error && orderedTrades.length === 0 && (
        <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4 text-[11px] font-semibold text-white/45">
          {loading ? 'Carregando acompanhamento...' : 'Nenhuma operação aberta para acompanhar.'}
        </div>
      )}

      <div className="space-y-3">
        {orderedTrades.map((trade) => {
          const monitor = trade.monitor || {};
          const state = publicTradeState(monitor.state);
          const reason = getUserFacingDecisionReason(
            monitor.protectionReason || monitor.summary,
            'Acompanhe o preço e respeite o stop definido no plano.'
          );
          const topSignals = (monitor.reversalSignals?.length ? monitor.reversalSignals : monitor.continuationSignals || []).slice(0, 3);
          const currentPrice = Number(monitor.currentPrice);
          const rMultiple = Number(monitor.rMultiple);

          return (
            <article key={trade.id} className="rounded-lg border border-white/10 bg-white/[0.04] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={cn(
                      "rounded-md px-2 py-1 text-[9px] font-black uppercase tracking-widest",
                      trade.type === 'LONG' ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-300"
                    )}>
                      {trade.type === 'LONG' ? 'Compra' : 'Venda'}
                    </span>
                    <span className="truncate font-mono text-xs font-black text-white">{trade.symbol}</span>
                    {trade.isManual && (
                      <span className="rounded bg-indigo-500/15 text-indigo-300 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-widest animate-pulse shrink-0">
                        Manual
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[10px] font-semibold uppercase tracking-widest text-white/35">
                    {trade.mode === 'REAL' ? 'Conta real' : 'Simulação'} | Entrada {formatPrice(trade.entryPrice)} | Stop loss {formatPrice(trade.stopLoss)}
                  </p>
                  <p className="mt-1 text-[10px] font-semibold uppercase tracking-widest text-white/25">
                    Alvo 1 {formatPrice(trade.takeProfit)} | Alvo 2 {formatPrice(trade.takeProfit2)} | Alvo 3 {formatPrice(trade.takeProfit3)}
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <div className={metricClass}>
                  <p className="text-[9px] font-black uppercase tracking-widest text-white/35">Preço atual</p>
                  <p className="mt-2 text-sm font-black text-white">{Number.isFinite(currentPrice) ? formatPrice(currentPrice) : 'Aguardando atualização'}</p>
                </div>
                <div className={metricClass}>
                  <p className="text-[9px] font-black uppercase tracking-widest text-white/35">Resultado atual</p>
                  <p className="mt-2 text-sm font-black text-white">{Number.isFinite(rMultiple) ? `${rMultiple >= 0 ? '+' : ''}${rMultiple.toFixed(2)}R` : 'Aguardando atualização'}</p>
                </div>
              </div>

              <div className="mt-3 rounded-lg border border-white/10 bg-black/25 p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[9px] font-black uppercase tracking-widest text-white/35">Leitura da operação</p>
                  <p className={cn("text-[10px] font-black uppercase tracking-widest", /risco|atenção|reversão/i.test(state) ? 'text-amber-300' : 'text-emerald-300')}>{state}</p>
                </div>
                <p className="mt-2 text-[11px] font-semibold leading-relaxed text-white/70">{reason}</p>
              </div>

              {topSignals.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {topSignals.map((item) => (
                    <span key={`${trade.id}-${item.key}`} className="rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-white/45">
                      {getUserFacingDecisionReason(item.label, 'Fator técnico acompanhado')}
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-3 flex items-center justify-between border-t border-white/5 pt-3">
                <div className="flex flex-col">
                  <span className="text-[9px] font-black uppercase tracking-widest text-white/50">
                    Gestão de stop loss pelo Nexus
                  </span>
                  <span className="text-[8px] text-white/30 font-medium">
                    {trade.autoManage !== false ? 'Gestão automática ativa' : 'Somente monitoramento'}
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
