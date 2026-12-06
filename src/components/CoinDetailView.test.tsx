import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_ASSET } from '@/lib/crypto-data';
import { TooltipProvider } from '@/components/ui/tooltip';
import { CoinDetailView } from './CoinDetailView';

const useIsMobileMock = vi.hoisted(() => vi.fn(() => false));
const authFixture = vi.hoisted(() => ({ user: { email: 'viewer@example.com', plano: 'pro', role: 'viewer' } }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: authFixture.user }) }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: useIsMobileMock }));
vi.mock('@/lib/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/lib/exchange-hub-api', () => ({ fetchMarketIntelligence: vi.fn(async () => null), executeManualTrade: vi.fn() }));
vi.mock('./TradingChart', () => ({ TradingChart: ({ symbol }: { symbol: string }) => <span data-testid="chart-symbol">{symbol}</span> }));
vi.mock('./MarketIntelligencePanel', () => ({ MarketIntelligencePanel: () => null }));
vi.mock('./RadarMemoryCard', () => ({ RadarMemoryCard: () => null }));

afterEach(() => {
  cleanup();
  useIsMobileMock.mockReturnValue(false);
  authFixture.user = { email: 'viewer@example.com', plano: 'pro', role: 'viewer' };
});

const makeDirectionalTimeframeAsset = (direction: 'LONG' | 'SHORT', overrides: Record<string, unknown> = {}) => {
  const entry = 100;
  const analysis = {
    ...DEFAULT_ASSET,
    symbol: 'BTC/USDT',
    signal: 'Aguardar',
    rawSignal: direction,
    signalStage: 'LATE_ENTRY_BLOCKED',
    manualEntryVerdict: {
      direction, entryNow: false, status: 'LATE_ENTRY_BLOCKED', reason: 'Alvo perto demais para compensar o risco.',
      nextAction: 'Aguardar melhor preço.', invalidationPrice: null, triggerPrice: null, riskWarning: 'Entrada não liberada.',
    },
    tradePlan: {
      planExecutionApproved: true,
      entry: { price: entry, status: 'VALID' },
      stop: { price: direction === 'LONG' ? 95 : 105, valid: true },
      targets: [
        { level: 1, price: direction === 'LONG' ? 110 : 90, executable: true },
        { level: 2, price: direction === 'LONG' ? 120 : 80, executable: true },
      ],
    },
    ...overrides,
  };
  return {
    ...DEFAULT_ASSET,
    symbol: 'BTC/USDT',
    price: direction === 'LONG' ? 103 : 97,
    executionTF: '15m',
    isMultiTimeframe: true,
    summary: { '15m': 'Aguardar' },
    analyses: { '15m': analysis },
  } as unknown as typeof DEFAULT_ASSET;
};

describe('CoinDetailView typed presentation', () => {
  it.each(['LONG', 'SHORT'] as const)('prioritizes the %s timeframe direction over a waiting summary and highlights it', (direction) => {
    render(<TooltipProvider><CoinDetailView asset={makeDirectionalTimeframeAsset(direction)} onBack={vi.fn()} /></TooltipProvider>);

    expect(screen.getByRole('heading', { name: 'Sinal encontrado' })).toBeVisible();
    expect(screen.getByText(`Direção provável: ${direction}`)).toBeVisible();
    expect(screen.getByText(/Não opere fora do nível de entrada indicado/)).toBeVisible();
    const primaryTabs = within(screen.getByRole('region', { name: 'Timeframe da análise' }));
    const timeframe = primaryTabs.getByRole('tab', { name: new RegExp(`15m.*${direction}.*aguardar`, 'i') });
    expect(timeframe.className).toContain('motion-safe:animate-pulse');
    expect(timeframe.className).toContain('motion-reduce:animate-none');
    expect(timeframe.className).toContain(direction === 'LONG' ? 'text-[#00FF9C]' : 'text-[#FF4D4F]');
    expect(screen.getByRole('region', { name: 'Plano condicional' })).toHaveTextContent('entrada não liberada');
    expect(screen.queryByRole('button', { name: 'Executar operação' })).not.toBeInTheDocument();
  });

  it('does not promote stale directional summaries when the timeframe analysis says NO_TRADE', () => {
    const asset = makeDirectionalTimeframeAsset('SHORT', { rawSignal: 'NO_TRADE' });
    render(<TooltipProvider><CoinDetailView asset={{ ...asset,
      summary: { '15m': { direction: 'SHORT', status: 'LATE_ENTRY_BLOCKED' } },
    } as unknown as typeof DEFAULT_ASSET} onBack={vi.fn()} /></TooltipProvider>);
    expect(screen.queryByRole('heading', { name: 'Sinal encontrado' })).not.toBeInTheDocument();
    const primaryTabs = within(screen.getByRole('region', { name: 'Timeframe da análise' }));
    expect(primaryTabs.getByRole('tab', { name: /15m: Aguardar/i }).className).not.toContain('motion-safe:animate-pulse');
  });

  it('keeps the direction visible but does not call it a found plan when the conditional plan is invalid', () => {
    const asset = makeDirectionalTimeframeAsset('SHORT', { tradePlan: { planExecutionApproved: true,
      entry: { price: 100 }, stop: { price: 95 }, targets: [{ level: 1, price: 90, executable: true }] } });
    render(<TooltipProvider><CoinDetailView asset={asset} onBack={vi.fn()} /></TooltipProvider>);
    expect(screen.queryByRole('heading', { name: 'Sinal encontrado' })).not.toBeInTheDocument();
    const primaryTabs = within(screen.getByRole('region', { name: 'Timeframe da análise' }));
    expect(primaryTabs.getByRole('tab', { name: /15m.*SHORT/i }).className).toContain('motion-safe:animate-pulse');
  });

  it.each([
    ['without plan approval', { planExecutionApproved: false, entry: { price: 100 }, stop: { price: 105 }, targets: [{ level: 1, price: 90, executable: true }] }],
    ['without a primary target', { planExecutionApproved: true, entry: { price: 100 }, stop: { price: 105 }, targets: [] }],
    ['with stop on the wrong side', { planExecutionApproved: true, entry: { price: 100 }, stop: { price: 95 }, targets: [{ level: 1, price: 90, executable: true }] }],
  ])('does not present a conditional signal %s', (_label, tradePlan) => {
    const asset = makeDirectionalTimeframeAsset('SHORT', { tradePlan });
    render(<TooltipProvider><CoinDetailView asset={asset} onBack={vi.fn()} /></TooltipProvider>);
    expect(screen.queryByRole('heading', { name: 'Sinal encontrado' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Plano condicional' })).not.toBeInTheDocument();
  });

  it('does not infer a directional highlight when the selected timeframe has no analysis data', () => {
    const asset = { ...DEFAULT_ASSET, executionTF: '15m', isMultiTimeframe: true,
      summary: { '15m': 'Aguardar' }, analyses: {} } as unknown as typeof DEFAULT_ASSET;
    render(<TooltipProvider><CoinDetailView asset={asset} onBack={vi.fn()} /></TooltipProvider>);
    const primaryTabs = within(screen.getByRole('region', { name: 'Timeframe da análise' }));
    const timeframe = primaryTabs.getByRole('tab', { name: /^15m:/i });
    expect(timeframe.className).not.toContain('motion-safe:animate-pulse');
    expect(screen.queryByRole('heading', { name: 'Sinal encontrado' })).not.toBeInTheDocument();
  });

  it('keeps a probable direction without claiming a signal plan when no plan is provided', () => {
    const asset = makeDirectionalTimeframeAsset('LONG', { tradePlan: undefined });
    render(<TooltipProvider><CoinDetailView asset={asset} onBack={vi.fn()} /></TooltipProvider>);
    expect(screen.getByText('Direção provável: LONG')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Sinal encontrado' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Não opere fora do nível de entrada indicado/)).not.toBeInTheDocument();
  });

  it.each(['LONG', 'SHORT'] as const)('keeps a %s timeframe pulsing in both selectors while another timeframe is selected', async (direction) => {
    const asset = makeDirectionalTimeframeAsset(direction);
    const directionTone = direction === 'LONG' ? 'text-[#00FF9C]' : 'text-[#FF4D4F]';
    await act(async () => {
      render(<TooltipProvider><CoinDetailView asset={asset} onBack={vi.fn()} /></TooltipProvider>);
      await Promise.resolve();
    });
    const primaryTabs = within(screen.getByRole('region', { name: 'Timeframe da análise' }));
    act(() => fireEvent.click(primaryTabs.getByRole('tab', { name: /^5m:/i })));
    const selectedTab = primaryTabs.getByRole('tab', { name: /^5m:/i });
    expect(selectedTab).toHaveAttribute('aria-selected', 'true');
    expect(selectedTab.className).not.toContain('motion-safe:animate-pulse');
    const primarySignalTab = primaryTabs.getByRole('tab', { name: new RegExp(`^15m: ${direction}`, 'i') });
    expect(primarySignalTab).toHaveAttribute('aria-selected', 'false');
    expect(primarySignalTab.className).toContain('motion-safe:animate-pulse');
    expect(primarySignalTab.className).toContain(directionTone);
    expect(within(primarySignalTab).getByText(direction)).toBeVisible();

    act(() => fireEvent.click(screen.getByText('Mais análises e painéis complementares')));
    const secondaryTabs = within(screen.getByRole('region', { name: 'Timeframes da análise' }));
    const secondarySignalTab = secondaryTabs.getByRole('tab', { name: new RegExp(`^15m: ${direction}`, 'i') });
    expect(secondarySignalTab).toHaveAttribute('aria-selected', 'false');
    expect(secondarySignalTab.className).toContain('motion-safe:animate-pulse');
    expect(secondarySignalTab.className).toContain(directionTone);
    expect(within(secondarySignalTab).getByText(direction)).toBeVisible();
  });

  it('shows the non-operational diagnostic carried by an asset', () => {
    const asset = { ...DEFAULT_ASSET, experimentalPlanDiagnostic: { experimental:true, operational:false,
      executionPermission:'NOT_EVALUATED', status:'NO_PLAN' } };
    render(<TooltipProvider><CoinDetailView asset={asset} onBack={vi.fn()} /></TooltipProvider>);
    expect(screen.getByText('Sem plano direcional')).toBeInTheDocument();
    expect(screen.getByText(/Nao autoriza entrada/)).toBeInTheDocument();
  });
  it('does not turn a technical plan into an authorized manual order for an administrator', () => {
    authFixture.user = { email: 'admin@example.test', plano: 'pro', role: 'admin' };
    const asset = { ...DEFAULT_ASSET, marketType: 'futures', signal: 'Long', rawSignal: 'LONG', isExecutable: true,
      tradePlan: { planExecutionApproved: true },
      dataQualityGate: { executionAllowed: true }, inputDataQuality: { requiredTimeframes: ['5m'], timeframes: { '5m': { lastClosedAt: Date.now() - 60000 } } },
      finalExecutionDecision: { authority: 'final_execution_decision', status: 'ENTRY_RELEASED', direction: 'LONG', isExecutable: true, fullAuthorized: true } } as typeof DEFAULT_ASSET;
    render(<TooltipProvider><CoinDetailView asset={asset} onBack={vi.fn()} /></TooltipProvider>);
    expect(screen.getByRole('button', { name: 'Aguardar confirmação' })).toBeDisabled();
    expect(screen.queryByText('Operação validada')).not.toBeInTheDocument();
  });
  it('does not present an old manual entry verdict as confirmed when the official decision is blocked', () => {
    const asset = { ...DEFAULT_ASSET, signal: 'Long', rawSignal: 'LONG', isExecutable: false,
      manualEntryVerdict: { direction: 'LONG', entryNow: true, status: 'ENTRY_RELEASED', reason: '', nextAction: '', invalidationPrice: null, triggerPrice: null, riskWarning: null },
      finalExecutionDecision: { authority: 'final_execution_decision', status: 'BLOCKED', isExecutable: false, fullAuthorized: false } } as typeof DEFAULT_ASSET;
    render(<TooltipProvider><CoinDetailView asset={asset} onBack={vi.fn()} /></TooltipProvider>);
    expect(screen.queryByText('LONG confirmado')).not.toBeInTheDocument();
    expect(screen.queryByText('Entrada liberada')).not.toBeInTheDocument();
  });
  it('does not expose an execution button or probability to a public subscriber', () => {
    render(<TooltipProvider><CoinDetailView asset={{ ...DEFAULT_ASSET, confidenceScore: 87 }} onBack={vi.fn()} /></TooltipProvider>);
    expect(screen.queryByRole('button', { name: 'Executar operação' })).not.toBeInTheDocument();
    expect(screen.queryByText('87/100')).not.toBeInTheDocument();
    expect(screen.queryByText('87%')).not.toBeInTheDocument();
  });

  it('shows detected chart patterns and candlesticks in the asset analysis', () => {
    render(<TooltipProvider><CoinDetailView asset={{ ...DEFAULT_ASSET,
      detectedPatterns: [{
        name: 'Double Top', type: 'reversal', direction: 'SHORT', confidence: 0.8,
        confirmed: true, tradable: false, details: {}, imageUrl: null,
        lifecycle: { state: 'BREAK_CONFIRMED', breakLevel: 101, requiresRetestOrAcceptance: true },
        chartSvg: 'data:image/svg+xml;base64,PHN2Zy8+', timeframe: '15M',
      }, {
        name: 'Double Bottom', type: 'reversal', direction: 'LONG', confidence: 0.75,
        confirmed: false, details: {}, imageUrl: '/patterns/double.png', chartSvg: null, timeframe: '15M',
      }],
      detectedCandlesticks: [{
        name: 'Engolfo de alta', type: 'reversal', direction: 'LONG', confidence: 0.7,
        confirmed: true, requiresConfirmation: true, description: 'Candle identificado no fechamento.',
        trigger: 101, invalidation: 99, details: {}, chartSvg: null, imageUrl: null, timeframe: '15M',
      }],
    }} onBack={vi.fn()} /></TooltipProvider>);

    expect(screen.getByText('Padrões Técnicos')).toBeVisible();
    expect(screen.getByText('Topo Duplo')).toBeVisible();
    expect(screen.getByText('Aguardando reteste ou aceitação')).toBeVisible();
    expect(screen.getByRole('img', { name: 'Gráfico do padrão Topo Duplo' })).toBeVisible();
    expect(screen.getByRole('img', { name: 'Imagem de referência do padrão Fundo Duplo' })).toBeVisible();
    expect(screen.getByText('Engolfo de alta')).toBeVisible();
    expect(screen.getByText('Este candle exige confirmação posterior.')).toBeVisible();
    expect(screen.getByText(/Gatilho:/)).toBeVisible();
  });

  it('shows an explicit empty state when the analysis has no detected patterns', () => {
    render(<TooltipProvider><CoinDetailView asset={{ ...DEFAULT_ASSET, detectedPatterns: [], detectedCandlesticks: [] }} onBack={vi.fn()} /></TooltipProvider>);
    expect(screen.getByText('Nenhum padrão gráfico ou candle detectado nesta análise.')).toBeVisible();
  });

  it('does not load arbitrary pattern image URLs and keeps an unknown direction neutral', () => {
    render(<TooltipProvider><CoinDetailView asset={{ ...DEFAULT_ASSET,
      detectedPatterns: [{
        name: 'Double Top', type: 'reversal', direction: 'UNKNOWN', confidence: 0.4,
        confirmed: false, details: {}, imageUrl: 'https://example.invalid/pattern.svg',
        chartSvg: 'javascript:alert(1)', timeframe: '15M',
      }],
      detectedCandlesticks: [],
    }} onBack={vi.fn()} /></TooltipProvider>);

    const patternCard = screen.getByRole('article');
    expect(within(patternCard).queryByRole('img')).not.toBeInTheDocument();
    expect(within(patternCard).getByText('Aguardar')).toBeVisible();
  });

  it('keeps pattern details visible when its drawing fails to load', async () => {
    render(<TooltipProvider><CoinDetailView asset={{ ...DEFAULT_ASSET,
      detectedPatterns: [{
        name: 'Double Top', type: 'reversal', direction: 'SHORT', confidence: 0.8,
        confirmed: true, details: {}, imageUrl: null,
        chartSvg: 'data:image/svg+xml;base64,PHN2Zy8+', timeframe: '15M', description: 'Descrição preservada.',
      }],
      detectedCandlesticks: [],
    }} onBack={vi.fn()} /></TooltipProvider>);

    await act(async () => { await Promise.resolve(); });
    act(() => fireEvent.error(screen.getByRole('img', { name: 'Gráfico do padrão Topo Duplo' })));
    expect(screen.getByText('Imagem indisponível; os dados textuais do padrão continuam disponíveis.')).toBeVisible();
    expect(screen.getByText('Descrição preservada.')).toBeVisible();
  });

  it('keeps all analysis timeframes visible but disables periods without source data', () => {
    render(<TooltipProvider><CoinDetailView asset={{ ...DEFAULT_ASSET, executionTF: '15m', isMultiTimeframe: false }} onBack={vi.fn()} /></TooltipProvider>);
    expect(screen.getAllByRole('tab')).toHaveLength(5);
    expect(screen.getByRole('tab', { name: /15m:/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /5m: sem dados para análise/i })).toBeDisabled();
  });

  it('renders missing timeframe direction as waiting without dereferencing null', () => {
    render(<TooltipProvider><CoinDetailView asset={{ ...DEFAULT_ASSET,
      multiTimeframeComposite: { timeframes: [{ timeframe: '15m', signal: null }] },
    }} onBack={vi.fn()} /></TooltipProvider>);
    fireEvent.click(screen.getByText('Mais análises e painéis complementares'));
    fireEvent.click(screen.getByText('Consenso por Timeframe'));
    expect(screen.getByText('15M')).toBeInTheDocument();
    expect(screen.getAllByText('Aguardar').length).toBeGreaterThan(0);
  });

  it('does not present planned prices as an entry before validation', () => {
    render(<TooltipProvider><CoinDetailView asset={{ ...DEFAULT_ASSET,
      entryPrice: 12345,
      stopLoss: 12000,
      takeProfit1: 13000,
      isExecutable: false,
      signalStage: 'WATCHING',
      decisionFilter: { ...DEFAULT_ASSET.decisionFilter, action: 'Esperar' },
    }} onBack={vi.fn()} /></TooltipProvider>);
    const plan = screen.getByRole('region', { name: 'Plano operacional' });
    expect(plan).toHaveTextContent('Não definido');
    expect(plan).not.toHaveTextContent('12,345');
  });

  it('shows a valid conditional plan and probable direction on mobile without releasing entry', () => {
    useIsMobileMock.mockReturnValue(true);
    render(<TooltipProvider><CoinDetailView asset={{ ...DEFAULT_ASSET,
      symbol: 'BTC/USDT', signal: 'Aguardar', rawSignal: 'LONG', signalStage: 'WAIT_PULLBACK', isExecutable: false,
      manualEntryVerdict: {
        direction: 'LONG', entryNow: false, status: 'WAIT_PULLBACK',
        reason: 'Aguardar pullback.', nextAction: 'Aguardar reteste da zona.',
        invalidationPrice: 95, triggerPrice: 100, riskWarning: 'Entrada ainda não liberada.',
      },
      tradePlan: {
        planExecutionApproved: true,
        entry: { price: 100, status: 'VALID' },
        stop: { price: 95, valid: true },
        targets: [
          { level: 1, price: 110, executable: true },
          { level: 2, price: 120, executable: true },
        ],
      },
    }} onBack={vi.fn()} /></TooltipProvider>);

    expect(screen.getByText('Direção provável: LONG')).toBeVisible();
    const plan = screen.getByRole('region', { name: 'Plano condicional' });
    expect(plan).toHaveTextContent('Plano técnico condicional; entrada não liberada.');
    expect(plan).toHaveTextContent('100');
    expect(plan).toHaveTextContent('95');
    expect(plan).toHaveTextContent('110');
    expect(plan).toHaveTextContent('120');
    expect(screen.queryByRole('button', { name: 'Executar operação' })).not.toBeInTheDocument();
  });

  it('shows a valid SHORT conditional plan without releasing entry', () => {
    useIsMobileMock.mockReturnValue(true);
    render(<TooltipProvider><CoinDetailView asset={{ ...DEFAULT_ASSET,
      symbol: 'BTC/USDT', signal: 'Aguardar', rawSignal: 'SHORT', signalStage: 'WAIT_PULLBACK', isExecutable: false,
      manualEntryVerdict: {
        direction: 'SHORT', entryNow: false, status: 'WAIT_PULLBACK', reason: 'Aguardar pullback.',
        nextAction: 'Aguardar reteste.', invalidationPrice: 105, triggerPrice: 100, riskWarning: 'Entrada não liberada.',
      },
      tradePlan: {
        planExecutionApproved: true,
        entry: { price: 100, status: 'VALID' },
        stop: { price: 105, valid: true },
        targets: [
          { level: 1, price: 90, executable: true },
          { level: 2, price: 80, executable: true },
        ],
      },
    }} onBack={vi.fn()} /></TooltipProvider>);

    expect(screen.getByText('Direção provável: SHORT')).toBeVisible();
    const plan = screen.getByRole('region', { name: 'Plano condicional' });
    expect(plan).toHaveTextContent('100');
    expect(plan).toHaveTextContent('105');
    expect(plan).toHaveTextContent('90');
    expect(plan).toHaveTextContent('80');
    expect(plan).toHaveTextContent('entrada não liberada');
    expect(screen.queryByRole('button', { name: 'Executar operação' })).not.toBeInTheDocument();
  });

  it('keeps levels hidden when the official plan is not approved', () => {
    useIsMobileMock.mockReturnValue(true);
    render(<TooltipProvider><CoinDetailView asset={{ ...DEFAULT_ASSET,
      signal: 'Aguardar', rawSignal: 'LONG', isExecutable: false,
      manualEntryVerdict: {
        direction: 'LONG', entryNow: false, status: 'WAIT_PULLBACK', reason: 'Aguardar pullback.',
        nextAction: 'Aguardar reteste.', invalidationPrice: 95, triggerPrice: 100, riskWarning: 'Entrada não liberada.',
      },
      tradePlan: {
        planExecutionApproved: false,
        entry: { price: 100, status: 'VALID' },
        stop: { price: 95, valid: true },
        targets: [{ level: 1, price: 110, executable: false }],
      },
    }} onBack={vi.fn()} /></TooltipProvider>);

    const plan = screen.getByRole('region', { name: 'Plano operacional' });
    expect(plan).toHaveTextContent('Não definido');
    expect(plan).not.toHaveTextContent('100');
    expect(plan).not.toHaveTextContent('95');
    expect(plan).not.toHaveTextContent('110');
  });

  it('preserves explicit validation-map failure rather than showing an approved plan', () => {
    render(<TooltipProvider><CoinDetailView asset={{ ...DEFAULT_ASSET, validationMap: null,
      validationMapStatus: 'NO_TRADE', validationMapMessage: 'Dados insuficientes para validar o cenário.',
    }} onBack={vi.fn()} /></TooltipProvider>);
    expect(screen.getAllByText('Dados insuficientes para validar o cenário.').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Executar operação' })).not.toBeInTheDocument();
  });
  it('preserves a non-USDT analyzed pair in the chart', () => {
    render(<TooltipProvider><CoinDetailView asset={{ ...DEFAULT_ASSET, symbol: 'ETH/BTC', marketType: 'spot' }} onBack={vi.fn()} /></TooltipProvider>);
    expect(screen.getAllByTestId('chart-symbol').every(element => element.textContent === 'ETH/BTC')).toBe(true);
  });
  it('does not convert a commodity symbol into an invented USDT pair', () => {
    render(<TooltipProvider><CoinDetailView asset={{ ...DEFAULT_ASSET, symbol: 'GC=F', marketType: 'commodity' }} onBack={vi.fn()} /></TooltipProvider>);
    expect(screen.getAllByTestId('chart-symbol').every(element => element.textContent === 'GC=F')).toBe(true);
  });

  it.each([
    ['missing institutional flow', undefined, []],
    ['null institutional flow', null, []],
    ['empty institutional flow', {}, []],
    ['missing long side', { short: { confluences: [] } }, []],
    ['missing short side', { long: { confluences: ['Volume expanding'] } }, ['Volume expanding']],
    ['null long side', { long: null, short: { confluences: [] } }, []],
    ['null short side', { long: { confluences: [] }, short: null }, []],
    ['null long confluences', { long: { confluences: null }, short: { confluences: [] } }, []],
    ['null short confluences', { long: { confluences: [] }, short: { confluences: null } }, []],
    ['non-array confluences', { long: { confluences: { item: 'invalid' } }, short: { confluences: 3 } }, []],
    ['non-object sides', { long: 7, short: 'invalid' }, []],
    ['mixed confluence entries', { long: { confluences: [null, 4, {}, 'Volume confirmed'] }, short: null }, ['Volume confirmed']],
    ['valid confluences on both sides', { long: { confluences: ['Buying pressure'] }, short: { confluences: ['Short squeeze'] } }, ['Buying pressure', 'Short squeeze']],
  ] as Array<[string, unknown, string[]]>)('renders safely with %s', (_scenario, institutionalFlow, expectedConfluences) => {
    const asset = { ...DEFAULT_ASSET, institutionalFlow } as unknown as typeof DEFAULT_ASSET;
    render(<TooltipProvider><CoinDetailView asset={asset} onBack={vi.fn()} /></TooltipProvider>);

    fireEvent.click(screen.getByRole('button', { name: /Fluxo institucional/i }));
    expect(screen.getByText('Fluxo institucional')).toBeInTheDocument();
    for (const confluence of expectedConfluences) expect(screen.getByText(confluence)).toBeInTheDocument();
    if (institutionalFlow === undefined || institutionalFlow === null) {
      expect(screen.queryByText('Confluências registradas')).not.toBeInTheDocument();
    } else if (expectedConfluences.length === 0) {
      expect(screen.getByText('Nenhuma confluência institucional registrada.')).toBeInTheDocument();
    } else {
      expect(screen.queryByText('Nenhuma confluência institucional registrada.')).not.toBeInTheDocument();
    }
  });
});
