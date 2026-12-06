import { useCallback, useEffect, useRef, useState } from 'react';
import { authFetch, getApiBaseUrl } from '@/lib/exchange-hub-api';
import { matchesKronosRequest, sameKronosSymbol } from '@/lib/kronos-identity';

type PathDirectionReading = { denominator: number; withRecovery: number; withoutRecovery: number; noCounterMove: number;
  medianMaxCounterMoveAtr: number | null; medianFirstCounterMoveStep: number | null; medianRecoveryStep: number | null;
  medianFirstFavorableStep: number | null };
type PathInterpretation = { version: number; status: 'UNAVAILABLE'; reason: string; dataMode: 'CLOSE_ONLY' } | {
  version: number; status: 'AVAILABLE'; dataMode: 'CLOSE_ONLY'; valid: number; atrPeriod: number; atr: number;
  threshold: number; thresholdPct: number; thresholdAtrFactor: number; neutralReturn: number; terminalRangeAtr: number;
  up: PathDirectionReading; down: PathDirectionReading; sideways: number;
  invalidationProximity?: { denominator: number; closedAtOrBeyond: number; approachedWithoutBreach: number; neither: number; scope: 'PRE_TERMINAL_CLOSES' } | null };

export interface KronosResult {
  snapshotId: string; lastClosedAt: number; collectedAt: number; generatedAt: number; validUntil: number;
  referencePrice?: number;
  analysisId?: string; planHash?: string; planFrozenAt?: number; inferenceStartedAt?: number | null; engineVersion?: string | null;
  analysis?: { analysisId: string; snapshotId: string; planHash: string; kronos: { analysisId: string; snapshotId: string; planHash: string } };
  plan?: { direction: string; entry: number | null; stop: number | null; targets: Array<number | null>; geometryValid: boolean; score: number | null; entryType: string };
  closeComparison?: { dataMode: 'CLOSE_ONLY'; intrabarOutcomes: string;
    sameDirection: { count: number; denominator: number } | null;
    pullback: { count: number; denominator: number } | null;
    terminal: { median: number; p10: number; p90: number };
    targets: Array<{ price: number; distancePct: number; terminalBand: string; closeAtOrBeyond: { count: number; denominator: number } }>;
    stop?: { price: number; distancePct: number; terminalBand: string; closeAtOrBeyond: { count: number; denominator: number } } | null;
    stopDistancePct: number | null };
  pathInterpretation?: PathInterpretation;
  horizonMinutes: number; inputCount: number; convergence: string;
  identity: { symbol: string; market: string; exchange: string; timeframe: string };
  comparison: { direction: string; stage: string | null; status: string | null; mode: string; limitations: string[];
    referenceWindow?: { status: string; inputCount?: number; direction?: string; score?: number | null } };
  summary: { requested: number; generated: number; valid: number; neutralReturn?: number; counts: { up: number; down: number; sideways: number };
    trajectory: { median: number; p10: number; p90: number }[] };
}
type Job = { id: string; status: 'PENDING' | 'PROCESSING' | 'AVAILABLE' | 'EXPIRED' | 'ERROR'; result: KronosResult | null;
  symbol?: string; market?: string; exchange?: string; timeframe?: string; viewContextId?: string | null; error?: string | null };
type Identity = { symbol: string; market: string; exchange: string; timeframe: string; userId: string; analysisKey?: string };

export function useKronosObserver(identity: Identity) {
  const key = JSON.stringify(identity);
  const serial = useRef(0);
  const view = useRef<{ key: string; id: string | null }>({ key: '', id: null });
  if (view.current.key !== key) {
    let id: string | null = null;
    try { id = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, '0')).join(''); } catch { /* no secure random source */ }
    view.current = { key, id };
  }
  const viewContextId = view.current.id;
  const [state, setState] = useState<{ key: string; job: Job | null; error: string | null }>({ key, job: null, error: null });
  useEffect(() => { const counter = serial; counter.current++; setState({ key, job: null, error: null }); return () => { counter.current++; }; }, [key]);
  const start = useCallback(async () => {
    const current = ++serial.current;
    setState({ key, job: { id: '', status: 'PENDING', result: null }, error: null });
    try {
      if (!viewContextId) throw new Error('Não foi possível identificar esta análise com segurança.');
      const { userId: _userId, analysisKey: _analysisKey, ...request } = identity;
      const payload = { ...request, viewContextId };
      const response = await authFetch(`${getApiBaseUrl()}/market/kronos/jobs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (!response.ok) throw new Error(({ 401: 'Sessão não autorizada para solicitar cenários.', 403: 'Acesso ao Kronos não autorizado para esta conta.',
        429: 'Fila ocupada. Tente mais tarde.', 503: 'Kronos desativado ou runtime não configurado.' } as Record<number, string>)[response.status] || 'Kronos indisponível para esta análise.');
      let job: Job = (await response.json()).data;
      const jobId = job.id;
      const symbol = job.symbol;
      if (!jobId || !symbol || job.viewContextId !== viewContextId || job.market !== identity.market || job.exchange !== identity.exchange || job.timeframe !== identity.timeframe ||
          !matchesKronosRequest(identity.symbol, symbol, identity.market)) throw new Error('Identidade da projeção não corresponde à solicitação.');
      while (current === serial.current) {
        if (job.id !== jobId || job.viewContextId !== viewContextId || job.symbol !== symbol || job.market !== identity.market || job.exchange !== identity.exchange || job.timeframe !== identity.timeframe) throw new Error('Identidade da projeção não corresponde à solicitação.');
        if (job.status === 'AVAILABLE') {
          const result = job.result;
          if (!result || !sameKronosSymbol(result.identity.symbol, symbol) || result.identity.market !== identity.market ||
              result.identity.exchange !== identity.exchange || result.identity.timeframe !== identity.timeframe ||
              !Number.isFinite(result.validUntil) || Date.now() >= result.validUntil ||
              !result.plan || !result.analysisId || !/^[a-f0-9]{64}$/.test(result.planHash || '') ||
              result.analysis?.analysisId !== result.analysisId || result.analysis?.snapshotId !== result.snapshotId || result.analysis?.planHash !== result.planHash ||
              result.analysis?.kronos?.analysisId !== result.analysisId || result.analysis?.kronos?.snapshotId !== result.snapshotId || result.analysis?.kronos?.planHash !== result.planHash)
            throw new Error('Projeção vencida ou incompatível com esta análise.');
        }
        setState({ key, job, error: null });
        if (!['PENDING', 'PROCESSING'].includes(job.status)) break;
        await new Promise(resolve => setTimeout(resolve, 4000));
        if (current !== serial.current) return;
        const poll = await authFetch(`${getApiBaseUrl()}/market/kronos/jobs/${encodeURIComponent(job.id)}`);
        if (!poll.ok) throw new Error('Não foi possível consultar a projeção.');
        job = (await poll.json()).data;
      }
    } catch (error) {
      if (current === serial.current) setState({ key, job: null, error: error instanceof Error ? error.message : 'Kronos indisponível.' });
    }
  }, [key, identity, viewContextId]);
  const current = state.key === key ? state : { key, job: null, error: null };
  useEffect(() => {
    const result = current.job?.result;
    if (current.job?.status !== 'AVAILABLE' || !result) return;
    const delay = Math.max(0, result.validUntil - Date.now());
    const timer = setTimeout(() => setState(value => value.key === key && value.job?.id === current.job?.id
      ? { ...value, job: { ...value.job, status: 'EXPIRED', result: null } } : value), delay);
    return () => clearTimeout(timer);
  }, [current.job, key]);
  return { ...current, start };
}

export function KronosScenarios({ state, supported, unavailableReason }: { state: ReturnType<typeof useKronosObserver>; supported: boolean; unavailableReason?: string | null }) {
  const result = state.job?.status === 'AVAILABLE' ? state.job.result : null;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!result) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [result]);
  const jobError = ({ INSUFFICIENT_CLOSED_CANDLES: 'Histórico insuficiente: são necessários 512 candles fechados.',
    INSTRUMENT_NOT_AVAILABLE: 'Ativo indisponível na corretora e no mercado selecionados.',
    HISTORY_IDENTITY_UNVERIFIED: 'Não foi possível confirmar a fonte do histórico.',
    HTF_SOURCE_UNVERIFIED: 'Não foi possível confirmar os contextos de outros períodos.',
    KRONOS_TIMEOUT: 'A projeção demorou além do limite permitido.', KRONOS_RUNTIME_UNAVAILABLE: 'O runtime Kronos não está configurado.' } as Record<string, string>)[state.job?.error || ''];
  const status = state.error || jobError || ({ PENDING: 'Na fila', PROCESSING: 'Processando', AVAILABLE: 'Disponível', EXPIRED: 'Vencido', ERROR: 'Indisponível' } as const)[state.job?.status || 'PENDING'];
  const directionLabel = result?.comparison.direction === 'NO_TRADE' ? 'sem direção liberada' : result?.comparison.direction;
  const stageCode = result?.comparison.status || result?.comparison.stage || '';
  const stageLabel = ({ WAIT_PULLBACK: 'aguardando pullback', WATCHING: 'em observação', BLOCKED: 'entrada bloqueada',
    ENTRY: 'entrada em avaliação', EXECUTABLE: 'plano em avaliação', NEUTRAL: 'aguardando gatilho' } as Record<string, string>)[stageCode] || 'aguardando confirmação';
  const price = (value: number) => new Intl.NumberFormat('pt-BR', { maximumSignificantDigits: 8 }).format(value);
  const percentage = (count: number, denominator: number) => denominator ? `${(100 * count / denominator).toFixed(1)}%` : 'indisponível';
  const bandLabel = (band: string) => ({ BELOW_P10: 'abaixo de P10', WITHIN_P10_P90: 'dentro de P10–P90', ABOVE_P90: 'acima de P90' } as Record<string, string>)[band] || 'indisponível';
  const close = result?.closeComparison;
  const paths = result?.pathInterpretation;
  const jointSummary = ({ ALIGNED: 'Os fechamentos terminais favorecem a direção da análise B; isso não confirma entrada.',
    DIVERGENT: 'Os fechamentos terminais favorecem a direção contrária à análise B; a divergência não altera o sinal.',
    INCONCLUSIVE: 'Os caminhos não atingem o limiar experimental de convergência com a análise B.',
    UNAVAILABLE: 'Não há direção comparável na análise B.' } as Record<string, string>)[result?.convergence || ''] || 'Comparação com B indisponível.';
  const alignedGroup = paths?.status === 'AVAILABLE' ? result?.plan?.direction === 'LONG' ? paths.up : result?.plan?.direction === 'SHORT' ? paths.down : null : null;
  const sequenceLabels = alignedGroup ? [
    { count: alignedGroup.withRecovery, label: 'movimento contrário relevante seguido de recuperação por fechamento' },
    { count: alignedGroup.withoutRecovery, label: 'movimento contrário relevante sem recuperação posterior suficiente' },
    { count: alignedGroup.noCounterMove, label: 'nenhum movimento contrário relevante antes do último fechamento' },
  ].sort((a, b) => b.count - a.count) : [];
  const sequenceSummary = alignedGroup?.denominator
    ? sequenceLabels[0].count === sequenceLabels[1].count ? 'Os padrões mais frequentes ficaram empatados.'
      : `Entre os caminhos que terminaram na direção de B, a categoria mais frequente foi ${sequenceLabels[0].label} (${sequenceLabels[0].count}/${alignedGroup.denominator}).`
    : null;
  return <section className="border border-white/10 bg-black/20 p-4" aria-label="Cenários Kronos">
    <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-sm font-semibold text-white">Kronos × análise Andros</h3>
      <button type="button" onClick={state.start} disabled={!supported || ['PENDING', 'PROCESSING'].includes(state.job?.status || '')} className="min-h-10 border border-white/20 px-3 text-xs text-white disabled:opacity-50">Gerar cenários</button></div>
    {!supported ? <p className="mt-2 text-xs text-white/60">{unavailableReason || 'Indisponível para esta conta, fonte ou timeframe.'}</p> :
      <p className="mt-2 text-xs text-white/60">{state.job || state.error ? status : 'Aguardando solicitação'}</p>}
    {result && <div className="mt-3 space-y-2 text-xs leading-5 text-white/75">
      <p>Andros B observacional: {directionLabel} · Situação: {stageLabel}</p>
      {result.comparison.referenceWindow?.status === 'AVAILABLE' && <p>Referência isolada de janela curta: {result.comparison.referenceWindow.inputCount} candles, {result.comparison.referenceWindow.direction}, score {result.comparison.referenceWindow.score ?? 'indisponível'}; B: 512 candles, {result.comparison.direction}, score {result.plan?.score ?? 'indisponível'}. Não é a análise A ao vivo.</p>}
      {result.plan && <p>Plano B congelado: entrada {result.plan.entry == null ? 'indisponível' : price(result.plan.entry)} · stop {result.plan.stop == null ? 'indisponível' : price(result.plan.stop)} · alvos {result.plan.targets.filter((v): v is number => v != null).map(price).join(', ') || 'indisponíveis'} · score técnico {result.plan.score ?? 'indisponível'} · tipo de entrada não informado.</p>}
      {result.plan && result.plan.direction !== 'NO_TRADE' && !result.plan.geometryValid && <p className="text-amber-200/80">Plano B incompleto ou com geometria inválida; níveis não autorizam entrada.</p>}
      <p>{result.summary.counts.up} alta · {result.summary.counts.down} queda · {result.summary.counts.sideways} laterais ({result.summary.valid}/{result.summary.requested} válidos)</p>
      <p>Convergência com B: {({ ALIGNED: 'alinhado', DIVERGENT: 'divergente', INCONCLUSIVE: 'inconclusivo', UNAVAILABLE: 'indisponível' } as Record<string, string>)[result.convergence] || 'indisponível'} · Horizonte: {result.horizonMinutes} min</p>
      <p className="text-white/90"><strong>Leitura conjunta com B:</strong> {jointSummary} {sequenceSummary}</p>
      {paths?.status === 'UNAVAILABLE' && <p>Leitura sequencial indisponível: {paths.reason === 'ATR_UNAVAILABLE' ? 'ATR do histórico não disponível ou sem variação.' : 'dados numéricos fora da faixa suportada.'}</p>}
      {paths?.status === 'AVAILABLE' && <div className="border-t border-white/10 pt-3" aria-label="Leitura dos caminhos Kronos">
        <p className="font-semibold text-white">Leitura sequencial dos caminhos</p>
        <p>Limiar experimental: maior entre {paths.thresholdAtrFactor} ATR{paths.atrPeriod} e a margem neutra; {price(paths.threshold)} ({paths.thresholdPct.toFixed(2)}% da referência). Faixa terminal P10–P90: {paths.terminalRangeAtr.toFixed(2)} ATR.</p>
        {([['alta', paths.up], ['baixa', paths.down]] as const).map(([direction, group]) => <div key={direction} className="mt-2">
          {group.denominator ? <>
            <p>Entre {group.denominator}/{paths.valid} caminhos que terminaram em {direction}: {group.withRecovery}/{group.denominator} tiveram movimento contrário relevante e recuperação posterior por fechamento; {group.withoutRecovery}/{group.denominator} tiveram movimento contrário sem essa recuperação; {group.noCounterMove}/{group.denominator} não tiveram movimento contrário relevante antes do fechamento final.</p>
            <p>Medianas: maior movimento contrário {group.medianMaxCounterMoveAtr == null ? 'indisponível' : `${group.medianMaxCounterMoveAtr.toFixed(2)} ATR`}; primeiro fechamento favorável à referência {group.medianFirstFavorableStep == null ? 'indisponível' : `passo ${group.medianFirstFavorableStep}`}; primeiro movimento contrário {group.medianFirstCounterMoveStep == null ? 'não observado' : `passo ${group.medianFirstCounterMoveStep}`}; recuperação {group.medianRecoveryStep == null ? 'não observada' : `passo ${group.medianRecoveryStep}`}.</p>
          </> : <p>Nenhum caminho terminou em {direction} fora da margem neutra.</p>}
        </div>)}
        {paths.invalidationProximity && paths.invalidationProximity.denominator > 0 && <p className="mt-2">Entre {paths.invalidationProximity.denominator} caminhos que terminaram na direção de B, antes do fechamento final: {paths.invalidationProximity.closedAtOrBeyond}/{paths.invalidationProximity.denominator} fecharam na invalidação ou além; {paths.invalidationProximity.approachedWithoutBreach}/{paths.invalidationProximity.denominator} chegaram a até {price(paths.threshold)} dela sem fechamento na invalidação. Contagem independente de entrada.</p>}
        <p className="mt-2 text-white/60">A leitura usa apenas fechamentos e é experimental. A recuperação pode ocorrer antes de novas oscilações; não confirma tendência, pavios, preenchimento de ordens ou entrada.</p>
      </div>}
      {close && <>
        {close.sameDirection && <p>Mesma direção ao final: {close.sameDirection.count}/{close.sameDirection.denominator} ({percentage(close.sameDirection.count, close.sameDirection.denominator)}). Convergência exige 60% dos caminhos válidos; margem neutra {result.summary.neutralReturn == null ? 'indisponível' : `${(result.summary.neutralReturn * 100).toFixed(2)}%`}. Critérios experimentais.</p>}
        <p>Fechamento final projetado: mediana {price(close.terminal.median)} · P10–P90 {price(close.terminal.p10)} a {price(close.terminal.p90)}.</p>
        {close.pullback && close.pullback.denominator > 0 && <p>Entre os caminhos favoráveis, {close.pullback.count}/{close.pullback.denominator} ({percentage(close.pullback.count, close.pullback.denominator)}) fecharam contra a referência antes do fim. Isso não mede pavios.</p>}
        {close.targets.map((target, index) => <p key={`${index}-${target.price}`}>Alvo {index + 1}: {price(target.price)} ({target.distancePct.toFixed(2)}% da referência); {target.closeAtOrBeyond.count}/{target.closeAtOrBeyond.denominator} caminhos tiveram fechamento nesse nível ou além. Faixa terminal: {bandLabel(target.terminalBand)}.</p>)}
        {close.stop && <p>Stop: {price(close.stop.price)} ({close.stop.distancePct.toFixed(2)}% da referência); {close.stop.closeAtOrBeyond.count}/{close.stop.closeAtOrBeyond.denominator} caminhos tiveram fechamento nesse nível ou além. Faixa terminal: {bandLabel(close.stop.terminalBand)}.</p>}
        <p>Esses fechamentos são contados independentemente da entrada. TP antes do stop e sequência intrabar estão indisponíveis; fechamento no nível não garante execução.</p>
      </>}
      <p>Último fechamento: {new Date(result.lastClosedAt).toLocaleString('pt-BR')} · Idade: {Math.max(0, Math.floor((now - result.lastClosedAt) / 60_000))} min · Início: {result.inferenceStartedAt ? new Date(result.inferenceStartedAt).toLocaleString('pt-BR') : 'indisponível'} · Término: {new Date(result.generatedAt).toLocaleString('pt-BR')}</p>
      <p>Fim do horizonte: {new Date(result.lastClosedAt + result.horizonMinutes * 60_000).toLocaleString('pt-BR')} · Validade do snapshot: {new Date(result.validUntil).toLocaleString('pt-BR')} · Prazo de entrada do plano: não informado.</p>
      <p className="text-amber-200/80">Nova leitura B isolada, com limitações de contexto; não é a análise operacional original nem libera entrada.</p>
    </div>}
    <p className="mt-3 text-xs text-white/45">Distribuição dos cenários gerados; não representa probabilidade de acerto.</p>
  </section>;
}
