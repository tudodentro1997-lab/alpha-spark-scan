import React, { Suspense, useMemo } from 'react';
import { Activity, CheckCircle2, CircleDot, Radar, Search, ShieldCheck, Target } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { type CryptoAsset } from '@/lib/crypto-data';
import { getUserFacingDecisionReason } from '@/lib/public-messages';
import { useCentralEntryEligibility } from '@/lib/central-entry-eligibility';
import { ScanAssetIcon } from './ScanAssetIcon';
import '@/styles/scan-progress.css';

const ScanGlobe = React.lazy(() => import('./ScanGlobe').then((module) => ({ default: module.ScanGlobe })));

interface ScanProgressModalProps {
  isOpen: boolean;
  isScanning: boolean;
  isIndeterminate?: boolean;
  notice?: string | null;
  sharedScan?: boolean;
  onClose: () => void;
  onCancel: () => void;
  progress: number;
  currentSymbol: string | null;
  foundCount: number;
  results: CryptoAsset[];
}

export const ScanProgressModal = React.forwardRef<HTMLDivElement, ScanProgressModalProps>(
  ({ isOpen, isScanning, isIndeterminate = false, notice, sharedScan = false, onClose, onCancel, progress, currentSymbol, foundCount, results }, ref) => {
    const bestSetup = useMemo(() => {
      if (!results?.length) return null;
      return [...results].sort((a, b) => (b.confidenceScore || 0) - (a.confidenceScore || 0))[0];
    }, [results]);
    const symbols = useMemo(() => results.map((asset) => asset.symbol).filter(Boolean), [results]);
    const visibleSymbols = useMemo(() => Array.from(new Set([currentSymbol, ...symbols].filter((symbol): symbol is string => Boolean(symbol)))).slice(0, 6), [currentSymbol, symbols]);
    const isComplete = !isScanning && progress >= 100;
    const isEmpty = isComplete && foundCount === 0;
    const signalDirection = (bestSetup?.rawSignal ? [bestSetup.rawSignal] : [bestSetup?.manualEntryVerdict?.direction, bestSetup?.signal])
      .map(value => String(value || '').toUpperCase())
      .find(value => value.includes('LONG') || value.includes('BULL') || value.includes('SHORT') || value.includes('BEAR')) || '';
    const directionToken = signalDirection.includes('LONG') || signalDirection.includes('BULL')
      ? 'LONG'
      : signalDirection.includes('SHORT') || signalDirection.includes('BEAR') ? 'SHORT' : null;
    const entryReleased = useCentralEntryEligibility(bestSetup);
    const direction = directionToken
      ? entryReleased ? `${directionToken} · plano técnico para revisão` : `Direção provável ${directionToken} · entrada não liberada`
      : 'Sem direção definida · em observação';
    const boundedProgress = Math.max(0, Math.min(100, Number.isFinite(progress) ? progress : 0));

    return <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="scan-dialog" overlayClassName="scan-dialog-overlay">
        <div ref={ref} className="scan-shell">
          <header className="scan-header">
            <div className="scan-brand"><img src="/brand/andros-mark.svg" alt="" /><div><strong>ANDROS</strong><span>DISCIPLINA EM DADOS</span></div></div>
            <DialogTitle>{isScanning ? <>Análise do <em>mercado</em></> : isComplete ? sharedScan ? 'Atualização recebida' : 'Análise concluída' : 'Análise encerrada'}</DialogTitle>
            <DialogDescription>O Andros compara os ativos com os critérios de análise e destaca o que merece sua atenção.</DialogDescription>
          </header>

          <Suspense fallback={<div className="scan-globe scan-globe-fallback" aria-hidden="true">ANDROS</div>}>
            <ScanGlobe />
          </Suspense>

          <section className="scan-status" aria-live="polite">
            <div className="scan-status-heading"><Activity aria-hidden="true" /><strong>{isScanning ? currentSymbol ? <>Analisando <span>{currentSymbol}</span></> : 'Avaliando os dados disponíveis' : isComplete ? sharedScan ? 'Atualização compartilhada' : 'Leitura finalizada' : 'Análise encerrada'}</strong></div>
            {isScanning && <div className="scan-progress-row">
              <div className={'scan-progress-track' + (isIndeterminate ? ' is-indeterminate' : '')} role="progressbar" aria-label="Análise em andamento" {...(!isIndeterminate ? { 'aria-valuenow': boundedProgress, 'aria-valuemin': 0, 'aria-valuemax': 100 } : {})}>
                <div style={isIndeterminate ? undefined : { width: boundedProgress + '%' }} />
              </div>
              {!isIndeterminate && <span>{Math.round(boundedProgress)}%</span>}
            </div>}
            {isScanning && isIndeterminate && <p>Progresso detalhado indisponível nesta varredura.</p>}
            {sharedScan && <p>Eventos da varredura compartilhada não identificam esta solicitação individualmente.</p>}
          </section>

          <div className="scan-metrics">
            <div><Search /><span>Ativos<br />verificados</span><strong>—</strong></div>
            <div><ShieldCheck /><span>Contextos<br />validados</span><strong>—</strong></div>
            <div><Target /><span>Resultados<br />disponíveis</span><strong>{foundCount}</strong></div>
          </div>

          <section className="scan-assets" aria-label="Ativos informados pela varredura">
            <div className="scan-assets-heading"><Radar /><strong>ATIVOS INFORMADOS</strong><span>{isScanning ? 'ANÁLISE EM ANDAMENTO' : 'ÚLTIMA LEITURA'}</span></div>
            {visibleSymbols.length ? visibleSymbols.map((symbol) => <div className="scan-asset" key={symbol}>
              <ScanAssetIcon className="scan-asset-icon" symbol={symbol} /><strong>{symbol}</strong>
              <span className={isScanning && symbol === currentSymbol ? 'scan-asset-current' : 'scan-asset-available'}>
                {isScanning && symbol === currentSymbol ? <CircleDot /> : <CheckCircle2 />}
                {isScanning && symbol === currentSymbol ? 'Em análise' : 'Disponível para revisão'}
              </span>
            </div>) : <p className="scan-empty">Nenhum ativo informado até o momento.</p>}
          </section>

          {isComplete && <section className="scan-result">
            {isEmpty ? <><h3>{sharedScan ? 'A atualização compartilhada não trouxe ativos para revisão.' : 'Nenhuma oportunidade passou pelos critérios nesta rodada.'}</h3><p>Esperar também é uma decisão de gestão de risco.</p></> : <><h3>{foundCount} {foundCount === 1 ? 'ativo encontrado' : 'ativos encontrados'} para revisar</h3><p>Confira o contexto e o risco de cada leitura antes de decidir.</p></>}
          </section>}
          {!isComplete && !isScanning && <p className="scan-note">{notice || 'A análise foi interrompida antes da conclusão. Nenhuma conclusão parcial deve ser tratada como sinal validado.'}</p>}
          {isComplete && bestSetup && <section className="scan-result"><h3>{bestSetup.symbol} · <span>{direction}</span></h3><p>{getUserFacingDecisionReason(bestSetup.reason, 'Leitura em observação; aguarde confirmação antes de considerar uma entrada.')}</p></section>}

          <div className="scan-note"><Radar /><p>A varredura pode levar alguns instantes. Os resultados dependem dos dados e critérios disponíveis.</p></div>
          <footer className="scan-footer"><div><ShieldCheck /><span>Analise o risco antes de agir.</span></div>
            {isScanning ? <button onClick={onCancel}>Cancelar</button> : <button onClick={onClose}>{isComplete && foundCount > 0 ? 'Ver oportunidades' : 'Fechar'}</button>}
          </footer>
        </div>
      </DialogContent>
    </Dialog>;
  },
);

ScanProgressModal.displayName = 'ScanProgressModal';
