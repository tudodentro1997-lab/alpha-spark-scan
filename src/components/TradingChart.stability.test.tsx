import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ charts: [] as Array<{ fit: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> }>, candles: [{ time: 100, open: 10, high: 12, low: 9, close: 11, volume: 1 }] }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => true }));
vi.mock('@/hooks/useOfficialIndicatorSnapshot', () => ({ useOfficialIndicatorSnapshot: () => null }));
vi.mock('@/hooks/useTradingChart', () => ({ useTradingChart: () => ({ candles: state.candles, volume: [], ema14: [], ema24: [], ema100: [], ema200: [], rsiSeries: [], macdLine: [], macdSignal: [], macdHistogram: [], bbUpper: [], bbLower: [], bbMiddle: [], vwap: [], liquidations: [], isLoading: false, isConnected: true, lastPrice: 11, lastChange: 0 }) }));
vi.mock('./AssetSimulationDialog', () => ({ AssetSimulationDialog: () => null }));
vi.mock('lightweight-charts', () => ({
  CrosshairMode: { Normal: 0 }, LineStyle: { Solid: 0, Dashed: 1, Dotted: 2 },
  createChart: () => {
    const fit = vi.fn();
    const remove = vi.fn();
    const scale = { fitContent: fit, subscribeVisibleLogicalRangeChange: vi.fn(), getVisibleLogicalRange: () => null, getVisibleRange: () => null, setVisibleLogicalRange: vi.fn(), setVisibleRange: vi.fn() };
    const series = () => ({ setData: vi.fn(), update: vi.fn(), applyOptions: vi.fn(), createPriceLine: vi.fn(() => ({})), removePriceLine: vi.fn(), setMarkers: vi.fn() });
    state.charts.push({ fit, remove });
    return { addCandlestickSeries: series, addLineSeries: series, addHistogramSeries: series, timeScale: () => scale, subscribeCrosshairMove: vi.fn(), applyOptions: vi.fn(), remove };
  },
}));
import { TradingChart } from './TradingChart';

describe('estabilidade do gráfico da análise', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    state.charts = [];
    state.candles = [{ time: 100, open: 10, high: 12, low: 9, close: 11, volume: 1 }];
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(callback, 0));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('não reajusta toda a escala ao receber um candle novo', () => {
    const view = render(<TradingChart symbol="BTC/USDT" market="spot" compact />);
    act(() => vi.advanceTimersByTime(1000));
    const chart = state.charts.at(-1)!;
    const before = chart.fit.mock.calls.length;
    state.candles = [...state.candles, { time: 200, open: 11, high: 13, low: 10, close: 12, volume: 1 }];
    view.rerender(<TradingChart symbol="BTC/USDT" market="spot" compact />);
    act(() => vi.advanceTimersByTime(1000));
    expect(chart.fit).toHaveBeenCalledTimes(before);
    expect(chart.remove).not.toHaveBeenCalled();
  });

  it('recria a instância ao mover o gráfico móvel para tela cheia e ao voltar', () => {
    render(<TradingChart symbol="BTC/USDT" market="spot" compact entryPrice={10} stopLoss={9} takeProfit={12} />);
    const first = state.charts.at(-1)!;
    fireEvent.click(screen.getByRole('button', { name: 'Expandir gráfico' }));
    expect(first.remove).toHaveBeenCalledTimes(1);
    const expanded = state.charts.at(-1)!;
    expect(expanded).not.toBe(first);
    fireEvent.click(screen.getByRole('button', { name: 'Sair da tela cheia' }));
    expect(expanded.remove).toHaveBeenCalledTimes(1);
    expect(state.charts.at(-1)).not.toBe(expanded);
  });
});
