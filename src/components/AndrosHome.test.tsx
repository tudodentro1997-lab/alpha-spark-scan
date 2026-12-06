import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AndrosHome } from './AndrosHome';
import type { AutoSignalFeed, MarketOverview } from '@/lib/exchange-hub-api';

const api = vi.hoisted(() => ({
  fetchAutoSignalFeed: vi.fn(),
  fetchMarketOverview: vi.fn(),
  getWsUrl: vi.fn(() => 'ws://fixture'),
  fetchHomeCandles: vi.fn(async () => []),
  fetchHomePrice: vi.fn(async () => null),
  fetchOpportunities: vi.fn(async () => []),
  startNewsMonitor: vi.fn(() => () => {}),
}));

vi.mock('@/lib/exchange-hub-api', () => ({
  fetchAutoSignalFeed: api.fetchAutoSignalFeed,
  fetchMarketOverview: api.fetchMarketOverview,
  getWsUrl: api.getWsUrl,
}));
vi.mock('@/lib/home-market-data', () => ({
  fetchHomeCandles: api.fetchHomeCandles,
  fetchHomePrice: api.fetchHomePrice,
}));
vi.mock('@/lib/auth-api', () => ({ authApi: { fetchOpportunities: api.fetchOpportunities } }));
vi.mock('@/lib/news-api', () => ({ startNewsMonitor: api.startNewsMonitor }));
vi.mock('@/hooks/useWebSocket', () => ({ useWebSocket: vi.fn() }));
vi.mock('@/components/CryptoHeatmap', () => ({ CryptoHeatmap: () => <div>Heatmap fixture surface</div> }));
vi.mock('@/components/BTCMacroCompass', () => ({ BTCMacroCompass: () => <div>BTC Compass details</div> }));
vi.mock('./MacroEarthLoader', () => ({ default: () => <div data-testid="macro-earth" aria-hidden="true" /> }));

const emptyOverview: MarketOverview = {
  marketCap: null, volume24h: null, btcDominance: null, ethDominance: null,
  fearGreed: null, fearGreedClassification: null, trend: 'neutral', btcPrice: null,
  fundingRate: null, openInterest: null, longShortRatio: null, oiIncreasing: null,
  derivativesFallback: true, topGainers: [], topLosers: [], updatedAt: null,
  moversReceivedAt: null, importantNews: [], unavailable: { marketCap: true, btcDominance: true, volume24h: true, fearGreed: true },
};

const priorityNews = {
  id: 'fixture-impact-news',
  title: 'Bitcoin registra movimento relevante',
  titlePtBr: 'Bitcoin registra movimento relevante',
  summaryPtBr: 'Resumo confirmado para teste visual.',
  url: 'https://example.com/bitcoin-impact',
  sourceName: 'Fonte de teste',
  sourceTier: 'tier1',
  publishedAt: '2026-10-30T11:55:00.000Z',
  sentiment: 'BEARISH',
  impactScore: 9,
  impactLevel: 'CRITICAL',
  impactCategory: 'MARKET_MOVING',
  confidenceScore: 90,
  confirmationStatus: 'multi_source_confirmed',
  overviewImportanceScore: 95,
  whyItMatters: 'A matéria descreve um evento com impacto potencial amplo.',
  marketImpact: 'Volatilidade elevada pode afetar o mercado.',
  riskLabel: 'Risco de volatilidade',
  duplicateGroupSize: 3,
} as const;

const baseProps = {
  mode: 'macro' as const,
  onModeChange: vi.fn(),
  onTabChange: vi.fn(),
  onAnalyze: vi.fn(),
  onHeatmapAnalyze: vi.fn(),
  onLive: vi.fn(),
  onNews: vi.fn(),
  onProfile: vi.fn(),
  onOpenAssistant: vi.fn(),
  isAuthenticated: false,
  autoSignalsEnabled: false,
  plan: 'free',
  market: 'spot' as const,
  heatmapPairs: ['BTC/USDT'],
};

describe('AndrosHome', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.fetchMarketOverview.mockResolvedValue(emptyOverview);
    api.fetchAutoSignalFeed.mockResolvedValue({ signals: [], watchlist: [], status: 'NO_SIGNALS', analyzed: 0, watching: 0 } as AutoSignalFeed);
    api.fetchOpportunities.mockResolvedValue([]);
  });

  afterEach(() => vi.useRealTimers());

  it('keeps missing macro values unavailable and does not infer a current trend', async () => {
    render(<AndrosHome {...baseProps} />);
    expect(await screen.findByTestId('macro-earth')).toBeInTheDocument();
    await waitFor(() => expect(api.fetchMarketOverview).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Atualização atrasada')).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(4);
    expect(screen.queryByText('Tendência lateral')).not.toBeInTheDocument();
    expect(api.fetchAutoSignalFeed).not.toHaveBeenCalled();
  });

  it('does not show explanatory copy over the macro map', async () => {
    render(<AndrosHome {...baseProps} />);
    expect(await screen.findByTestId('macro-earth')).toBeInTheDocument();
    expect(screen.queryByText('Conexões do mapa ilustrativas')).not.toBeInTheDocument();
  });

  it('restores the moving home ticker with major assets and overview movers', async () => {
    api.fetchMarketOverview.mockResolvedValue({
      ...emptyOverview,
      topGainers: [
        { symbol: 'BTC', change: 1.2 },
        { symbol: 'DOGE', change: 4.2 },
        { symbol: 'XRP', change: 2.1 },
        { symbol: '<img src=x>/USDT', change: 99 },
        { symbol: 'BAD', change: Number.NaN },
      ],
      topLosers: [
        { symbol: 'SHIB/BTC', change: 99 },
        { symbol: 'AVAX', change: -3.4 },
      ],
    });

    render(<AndrosHome {...baseProps} />);

    const ticker = await screen.findByRole('region', { name: 'Cotações recentes' });
    const track = ticker.querySelector('.andros-home-ticker-track');
    const groups = ticker.querySelectorAll('.andros-home-ticker-group');

    expect(track).toHaveClass('is-animated');
    expect(groups).toHaveLength(2);
    expect(groups[0]).toHaveTextContent('BTC');
    expect(groups[0]).toHaveTextContent('ETH');
    expect(groups[0]).toHaveTextContent('BNB');
    expect(groups[0]).toHaveTextContent('SOL');
    expect(groups[0]).toHaveTextContent('DOGE');
    expect(groups[0]).toHaveTextContent('XRP');
    expect(groups[0]).toHaveTextContent('AVAX');
    expect(groups[0]).toHaveTextContent('+4.20%');
    expect(groups[0]).not.toHaveTextContent('SHIB');
    expect(groups[0]).not.toHaveTextContent('<img');
    expect(groups[0]).not.toHaveTextContent('BAD');
    expect(groups[0]?.querySelectorAll('.andros-ticker-item')).toHaveLength(7);
    expect(groups[0]?.querySelector('img')).toBeNull();
    expect(groups[0]?.querySelector('.andros-ticker-price')).toHaveTextContent('—');
    expect(groups[1]).toHaveAttribute('aria-hidden', 'true');
  });

  it('refreshes market overview every minute even if the websocket stays silent', async () => {
    vi.useFakeTimers();
    render(<AndrosHome {...baseProps} />);
    await act(async () => { await Promise.resolve(); });
    expect(api.fetchMarketOverview).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(api.fetchMarketOverview).toHaveBeenCalledTimes(2);
  });

  it('shows backend-ranked high-impact news with its source, reason and safe article link', async () => {
    api.fetchMarketOverview.mockResolvedValue({ ...emptyOverview, importantNews: [priorityNews] });
    render(<AndrosHome {...baseProps} />);
    expect(await screen.findByRole('heading', { name: 'Radar News' })).toBeInTheDocument();
    expect(await screen.findByText('Bitcoin registra movimento relevante')).toBeInTheDocument();
    expect(screen.getByText('A matéria descreve um evento com impacto potencial amplo.')).toBeInTheDocument();
    expect(screen.getByText('Corroboração registrada')).toBeInTheDocument();
    expect(screen.getByText('3 itens agrupados')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Bitcoin registra movimento relevante/ })).toHaveAttribute('href', priorityNews.url);
  });

  it('does not make an unsafe news URL clickable', async () => {
    api.fetchMarketOverview.mockResolvedValue({
      ...emptyOverview,
      importantNews: [{ ...priorityNews, id: 'unsafe-news', url: 'javascript:alert(1)' }],
    });
    render(<AndrosHome {...baseProps} />);
    expect(await screen.findByText('Bitcoin registra movimento relevante')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Bitcoin registra movimento relevante/ })).not.toBeInTheDocument();
  });

  it('keeps the last valid overview when a refresh has no usable provider data', async () => {
    const currentOverview = { ...emptyOverview, btcDominance: 59.38, updatedAt: Date.now() };
    api.fetchMarketOverview.mockResolvedValueOnce(currentOverview).mockResolvedValue(emptyOverview);
    vi.useFakeTimers();
    render(<AndrosHome {...baseProps} />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByText('59.38%')).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(screen.getByText('59.38%')).toBeInTheDocument();
  });

  it('offers both home modes through the compact header control', async () => {
    const onModeChange = vi.fn();
    render(<AndrosHome {...baseProps} onModeChange={onModeChange} />);
    await waitFor(() => expect(api.fetchMarketOverview).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Alternar apresentação da home' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Feed e Alpha News' }));
    expect(onModeChange).toHaveBeenCalledWith('feed');
  });

  it('does not query or imply access to automatic signals when the account has them disabled', async () => {
    render(<AndrosHome {...baseProps} mode="feed" isAuthenticated autoSignalsEnabled={false} />);
    expect(await screen.findByText('Sinais Automáticos estão desativados nesta conta. Ative-os na área de Sinais.')).toBeInTheDocument();
    expect(api.fetchAutoSignalFeed).not.toHaveBeenCalled();
  });

  it('labels a blocked setup as awaiting confirmation and preserves the official plan values', async () => {
    const signal = {
      id: 'fixture-eth', symbol: 'ETH/USDT', market: 'spot', direction: 'LONG', directionLabel: 'Long',
      stage: 'SETUP', readyToTrade: false, executionBlocked: true, executionBlockers: ['BREAKOUT_RETEST_REQUIRED'],
      score: 74, setup: 'Rompimento em formação', timeframe: '15m', entry: 2500, entryLow: 2480,
      entryHigh: 2510, stopLoss: 2390, takeProfit1: 2690, reason: 'Aguardar fechamento acima da resistência.',
      detectedAt: '2026-10-30T10:00:00.000Z',
    };
    api.fetchAutoSignalFeed.mockResolvedValue({ signals: [signal], watchlist: [], status: 'ACTIVE', analyzed: 40, watching: 2, generatedAt: '2026-10-30T10:01:00.000Z' });
    render(<AndrosHome {...baseProps} mode="feed" isAuthenticated autoSignalsEnabled />);
    expect(await screen.findByText('Aguardando confirmação')).toBeInTheDocument();
    expect(screen.getByText('Rompimento em formação')).toBeInTheDocument();
    expect(screen.getByText('$2,480 – $2,510')).toBeInTheDocument();
    expect(screen.getByText('$2,690')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Abrir análise de ETH\/USDT/ }));
    expect(baseProps.onAnalyze).toHaveBeenCalledWith('ETH/USDT', { marketType: 'spot' });
    expect(screen.queryByText('Entrada validada')).not.toBeInTheDocument();
  });

  it('keeps the real opportunity risk label and its section action visible', async () => {
    api.fetchOpportunities.mockResolvedValue([{
      id: 'fixture-short', market: 'BTC/USDT', direction: 'SELL', source: 'NEXUS_RADAR',
      title: 'Pré-Movimento Detectado', signalType: 'PRE_MOVEMENT', strength: 62,
      status: 'Aguardando pullback', riskLevel: 'HIGH', costCredits: 0, timeframe: '15m',
      createdAt: '2026-10-30T10:00:00.000Z',
    }]);
    render(<AndrosHome {...baseProps} isAuthenticated />);
    expect(await screen.findByText('RISCO ALTO')).toBeInTheDocument();
    expect(screen.getByText('SHORT')).toBeInTheDocument();
    expect(screen.getByText('Aguardando pullback')).toBeInTheDocument();
    const opportunitiesSection = screen.getByRole('heading', { name: 'Oportunidades do sistema' }).closest('section');
    expect(opportunitiesSection).not.toBeNull();
    expect(within(opportunitiesSection as HTMLElement).getByRole('button', { name: /Ver todas/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ver oportunidades completas/ })).not.toBeInTheDocument();
  });

  it('presents the neutral Radar payload without claiming an early move or a confirmed entry', async () => {
    api.fetchOpportunities.mockResolvedValue([{
      id: 'fixture-radar-watch', market: 'WIF/USDT', direction: 'BUY', source: 'NEXUS_RADAR',
      title: 'Ativo em observação', signalType: 'RADAR_WATCH', strength: 75,
      status: 'Em observação', riskLevel: 'HIGH', costCredits: 30, timeframe: '15m',
      createdAt: '2026-06-26T02:30:00.000Z',
    }]);
    render(<AndrosHome {...baseProps} isAuthenticated />);
    expect(await screen.findByText('WIF/USDT')).toBeInTheDocument();
    expect(screen.getByText('Em observação')).toBeInTheDocument();
    expect(screen.queryByText(/pré-movimento detectado/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/entrada validada/i)).not.toBeInTheDocument();
  });
});
