import { Activity, Database, ShieldAlert, Target, Zap } from 'lucide-react';
import type { RadarDiagnostics } from '@/lib/radar-context-types';
import '@/styles/radar-premium.css';
import { RadarInstrument } from './RadarInstrument';
import { RadarSchedule } from './RadarSchedule';
import { MetricCard } from '@/design-system/components/MetricCard';
import { AndrosCard } from '@/design-system/components/AndrosCard';

type Props = { diagnostics: RadarDiagnostics | null; showRisk?: boolean };

const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('pt-BR') : '—';

export function RadarHero({ enabled, showSchedule = false, active = false }: { enabled: boolean; showSchedule?: boolean; active?: boolean }) {
  return (
      <div className="radar-premium-hero relative min-h-[160px] overflow-hidden rounded-lg border px-4 py-4 sm:px-7">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-[#e6c46e]/70 to-transparent" />
        <div aria-hidden="true" className="pointer-events-none absolute left-2 top-10 h-12 w-px bg-[#e8bc58] shadow-[0_0_7px_#e8bc58]" />
        <RadarInstrument />
        <div className="radar-hero-copy relative max-w-[58%]">
          <p className="radar-kicker text-xs font-bold uppercase tracking-[0.3em] text-[#e8bc58]">Nexus</p>
          <h2 className="radar-title mt-1 text-2xl font-bold italic text-white sm:text-3xl">Nexus Radar</h2>
          <p className="mt-2 text-xs font-semibold uppercase text-[#b7c0c8]">Análise · Filtro · Contexto</p>
          <p className="radar-description mt-2 text-xs italic leading-relaxed text-[#a8b1bc]">Varredura de oportunidades com Smart Money e gestão de risco.</p>
          <div className="radar-status-row mt-2 flex flex-wrap items-center gap-3"><p className="inline-flex rounded-full border border-[#c7a85f]/30 bg-black/40 px-3 py-1 text-xs text-[#e8bc58]">{enabled ? 'Radar habilitado' : 'Radar desativado'}</p>{showSchedule && <RadarSchedule active={active} />}</div>
        </div>
      </div>
  );
}

export function RadarOverview({ diagnostics, showRisk = false }: Props) {
  const window = diagnostics?.recentWindow;
  const blockers = (Array.isArray(window?.topExecutionBlockers) ? window.topExecutionBlockers : []).filter(item => item && Number.isFinite(item.count) && item.count > 0).slice(0, 5);
  const max = Math.max(1, ...blockers.map(item => item.count));
  const metrics = [
    { label: 'Registros', value: window?.total, icon: Database },
    { label: 'Publicados', value: window?.published, icon: Activity },
    { label: 'Executáveis', value: window?.executable, icon: Zap },
    { label: 'Score máx.', value: window?.total ? window.scorePercentiles?.max : undefined, icon: Target },
  ];

  return (
    <section aria-label="Resumo do Nexus Radar" className="contents">
      <div className="radar-metrics col-span-full grid grid-cols-2 gap-1.5 min-[621px]:grid-cols-4 sm:gap-2">
        {metrics.map(({ label, value, icon: Icon }) => (
          <MetricCard key={label} label={label} value={number(value)} icon={Icon} surface="radar" className={label === 'Publicados' || label === 'Score máx.' ? 'radar-metric-highlight' : undefined} />
        ))}
      </div>
      <p className="col-span-full text-xs text-[#96a5b7]">{diagnostics?.windowHours ? `Janela recente: ${number(diagnostics.windowHours)} h` : 'Janela de diagnóstico indisponível'} · Score é um índice técnico, não probabilidade de lucro.</p>
      <div className="contents">
        <AndrosCard className={`radar-blockers radar-premium-card rounded-lg p-4 ${showRisk ? 'min-[621px]:row-span-2' : ''}`}>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white"><ShieldAlert size={17} className="text-[#e8bc58]" /> Motivos de bloqueio {diagnostics?.windowHours != null && Number.isFinite(diagnostics.windowHours) && <span className="ml-auto text-xs font-normal normal-case text-[#96a5b7]">{number(diagnostics.windowHours)} h</span>}</h3>
          {blockers.length ? <ul className="mt-4 space-y-3">{blockers.map((item, index) => <li key={`${item.code || item.reason}-${index}`}><div className="flex justify-between gap-3 text-xs text-[#d3d8df]"><span className="break-words">{item.reason || item.code || 'Motivo não informado'}</span><span>{number(item.count)}</span></div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="radar-premium-bar h-full rounded-full" style={{ width: `${item.count / max * 100}%` }} /></div></li>)}</ul> : <p className="mt-4 text-sm text-[#96a5b7]">{window ? 'Nenhum bloqueio registrado nesta janela.' : 'Diagnóstico indisponível.'}</p>}
        </AndrosCard>
        <AndrosCard className="radar-published radar-premium-card rounded-lg p-4">
          <h3 className="flex items-center justify-between gap-2 text-sm font-semibold text-white">Último publicado <Activity size={17} className="text-[#5aa9d9]" aria-hidden="true" /></h3>
          {diagnostics?.lastPublished ? <div className="mt-3"><p className="break-words text-sm font-semibold text-white sm:text-lg">{diagnostics.lastPublished.symbol || 'Ativo não informado'} {typeof diagnostics.lastPublished.regimeLabel === 'string' && diagnostics.lastPublished.regimeLabel && <span className="text-xs font-normal text-[#96a5b7]">{diagnostics.lastPublished.regimeLabel}</span>}</p><p className="mt-1 break-words text-xs text-[#96a5b7]">Índice técnico {number(diagnostics.lastPublished.score)}{typeof diagnostics.lastPublished.timestamp === 'number' && Number.isFinite(diagnostics.lastPublished.timestamp) && !Number.isNaN(new Date(diagnostics.lastPublished.timestamp).getTime()) ? ` · ${new Date(diagnostics.lastPublished.timestamp).toLocaleString('pt-BR')}` : ''}</p></div> : <p className="mt-3 text-xs text-[#96a5b7]">Nenhuma publicação disponível.</p>}
        </AndrosCard>
      </div>
    </section>
  );
}
