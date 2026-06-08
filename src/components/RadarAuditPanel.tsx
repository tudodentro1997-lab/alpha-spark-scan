import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Clock,
  Database,
  Percent,
  RefreshCw,
  ShieldCheck,
  Target,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import { authFetch, getApiBaseUrl } from '@/lib/exchange-hub-api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

type AuditStats = {
  total?: number;
  pending?: number;
  resolved?: number;
  wins?: number;
  losses?: number;
  partialWins?: number;
  tp1ThenSl?: number;
  tp1Hits?: number;
  winRate?: number;
  totalPnLR?: number;
  avgMfeR?: number;
  avgMaeR?: number;
  missedOpportunities?: number;
  correctlyAvoided?: number;
};

type AuditReport = {
  overall?: AuditStats;
  byScore?: Record<string, AuditStats>;
  byStage?: Record<string, AuditStats>;
  byRoute?: Record<string, AuditStats>;
  byBlocker?: Record<string, AuditStats>;
  byAsset?: Record<string, AuditStats>;
  byTimeframe?: Record<string, AuditStats>;
};

type RadarAuditPayload = {
  available: boolean;
  reportDate: string | null;
  generatedAt: string | null;
  sourceFile: string | null;
  availableReports?: string[];
  data: AuditReport | null;
};

const fmtNumber = (value?: number, digits = 0) => (
  typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '--'
);

const fmtPct = (value?: number) => (
  typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(1)}%` : '--'
);
const fmtR = (value?: number) => (typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(2)}R` : '--');

const sortStatsEntries = (entries: Array<[string, AuditStats]>) => (
  [...entries].sort((a, b) => (b[1]?.total || 0) - (a[1]?.total || 0))
);

const StatCard = ({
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
  const toneClass = {
    green: 'text-primary bg-primary/10 border-primary/20',
    red: 'text-red-300 bg-red-500/10 border-red-400/20',
    cyan: 'text-cyan-300 bg-cyan-400/10 border-cyan-300/20',
    amber: 'text-amber-300 bg-amber-400/10 border-amber-300/20',
    neutral: 'text-white bg-white/[0.04] border-white/10',
  }[tone];

  return (
    <div className="relative overflow-hidden rounded-lg border border-white/10 bg-white/[0.035] p-4">
      <div className={cn('mb-3 flex h-9 w-9 items-center justify-center rounded-lg border', toneClass)}>
        <Icon size={18} />
      </div>
      <p className="text-[10px] font-black uppercase tracking-[0.22em] text-white/40">{label}</p>
      <p className="mt-1 font-mono text-2xl font-black text-white">{value}</p>
      {detail && <p className="mt-1 text-xs text-white/35">{detail}</p>}
    </div>
  );
};

const StatsTable = ({
  title,
  icon: Icon,
  entries,
  limit = 8,
}: {
  title: string;
  icon: React.ElementType;
  entries: Array<[string, AuditStats]>;
  limit?: number;
}) => {
  const visible = sortStatsEntries(entries).slice(0, limit);

  return (
    <section className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
      <div className="mb-4 flex items-center gap-2">
        <Icon size={16} className="text-primary" />
        <h3 className="text-xs font-black uppercase tracking-[0.22em] text-white/70">{title}</h3>
      </div>

      {visible.length === 0 ? (
        <p className="py-6 text-center text-sm text-white/35">Sem dados neste corte.</p>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-[minmax(0,1fr)_64px_64px_72px] gap-2 px-2 text-[10px] font-black uppercase tracking-widest text-white/35">
            <span>Grupo</span>
            <span className="text-right">Total</span>
            <span className="text-right">Fim</span>
            <span className="text-right">WR</span>
          </div>
          {visible.map(([key, stats]) => (
            <div key={key} className="grid grid-cols-[minmax(0,1fr)_64px_64px_72px] items-center gap-2 rounded-lg border border-white/5 bg-black/20 px-2 py-2 text-sm">
              <span className="truncate font-bold text-white/80">{key}</span>
              <span className="text-right font-mono text-white/70">{fmtNumber(stats.total)}</span>
              <span className="text-right font-mono text-white/70">{fmtNumber(stats.resolved)}</span>
              <span className={cn('text-right font-mono font-black', (stats.winRate || 0) >= 50 ? 'text-primary' : 'text-amber-200')}>
                {fmtPct(stats.winRate)}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export const RadarAuditPanel = () => {
  const [audit, setAudit] = useState<RadarAuditPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchAudit = useCallback(async () => {
    setLoading(true);
    try {
      const response = await authFetch(`${getApiBaseUrl()}/market/radar-audit`);
      const payload = await response.json();

      if (!response.ok || payload.success === false) {
        throw new Error(payload.error || payload.message || 'Falha ao buscar auditoria.');
      }

      setAudit(payload.data);
    } catch (error) {
      console.error('Erro ao buscar auditoria do Radar:', error);
      toast.error('Nao foi possivel carregar a auditoria do Radar.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAudit();
  }, [fetchAudit]);

  const report = audit?.data;
  const overall = report?.overall || {};
  const generatedAt = audit?.generatedAt
    ? new Date(audit.generatedAt).toLocaleString('pt-BR')
    : '--';

  const tables = useMemo(() => ([
    { title: 'Por estagio', icon: Target, entries: Object.entries(report?.byStage || {}) },
    { title: 'Por rota', icon: TrendingUp, entries: Object.entries(report?.byRoute || {}) },
    { title: 'Por score', icon: BarChart3, entries: Object.entries(report?.byScore || {}) },
    { title: 'Ativos', icon: Database, entries: Object.entries(report?.byAsset || {}), limit: 10 },
  ]), [report]);

  if (loading && !audit) {
    return (
      <div className="flex flex-col items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] p-16">
        <div className="h-14 w-14 rounded-full border-4 border-primary/15 border-t-primary animate-spin" />
        <p className="mt-4 text-[10px] font-black uppercase tracking-[0.24em] text-white/40">Carregando auditoria</p>
      </div>
    );
  }

  if (!audit?.available || !report) {
    return (
      <div className="mx-auto max-w-3xl rounded-lg border border-white/10 bg-white/[0.03] p-10 text-center">
        <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
          <Database size={22} />
        </div>
        <h2 className="text-xl font-black uppercase tracking-tight text-white">Auditoria sem relatorio</h2>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-white/45">
          O painel aparece quando o avaliador periodico gerar o primeiro arquivo em backend/data/reports.
        </p>
        <Button onClick={fetchAudit} className="mt-6 gap-2 bg-primary text-black hover:bg-primary/90">
          <RefreshCw size={16} /> Atualizar
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-20 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
              <ShieldCheck size={20} />
            </div>
            <span className="text-[10px] font-black uppercase tracking-[0.28em] text-primary">Radar Audit</span>
          </div>
          <h2 className="text-3xl font-black uppercase tracking-tight text-white">Auditoria do Nexus</h2>
          <p className="mt-2 text-xs font-bold uppercase tracking-widest text-white/35">
            Relatorio {audit.reportDate || '--'} - gerado em {generatedAt}
          </p>
        </div>

        <Button
          onClick={fetchAudit}
          variant="outline"
          className="gap-2 border-white/10 bg-white/[0.04] text-white hover:bg-white/10"
          disabled={loading}
        >
          <RefreshCw size={16} className={cn(loading && 'animate-spin')} />
          Atualizar
        </Button>
      </header>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Sinais" value={fmtNumber(overall.total)} detail={`${fmtNumber(overall.pending)} pendentes`} icon={Database} tone="cyan" />
        <StatCard label="Fechados" value={fmtNumber(overall.resolved)} detail={`${fmtNumber(overall.wins)} W / ${fmtNumber(overall.losses)} L`} icon={Activity} tone="neutral" />
        <StatCard label="Win rate" value={fmtPct(overall.winRate)} detail="TP1 + SL entra parcial" icon={Percent} tone={(overall.winRate || 0) >= 50 ? 'green' : 'amber'} />
        <StatCard label="TP1 parcial" value={fmtNumber(overall.tp1ThenSl ?? overall.partialWins ?? 0)} detail={`${fmtNumber(overall.tp1Hits ?? 0)} tocaram TP1`} icon={Target} tone="green" />
        <StatCard label="MFE medio" value={fmtR(overall.avgMfeR)} detail={`MAE ${fmtR(overall.avgMaeR)}`} icon={TrendingUp} tone="cyan" />
        <StatCard label="Perdidas" value={fmtNumber(overall.missedOpportunities)} detail={`${fmtNumber(overall.correctlyAvoided)} bloqueios ok`} icon={AlertTriangle} tone="amber" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {tables.map(item => (
          <StatsTable key={item.title} title={item.title} icon={item.icon} entries={item.entries} limit={item.limit} />
        ))}
      </div>

      <section className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-white/45">
            <Clock size={15} className="text-primary" />
            Fonte: {audit.sourceFile || '--'}
          </div>
          <div className="text-xs font-bold uppercase tracking-widest text-white/30">
            Janelas avaliadas pelo backend: 1h, 4h, 24h e 72h
          </div>
        </div>
      </section>
    </div>
  );
};
