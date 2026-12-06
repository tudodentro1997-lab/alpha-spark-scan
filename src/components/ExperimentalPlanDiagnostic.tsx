import React from 'react';

type Diagnostic = { experimental?: boolean; operational?: boolean; executionPermission?: string; status?: string;
  geometryOriginal?: string; geometryRounded?: string; grossRR?: string | null; netRR?: string | null;
  metadata?: string; costs?: string; structure?: string; evaluatedAt?: number; validUntil?: number | null;
  missing?: string[]; blockers?: string[] };

const state = (value?: string) => ({ VALID:'Consistente', INVALID:'Inconsistente', VERIFIED_CAPTURE:'Verificados',
  CONFIRMED_PIVOT:'Pivo informado confirmado', NOT_EVALUATED:'Nao avaliado', INSUFFICIENT_DATA:'Dados insuficientes',
  NO_PLAN:'Sem plano direcional', EXPIRED:'Plano vencido' }[value || ''] || 'Nao avaliado');

export function ExperimentalPlanDiagnostic({ value }: { value: unknown }) {
  if (!value || typeof value !== 'object') return null;
  const d = value as Diagnostic;
  if (d.experimental !== true || d.operational !== false || d.executionPermission !== 'NOT_EVALUATED') return null;
  const rows = [ ['Estado', state(d.status)], ['Geometria original', state(d.geometryOriginal)],
    ['Geometria arredondada', state(d.geometryRounded)], ['RR bruto', d.grossRR ?? 'Nao avaliado'],
    ['RR liquido', d.netRR ?? 'Custos ou dados indisponiveis'], ['Custos', d.costs === 'EVALUATED_ESTIMATES' ? 'Estimados' : d.costs === 'EVALUATED_OBSERVED_INPUTS' ? 'Informados como observados' : 'Nao avaliados'], ['Metadados', state(d.metadata)],
    ['Estrutura', state(d.structure)], ['Validade', d.validUntil ? new Date(d.validUntil).toLocaleString() : 'Nao avaliada'] ];
  return <section aria-label="Diagnóstico experimental do plano" className="rounded-lg border border-white/10 p-3 text-xs text-white/80">
    <h3 className="font-semibold text-white">Diagnóstico experimental do plano</h3>
    <p className="mt-1">Avaliacao de pesquisa. Nao autoriza entrada nem confirma lucratividade.</p>
    <dl className="mt-2 grid grid-cols-2 gap-2">{rows.map(([label, text]) => <React.Fragment key={label}><dt>{label}</dt><dd>{text}</dd></React.Fragment>)}</dl>
    {Array.isArray(d.missing) && d.missing.length > 0 && <p className="mt-2">Ha dados necessarios indisponiveis.</p>}
    {Array.isArray(d.blockers) && d.blockers.length > 0 && <p className="mt-2">Foram identificadas inconsistencias no plano.</p>}
  </section>;
}
