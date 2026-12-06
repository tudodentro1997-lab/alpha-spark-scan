import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, Clock3, ExternalLink } from 'lucide-react';
import type { OfficialIndicatorSnapshot } from '@/lib/official-indicator-snapshot';
import { cn } from '@/lib/utils';

const FRESHNESS_WINDOW_MS = 120_000;
const CLOCK_SKEW_GRACE_MS = 60_000;

function freshnessWindowFor(timeframe: string) {
  const match = /^(\d+)(m|h|d)$/i.exec(timeframe);
  if (!match) return FRESHNESS_WINDOW_MS;
  const unitMs = match[2].toLowerCase() === 'm' ? 60_000 : match[2].toLowerCase() === 'h' ? 3_600_000 : 86_400_000;
  return Math.max(FRESHNESS_WINDOW_MS, Number(match[1]) * unitMs * 2);
}

export function IndicatorProvenance({ snapshot }: { snapshot?: OfficialIndicatorSnapshot | null }) {
  const [now, setNow] = useState(Date.now);
  const snapshotId = snapshot?.snapshotId;
  const lastClosedAt = snapshot?.lastClosedAt;
  useEffect(() => {
    if (!snapshotId || lastClosedAt === undefined) return;
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [snapshotId, lastClosedAt]);

  const timestampsValid = Boolean(snapshot && Number.isFinite(snapshot.asOf) && Number.isFinite(snapshot.lastClosedAt) &&
    snapshot.lastClosedAt <= snapshot.asOf && snapshot.asOf <= now + CLOCK_SKEW_GRACE_MS);
  const age = timestampsValid && snapshot ? Math.max(0, now - snapshot.lastClosedAt) : null;
  const fresh = Boolean(snapshot?.confirmed && age !== null && age <= freshnessWindowFor(snapshot.timeframe));
  const stateLabel = fresh ? 'Confirmados' : snapshot ? 'Atualização necessária' : 'Indisponíveis';
  const StateIcon = fresh ? CheckCircle2 : snapshot ? AlertTriangle : Clock3;
  const stateColor = fresh ? 'text-[#20D5A1]' : 'text-[#EAC15A]';
  const lastClosed = snapshot ? new Date(snapshot.lastClosedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : null;

  return (
    <details className="group rounded-[16px] border border-[#24313D] bg-[#080D13] text-[#F7F8FA]" data-testid="indicator-provenance">
      <summary className="flex min-h-[62px] cursor-pointer list-none items-center gap-2.5 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-white/[0.07] bg-[#101923]', stateColor)}>
          <StateIcon size={16} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-bold leading-4">Indicadores {fresh ? 'confirmados' : snapshot ? 'a conferir' : 'indisponíveis'}</span>
          <span className="block truncate text-[9px] leading-4 text-[#96A5B7]">
            {snapshot ? `${stateLabel} · ${snapshot.provider} · ${snapshot.timeframe} · ${lastClosed}` : 'Sem snapshot compatível para este ativo e período'}
          </span>
        </span>
        <span className={cn('shrink-0 text-[9px] font-semibold', stateColor)} role="status">{stateLabel}</span>
        <ChevronDown size={15} className="shrink-0 text-[#718094] transition-transform group-open:rotate-180" />
      </summary>

      <div className="space-y-2 border-t border-white/[0.07] px-3 py-2.5 text-[9px] leading-4 text-[#96A5B7]">
        <p>
          Fonte: <span className="text-[#F7F8FA]">{snapshot?.source || 'não disponível'}</span>
          {snapshot?.exchange ? ` · ${snapshot.exchange}` : ''}
          {snapshot?.symbol ? ` · ${snapshot.symbol}` : ''}
          {snapshot?.requestedSymbol && snapshot.requestedSymbol !== snapshot.symbol ? ` (solicitado: ${snapshot.requestedSymbol})` : ''}
        </p>
        <p>
          Snapshot: <span className="font-mono text-[#F7F8FA]">{snapshot?.snapshotId?.slice(0, 12) || '—'}</span>
          {' · '}Perfil: <span className="text-[#F7F8FA]">{snapshot?.parameters.profile || 'oficial fixo'}</span>
          {age !== null ? ` · ${Math.floor(age / 1000)}s desde o último candle fechado` : ''}
        </p>
        {snapshot?.visualOnly && <p className="break-all">Configuração visual: {JSON.stringify(snapshot.parameters.settings || {})}. Não recalibra o motor de sinais.</p>}
        {!fresh && <p className="text-[#EAC15A]">Snapshot ausente ou vencido; não é exibido como confirmação atual.</p>}
        <p>Candle ainda em formação não confirma operação. Perfil oficial: EMA 9/14/21/24/50/100/200, RSI 14, MACD 12/26/9 e BB 20×2.</p>
        <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#EAC15A] underline decoration-[#EAC15A]/40 underline-offset-2">
          Gráficos: TradingView Lightweight Charts <ExternalLink size={10} />
        </a>
      </div>
    </details>
  );
}
