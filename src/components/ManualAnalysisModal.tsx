import { useEffect, useRef, useState } from 'react';
import { Activity, BarChart3, Brain, Clock3, Database, ShieldCheck, Target } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { fetchPrice, type SupportedMarketType } from '@/lib/exchange-hub-api';
import { fetchHomeCandles, type HomeCandle } from '@/lib/home-market-data';
import { ScanAssetIcon } from './ScanAssetIcon';
import { AndrosAnimatedLogo } from './AndrosAnimatedLogo';
import '@/styles/manual-analysis.css';

interface ManualAnalysisModalProps {
  isOpen: boolean;
  symbol: string;
  onComplete: () => void;
  onCancel?: () => void;
  isDataLoaded?: boolean;
  speed?: 'normal' | 'fast';
  logs?: string[];
  timeframe?: string;
  market?: SupportedMarketType;
}

const STEPS = [
  'Coletando dados de preço e volume',
  'Analisando indicadores técnicos',
  'Validando contexto de mercado',
  'Comparando oportunidades',
  'Finalizando análise do ativo',
];

const ORBIT_DIRECTIONS = ['one', 'two', 'three'] as const;

function BrainOrbits({ layer }: { layer: 'back' | 'front' }) {
  return <div className={`manual-analysis-orbits manual-analysis-orbits-${layer}`} aria-hidden="true">
    {ORBIT_DIRECTIONS.map((direction) => <svg key={direction} className={`manual-analysis-orbit manual-analysis-orbit-${direction}`} viewBox="0 0 240 110" preserveAspectRatio="none">
      <ellipse className="manual-analysis-orbit-track" cx="120" cy="55" rx="116" ry="50" />
      <ellipse className="manual-analysis-ray" cx="120" cy="55" rx="116" ry="50" pathLength="100" />
    </svg>)}
  </div>;
}

const MARKET_LABELS: Record<SupportedMarketType, string> = {
  spot: 'Spot', futures: 'Futuros', forex: 'Forex', stock: 'Ações', commodity: 'Commodities',
};

function formatElapsed(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function matchesPriceSymbol(requested: string, returned: unknown, market: SupportedMarketType): boolean {
  if (typeof returned !== 'string') return false;
  const normalized = (value: string) => value.trim().toUpperCase().replace(/[\s/-]/g, '');
  const input = normalized(requested);
  const actual = normalized(returned);
  if (input.includes(':')) return input === actual;
  const [baseActual, settlement] = actual.split(':');
  if (settlement && ['USDT', 'USDC', 'BUSD', 'DAI'].some((quote) => baseActual.endsWith(quote) && settlement !== quote)) return false;
  if (input === baseActual) return true;
  return (market === 'spot' || market === 'futures') && !input.endsWith('USDT') && !input.endsWith('USDC') && baseActual === `${input}USDT`;
}

export function ManualAnalysisModal({ isOpen, symbol, onComplete, onCancel, isDataLoaded = false, timeframe, market }: ManualAnalysisModalProps) {
  const [elapsed, setElapsed] = useState(0);
  const [chartData, setChartData] = useState<{ key: string; candles: HomeCandle[] }>({ key: '', candles: [] });
  const [quote, setQuote] = useState<{ key: string; price: number; timestamp: number } | null>(null);
  const completed = useRef(false);
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;
  const name = symbol.trim().toUpperCase() || 'ativo selecionado';
  const period = timeframe?.trim().toUpperCase();
  const validSymbol = /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+(?::[A-Za-z0-9_.-]+)?)?$/.test(symbol.trim());
  const chartKey = `${symbol}|${market || ''}|${timeframe || ''}`;
  const candles = chartData.key === chartKey ? chartData.candles : [];
  const quoteAge = quote ? Date.now() - quote.timestamp : Infinity;
  const currentPrice = quote?.key === chartKey && quoteAge >= 0 && quoteAge <= 60_000 ? quote.price : null;
  const cancel = onCancel || onComplete;

  useEffect(() => {
    let active = true;
    setChartData({ key: chartKey, candles: [] });
    if (isOpen && validSymbol && market && timeframe) {
      void fetchHomeCandles(symbol, timeframe, 32, market).then((data) => { if (active) setChartData({ key: chartKey, candles: data }); }).catch(() => { if (active) setChartData({ key: chartKey, candles: [] }); });
    }
    return () => { active = false; };
  }, [isOpen, symbol, timeframe, market, chartKey, validSymbol]);

  useEffect(() => {
    let active = true;
    setQuote(null);
    if (isOpen && validSymbol && market) {
      void fetchPrice(symbol, market).then((data) => {
        const price = Number(data?.price);
        const timestamp = Number(data?.timestamp);
        if (active && matchesPriceSymbol(symbol, data?.symbol, market) && Number.isFinite(price) && price > 0 && Number.isFinite(timestamp)) setQuote({ key: chartKey, price, timestamp });
      }).catch(() => {});
    }
    return () => { active = false; };
  }, [isOpen, symbol, market, chartKey, validSymbol]);

  useEffect(() => {
    if (!isOpen) { completed.current = false; return; }
    const start = Date.now();
    setElapsed(0);
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, symbol]);

  useEffect(() => {
    if (isOpen && isDataLoaded && !completed.current) {
      completed.current = true;
      completeRef.current();
    }
  }, [isOpen, isDataLoaded]);

  return <Dialog open={isOpen} onOpenChange={(open) => { if (!open) cancel(); }}>
    <DialogContent className="manual-analysis-dialog" overlayClassName="manual-analysis-overlay">
      <DialogTitle className="sr-only">Análise de {name}</DialogTitle>
      <DialogDescription className="sr-only">Análise do ativo selecionado. O servidor não informa etapas intermediárias.</DialogDescription>
      <div className="manual-analysis-shell">
        <header className="manual-analysis-brand">
          {isOpen && !isDataLoaded && <AndrosAnimatedLogo mode="energy" className="h-10 w-10 shrink-0" />}
          <div><strong>ANDROS</strong><span>DISCIPLINA EM DADOS</span></div>
        </header>
        <div className="manual-analysis-heading">
          <h2>Analisando <em>{name}</em></h2>
          <p>O Andros está analisando apenas o ativo selecionado, utilizando critérios técnicos, fluxo e contexto de mercado.</p>
        </div>

        <div className="manual-analysis-hero">
          <div className="manual-analysis-side manual-analysis-side-left">
            <span>PAR ATIVO</span><strong>{name}</strong>
            <span>PREÇO CONSULTADO</span><strong>{currentPrice === null ? 'Indisponível' : currentPrice.toLocaleString('pt-BR', { maximumFractionDigits: 8 })}</strong>
            <span>VARIAÇÃO 24H</span><strong>Indisponível</strong>
          </div>
          <div className="manual-analysis-brain" aria-hidden="true">
            <BrainOrbits layer="back" />
            <img src="/brand/analysis-brain.png" alt="" />
            <BrainOrbits layer="front" />
            <div className="manual-analysis-asset"><ScanAssetIcon className="manual-analysis-asset-icon" symbol={symbol} /></div>
          </div>
          <div className="manual-analysis-side manual-analysis-side-right">
            <strong>{name}</strong><span>{period || 'PERÍODO NÃO INFORMADO'}</span>
            {candles.length >= 2 ? <>
              <MiniChart candles={candles} />
              <span>Fechamentos · fonte não informada</span>
            </> : <div className="manual-analysis-chart-empty">Dados do gráfico indisponíveis</div>}
          </div>
        </div>

        <section className="manual-analysis-progress">
          <div className="manual-analysis-progress-head">
            <ScanAssetIcon className="manual-analysis-progress-icon" symbol={symbol} />
            <div><strong>Analisando <span>{name}</span></strong><p>{period ? `Timeframe: ${period}` : 'Timeframe não informado'}{market ? ` · ${MARKET_LABELS[market]}` : ''}</p></div>
            <Activity aria-hidden="true" />
          </div>
          <div className="manual-analysis-progress-track" role="progressbar" aria-label="Análise em andamento"><div /></div>
          <div className="manual-analysis-progress-caption">{isDataLoaded ? 'Leitura pronta' : 'Aguardando resultado'} <span>Progresso detalhado indisponível</span></div>
          <div className="manual-analysis-steps" aria-hidden="true">{['Coleta', 'Indicadores', 'Contexto', 'Comparação', 'Conclusão'].map((step) => <div key={step}><i /><span>{step}</span></div>)}</div>
        </section>

        <div className="manual-analysis-metrics">
          {[{ icon: Database, label: 'Candles verificados' }, { icon: ShieldCheck, label: 'Contextos validados' }, { icon: Target, label: 'Oportunidades detectadas' }, { icon: Clock3, label: 'Tempo decorrido', value: formatElapsed(elapsed) }].map(({ icon: Icon, label, value }) => <div key={label}><Icon aria-hidden="true" /><span>{label}</span><strong>{value || '—'}</strong></div>)}
        </div>

        <section className="manual-analysis-table">
          <h3><Activity aria-hidden="true" /> ETAPAS DA ANÁLISE <span>{name}</span></h3>
          {STEPS.map((step) => <div key={step} className="manual-analysis-row"><i /><span>{step}</span><small>{period || '—'}</small><small>Não informado</small></div>)}
        </section>
        <div className="manual-analysis-info"><Brain aria-hidden="true" /><p>A análise pode levar alguns instantes. As etapas detalhadas não são informadas pelo servidor. Ao cancelar, o servidor ainda pode concluir a solicitação e aplicar créditos.</p></div>
        <footer className="manual-analysis-footer"><span><ShieldCheck aria-hidden="true" /> Analise o risco antes de agir.</span><button type="button" onClick={cancel}>Cancelar</button></footer>
      </div>
    </DialogContent>
  </Dialog>;
}

function MiniChart({ candles }: { candles: HomeCandle[] }) {
  const closes = candles.map((candle) => candle.close);
  const min = Math.min(...closes);
  const range = Math.max(...closes) - min || 1;
  const points = closes.map((value, index) => `${index * 100 / (closes.length - 1)},${55 - (value - min) * 50 / range}`).join(' ');
  return <svg className="manual-analysis-chart" viewBox="0 0 100 60" role="img" aria-label="Fechamentos de candles de referência"><polyline points={points} fill="none" stroke="#e8c679" strokeWidth="1.5" vectorEffect="non-scaling-stroke" /></svg>;
}
