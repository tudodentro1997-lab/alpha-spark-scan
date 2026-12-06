import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KronosScenarios, useKronosObserver } from './KronosScenarios';

const api = vi.hoisted(() => ({ authFetch: vi.fn() }));
vi.mock('@/lib/exchange-hub-api', () => ({ authFetch: api.authFetch, getApiBaseUrl: () => '/api' }));
const identity = { symbol: 'BTCUSDT', market: 'spot', exchange: 'binance', timeframe: '15m', userId: 'a' };
const result = () => ({ snapshotId: 'test', analysisId: 'analysis', planHash: 'a'.repeat(64),
  analysis: { snapshotId: 'test', analysisId: 'analysis', planHash: 'a'.repeat(64), kronos: { snapshotId: 'test', analysisId: 'analysis', planHash: 'a'.repeat(64) } },
  plan: { direction: 'LONG', entry: 100, stop: 90, targets: [110], geometryValid: true, score: 70, entryType: 'UNKNOWN' },
  lastClosedAt: Date.now() - 1000, generatedAt: Date.now(), collectedAt: Date.now(), validUntil: Date.now() + 60_000,
  horizonMinutes: 360, inputCount: 512, convergence: 'ALIGNED', identity: { ...identity, symbol: 'BTC/USDT' },
  comparison: { direction: 'LONG', stage: 'WAIT_CONFIRMATION', status: null, mode: 'ISOLATED_OBSERVER_REPLAY', limitations: [] },
  summary: { requested: 100, generated: 100, valid: 100, counts: { up: 68, down: 22, sideways: 10 }, trajectory: [] } });
const response = (data: unknown) => ({ ok: true, json: async () => {
  const request = api.authFetch.mock.calls.find(call => call[1]?.body)?.[1];
  const viewContextId = request ? JSON.parse(request.body).viewContextId : null;
  return { data: data && typeof data === 'object' ? { viewContextId, ...data } : data };
} });
const availableJob = (forecast: ReturnType<typeof result>) => ({ id: 'job', status: 'AVAILABLE', result: forecast,
  symbol: 'BTC/USDT', market: 'spot', exchange: 'binance', timeframe: '15m' });

describe('Kronos observational UI', () => {
  beforeEach(() => api.authFetch.mockReset());
  it('does not start inference on mount', () => {
    const hook = renderHook(() => useKronosObserver(identity));
    render(<KronosScenarios state={hook.result.current} supported />);
    expect(screen.getByText('Aguardando solicitação')).toBeInTheDocument();
    expect(api.authFetch).not.toHaveBeenCalled();
  });
  it('renders real response counts and explicitly separates B from A', async () => {
    api.authFetch.mockResolvedValue(response(availableJob(result())));
    const hook = renderHook(() => useKronosObserver(identity));
    await act(async () => { await hook.result.current.start(); });
    render(<KronosScenarios state={hook.result.current} supported />);
    expect(screen.getByText(/68 alta/)).toBeInTheDocument();
    expect(screen.getByText(/não é a análise operacional original/)).toBeInTheDocument();
    expect(screen.getByText(/não representa probabilidade de acerto/)).toBeInTheDocument();
  });
  it('presents close-only plan comparisons with denominators and no intrabar claim', async () => {
    const forecast = { ...result(), plan: { direction: 'LONG', entry: 100, stop: 90, targets: [110], geometryValid: true, score: 70, entryType: 'UNKNOWN' },
      closeComparison: { dataMode: 'CLOSE_ONLY' as const, intrabarOutcomes: 'UNAVAILABLE_CLOSE_ONLY',
        sameDirection: { count: 68, denominator: 100 }, pullback: { count: 20, denominator: 68 },
        terminal: { median: 103, p10: 95, p90: 112 }, targets: [{ price: 110, distancePct: 10, terminalBand: 'WITHIN_P10_P90',
          closeAtOrBeyond: { count: 15, denominator: 100 } }], stopDistancePct: -10 } };
    api.authFetch.mockResolvedValue(response(availableJob(forecast)));
    const hook = renderHook(() => useKronosObserver(identity));
    await act(async () => { await hook.result.current.start(); });
    render(<KronosScenarios state={hook.result.current} supported />);
    expect(screen.getByText(/Mesma direção ao final: 68\/100/)).toBeInTheDocument();
    expect(screen.getByText(/20\/68/)).toBeInTheDocument();
    expect(screen.getByText(/15\/100 caminhos tiveram fechamento/)).toBeInTheDocument();
    expect(screen.getByText(/sequência intrabar estão indisponíveis/)).toBeInTheDocument();
  });
  it('explains ordered close paths and keeps both terminal-direction denominators', async () => {
    const up = { denominator: 68, withRecovery: 40, withoutRecovery: 8, noCounterMove: 20,
      medianMaxCounterMoveAtr: 0.75, medianFirstCounterMoveStep: 3, medianRecoveryStep: 5, medianFirstFavorableStep: 2 };
    const down = { ...up, denominator: 22, withRecovery: 4, withoutRecovery: 3, noCounterMove: 15 };
    const forecast = { ...result(), pathInterpretation: { version: 1, status: 'AVAILABLE' as const, dataMode: 'CLOSE_ONLY' as const,
      valid: 100, atrPeriod: 14, atr: 4, threshold: 2, thresholdPct: 2, thresholdAtrFactor: 0.5, neutralReturn: 0.001,
      terminalRangeAtr: 3.5, up, down, sideways: 10, invalidationProximity: { denominator: 68, closedAtOrBeyond: 3,
        approachedWithoutBreach: 7, neither: 58, scope: 'PRE_TERMINAL_CLOSES' as const } } };
    api.authFetch.mockResolvedValue(response(availableJob(forecast)));
    const hook = renderHook(() => useKronosObserver(identity));
    await act(async () => { await hook.result.current.start(); });
    render(<KronosScenarios state={hook.result.current} supported />);
    expect(screen.getByText(/Entre 68\/100 caminhos que terminaram em alta: 40\/68/)).toBeInTheDocument();
    expect(screen.getByText(/Entre 22\/100 caminhos que terminaram em baixa: 4\/22/)).toBeInTheDocument();
    expect(screen.getByText(/categoria mais frequente foi movimento contrário relevante seguido de recuperação por fechamento \(40\/68\)/)).toBeInTheDocument();
    expect(screen.getByText(/Limiar experimental: maior entre 0.5 ATR14/)).toBeInTheDocument();
    expect(screen.getByText(/3\/68 fecharam na invalidação ou além; 7\/68/)).toBeInTheDocument();
    expect(screen.getByText(/não confirma tendência, pavios/)).toBeInTheDocument();
  });
  it('explains divergence without claiming that the operational signal changed', async () => {
    api.authFetch.mockResolvedValue(response(availableJob({ ...result(), convergence: 'DIVERGENT' })));
    const hook = renderHook(() => useKronosObserver(identity));
    await act(async () => { await hook.result.current.start(); });
    render(<KronosScenarios state={hook.result.current} supported />);
    expect(screen.getByText(/divergência não altera o sinal/)).toBeInTheDocument();
  });
  it('does not invent a directional reading for NO_TRADE', async () => {
    const forecast = result();
    forecast.comparison.direction = 'NO_TRADE'; forecast.plan.direction = 'NO_TRADE'; forecast.convergence = 'UNAVAILABLE';
    api.authFetch.mockResolvedValue(response(availableJob(forecast)));
    const hook = renderHook(() => useKronosObserver(identity));
    await act(async () => { await hook.result.current.start(); });
    render(<KronosScenarios state={hook.result.current} supported />);
    expect(screen.getByText(/Não há direção comparável na análise B/)).toBeInTheDocument();
  });
  it('shows unavailable interpretation without hiding the original scenarios', async () => {
    const forecast = { ...result(), pathInterpretation: { version: 1, status: 'UNAVAILABLE' as const,
      reason: 'ATR_UNAVAILABLE', dataMode: 'CLOSE_ONLY' as const } };
    api.authFetch.mockResolvedValue(response(availableJob(forecast)));
    const hook = renderHook(() => useKronosObserver(identity));
    await act(async () => { await hook.result.current.start(); });
    render(<KronosScenarios state={hook.result.current} supported />);
    expect(screen.getByText(/Leitura sequencial indisponível/)).toBeInTheDocument();
    expect(screen.getByText(/68 alta/)).toBeInTheDocument();
  });
  it('warns when a directional plan has invalid geometry', async () => {
    const forecast = result(); forecast.plan.geometryValid = false;
    api.authFetch.mockResolvedValue(response(availableJob(forecast)));
    const hook = renderHook(() => useKronosObserver(identity));
    await act(async () => { await hook.result.current.start(); });
    render(<KronosScenarios state={hook.result.current} supported />);
    expect(screen.getByText(/geometria inválida/)).toBeInTheDocument();
  });
  it('does not show a late response after switching asset', async () => {
    let finish!: (value: unknown) => void;
    api.authFetch.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const hook = renderHook(({ id }) => useKronosObserver(id), { initialProps: { id: identity } });
    let running!: Promise<void>;
    act(() => { running = hook.result.current.start(); });
    hook.rerender({ id: { ...identity, symbol: 'ETHUSDT' } });
    await act(async () => { finish(response(availableJob(result()))); await running; });
    expect(hook.result.current.job).toBeNull();
  });
  it('discards a late response when the displayed analysis or plan changes', async () => {
    let finish!: (value: unknown) => void;
    api.authFetch.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const hook = renderHook(({ id }) => useKronosObserver(id), { initialProps: { id: { ...identity, analysisKey: 'plan-a' } } });
    let running!: Promise<void>;
    act(() => { running = hook.result.current.start(); });
    hook.rerender({ id: { ...identity, analysisKey: 'plan-b' } });
    await act(async () => { finish(response(availableJob(result()))); await running; });
    expect(hook.result.current.job).toBeNull();
    expect(JSON.parse(api.authFetch.mock.calls[0][1].body)).not.toHaveProperty('analysisKey');
  });
  it('rejects a job associated with a different view context', async () => {
    api.authFetch.mockResolvedValue(response({ ...availableJob(result()), viewContextId: 'b'.repeat(32) }));
    const hook = renderHook(() => useKronosObserver({ ...identity, analysisKey: 'plan-a' }));
    await act(async () => { await hook.result.current.start(); });
    expect(hook.result.current.job).toBeNull();
    expect(hook.result.current.error).toMatch(/Identidade/);
  });
  it('rejects another asset in a completed response', async () => {
    api.authFetch.mockResolvedValue(response(availableJob({ ...result(), identity: { ...identity, symbol: 'ETHUSDT' } })));
    const hook = renderHook(() => useKronosObserver(identity));
    await act(async () => { await hook.result.current.start(); });
    expect(hook.result.current.job).toBeNull();
    expect(hook.result.current.error).toMatch(/incompatível/);
  });
  it('rejects a projection associated with a different frozen plan', async () => {
    const forecast = result();
    forecast.analysis.kronos.planHash = 'b'.repeat(64);
    api.authFetch.mockResolvedValue(response(availableJob(forecast)));
    const hook = renderHook(() => useKronosObserver(identity));
    await act(async () => { await hook.result.current.start(); });
    expect(hook.result.current.job).toBeNull();
    expect(hook.result.current.error).toMatch(/incompatível/);
  });
  it('rejects a forecast for a different settlement on the same futures pair', async () => {
    const futures = { ...identity, symbol: 'BTC/USDT:BTC', market: 'futures' };
    const wrong = { ...result(), identity: { symbol: 'BTC/USDT:USDT', market: 'futures', exchange: 'binance', timeframe: '15m' } };
    api.authFetch.mockResolvedValue(response({ id: 'job', status: 'AVAILABLE', result: wrong,
      symbol: futures.symbol, market: futures.market, exchange: futures.exchange, timeframe: futures.timeframe }));
    const hook = renderHook(() => useKronosObserver(futures));
    await act(async () => { await hook.result.current.start(); });
    expect(hook.result.current.job).toBeNull();
    expect(hook.result.current.error).toMatch(/incompatível/);
  });
  it('explains when the source has less than the requested closed history', async () => {
    api.authFetch.mockResolvedValue(response({ ...availableJob(result()), status: 'ERROR', result: null, error: 'INSUFFICIENT_CLOSED_CANDLES' }));
    const hook = renderHook(() => useKronosObserver(identity));
    await act(async () => { await hook.result.current.start(); });
    render(<KronosScenarios state={hook.result.current} supported />);
    expect(screen.getByText(/512 candles fechados/)).toBeInTheDocument();
  });
  it('explains when the server has the observer disabled', async () => {
    api.authFetch.mockResolvedValue({ ok: false, status: 503 });
    const hook = renderHook(() => useKronosObserver(identity));
    await act(async () => { await hook.result.current.start(); });
    expect(hook.result.current.error).toMatch(/desativado ou runtime não configurado/);
  });
  it('hides an available result when validity expires', async () => {
    api.authFetch.mockResolvedValue(response(availableJob({ ...result(), validUntil: Date.now() + 100 })));
    const hook = renderHook(() => useKronosObserver(identity));
    await act(async () => { await hook.result.current.start(); });
    await waitFor(() => expect(hook.result.current.job?.status).toBe('EXPIRED'));
    expect(hook.result.current.job?.result).toBeNull();
  });
});
