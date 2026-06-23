import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, BarChart3, Clock, Database, Percent, RefreshCw, Target, TrendingDown, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';
import { authFetch, getApiBaseUrl } from '@/lib/exchange-hub-api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

type SimTrade = {
  _id?: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  takeProfit1?: number;
  takeProfit2?: number;
  takeProfit3?: number;
  signalScore?: number;
  strategyType?: string;
  timeframe?: string;
  openedAt?: string;
  closedAt?: string | null;
  exitPrice?: number | null;
  pnlPercent?: number | null;
  status: 'OPEN' | 'FECHADO_TP' | 'FECHADO_STOP' | 'CANCELLED';
  closeReason?: string | null;
  signalReason?: string;
};

type SimSummary = {
  totalTrades: number;
  closedTrades: number;
  openTrades: number;
  wins: number;
  losses: number;
  winRate: number;
  totalPnlPercent: number;
  bestTrade?: string | null;
  worstTrade?: string | null;
  maxWinStreak: number;
  maxLossStreak: number;
  byAsset?: Record<string, { total: number; closed: number; wins: number; losses: number; winRate: number; pnlPercent: number }>;
  byStrategy?: Record<string, { total: number; closed: number; wins: number; losses: number; winRate: number; pnlPercent: number }>;
  byTimeframe?: Record<string, { total: number; closed: number; wins: number; losses: number; winRate: number; pnlPercent: number }>;
  byScore?: Record<string, { total: number; closed: number; wins: number; losses: number; winRate: number; pnlPercent: number }>;
  equityCurve?: Array<{ timestamp: string; symbol: string; pnlPercent: number; cumulativePnlPercent: number }>;
};

type SimPayload = {
  success: boolean;
  date: string;
  sourceGroup: string;
  current: SimSummary;
  trades: SimTrade[];
  history?: Array<SimSummary & { date: string; sourceGroup: string }>;
};

const fmt = (value?: number | null, digits = 2) => (
  typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '--'
);

const fmtPct = (value?: number | null) => `${fmt(value, 2)}%`;

const statusLabel = (status: SimTrade['status']) => {
  if (status === 'OPEN') return 'Aberto';
  if (status === 'FECHADO_TP') return 'TP';
  if (status === 'FECHADO_STOP') return 'Stop';
  return 'Cancelado';
};

const statusTone = (status: SimTrade['status']) => {
  if (status === 'FECHADO_TP') return 'border-primary/25 bg-primary/10 text-primary';
  if (status === 'FECHADO_STOP') return 'border-red-400/25 bg-red-500/10 text-red-200';
  if (status === 'OPEN') return 'border-cyan-300/25 bg-cyan-400/10 text-cyan-200';
  return 'border-white/10 bg-white/5 text-white/50';
};

const Stat = ({
  label,
  value,
  detail,
  icon: Icon,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  detail?: string;
  icon: React.ElementType;
  tone?: 'green' | 'red' | 'cyan' | 'amber' | 'neutral';
}) => {
  const color = {
    green: 'text-primary',
    red: 'text-red-200',
    cyan: 'text-cyan-200',
    amber: 'text-amber-200',
    neutral: 'text-white',
  }[tone];

  return (
    <div className="rounded-lg border border-white/10 bg-black/20 p-4">
      <div className="mb-3 flex items-center justify-between">
        <Icon size={17} className={color} />
        <span className="text-[10px] font-black uppercase tracking-[0.18em] text-white/35">{label}</span>
      </div>
      <p className={cn('font-mono text-2xl font-black', color)}>{value}</p>
      {detail && <p className="mt-1 text-xs text-white/35">{detail}</p>}
    </div>
  );
};

function SmallBreakdown({
  title,
  items,
}: {
  title: string;
  items?: Record<string, { total: number; closed: number; wins: number; losses: number; winRate: number; pnlPercent: number }>;
}) {
  const rows = useMemo(() => Object.entries(items || {})
    .sort((a, b) => Math.abs(b[1].pnlPercent || 0) - Math.abs(a[1].pnlPercent || 0))
    .slice(0, 6), [items]);

  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.025] p-4">
      <h4 className="mb-3 text-[10px] font-black uppercase tracking-[0.22em] text-white/45">{title}</h4>
      {rows.length === 0 ? (
        <p className="text-sm text-white/35">Sem dados ainda.</p>
      ) : (
        <div className="space-y-2">
          {rows.map(([key, stats]) => (
            <div key={key} className="grid grid-cols-[minmax(0,1fr)_52px_62px_70px] gap-2 rounded-md bg-black/20 px-3 py-2 text-xs">
              <span className="truncate font-bold text-white/75">{key}</span>
              <span className="text-right font-mono text-white/50">{stats.closed}/{stats.total}</span>
              <span className={cn('text-right font-mono font-black', stats.winRate >= 50 ? 'text-primary' : 'text-amber-200')}>{fmt(stats.winRate, 1)}%</span>
              <span className={cn('text-right font-mono font-black', stats.pnlPercent >= 0 ? 'text-primary' : 'text-red-200')}>{fmtPct(stats.pnlPercent)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SimulatedNexusAuditPanel({
  scope,
  title,
  subtitle,
}: {
  scope: 'radar' | 'autoscan' | 'manual' | 'execution' | 'all';
  title: string;
  subtitle: string;
}) {
  const [payload, setPayload] = useState<SimPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await authFetch(`${getApiBaseUrl()}/bot/simulated-audit?scope=${scope}&limit=120`);
      const data = await response.json();
      if (!response.ok || data.success === false) throw new Error(data.error || 'Falha ao carregar auditoria simulada.');
      setPayload(data);
    } catch (error) {
      console.error(error);
      toast.error('Nao foi possivel carregar a auditoria simulada do Nexus.');
    } finally {
      setLoading(false);
    }
  }, [scope]);

  const runNow = useCallback(async () => {
    setRunning(true);
    try {
      const response = await authFetch(`${getApiBaseUrl()}/bot/simulated-audit/run`, { method: 'POST' });
      const data = await response.json();
      if (!response.ok || data.success === false) throw new Error(data.error || 'Falha ao atualizar auditoria simulada.');
      toast.success('Auditoria simulada atualizada.');
      await load();
    } catch (error) {
      console.error(error);
      toast.error('Falha ao atualizar auditoria simulada.');
    } finally {
      setRunning(false);
    }
  }, [load]);

  const resetHistory = useCallback(async () => {
    const ok = window.confirm('Zerar o historico da auditoria simulada? Trades reais e journal bruto nao serao apagados.');
    if (!ok) return;
    setRunning(true);
    try {
      const response = await authFetch(`${getApiBaseUrl()}/bot/simulated-audit/reset`, { method: 'POST' });
      const data = await response.json();
      if (!response.ok || data.success === false) throw new Error(data.error || 'Falha ao resetar auditoria simulada.');
      toast.success('Historico simulado zerado. A auditoria comeca a partir de agora.');
      await load();
    } catch (error) {
      console.error(error);
      toast.error('Falha ao resetar historico simulado.');
    } finally {
      setRunning(false);
    }
  }, [load]);

  useEffect(() => {
    load();
  }, [load]);

  const summary = payload?.current;
  const trades = payload?.trades || [];
  const pnlTone = (summary?.totalPnlPercent || 0) >= 0 ? 'green' : 'red';
  const curve = summary?.equityCurve || [];

  return (
    <section className="rounded-lg border border-primary/15 bg-gradient-to-br from-primary/8 via-white/[0.03] to-black/20 p-4 shadow-[0_0_24px_rgba(0,255,170,0.06)]">
      <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.26em] text-primary">{title}</p>
          <h3 className="mt-1 text-xl font-black uppercase tracking-tight text-white">Trades simulados por sinal</h3>
          <p className="mt-1 text-sm text-white/45">{subtitle}</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={load} variant="outline" className="gap-2 border-white/10 bg-white/[0.04] text-white hover:bg-white/10" disabled={loading}>
            <RefreshCw size={15} className={cn(loading && 'animate-spin')} />
            Atualizar
          </Button>
          <Button onClick={runNow} className="gap-2 bg-primary text-black hover:bg-primary/90" disabled={running}>
            <Activity size={15} className={cn(running && 'animate-pulse')} />
            Rodar monitor
          </Button>
          <Button onClick={resetHistory} variant="outline" className="gap-2 border-red-400/20 bg-red-500/10 text-red-100 hover:bg-red-500/20" disabled={running}>
            Zerar
          </Button>
        </div>
      </div>

      {!summary ? (
        <div className="rounded-lg border border-white/10 bg-black/20 p-8 text-center text-sm text-white/40">
          Nenhum trade simulado registrado ainda. O painel passa a preencher quando o Nexus publicar sinais com entrada, stop e alvo validos.
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
            <Stat label="Sinais" value={String(summary.totalTrades || 0)} detail={`${summary.openTrades || 0} em aberto`} icon={Database} tone="cyan" />
            <Stat label="Fechados" value={String(summary.closedTrades || 0)} detail={`${summary.wins || 0} TP / ${summary.losses || 0} Stop`} icon={Target} tone="neutral" />
            <Stat label="Win rate" value={fmt(summary.winRate, 1) + '%'} detail="Somente trades fechados" icon={Percent} tone={(summary.winRate || 0) >= 50 ? 'green' : 'amber'} />
            <Stat label="PnL" value={fmtPct(summary.totalPnlPercent)} detail="Soma percentual dos sinais" icon={BarChart3} tone={pnlTone} />
            <Stat label="Melhor" value={summary.bestTrade || '--'} icon={TrendingUp} tone="green" />
            <Stat label="Pior" value={summary.worstTrade || '--'} icon={TrendingDown} tone="red" />
          </div>

          {curve.length > 0 && (
            <div className="rounded-lg border border-white/10 bg-black/20 p-4">
              <div className="mb-3 flex items-center justify-between">
                <h4 className="text-[10px] font-black uppercase tracking-[0.22em] text-white/45">Evolucao do resultado</h4>
                <span className="text-xs font-bold text-white/35">{payload?.date}</span>
              </div>
              <div className="flex h-16 items-end gap-1 overflow-hidden">
                {curve.slice(-40).map((point, index) => {
                  const height = Math.min(100, Math.max(8, Math.abs(point.cumulativePnlPercent) * 8));
                  return (
                    <div
                      key={`${point.timestamp}-${index}`}
                      title={`${point.symbol}: ${fmtPct(point.cumulativePnlPercent)}`}
                      className={cn('w-full min-w-[5px] rounded-t', point.cumulativePnlPercent >= 0 ? 'bg-primary/80' : 'bg-red-400/80')}
                      style={{ height: `${height}%` }}
                    />
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid gap-4 xl:grid-cols-2">
            <SmallBreakdown title="Performance por ativo" items={summary.byAsset} />
            <SmallBreakdown title="Performance por estrategia" items={summary.byStrategy} />
            <SmallBreakdown title="Performance por timeframe" items={summary.byTimeframe} />
            <SmallBreakdown title="Performance por score" items={summary.byScore} />
          </div>

          <div className="rounded-lg border border-white/10 bg-white/[0.025] p-4">
            <div className="mb-3 flex items-center gap-2">
              <Clock size={15} className="text-primary" />
              <h4 className="text-[10px] font-black uppercase tracking-[0.22em] text-white/45">Ultimos trades simulados</h4>
            </div>
            {trades.length === 0 ? (
              <p className="py-6 text-center text-sm text-white/35">Sem sinais com plano completo neste recorte.</p>
            ) : (
              <div className="space-y-2">
                {trades.slice(0, 12).map((trade) => (
                  <div key={trade._id || `${trade.symbol}-${trade.openedAt}`} className="grid gap-2 rounded-lg border border-white/5 bg-black/20 p-3 text-xs md:grid-cols-[94px_72px_minmax(0,1fr)_80px_80px_80px_86px] md:items-center">
                    <div>
                      <p className="font-black text-white">{trade.symbol}</p>
                      <p className="text-white/35">{trade.timeframe || '--'} | {trade.strategyType || '--'}</p>
                    </div>
                    <span className={cn('w-fit rounded-md border px-2 py-1 font-black', trade.direction === 'LONG' ? 'border-primary/20 bg-primary/10 text-primary' : 'border-red-400/20 bg-red-500/10 text-red-200')}>
                      {trade.direction}
                    </span>
                    <p className="truncate text-white/45">{trade.signalReason || 'Sem motivo registrado'}</p>
                    <span className="font-mono text-white/65">E {fmt(trade.entryPrice, 8)}</span>
                    <span className="font-mono text-red-200/80">SL {fmt(trade.stopLoss, 8)}</span>
                    <span className="font-mono text-primary/80">TP {fmt(trade.takeProfit, 8)}</span>
                    <span className={cn('w-fit rounded-md border px-2 py-1 text-center font-black', statusTone(trade.status))}>
                      {statusLabel(trade.status)} {trade.pnlPercent !== null && trade.pnlPercent !== undefined ? fmtPct(trade.pnlPercent) : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
