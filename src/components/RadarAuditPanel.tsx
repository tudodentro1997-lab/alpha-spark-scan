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
import { SimulatedNexusAuditPanel } from '@/components/SimulatedNexusAuditPanel';

type AuditStats = {
  total?: number;
  pending?: number;
  resolved?: number;
  wins?: number;
  losses?: number;
  partialWins?: number;
  tp1ThenSl?: number;
  tp1Hits?: number;
  tp2Hits?: number;
  tp3Hits?: number;
  takeProfitHits?: number;
  stopHits?: number;
  pureStopHits?: number;
  expiredWithoutTarget?: number;
  expiredWithTarget?: number;
  sameCandleLosses?: number;
  winRate?: number;
  totalPnLR?: number;
  totalPotentialR?: number;
  verdict?: 'LUCRO' | 'PREJUIZO' | 'NEUTRO' | string;
  avgMfeR?: number;
  avgMaeR?: number;
  missedOpportunities?: number;
  correctlyAvoided?: number;
  label?: string;
  since?: number;
  until?: number;
};

type AuditReport = {
  reportVersion?: string;
  timeWindowsAvailable?: boolean;
  overall?: AuditStats;
  timeWindows?: Record<string, AuditStats>;
  byScore?: Record<string, AuditStats>;
  byStage?: Record<string, AuditStats>;
  byRoute?: Record<string, AuditStats>;
  byTradeType?: Record<string, AuditStats>;
  byBlocker?: Record<string, AuditStats>;
  byAsset?: Record<string, AuditStats>;
  byTimeframe?: Record<string, AuditStats>;
  bySourceGroup?: Record<string, AuditStats>;
};

type RadarAuditPayload = {
  available: boolean;
  reportDate: string | null;
  generatedAt: string | null;
  sourceFile: string | null;
  availableReports?: string[];
  data: AuditReport | null;
};

type AuditTable = {
  title: string;
  icon: React.ElementType;
  entries: Array<[string, AuditStats]>;
  limit?: number;
  labelHeader: string;
};

const fmtNumber = (value?: number, digits = 0) => (
  typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '--'
);

const fmtPct = (value?: number) => (
  typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(1)}%` : '--'
);
const fmtR = (value?: number) => (typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(2)}R` : '--');
const verdictLabel = (value?: string) => {
  if (value === 'INDETERMINADO') return 'Resultado nao comprovado';
  if (value === 'LUCRO') return 'Lucro';
  if (value === 'PREJUIZO') return 'Prejuizo';
  return 'Neutro';
};

const verdictTone = (value?: string): 'green' | 'red' | 'amber' | 'neutral' => {
  if (value === 'LUCRO') return 'green';
  if (value === 'PREJUIZO') return 'red';
  return 'amber';
};

const sortStatsEntries = (entries: Array<[string, AuditStats]>) => (
  [...entries].sort((a, b) => (b[1]?.total || 0) - (a[1]?.total || 0))
);

const TRADE_TYPE_LABELS: Record<string, string> = {
  pullback: 'Pullback',
  continuation: 'Continuacao',
  reversal: 'Reversao',
  breakout: 'Rompimento',
  squeeze: 'Compressao',
  range: 'Lateralizacao',
  unclassified: 'Sem classificacao',
};

const ROUTE_LABELS: Record<string, string> = {
  trend: 'Continuacao',
  breakout: 'Rompimento',
  reversal: 'Reversao',
  squeeze: 'Compressao',
  range: 'Lateralizacao',
  others: 'Sem classificacao',
};

const STAGE_LABELS: Record<string, string> = {
  WATCHING: 'Em observacao',
  SETUP: 'Tese formada',
  ENTRY: 'Ponto de entrada',
  EXECUTABLE: 'Pronto para entrada',
  BLOCKED: 'Bloqueado',
  NEUTRAL: 'Sem direcao',
  others: 'Sem etapa definida',
};

const SCORE_LABELS: Record<string, string> = {
  '0-65': 'Score ate 65',
  '65-75': 'Score 65 a 75',
  '75-85': 'Score 75 a 85',
  '85-95': 'Score 85 a 95',
  '95+': 'Score acima de 95',
  others: 'Sem faixa definida',
};

const SOURCE_GROUP_LABELS: Record<string, string> = {
  radar: 'Radar Nexus',
  manual: 'Análise manual',
  scan: 'Varredura automática',
  fast_discovery: 'Descoberta rápida',
  public_spot: 'Spot público',
  scheduler: 'Scheduler operacional',
  realtime: 'Tempo real/WebSocket',
  execution: 'Execução Nexus',
  other: 'Outros',
};

const humanizeKey = (value: string) => (
  value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, char => char.toUpperCase())
);

const labelEntries = (
  entries: Array<[string, AuditStats]>,
  labels: Record<string, string>
): Array<[string, AuditStats]> => (
  entries.map(([key, stats]) => [labels[key] || humanizeKey(key), stats])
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
  labelHeader = 'Grupo',
}: {
  title: string;
  icon: React.ElementType;
  entries: Array<[string, AuditStats]>;
  limit?: number;
  labelHeader?: string;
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
          <div className="grid grid-cols-[minmax(0,1fr)_46px_52px_60px_70px_70px] gap-2 px-2 text-[10px] font-black uppercase tracking-widest text-white/35">
            <span>{labelHeader}</span>
            <span className="text-right">Total</span>
            <span className="text-right">Fech.</span>
            <span className="text-right">Acerto</span>
            <span className="text-right">PnL real</span>
            <span className="text-right">MFE pot.</span>
          </div>
          {visible.map(([key, stats]) => (
            <div key={key} className="grid grid-cols-[minmax(0,1fr)_46px_52px_60px_70px_70px] items-center gap-2 rounded-lg border border-white/5 bg-black/20 px-2 py-2 text-sm">
              <span className="truncate font-bold text-white/80">{key}</span>
              <span className="text-right font-mono text-white/70">{fmtNumber(stats.total)}</span>
              <span className="text-right font-mono text-white/70">{fmtNumber(stats.resolved)}</span>
              <span className={cn('text-right font-mono font-black', (stats.winRate || 0) >= 50 ? 'text-primary' : 'text-amber-200')}>
                {fmtPct(stats.winRate)}
              </span>
              <span className={cn('text-right font-mono font-black', (stats.totalPnLR || 0) >= 0 ? 'text-primary' : 'text-red-300')}>
                {fmtR(stats.totalPnLR)}
              </span>
              <span className="text-right font-mono font-black text-cyan-200">{fmtR(stats.totalPotentialR)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

const WindowSummaryCard = ({ title, stats }: { title: string; stats?: AuditStats }) => {
  const total = stats?.total || 0;
  const tone = verdictTone(stats?.verdict);
  const hasData = total > 0;

  return (
    <div className="rounded-lg border border-white/10 bg-black/25 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.24em] text-white/35">{title}</p>
          <p className="mt-1 text-2xl font-black text-white">{fmtNumber(stats?.total)}</p>
          <p className="mt-1 text-xs text-white/35">sinais gerados</p>
        </div>
        <span className={cn(
          'rounded-md border px-2 py-1 text-[10px] font-black uppercase tracking-wider',
          tone === 'green' && 'border-primary/25 bg-primary/10 text-primary',
          tone === 'red' && 'border-red-400/25 bg-red-500/10 text-red-300',
          tone === 'amber' && 'border-amber-300/25 bg-amber-400/10 text-amber-200',
          tone === 'neutral' && 'border-white/10 bg-white/5 text-white/50'
        )}>
          {hasData ? verdictLabel(stats?.verdict) : 'Sem dados'}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-md bg-white/[0.035] p-2">
          <p className="text-white/35">Tocou TP</p>
          <p className="font-mono text-lg font-black text-primary">{fmtNumber(stats?.takeProfitHits)}</p>
        </div>
        <div className="rounded-md bg-white/[0.035] p-2">
          <p className="text-white/35">Loss final</p>
          <p className="font-mono text-lg font-black text-red-300">{fmtNumber(stats?.pureStopHits ?? stats?.losses)}</p>
        </div>
        <div className="rounded-md bg-white/[0.035] p-2">
          <p className="text-white/35">Fechados</p>
          <p className="font-mono text-lg font-black text-white">{fmtNumber(stats?.resolved)}</p>
        </div>
        <div className="rounded-md bg-white/[0.035] p-2">
          <p className="text-white/35">PnL real</p>
          <p className={cn('font-mono text-lg font-black', (stats?.totalPnLR || 0) >= 0 ? 'text-primary' : 'text-red-300')}>
            {fmtR(stats?.totalPnLR)}
          </p>
        </div>
        <div className="rounded-md bg-white/[0.035] p-2">
          <p className="text-white/35">MFE pot.</p>
          <p className="font-mono text-lg font-black text-cyan-200">{fmtR(stats?.totalPotentialR)}</p>
        </div>
        <div className="rounded-md bg-white/[0.035] p-2">
          <p className="text-white/35">Expirou sem alvo</p>
          <p className="font-mono text-lg font-black text-white/75">{fmtNumber(stats?.expiredWithoutTarget)}</p>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between text-[11px] text-white/35">
        <span>{fmtNumber(stats?.pending)} pendentes</span>
        <span>stop tocado {fmtNumber(stats?.stopHits)}</span>
        <span>{fmtPct(stats?.winRate)} acerto</span>
      </div>
    </div>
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
  const windows = report?.timeWindows || {};
  const hasWindowStats = Boolean(report?.timeWindowsAvailable && Object.keys(windows).length > 0);
  const generatedAt = audit?.generatedAt
    ? new Date(audit.generatedAt).toLocaleString('pt-BR')
    : '--';

  const tables = useMemo<AuditTable[]>(() => {
    const tradeTypeEntries = Object.entries(report?.byTradeType || {});
    const routeFallbackEntries = Object.entries(report?.byRoute || {});
    const primaryTradeEntries = tradeTypeEntries.length > 0
      ? labelEntries(tradeTypeEntries, TRADE_TYPE_LABELS)
      : labelEntries(routeFallbackEntries, ROUTE_LABELS);

    return [
      { title: 'Origem do sinal', icon: Database, entries: labelEntries(Object.entries(report?.bySourceGroup || {}), SOURCE_GROUP_LABELS), labelHeader: 'Origem' },
      { title: 'Tipo de trade', icon: TrendingUp, entries: primaryTradeEntries, labelHeader: 'Tipo' },
      { title: 'Momento do sinal', icon: Target, entries: labelEntries(Object.entries(report?.byStage || {}), STAGE_LABELS), labelHeader: 'Momento' },
      { title: 'Faixa de qualidade', icon: BarChart3, entries: labelEntries(Object.entries(report?.byScore || {}), SCORE_LABELS), labelHeader: 'Faixa' },
      { title: 'Ativos monitorados', icon: Database, entries: Object.entries(report?.byAsset || {}), limit: 10, labelHeader: 'Ativo' },
    ];
  }, [report]);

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
      <div className="w-full max-w-none space-y-6 pb-20">
        <SimulatedNexusAuditPanel
          scope="radar"
          title="Auditoria em tempo real"
          subtitle="Cada sinal publicado pelo Radar com entrada, stop e alvo vira um trade simulado acompanhado por TP/STOP depois do sinal."
        />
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
      </div>
    );
  }

  return (
    <div className="w-full max-w-none space-y-6 pb-20 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
              <ShieldCheck size={20} />
            </div>
            <span className="text-[10px] font-black uppercase tracking-[0.28em] text-primary">Radar Nexus</span>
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

      <SimulatedNexusAuditPanel
        scope="radar"
        title="Auditoria em tempo real"
        subtitle="Cada sinal publicado pelo Radar com entrada, stop e alvo vira um trade simulado acompanhado por TP/STOP depois do sinal."
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Sinais" value={fmtNumber(overall.total)} detail={`${fmtNumber(overall.pending)} pendentes`} icon={Database} tone="cyan" />
        <StatCard label="Finalizados" value={fmtNumber(overall.resolved)} detail={`${fmtNumber(overall.wins)} acertos / ${fmtNumber(overall.losses)} losses`} icon={Activity} tone="neutral" />
        <StatCard label="Taxa de acerto" value={fmtPct(overall.winRate)} detail="TP1 + stop conta parcial, separado do MFE" icon={Percent} tone={(overall.winRate || 0) >= 50 ? 'green' : 'amber'} />
        <StatCard label="Parcial TP1" value={fmtNumber(overall.tp1ThenSl ?? overall.partialWins ?? 0)} detail={`${fmtNumber(overall.tp1Hits ?? 0)} tocaram TP1`} icon={Target} tone="green" />
        <StatCard label="PnL realizado" value={fmtR(overall.totalPnLR)} detail={verdictLabel(overall.verdict)} icon={BarChart3} tone={verdictTone(overall.verdict)} />
        <StatCard label="MFE potencial" value={fmtR(overall.totalPotentialR)} detail={`Media ${fmtR(overall.avgMfeR)} | MAE ${fmtR(overall.avgMaeR)}`} icon={TrendingUp} tone="cyan" />
      </div>

      <section className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
        <div className="mb-4 flex flex-col gap-1">
          <h3 className="text-xs font-black uppercase tracking-[0.24em] text-white/70">O que aconteceu agora</h3>
          <p className="text-sm text-white/40">
            Recorte direto por tempo usando a mesma base do relatorio geral. "PnL real" e o resultado conservador; "MFE pot." mostra apenas quanto o preco chegou a andar a favor, sem contar como lucro.
          </p>
        </div>
        {hasWindowStats ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <WindowSummaryCard title="Ultima 1h" stats={windows.last1h} />
            <WindowSummaryCard title="Ultimas 4h" stats={windows.last4h} />
            <WindowSummaryCard title="Ultimas 24h" stats={windows.last24h} />
            <WindowSummaryCard title="Hoje" stats={windows.today} />
          </div>
        ) : (
          <div className="rounded-lg border border-amber-300/20 bg-amber-400/10 p-4 text-sm leading-6 text-amber-100/85">
            Este relatorio foi gerado antes do resumo por janela. Para evitar contradicao, a tela nao mistura dados do journal ao vivo com o resultado geral salvo.
            Assim que o avaliador periodico gerar um novo relatorio, as janelas de 1h, 4h, 24h e Hoje aparecem com a mesma fonte do resultado geral.
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {tables.map(item => (
          <StatsTable key={item.title} title={item.title} icon={item.icon} entries={item.entries} limit={item.limit} labelHeader={item.labelHeader} />
        ))}
      </div>

      <section className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-white/45">
            <Clock size={15} className="text-primary" />
            Fonte: {audit.sourceFile || '--'}
          </div>
          <div className="text-xs font-bold uppercase tracking-widest text-white/30">
            {hasWindowStats ? 'Janelas salvas no mesmo relatorio: 1h, 4h, 24h e Hoje' : 'Relatorio legado sem janelas salvas'}
          </div>
        </div>
      </section>
    </div>
  );
};
