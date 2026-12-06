import { useEffect, useState } from 'react';
import { Brain, ChevronDown, Clock3 } from 'lucide-react';
import type { OfficialChartAnalysis } from '@/lib/chart-types';

export function AuxiliaryOpinion({ opinion, snapshotId }: { opinion?: OfficialChartAnalysis['auxiliaryOpinion']; snapshotId?: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    const until = Number(opinion?.validUntil);
    if (!Number.isFinite(until)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, until - Date.now() + 1));
    return () => window.clearTimeout(timer);
  }, [opinion]);

  const valid = opinion?.status === 'AVAILABLE' && Boolean(snapshotId) && opinion.marketSnapshotId === snapshotId && Number(opinion.validUntil) >= now;
  const stateLabel = valid ? opinion?.verdict || 'Disponível' : 'Indisponível ou vencido';

  return (
    <details className="group rounded-[16px] border border-[#80652B]/70 bg-[#11100B] text-[#F7F8FA]" aria-label="Parecer auxiliar de IA" data-testid="auxiliary-opinion">
      <summary className="flex min-h-[50px] cursor-pointer list-none items-center gap-2.5 px-3 py-1.5 [&::-webkit-details-marker]:hidden">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[#EAC15A]/20 bg-[#EAC15A]/10 text-[#EAC15A]">
          <Brain size={17} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-bold leading-4 text-[#EAC15A]">Parecer auxiliar de IA</span>
          <span className="block truncate text-[9px] leading-4 text-[#C0B48F]">{stateLabel} · não autoriza operações</span>
        </span>
        <ChevronDown size={15} className="shrink-0 text-[#C0B48F] transition-transform group-open:rotate-180" />
      </summary>

      <div className="space-y-2 border-t border-[#80652B]/35 px-3 py-2.5 text-[9px] leading-4 text-[#C8C2B0]">
        {valid ? (
          <>
            <p className="inline-flex items-center gap-1.5"><Clock3 size={11} /> Válido até {new Date(opinion!.validUntil!).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</p>
            <p><span className="text-[#20D5A1]">A favor:</span> {opinion?.favorable?.join('; ') || 'Sem argumento adicional.'}</p>
            <p><span className="text-[#F04B68]">Contra:</span> {opinion?.contrary?.join('; ') || 'Sem argumento adicional.'}</p>
            <p><span className="text-[#EAC15A]">Riscos:</span> {opinion?.risks?.join('; ') || 'Sem dado adicional.'}</p>
          </>
        ) : (
          <p>{opinion?.reason || 'Nenhum parecer válido vinculado ao snapshot atual.'}</p>
        )}
        <p className="border-t border-[#80652B]/30 pt-2 text-[#AFA78F]">Esta leitura é auxiliar e não altera nem autoriza a decisão operacional do Andros.</p>
      </div>
    </details>
  );
}
