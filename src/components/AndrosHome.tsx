import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Bell, Bot, ChartNoAxesCombined,
  ChevronRight, Compass, ExternalLink, Flame, Newspaper, Search, Zap,
  ShieldAlert, TrendingUp, X,
} from 'lucide-react';
import { CryptoHeatmap } from '@/components/CryptoHeatmap';
import { BTCMacroCompass } from '@/components/BTCMacroCompass';
import { fetchAutoSignalFeed, fetchMarketOverview, getWsUrl, type AutoSignalFeed, type AutoSignalFeedItem, type MarketOverview, type OverviewImportantNews, type SupportedMarketType } from '@/lib/exchange-hub-api';
import { fetchHomeCandles, fetchHomePrice, type HomeCandle } from '@/lib/home-market-data';
import { getHomeMarketFreshness, mergeHomeMarketOverview } from '@/lib/home-overview';
import { authApi } from '@/lib/auth-api';
import { startNewsMonitor, type NewsItem, type NewsStatus } from '@/lib/news-api';
import { isSafeNewsUrl, type MarketNavigationAsset } from '@/lib/market-navigation';
import { useWebSocket } from '@/hooks/useWebSocket';
import type { Opportunity } from '@/components/OverviewOpportunities';
import { AndrosAnimatedLogo } from '@/components/AndrosAnimatedLogo';
import { MacroEarthErrorBoundary } from '@/components/MacroEarthErrorBoundary';

const MacroEarth = lazy(() => import('./MacroEarthLoader'));

export type AndrosHomeMode = 'macro' | 'feed';
export type AndrosFeedFilter = 'Todos' | 'Sinais' | 'Oportunidades' | 'Alpha News';

interface Props {
  mode: AndrosHomeMode;
  onModeChange: (mode: AndrosHomeMode) => void;
  onTabChange: (tab: string) => void;
  onAnalyze: (symbol: string, options?: { marketType?: SupportedMarketType }) => void;
  onHeatmapAnalyze: (asset: MarketNavigationAsset) => void;
  onLive: (asset: MarketNavigationAsset) => void;
  onNews: (asset: MarketNavigationAsset) => void;
  onProfile: () => void;
  onOpenAssistant: () => void;
  isAuthenticated: boolean;
  autoSignalsEnabled: boolean;
  plan: string;
  market: SupportedMarketType;
  heatmapPairs: string[];
}

const HOME_SYMBOLS = ['BTC/USDT', 'ETH/USDT', 'BNB/USDT', 'SOL/USDT'];
const HOME_TICKER_MOVERS_PER_SIDE = 5;
const HOME_FILTERS: AndrosFeedFilter[] = ['Todos', 'Sinais', 'Oportunidades', 'Alpha News'];

function formatPrice(value: number | null | undefined) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '—';
  const digits = value >= 1000 ? 0 : value >= 1 ? 2 : 5;
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

function formatLarge(value: number | null | undefined, divisor: number, suffix: string) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '—';
  return `${(value / divisor).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}${suffix}`;
}

function cleanBase(symbol: string) {
  return symbol.replace(/[:/_-].*$/, '').replace(/USDT$/i, '').toUpperCase();
}

function tickerBase(symbol: unknown): string | null {
  if (typeof symbol !== 'string') return null;
  const normalized = symbol.trim().toUpperCase();
  const pairMatch = normalized.match(/^([A-Z0-9]{2,15})(?:[/_-]?USDT)$/);
  if (pairMatch) return pairMatch[1];
  return /^[A-Z0-9]{2,15}$/.test(normalized) ? normalized : null;
}

function changeFor(overview: MarketOverview | null, symbol: string): number | null {
  const base = cleanBase(symbol);
  const match = [...(overview?.topGainers || []), ...(overview?.topLosers || [])]
    .find(item => tickerBase(item.symbol) === base && Number.isFinite(item.change));
  return match?.change ?? null;
}

function formatDirection(value: MarketOverview['trend'] | undefined) {
  if (value === 'bullish') return { label: 'Tendência de alta', className: 'is-positive' };
  if (value === 'bearish') return { label: 'Tendência de baixa', className: 'is-negative' };
  return { label: 'Tendência lateral', className: 'is-neutral' };
}

function HomeHeader({ mode, onModeChange, onNews, onProfile, onAnalyze, marketLive }: Pick<Props, 'mode' | 'onModeChange' | 'onProfile' | 'onAnalyze'> & { onNews: () => void; marketLive: boolean }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    const symbol = query.trim();
    if (!symbol) return;
    onAnalyze(symbol);
    setSearchOpen(false);
    setQuery('');
  };

  return <header className="andros-home-header">
    <div className="andros-home-mode-picker">
      <button type="button" className="andros-home-brand" aria-label="Alternar apresentação da home" aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}>
        <AndrosAnimatedLogo mode="metal" className="h-[38px] w-[38px] shrink-0" />
        <span><strong>ANDROS</strong><span>{mode === 'macro' ? 'DISCIPLINA EM DADOS' : 'MERCADO. DADOS. DISCIPLINA.'}</span></span>
      </button>
      {menuOpen && <div className="andros-home-mode-menu" role="menu">
        <button type="button" role="menuitemradio" aria-checked={mode === 'macro'} onClick={() => { onModeChange('macro'); setMenuOpen(false); }}>Mercado Macro</button>
        <button type="button" role="menuitemradio" aria-checked={mode === 'feed'} onClick={() => { onModeChange('feed'); setMenuOpen(false); }}>Feed e Alpha News</button>
        <button type="button" role="menuitem" onClick={() => { onProfile(); setMenuOpen(false); }}>Conta e plano</button>
      </div>}
    </div>
    <div className="andros-home-header-actions">
      {mode === 'macro' && <span className={`andros-live-pill ${marketLive ? '' : 'is-stale'}`}><i /> {marketLive ? 'MERCADO AO VIVO' : 'ATUALIZAÇÃO ATRASADA'} <ChevronRight size={13} /></span>}
      <button type="button" className="andros-icon-button" aria-label="Buscar ativo" onClick={() => setSearchOpen(value => !value)}><Search size={19} /></button>
      <button type="button" className="andros-icon-button" aria-label="Abrir Alpha News" onClick={onNews}><Bell size={19} /></button>
    </div>
    {searchOpen && <form className="andros-home-search" onSubmit={submitSearch}>
      <input autoFocus value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar ativo (ex.: BTC/USDT)" aria-label="Símbolo para análise" />
      <button type="submit" aria-label="Iniciar análise" disabled={!query.trim()}><ArrowRight size={17} /></button>
      <button type="button" aria-label="Fechar busca" onClick={() => setSearchOpen(false)}><X size={17} /></button>
    </form>}
  </header>;
}

function HomeTicker({ overview, prices }: { overview: MarketOverview | null; prices: Record<string, number | null> }) {
  const entries = HOME_SYMBOLS.map(symbol => {
    const base = cleanBase(symbol);
    return {
      base,
      change: changeFor(overview, base),
      price: prices[base] ?? (base === 'BTC' ? overview?.btcPrice ?? null : null),
      showPrice: true,
    };
  });
  const seen = new Set(entries.map(entry => entry.base));
  const movers = [
    ...(overview?.topGainers || []).slice(0, HOME_TICKER_MOVERS_PER_SIDE),
    ...(overview?.topLosers || []).slice(0, HOME_TICKER_MOVERS_PER_SIDE),
  ];

  for (const mover of movers) {
    const base = tickerBase(mover.symbol);
    if (!base || seen.has(base) || !Number.isFinite(mover.change)) continue;
    seen.add(base);
    entries.push({ base, change: mover.change, price: null, showPrice: false });
  }

  const tickerStyle = { '--home-ticker-duration': `${Math.max(26, entries.length * 6)}s` } as CSSProperties;
  return <div className="andros-home-ticker" role="region" aria-label="Cotações recentes" aria-live="off" tabIndex={0}>
    <div className="andros-home-ticker-track is-animated" style={tickerStyle}>
      {[0, 1].map(copy => <div className="andros-home-ticker-group" role="list" aria-hidden={copy === 1 ? 'true' : undefined} key={copy}>
        {entries.map((entry, index) => <div className="andros-ticker-item" role="listitem" key={entry.base}>
          <span className={`andros-coin-mark coin-${entry.base.toLowerCase()}`} aria-hidden="true">{entry.base.slice(0, 1)}</span>
          <strong>{entry.base}</strong>
          {entry.showPrice && <span className="andros-ticker-price">{formatPrice(entry.price)}</span>}
          <span className={`andros-ticker-change ${entry.change == null ? 'is-unavailable' : entry.change >= 0 ? 'is-positive' : 'is-negative'}`}>
            {entry.change == null ? '—' : `${entry.change > 0 ? '+' : ''}${entry.change.toFixed(2)}%`}
          </span>
          {index < entries.length - 1 && <i className="andros-ticker-divider" aria-hidden="true" />}
        </div>)}
        <span className="andros-ticker-source">Spot · variação 24h</span>
      </div>)}
    </div>
  </div>;
}

function Metric({ label, value, detail, tone = 'neutral', icon }: { label: string; value: string; detail: string; tone?: 'neutral' | 'positive' | 'negative'; icon: ReactNode }) {
  return <div className="andros-macro-metric">
    <div><span>{label}</span><b className={tone === 'positive' ? 'is-positive' : tone === 'negative' ? 'is-negative' : ''}>{value}</b><small className={tone === 'positive' ? 'is-positive' : tone === 'negative' ? 'is-negative' : ''}>{detail}</small></div>
    <span className="andros-metric-icon">{icon}</span>
  </div>;
}

function MarketMacroHero({ overview, updatedLabel, updatedTimestamp, fresh }: { overview: MarketOverview | null; updatedLabel: string; updatedTimestamp: number | null; fresh: boolean }) {
  const fgLabel = overview?.fearGreedClassification || (overview?.fearGreed == null ? 'Leitura indisponível' : 'Classificação não informada');
  const updatedAtText = updatedTimestamp != null ? new Date(updatedTimestamp).toLocaleString('pt-BR') : 'Horário indisponível';
  return <section className="andros-macro-hero" aria-labelledby="macro-title">
    <MacroEarthErrorBoundary>
      <Suspense fallback={<div className="andros-macro-network" aria-hidden="true" />}>
        <MacroEarth />
      </Suspense>
    </MacroEarthErrorBoundary>
    <div className="andros-macro-hero-content">
      <div className="andros-macro-eyebrow"><span>＋</span> VISÃO GLOBAL</div>
      <div className={`andros-macro-updated ${fresh ? 'is-current' : 'is-stale'}`}><span><i />{fresh ? 'Tempo real' : updatedLabel}</span><small>{updatedAtText}</small></div>
      <h1 id="macro-title">Mercado <em>Macro</em></h1>
      <p>Panorama em tempo real do mercado cripto com leitura institucional e sinais de tendência.</p>
    </div>
    <div className="andros-macro-metrics">
      <Metric label="CAP. TOTAL" value={formatLarge(overview?.marketCap, 1e12, 'T')} detail="Mercado global" icon={<ChartNoAxesCombined size={19} />} />
      <Metric label="DOMINÂNCIA BTC" value={overview?.btcDominance == null ? '—' : `${overview.btcDominance.toFixed(2)}%`} detail="Participação BTC" icon={<TrendingUp size={19} />} />
      <Metric label="VOLUME 24H" value={formatLarge(overview?.volume24h, 1e9, 'B')} detail="Volume informado" icon={<Activity size={19} />} />
      <Metric label="MEDO & GANÂNCIA" value={overview?.fearGreed == null ? '—' : String(overview.fearGreed)} detail={fgLabel} icon={<Compass size={19} />} />
    </div>
  </section>;
}

function SectionHeading({ icon, title, action, onAction }: { icon: ReactNode; title: string; action?: string; onAction?: () => void }) {
  return <div className="andros-home-section-heading"><div className="andros-home-section-title"><span className="andros-section-icon">{icon}</span><h2>{title}</h2></div>{action && <button type="button" onClick={onAction}>{action}<ChevronRight size={15} /></button>}</div>;
}

function CompactOpportunityRows({ opportunities, loading, authenticated, onViewAll }: { opportunities: Opportunity[]; loading: boolean; authenticated: boolean; onViewAll: () => void }) {
  if (!authenticated) return <div className="andros-home-empty">Entre na sua conta para consultar oportunidades disponíveis.</div>;
  if (loading) return <div className="andros-home-empty" role="status">Carregando oportunidades…</div>;
  if (!opportunities.length) return <div className="andros-home-empty">Nenhuma oportunidade disponível no snapshot atual.</div>;
  return <div className="andros-opportunity-list">
    {opportunities.slice(0, 3).map(item => {
      const radar = item.source === 'NEXUS_RADAR';
      const direction = item.direction === 'BUY' ? 'LONG' : 'SHORT';
      return <button type="button" key={item.id} className="andros-opportunity-row" onClick={onViewAll}>
        <span className={`andros-opportunity-symbol ${direction === 'LONG' ? 'is-long' : 'is-short'}`}>{cleanBase(item.market).slice(0, 1)}</span>
        <span className="andros-opportunity-main"><strong>{item.market}</strong><small>{item.timeframe} · {radar ? 'Nexus Radar' : 'Sinais Automáticos'}</small></span>
        <span className="andros-opportunity-tags"><i className={item.riskLevel.toLowerCase()}>{item.riskLevel === 'HIGH' ? 'RISCO ALTO' : item.riskLevel === 'LOW' ? 'RISCO BAIXO' : 'RISCO MÉDIO'}</i><i className={direction === 'LONG' ? 'long' : 'short'}>{direction === 'LONG' ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}{direction}</i></span>
        <span className="andros-opportunity-status">{item.status || (radar ? 'Em observação' : 'Aguardando validação')}</span><ChevronRight size={16} className="andros-row-chevron" />
      </button>;
    })}
  </div>;
}

function SummaryLinkCards({ overview, plan, fresh, onCompass, onAssistant }: { overview: MarketOverview | null; plan: string; fresh: boolean; onCompass: () => void; onAssistant: () => void }) {
  const trend = formatDirection(overview?.trend);
  const macroSummary = fresh
    ? `${trend.label}; dominância BTC ${overview?.btcDominance == null ? 'indisponível' : `${overview.btcDominance.toFixed(2)}%`}.`
    : 'Dados macro ainda indisponíveis.';
  const hasPro = ['pro', 'ultra', 'premium'].includes(plan.toLowerCase());
  return <div className="andros-home-summary-grid">
    <button type="button" className="andros-summary-link andros-compass-link" onClick={onCompass}>
      <span className="andros-summary-icon"><ChartNoAxesCombined size={19} /></span><span><b>BTC COMPASS</b><small>Leitura visual e estrutural do Bitcoin</small></span><ChevronRight size={15} />
    </button>
    <button type="button" className="andros-summary-link andros-intelligence-link" onClick={onAssistant}>
      <span className="andros-summary-icon"><Bot size={19} /></span><span><b>RESUMO INTELIGENTE {hasPro && <i>PRO</i>}</b><small>{macroSummary}</small></span><ChevronRight size={15} />
    </button>
  </div>;
}

function MiniLine({ candles, tone = 'neutral' }: { candles: HomeCandle[]; tone?: 'positive' | 'negative' | 'neutral' }) {
  if (candles.length < 2) return <div className="andros-mini-line-empty">Histórico indisponível</div>;
  const values = candles.map(candle => candle.close);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const points = values.map((value, index) => `${(index / (values.length - 1)) * 100},${45 - ((value - min) / range) * 38}`).join(' ');
  return <svg className="andros-market-line" viewBox="0 0 100 50" preserveAspectRatio="none" aria-label="Histórico de candles fechados">
    <polyline points={points} fill="none" stroke={tone === 'positive' ? '#25c99b' : tone === 'negative' ? '#f05b70' : '#d7b65f'} strokeWidth="2" vectorEffect="non-scaling-stroke" />
  </svg>;
}

function CandleMiniChart({ candles }: { candles: HomeCandle[] }) {
  if (candles.length < 2) return <div className="andros-candle-chart-empty">Candles indisponíveis</div>;
  const min = Math.min(...candles.map(candle => candle.low));
  const max = Math.max(...candles.map(candle => candle.high));
  const range = max - min || 1;
  const height = 72;
  return <svg className="andros-candle-chart" viewBox={`0 0 ${candles.length * 5} ${height}`} preserveAspectRatio="none" aria-label="Candles históricos reais">
    {candles.map((candle, index) => {
      const x = index * 5 + 2.5;
      const y = (value: number) => height - 4 - ((value - min) / range) * (height - 8);
      const up = candle.close >= candle.open;
      const color = up ? '#28c995' : '#ef5b70';
      const bodyY = Math.min(y(candle.open), y(candle.close));
      const bodyHeight = Math.max(1.5, Math.abs(y(candle.open) - y(candle.close)));
      return <g key={candle.time} stroke={color} fill={color}>
        <line x1={x} x2={x} y1={y(candle.high)} y2={y(candle.low)} strokeWidth="1" />
        <rect x={x - 1.4} y={bodyY} width="2.8" height={bodyHeight} rx="0.3" />
      </g>;
    })}
  </svg>;
}

function signalStageLabel(signal: AutoSignalFeedItem) {
  if (signal.executionBlocked || signal.stage === 'SETUP') return 'Aguardando confirmação';
  if (signal.stage === 'EXECUTABLE' && signal.readyToTrade) return 'Entrada validada';
  if (signal.stage === 'ENTRY') return 'Entrada em validação';
  return 'Status não confirmado';
}

function AutoSignalCard({ signal, candles, currentChange, onOpen }: { signal: AutoSignalFeedItem; candles: HomeCandle[]; currentChange: number | null; onOpen: () => void }) {
  const isLong = signal.direction === 'LONG';
  const blocked = Boolean(signal.executionBlocked || !signal.readyToTrade);
  const currentPrice = (signal as AutoSignalFeedItem & { currentPrice?: number | null }).currentPrice;
  const entryLow = signal.entryRange?.low ?? signal.entryLow ?? signal.entry;
  const entryHigh = signal.entryRange?.high ?? signal.entryHigh ?? signal.entry;
  const entryText = Number.isFinite(entryLow) && Number.isFinite(entryHigh)
    ? entryLow === entryHigh ? formatPrice(entryLow) : `${formatPrice(entryLow)} – ${formatPrice(entryHigh)}`
    : 'Não definido';
  return <article className={`andros-signal-card ${isLong ? 'is-long' : 'is-short'}`}>
    <button type="button" className="andros-signal-open" onClick={onOpen} aria-label={`Abrir análise de ${signal.symbol}`}>
      <div className="andros-signal-topline">
        <span className="andros-signal-coin">{cleanBase(signal.symbol).slice(0, 1)}</span>
        <span className="andros-signal-identity"><b>{signal.symbol}</b><small>{signal.exchangeSource || 'Fonte não informada'} · {signal.timeframe}</small></span>
        <span className={`andros-signal-direction ${isLong ? 'long' : 'short'}`}>{isLong ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{signal.direction}</span>
        <span className="andros-signal-price">{formatPrice(currentPrice)}<small className={currentChange == null ? 'is-unavailable' : currentChange >= 0 ? 'is-positive' : 'is-negative'}>{currentChange == null ? 'Variação indisponível' : `${currentChange > 0 ? '+' : ''}${currentChange.toFixed(2)}%`}</small></span>
      </div>
      <div className="andros-signal-body">
        <div><span className={`andros-signal-state ${blocked ? 'waiting' : 'released'}`}>{signalStageLabel(signal)}</span>
          <h3>{signal.setup || 'Cenário técnico'}</h3><p>{signal.reason || 'A justificativa não foi informada pelo motor.'}</p>
        </div>
        <CandleMiniChart candles={candles} />
      </div>
      <div className="andros-signal-plan">
        <span><small>Região de interesse</small><b>{entryText}</b></span>
        <span><small>Alvo condicional</small><b className={isLong ? 'is-positive' : 'is-negative'}>{signal.takeProfit1 == null ? 'Não definido' : formatPrice(signal.takeProfit1)}</b></span>
        <span><small>Invalidação</small><b>{signal.stopLoss == null ? 'Não definido' : formatPrice(signal.stopLoss)}</b></span>
      </div>
      {blocked && <p className="andros-signal-block-note"><ShieldAlert size={13} /> {signal.blockedReasonText || signal.blockedReason || signal.executionBlockers?.[0] || 'A entrada ainda não foi liberada.'}</p>}
    </button>
  </article>;
}

function AlphaNewsCard({ item, onOpen }: { item: NewsItem; onOpen: () => void }) {
  const sentiment = item.sentiment === 'BULLISH' ? 'positive' : item.sentiment === 'BEARISH' ? 'negative' : 'neutral';
  const title = item.titlePtBr || item.title;
  const summary = item.summaryPtBr || item.description;
  const published = Date.parse(item.publishedAt);
  const ageMinutes = Number.isFinite(published) ? Math.max(0, Math.floor((Date.now() - published) / 60_000)) : null;
  const ageText = ageMinutes == null ? 'Horário indisponível' : ageMinutes < 60 ? `há ${ageMinutes} min` : `há ${Math.floor(ageMinutes / 60)} h`;
  return <article className="andros-news-card">
    <div className="andros-news-fallback" aria-hidden="true"><Newspaper size={22} /><small>{item.sourceName || 'Fonte'}</small></div>
    <div className="andros-news-copy">
      <div className="andros-news-tags"><span className={`andros-news-sentiment ${sentiment}`}>{item.sentiment === 'BULLISH' ? 'POSITIVA' : item.sentiment === 'BEARISH' ? 'NEGATIVA' : 'NEUTRA'}</span>
        {item.impactCategory && <span className="andros-news-category">{item.impactCategory}</span>}
        {typeof item._confirmedBy === 'number' && item._confirmedBy > 1 && <span className="andros-news-sources">+{item._confirmedBy - 1} fontes</span>}
      </div>
      <button type="button" className="andros-news-title" onClick={onOpen}>{title}</button>
      <p>{summary}</p>
      <div className="andros-news-meta"><span>{ageText} · {item.sourceName}</span>{isSafeNewsUrl(item.url) && <ExternalLink size={13} />}</div>
    </div>
  </article>;
}

function radarImpactLabel(item: OverviewImportantNews) {
  if (item.impactLevel === 'CRITICAL' || item.impactScore >= 9) return 'CRÍTICO';
  if (item.impactLevel === 'HIGH' || item.impactScore >= 7) return 'ALTO IMPACTO';
  if (item.impactLevel === 'MEDIUM' || item.impactScore >= 4) return 'MÉDIO IMPACTO';
  return 'IMPACTO NÃO CLASSIFICADO';
}

function radarNewsAge(publishedAt: string) {
  const timestamp = Date.parse(publishedAt);
  if (!Number.isFinite(timestamp)) return 'Data não informada';
  const age = Date.now() - timestamp;
  if (age < -30_000) return 'Horário inválido';
  const minutes = Math.floor(Math.max(0, age) / 60_000);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `há ${hours} h` : `há ${Math.floor(hours / 24)} d`;
}

function RadarNewsCard({ item }: { item: OverviewImportantNews }) {
  const sentiment = item.sentiment === 'BULLISH' ? 'positive' : item.sentiment === 'BEARISH' ? 'negative' : 'neutral';
  const title = item.titlePtBr || item.title;
  const summary = item.whyItMatters || item.summaryPtBr || item.marketImpact;
  const safeUrl = isSafeNewsUrl(item.url);
  const corroborationRecorded = item.confirmationStatus === 'multi_source_confirmed';
  return <article className={`andros-radar-news-card ${item.impactLevel === 'CRITICAL' ? 'is-critical' : ''}`}>
    <div className="andros-radar-news-tags">
      <span className={`andros-radar-news-impact ${item.impactLevel?.toLowerCase() || 'unrated'}`}>{radarImpactLabel(item)}</span>
      <span className={`andros-radar-news-sentiment ${sentiment}`}>{item.sentiment === 'BULLISH' ? 'POSITIVA' : item.sentiment === 'BEARISH' ? 'NEGATIVA' : 'NEUTRA'}</span>
      {item.eventTypeLabel && <span>{item.eventTypeLabel}</span>}
      {corroborationRecorded && <span>Corroboração registrada</span>}
      {!corroborationRecorded && item.sourceTier === 'official' && <span>Fonte oficial</span>}
    </div>
    {safeUrl
      ? <a className="andros-radar-news-title" href={item.url} target="_blank" rel="noopener noreferrer">{title}<ExternalLink size={12} /></a>
      : <span className="andros-radar-news-title">{title}</span>}
    <p>{summary || 'Resumo editorial indisponível nesta notícia.'}</p>
    <div className="andros-radar-news-meta">
      <span>{item.sourceName || 'Fonte não informada'} · {radarNewsAge(item.publishedAt)}</span>
      {typeof item.duplicateGroupSize === 'number' && item.duplicateGroupSize > 1 && <span>{item.duplicateGroupSize} itens agrupados</span>}
    </div>
    {item.riskLabel && item.riskLabel !== 'Normal. Sem alertas de risco críticos.' && <small className="andros-radar-news-risk"><ShieldAlert size={11} />{item.riskLabel}</small>}
  </article>;
}

function RadarNewsSection({ items, loading, fresh, onOpenAll }: { items: OverviewImportantNews[]; loading: boolean; fresh: boolean; onOpenAll: () => void }) {
  return <section className="andros-radar-news" aria-label="Radar News: notícias prioritárias">
    <SectionHeading icon={<Zap size={17} />} title="Radar News" action="Ver todas" onAction={onOpenAll} />
    <p className="andros-radar-news-caption">Destaques selecionados pelo Alpha News por impacto, confirmação e relevância de mercado. Conteúdo informativo, não é sinal de operação.</p>
    {!items.length
      ? <div className="andros-home-empty" role={loading ? 'status' : undefined}>{loading ? 'Carregando Radar News…' : fresh ? 'Nenhuma notícia prioritária nesta leitura.' : 'Notícias prioritárias indisponíveis na última leitura.'}</div>
      : <>
        {!fresh && <div className="andros-radar-news-stale">Última seleção disponível; atualização do mercado atrasada.</div>}
        <div className="andros-radar-news-list">{items.map(item => <RadarNewsCard key={item.id} item={item} />)}</div>
      </>}
  </section>;
}

function MarketAssets({ prices, overview }: { prices: Record<string, number | null>; overview: MarketOverview | null }) {
  return <div className="andros-market-assets">{HOME_SYMBOLS.map(symbol => {
    const base = cleanBase(symbol);
    const change = changeFor(overview, base);
    const price = prices[base] ?? (base === 'BTC' ? overview?.btcPrice : null);
    return <div key={symbol} className="andros-market-asset">
      <span className={`andros-coin-mark coin-${base.toLowerCase()}`}>{base.slice(0, 1)}</span>
      <span><b>{base}</b><strong>{formatPrice(price)}</strong><small className={change == null ? 'is-unavailable' : change >= 0 ? 'is-positive' : 'is-negative'}>{change == null ? 'Variação indisponível' : `${change > 0 ? '+' : ''}${change.toFixed(2)}%`}</small></span>
    </div>;
  })}</div>;
}

function androsFeedDirection(status: string | undefined) {
  if (status === 'ACTIVE' || status === 'NO_SIGNALS') return 'Feed atualizado';
  if (status === 'STALE') return 'Feed desatualizado';
  if (status === 'DATA_IDENTITY_MISMATCH') return 'Identidade dos dados divergente';
  if (status === 'SCANNER_FAILED' || status === 'DATABASE_WRITE_FAILED') return 'Falha na última leitura';
  return 'Aguardando leitura do scanner';
}

export function AndrosHome(props: Props) {
  const {
    mode, onModeChange, onTabChange, onAnalyze, onHeatmapAnalyze, onLive, onNews, onProfile,
    onOpenAssistant, isAuthenticated, autoSignalsEnabled, plan, market, heatmapPairs,
  } = props;
  const [overview, setOverview] = useState<MarketOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [prices, setPrices] = useState<Record<string, number | null>>({});
  const [feed, setFeed] = useState<AutoSignalFeed | null>(null);
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [opportunitiesLoading, setOpportunitiesLoading] = useState(false);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [newsStatus, setNewsStatus] = useState<NewsStatus | null>(null);
  const [newsFailed, setNewsFailed] = useState(false);
  const [feedFilter, setFeedFilter] = useState<AndrosFeedFilter>('Todos');
  const [signalCandles, setSignalCandles] = useState<Record<string, HomeCandle[]>>({});
  const [btcCandles, setBtcCandles] = useState<HomeCandle[]>([]);
  const [compassOpen, setCompassOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const overviewRequestRef = useRef<Promise<void> | null>(null);

  const refreshOverview = useCallback(async () => {
    if (overviewRequestRef.current) return overviewRequestRef.current;
    const request = (async () => {
      try {
        const next = await fetchMarketOverview();
        setOverview(current => mergeHomeMarketOverview(current, next));
      } finally {
        setOverviewLoading(false);
        overviewRequestRef.current = null;
      }
    })();
    overviewRequestRef.current = request;
    return request;
  }, []);

  useWebSocket<MarketOverview>({
    url: getWsUrl(),
    onMessage: message => { if (message.type === 'MARKET_OVERVIEW_UPDATE' && message.data) setOverview(current => mergeHomeMarketOverview(current, message.data!)); },
  });

  useEffect(() => { void refreshOverview(); }, [refreshOverview]);
  useEffect(() => {
    const refreshWhenVisible = () => { if (!document.hidden) void refreshOverview(); };
    const timer = window.setInterval(refreshWhenVisible, 60_000);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [refreshOverview]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const values = await Promise.all(HOME_SYMBOLS.map(async symbol => [cleanBase(symbol), await fetchHomePrice(symbol)] as const));
      if (active) setPrices(Object.fromEntries(values));
    };
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  useEffect(() => {
    if (mode !== 'feed' || feedFilter === 'Alpha News' || feedFilter === 'Oportunidades') return;
    let active = true;
    const load = async (showLoading: boolean) => {
      if (!isAuthenticated || !autoSignalsEnabled) { setFeed(null); return; }
      if (showLoading) setFeedLoading(true);
      try { const next = await fetchAutoSignalFeed(market, 'safe'); if (active) { setFeed(next); setFeedError(null); } }
      catch (error) { if (active) setFeedError(error instanceof Error ? error.message : 'Não foi possível consultar o feed de sinais.'); }
      finally { if (active && showLoading) setFeedLoading(false); }
    };
    void load(true);
    const timer = window.setInterval(() => { if (!document.hidden) void load(false); }, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [mode, feedFilter, isAuthenticated, autoSignalsEnabled, market]);

  useEffect(() => {
    const needsOpportunities = mode === 'macro' || (mode === 'feed' && (feedFilter === 'Oportunidades' || feedFilter === 'Todos'));
    if (!needsOpportunities || !isAuthenticated) { setOpportunities([]); return; }
    let active = true;
    const load = async (showLoading: boolean) => {
      if (showLoading) setOpportunitiesLoading(true);
      try { const items = await authApi.fetchOpportunities(); if (active) setOpportunities(items); }
      catch { if (active) setOpportunities([]); }
      finally { if (active && showLoading) setOpportunitiesLoading(false); }
    };
    void load(true);
    const timer = window.setInterval(() => { if (!document.hidden) void load(false); }, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [mode, feedFilter, isAuthenticated]);

  useEffect(() => {
    const needsNews = mode === 'feed' && (feedFilter === 'Todos' || feedFilter === 'Alpha News');
    if (!needsNews) return;
    setNewsFailed(false);
    return startNewsMonitor((items, status) => { setNews(items); setNewsStatus(status); setNewsFailed(false); }, 60_000, () => setNewsFailed(true));
  }, [mode, feedFilter]);

  useEffect(() => {
    if (mode !== 'feed' || !feed?.signals?.length) return;
    let active = true;
    const selected = feed.signals.slice(0, 2);
    void Promise.all(selected.map(async signal => [signal.id, await fetchHomeCandles(signal.symbol, signal.timeframe, 36, signal.market)] as const))
      .then(entries => { if (active) setSignalCandles(Object.fromEntries(entries)); });
    return () => { active = false; };
  }, [mode, feed?.signals]);

  useEffect(() => {
    if (mode !== 'feed') return;
    let active = true;
    void fetchHomeCandles('BTC/USDT', '15m', 48, 'spot').then(value => { if (active) setBtcCandles(value); });
    return () => { active = false; };
  }, [mode]);

  const fresh = useMemo(() => getHomeMarketFreshness(overview, now), [overview, now]);
  const trend = formatDirection(overview?.trend);
  const allSignals = feed?.signals || [];
  const radarNews = useMemo(() => overview?.importantNews?.slice(0, 3) ?? [], [overview?.importantNews]);
  const radarNewsIds = useMemo(() => new Set(radarNews.map(item => item.id)), [radarNews]);
  const shownNews = news.filter(item => !radarNewsIds.has(item.id)).slice(0, 3);
  const onOpenNews = () => onTabChange('news');
  const feedStateLabel = feedError || (feed ? androsFeedDirection(feed.status) : 'Aguardando leitura');

  return <div className={`andros-home andros-home-${mode}`}>
    <HomeHeader mode={mode} onModeChange={onModeChange} onNews={onOpenNews} onProfile={onProfile} onAnalyze={onAnalyze} marketLive={fresh.current} />
    {mode === 'macro' ? <>
      <HomeTicker overview={overview} prices={prices} />
      <MarketMacroHero overview={overview} updatedLabel={fresh.current ? fresh.label : overviewLoading ? 'Conectando ao mercado…' : 'Atualização atrasada'} updatedTimestamp={fresh.timestamp} fresh={fresh.current} />
      <RadarNewsSection items={radarNews} loading={overviewLoading} fresh={fresh.current} onOpenAll={onOpenNews} />
      <CryptoHeatmap overview={overview} pairs={heatmapPairs} variant="home" onAnalyze={onHeatmapAnalyze} onLive={onLive} onNews={onNews} />
      <section className="andros-home-opportunities">
        <SectionHeading icon={<Flame size={17} />} title="Oportunidades do sistema" action="Ver todas" onAction={() => onTabChange('nexus')} />
        <CompactOpportunityRows opportunities={opportunities} loading={opportunitiesLoading} authenticated={isAuthenticated} onViewAll={() => onTabChange('nexus')} />
      </section>
      <SummaryLinkCards overview={overview} plan={plan} fresh={fresh.current} onCompass={() => setCompassOpen(true)} onAssistant={onOpenAssistant} />
    </> : <>
      <section className="andros-market-overview">
        <div className="andros-market-overview-main">
          <div><span className="andros-home-label">VISÃO DO MERCADO</span>
            <h1>{overview && fresh.current ? <><span className={trend.className}>{trend.label}</span></> : 'Mercado em observação'}</h1>
            <p>Dominância BTC: <b>{overview?.btcDominance == null ? '—' : `${overview.btcDominance.toFixed(2)}%`}</b><span className="andros-market-change">{changeFor(overview, 'BTC') == null ? 'Variação não informada' : `${changeFor(overview, 'BTC')!.toFixed(2)}% em 24h`}</span></p>
          </div>
          <MiniLine candles={btcCandles} tone={trend.className === 'is-positive' ? 'positive' : trend.className === 'is-negative' ? 'negative' : 'neutral'} />
          <span className="andros-market-freshness"><i className={fresh.current ? 'live' : ''} />{fresh.label}</span>
        </div>
        <MarketAssets prices={prices} overview={overview} />
      </section>
      <RadarNewsSection items={radarNews} loading={overviewLoading} fresh={fresh.current} onOpenAll={onOpenNews} />
      <div className="andros-feed-filters" role="tablist" aria-label="Categorias da home">
        {HOME_FILTERS.map(filter => <button type="button" role="tab" aria-selected={feedFilter === filter} className={feedFilter === filter ? 'is-selected' : ''} key={filter} onClick={() => setFeedFilter(filter)}>{filter}</button>)}
      </div>
      {(feedFilter === 'Todos' || feedFilter === 'Sinais') && <section className="andros-home-signal-section" aria-label={feed?.generatedAt ? `Sinais em destaque, leitura de ${new Date(feed.generatedAt).toLocaleString('pt-BR')}` : 'Sinais em destaque'}>
        <SectionHeading icon={<TrendingUp size={18} />} title="Sinais em destaque" action="Ver todos" onAction={() => onTabChange('signals')} />
        {feed?.generatedAt && <span className="sr-only">Leitura do scanner: {new Date(feed.generatedAt).toLocaleString('pt-BR')} · {feed.analyzed} ativos analisados</span>}
        {!isAuthenticated ? <div className="andros-home-empty">Entre para consultar o feed autorizado de sinais.</div>
          : !autoSignalsEnabled ? <div className="andros-home-empty">Sinais Automáticos estão desativados nesta conta. Ative-os na área de Sinais.</div>
            : feedLoading ? <div className="andros-home-empty" role="status">Carregando leitura do scanner…</div>
              : feedError ? <div className="andros-home-empty is-error">{feedError}</div>
                : allSignals.length ? <div className="andros-home-signals">{allSignals.slice(0, 2).map(signal => <AutoSignalCard key={signal.id} signal={signal} candles={signalCandles[signal.id] || []} currentChange={changeFor(overview, signal.symbol)} onOpen={() => onAnalyze(signal.symbol, { marketType: signal.market })} />)}</div>
                  : <div className="andros-home-empty">{feed ? `Nenhuma entrada publicada nesta leitura. ${feed.watching ? `${feed.watching} setups seguem em observação.` : ''}` : feedStateLabel}</div>}
      </section>}
      {feedFilter === 'Oportunidades' && <section className="andros-home-opportunities">
        <SectionHeading icon={<Flame size={17} />} title="Oportunidades" action="Ver todas" onAction={() => onTabChange('nexus')} />
        <CompactOpportunityRows opportunities={opportunities} loading={opportunitiesLoading} authenticated={isAuthenticated} onViewAll={() => onTabChange('nexus')} />
      </section>}
      {(feedFilter === 'Todos' || feedFilter === 'Alpha News') && <section className="andros-home-news-section">
        <SectionHeading icon={<Newspaper size={18} />} title="Alpha News" action="Ver todas" onAction={onOpenNews} />
        {newsFailed ? <div className="andros-home-empty is-error">Falha ao atualizar notícias. As informações anteriores não serão apresentadas como atuais.</div>
          : !newsStatus && !news.length ? <div className="andros-home-empty" role="status">Carregando notícias…</div>
              : shownNews.length ? <div className="andros-home-news-list">{shownNews.map(item => <AlphaNewsCard key={item.id} item={item} onOpen={() => { if (isSafeNewsUrl(item.url)) window.open(item.url, '_blank', 'noopener,noreferrer'); }} />)}</div>
              : <div className="andros-home-empty">{news.length ? 'As notícias prioritárias já estão em destaque no Radar News.' : 'Nenhuma notícia disponível na última coleta.'}</div>}
      </section>}
      {newsStatus?.lastSuccessfulCollectionAt && <p className="andros-feed-generated">Coleta de notícias: {new Date(newsStatus.lastSuccessfulCollectionAt).toLocaleString('pt-BR')} · {newsStatus.failedSources.length ? `${newsStatus.failedSources.length} fontes falharam` : 'fontes consultadas'}</p>}
    </>}
    {compassOpen && <div className="andros-compass-overlay" role="dialog" aria-modal="true" aria-label="BTC Compass" onMouseDown={event => { if (event.target === event.currentTarget) setCompassOpen(false); }}>
      <div className="andros-compass-dialog"><div className="andros-compass-dialog-header"><strong>BTC Compass</strong><button type="button" aria-label="Fechar BTC Compass" onClick={() => setCompassOpen(false)}><X size={18} /></button></div><BTCMacroCompass vitals={undefined} /></div>
    </div>}
  </div>;
}
