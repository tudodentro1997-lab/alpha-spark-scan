import { useEffect, useMemo, useRef, useState } from 'react';
import { CandlestickChart, Check, Clock, Minus, X } from 'lucide-react';
import { createChart, LineStyle, TickMarkType, type Time, type UTCTimestamp } from 'lightweight-charts';
import {
  AndrosButton, AndrosModal, AndrosModalContent, AndrosModalDescription, AndrosModalTitle, AndrosModalTrigger,
  AndrosTabs, AndrosTabsContent, AndrosTabsList, AndrosTabsTrigger,
} from '@/design-system/components';
import type { ChartInterval, OHLCBar } from '@/hooks/useTradingChart';
import { formatAssetPrice, getSimulationPriceFormat } from '@/lib/price-format';
import { buildChartSimulation, simulationStepSeconds, type SimulationContext, type SimulationMode } from '@/lib/chart-simulation';
import type { OfficialIndicatorSnapshot } from '@/lib/official-indicator-snapshot';
import { resolveSimulationHistory } from '@/lib/simulation-history';

type Scenario = NonNullable<ReturnType<typeof buildChartSimulation>>;
const modes: { value: SimulationMode; label: string }[] = [
  { value: 'LONG', label: 'LONG' }, { value: 'SHORT', label: 'SHORT' }, { value: 'FAKEOUT', label: 'Falso rompimento' },
];
const statusIcon = { ilustrado: Check, pendente: Clock, invalidado: X, 'indisponível': Minus };
const statusTone = { ilustrado: 'info', pendente: 'gold', invalidado: 'negative', 'indisponível': 'text-muted' };

function SimulationChart({ history, result, interval, tick }: { history: OHLCBar[]; result: Scenario; interval: ChartInterval; tick?: number }) {
  const pane = useRef<HTMLDivElement>(null);
  const boundary = useRef<HTMLDivElement>(null);
  const bandLayer = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(false);
  const [outside, setOutside] = useState<string[]>([]);
  useEffect(() => {
    const host = pane.current;
    const divider = boundary.current;
    const overlay = bandLayer.current;
    if (!host || !divider || !overlay) return;
    const styles = getComputedStyle(host);
    const color = (tone: string) => styles.getPropertyValue('--ads-' + tone).trim();
    const last = history[history.length - 1];
    const seconds = simulationStepSeconds(interval);
    const start = last.time + seconds;
    const chartTime = (time: number) => time as UTCTimestamp;
    const stepLabel = (time: Time) => '+' + ((Number(time) - last.time) / seconds) + 'c';
    const dateLabel = (time: Time, short: boolean) => new Date(Number(time) * 1000).toLocaleString('pt-BR',
      short ? { day: '2-digit', month: '2-digit', timeZone: 'UTC' } : { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
    let chart: ReturnType<typeof createChart> | undefined;
    let observer: ResizeObserver | undefined;
    let dividerFrame = 0;
    try {
      const instance = createChart(host, {
        layout: { background: { color: color('bg') }, textColor: color('text-muted'), fontSize: 11 },
        grid: { vertLines: { color: color('bg-secondary') }, horzLines: { color: color('bg-secondary') } },
        rightPriceScale: { borderColor: color('border') },
        timeScale: {
          borderColor: color('border'), timeVisible: true, secondsVisible: false, rightOffset: 2,
          tickMarkFormatter: (time, type) => Number(time) >= start ? stepLabel(time)
            : type >= TickMarkType.Time && seconds < 86400 ? new Date(Number(time) * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) : dateLabel(time, true),
        },
        localization: { timeFormatter: time => Number(time) >= start ? stepLabel(time) : dateLabel(time, false) },
        handleScroll: false,
        handleScale: false,
      });
      chart = instance;
      const shared = { priceLineVisible: false, lastValueVisible: false, priceFormat: getSimulationPriceFormat(last.close, tick) };
      const real = instance.addCandlestickSeries({
        ...shared, upColor: color('positive'), downColor: color('negative'), borderVisible: false,
        wickUpColor: color('positive'), wickDownColor: color('negative'),
      });
      const hypothetical = instance.addCandlestickSeries({
        ...shared, upColor: color('gold'), downColor: color('info'), borderVisible: false,
        wickUpColor: color('gold'), wickDownColor: color('info'),
      });
      real.setData(history.map(({ time, open, high, low, close }) => ({ time: chartTime(time), open, high, low, close })));
      hypothetical.setData(result.candles.map(({ step, open, high, low, close }) => ({
        time: chartTime(last.time + step * seconds), open, high, low, close,
      })));
      hypothetical.setMarkers(result.candles.filter(bar => bar.event).map((bar, index) => ({
        time: chartTime(last.time + bar.step * seconds), position: 'aboveBar', color: color('gold'), shape: 'circle',
        text: String(index + 1),
      })));
      const outlines = new Map(result.levels.map(line => [line.price, line]));
      for (const band of result.bands) {
        for (const price of [band.min, band.max]) {
          if (!outlines.has(price)) outlines.set(price, { label: band.label, price, tone: band.tone });
        }
      }
      for (const line of outlines.values()) {
        real.createPriceLine({ price: line.price, color: color(line.tone), lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false });
      }
      const updateDivider = () => {
        const first = instance.timeScale().timeToCoordinate(chartTime(start));
        const previous = instance.timeScale().timeToCoordinate(chartTime(last.time));
        const plotWidth = instance.timeScale().width();
        const plotHeight = host.clientHeight - instance.timeScale().height();
        const isVisible = (y: number | null) => y !== null && y >= 0 && y <= plotHeight;
        const offscreen = result.levels.filter(line => !isVisible(real.priceToCoordinate(line.price))).map(line => line.label);
        result.bands.forEach((band, index) => {
          const node = overlay.children[index] as HTMLDivElement | undefined;
          if (!node) return;
          const upper = real.priceToCoordinate(band.max);
          const lower = real.priceToCoordinate(band.min);
          if (upper === null || lower === null || upper > plotHeight || lower < 0) {
            node.style.display = 'none';
            offscreen.push(band.label);
            return;
          }
          const top = Math.max(upper, 0);
          node.style.display = 'block';
          node.style.top = top + 'px';
          node.style.height = Math.max(1, Math.min(plotHeight, lower) - top) + 'px';
          node.style.width = plotWidth + 'px';
        });
        setOutside(offscreen);
        if (first !== null && previous !== null && plotWidth > first) {
          const x = (first + previous) / 2;
          divider.style.display = 'block';
          divider.style.left = x + 'px';
          divider.style.width = plotWidth - x + 'px';
        }
      };
      const resize = () => {
        const width = host.clientWidth;
        if (width === 0) return;
        instance.resize(width, host.clientHeight);
        const historyCount = width < 480 ? 20 : 36;
        instance.timeScale().setVisibleLogicalRange({
          from: Math.max(-1, history.length - historyCount - 1),
          to: history.length + result.candles.length + 1,
        });
        cancelAnimationFrame(dividerFrame);
        dividerFrame = requestAnimationFrame(updateDivider);
      };
      observer = new ResizeObserver(resize);
      observer.observe(host);
      resize();
    } catch {
      setError(true);
    }
    return () => {
      cancelAnimationFrame(dividerFrame);
      observer?.disconnect();
      chart?.remove();
    };
  }, [history, interval, result, tick]);

  return (
    <div>
      <div className="relative overflow-hidden rounded-lg border border-[var(--ads-border)]">
      <div ref={pane} role="img" aria-label="Candles históricos à esquerda e hipotéticos à direita" className="h-[280px] w-full sm:h-[390px]" />
      <div ref={boundary} data-testid="simulation-boundary" aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-10 hidden border-l-2 border-dashed border-[var(--ads-gold)] bg-[var(--ads-gold)]/[0.06]" />
      <div ref={bandLayer} aria-hidden="true" className="pointer-events-none absolute inset-0">
        {result.bands.map(band => <div key={band.label} className="absolute left-0 hidden opacity-10" style={{ backgroundColor: 'var(--ads-' + band.tone + ')' }} />)}
      </div>
      {error && <p role="status" className="absolute inset-0 grid place-items-center bg-[var(--ads-bg)] p-4 text-sm">Gráfico indisponível neste dispositivo. O checklist segue disponível.</p>}
      </div>
      {outside.length > 0 && <p className="mt-2 text-xs text-[var(--ads-text-muted)]">Fora da escala visível: {outside.join(', ')}.</p>}
    </div>
  );
}

interface AssetSimulationDialogProps {
  symbol: string;
  canonicalSymbol: string;
  market: string;
  attached?: OfficialIndicatorSnapshot | null;
  interval: ChartInterval;
  history: OHLCBar[];
  loading: boolean;
  context: SimulationContext;
}

export function AssetSimulationDialog({ symbol, canonicalSymbol, market, attached, interval, history, loading, context }: AssetSimulationDialogProps) {
  const [snapshot, setSnapshot] = useState<ReturnType<typeof resolveSimulationHistory> | null>(null);
  const [mode, setMode] = useState<SimulationMode>('LONG');
  const result = useMemo(() => snapshot ? buildChartSimulation(snapshot.history, mode, snapshot.context) : null, [snapshot, mode]);
  const source = snapshot?.context;
  const blockers = [...new Set([...(source?.blockers ?? []), ...(result?.reasons ?? [])])].filter(item => typeof item === 'string' && item.trim());

  return (
    <AndrosModal open={snapshot !== null} onOpenChange={open => {
      if (!open) { setSnapshot(null); return; }
      const selected = resolveSimulationHistory({ symbol: canonicalSymbol, market, context, attached, chartInterval: interval, chartHistory: history, now: Date.now() });
      setMode(selected.context.direction ?? 'LONG');
      setSnapshot(selected);
    }}>
      <AndrosModalTrigger asChild>
        <AndrosButton disabled={loading} className="w-full justify-center sm:w-auto">
          <CandlestickChart size={17} aria-hidden="true" /> Abrir gráfico simulado
        </AndrosButton>
      </AndrosModalTrigger>
      <AndrosModalContent className="max-h-[calc(100dvh-24px)] w-[calc(100%-24px)] max-w-[1120px] overflow-y-auto rounded-lg border-[var(--ads-border)] bg-[var(--ads-bg-secondary)] p-4 text-[var(--ads-text)] sm:p-6 [&>button]:right-2 [&>button]:top-2 [&>button]:grid [&>button]:size-11 [&>button]:place-items-center">
        <header className="min-w-0 space-y-2 pr-10">
          <AndrosModalTitle className="break-words text-xl tracking-normal">Gráfico simulado · {symbol}</AndrosModalTitle>
          <AndrosModalDescription className="text-[var(--ads-text-muted)]">
            Candles {(snapshot?.interval ?? interval).toUpperCase()}
            {snapshot?.official ? ' · Snapshot da análise · ' + snapshot.exchange : ' · Histórico do gráfico'}
            {snapshot?.lastClose ? ' · ' + new Date(snapshot.lastClose).toLocaleString('pt-BR', { timeZone: 'UTC' }) + ' UTC' : ''}
          </AndrosModalDescription>
          <p className="text-sm font-semibold text-[var(--ads-gold-highlight)]">Simulação hipotética · Não é previsão</p>
          {snapshot && !snapshot.official && <p className="text-xs text-[var(--ads-text-muted)]">Sem snapshot oficial válido. Ilustração genérica sem níveis ou condições da análise.</p>}
          {snapshot?.official && !result?.conditional && (
            <p className="break-words text-xs text-[var(--ads-gold-highlight)]">
              Sem gatilho condicional oficial para este lado. {source?.analysisMessage}
            </p>
          )}
        </header>
        <AndrosTabs value={mode} onValueChange={value => setMode(value as SimulationMode)} className="min-w-0">
          <AndrosTabsList aria-label="Cenário hipotético" className="grid h-auto w-full grid-cols-[1fr_1fr_1.6fr] gap-1 bg-[var(--ads-bg)] p-1 sm:max-w-md">
            {modes.map(item => <AndrosTabsTrigger key={item.value} value={item.value} className="min-h-11 min-w-0 whitespace-normal px-1 text-xs tracking-normal text-[var(--ads-text-muted)] data-[state=active]:bg-[var(--ads-surface-raised)] data-[state=active]:text-[var(--ads-gold-highlight)] sm:text-sm">{item.label}</AndrosTabsTrigger>)}
          </AndrosTabsList>
          <AndrosTabsContent value={mode} className="mt-4 min-w-0">
            {result && snapshot ? (
              <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
                <section className="min-w-0 space-y-3" aria-label="Trajetória do preço">
                  <SimulationChart key={mode} history={snapshot.history} result={result} interval={snapshot.interval} tick={source?.priceTickSize} />
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--ads-text-muted)]">
                    <span><span aria-hidden="true" className="text-[var(--ads-positive)]">■ </span>Histórico real (UTC)</span>
                    <span><span aria-hidden="true" className="text-[var(--ads-gold)]">┊ </span>Simulação hipotética (+ candles)</span>
                  </div>
                  <dl className="flex flex-wrap gap-2" aria-label="Níveis técnicos">
                    {result.bands.map(band => (
                      <div key={band.label} className="grid min-w-0 gap-1 rounded-md border border-[var(--ads-border)] px-2 py-1 text-xs">
                        <dt style={{ color: 'var(--ads-' + band.tone + ')' }}>{band.label}</dt>
                        <dd title={`${band.min} – ${band.max}`} className="break-words font-mono tabular-nums">{formatAssetPrice(band.min)} – {formatAssetPrice(band.max)}</dd>
                        {band.zone && <dd className="break-words text-[var(--ads-text-muted)]" title={band.zone.id}>
                          {String(Array.isArray(band.zone.timeframes) && band.zone.timeframes.join(' / ') || band.zone.timeframe || 'TF indisponível').toUpperCase()}
                          {' · '}{band.zone.source === 'confluence' ? 'Confluência de zonas' : ({
                            swing_cluster: 'Agrupamento de pivôs', structure: 'Estrutura', order_block: 'Bloco de ordens', fair_value_gap: 'FVG',
                          } as Record<string, string>)[band.zone.source ?? ''] || 'Zona estrutural'}
                          {String(band.zone.type).startsWith('swing_high') && band.label === 'Zona de suporte' ||
                           String(band.zone.type).startsWith('swing_low') && band.label === 'Zona de resistência' ? ' · Possível inversão de papel' : ''}
                        </dd>}
                      </div>
                    ))}
                    {result.levels.map(line => (
                      <div key={line.label} className="flex min-w-0 flex-wrap items-baseline gap-x-2 rounded-md border border-[var(--ads-border)] px-2 py-1 text-xs">
                        <dt style={{ color: 'var(--ads-' + line.tone + ')' }}>{line.label}</dt>
                        <dd title={String(line.price)} className="font-mono tabular-nums">{formatAssetPrice(line.price)}</dd>
                      </div>
                    ))}
                  </dl>
                  {result.derivedLevel && <p className="text-xs text-[var(--ads-text-muted)]">Nível didático extraído do extremo recente do histórico.</p>}
                  {!result.reachable && <p className="text-xs text-[var(--ads-gold-highlight)]">O nível está distante para este recorte. O cenário ilustra apenas a aproximação.</p>}
                  {result.candles.some(bar => bar.event) && (
                    <ol className="flex list-inside list-decimal flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--ads-text-muted)] marker:text-[var(--ads-gold-highlight)]">
                      {result.candles.filter(bar => bar.event).map(bar => <li key={bar.step}>{bar.event}</li>)}
                    </ol>
                  )}
                </section>
                <section className="min-w-0 space-y-3 rounded-lg border border-[var(--ads-border)] bg-[var(--ads-surface)] p-3" aria-label="Critérios do cenário">
                  <h3 className="text-base font-semibold">Eventos da ilustração</h3>
                  <p className="break-words text-xs text-[var(--ads-text-muted)]">
                    {mode === 'FAKEOUT' ? 'Falha no rompimento ' + (result.direction === 'LONG' ? 'de alta' : 'de baixa') : mode === 'LONG' ? 'Confirmação de alta' : 'Confirmação de baixa'}
                    {source?.trend ? ' · Tendência na análise: ' + source.trend : ''}
                    {source?.movement ? ' · ' + source.movement : ''}
                  </p>
                  <ul className="divide-y divide-[var(--ads-border)]">
                    {result.checks.map((check, index) => {
                      const Status = statusIcon[check.status];
                      return <li key={index} className="grid gap-1 py-2 text-sm">
                        <span className="break-words">{check.label}</span>
                        <span className="flex items-center gap-1 text-xs capitalize" style={{ color: 'var(--ads-' + statusTone[check.status] + ')' }}>
                          <Status size={14} aria-hidden="true" /> {check.status}
                        </span>
                      </li>;
                    })}
                  </ul>
                  {snapshot.official && <div className="space-y-2 border-t border-[var(--ads-border)] pt-3">
                    <h3 className="text-base font-semibold">O que precisa acontecer</h3>
                    {result.officialChecks.length ? <ul className="space-y-2 text-xs">
                      {result.officialChecks.map(check => <li key={check.label} className="break-words">
                        <span className="text-[var(--ads-gold-highlight)]">{check.status === 'indisponível' ? 'Indisponível' : 'Pendente no mercado'}</span>
                        {' · '}{check.label}
                      </li>)}
                    </ul> : <p className="text-xs text-[var(--ads-text-muted)]">Condições oficiais indisponíveis para este lado.</p>}
                  </div>}
                  {result.rr && <p className="break-words text-xs text-[var(--ads-text-muted)]">Risco/retorno informado na análise: {result.rr}</p>}
                  {result.invalidation && <p className="break-words text-xs text-[var(--ads-text-muted)]">Invalidação na análise: {result.invalidation}</p>}
                  {blockers.length > 0 && <details className="text-xs text-[var(--ads-text-muted)]">
                    <summary className="min-h-11 cursor-pointer py-3 text-[var(--ads-gold-highlight)]">Bloqueios da análise ({blockers.length})</summary>
                    <ul className="space-y-2">{blockers.map(item => <li className="break-words" key={item}>{item}</li>)}</ul>
                  </details>}
                </section>
              </div>
            ) : (
              <p role="status" className="rounded-lg border border-[var(--ads-border)] p-4 text-sm text-[var(--ads-text-muted)]">
                Histórico insuficiente, desatualizado ou com lacunas. São necessários ao menos 20 candles fechados válidos e com variação de preço.
              </p>
            )}
          </AndrosTabsContent>
        </AndrosTabs>
      </AndrosModalContent>
    </AndrosModal>
  );
}
