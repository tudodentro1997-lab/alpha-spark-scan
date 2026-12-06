import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ManualAnalysisModal } from "./ManualAnalysisModal";
import { fetchHomeCandles } from '@/lib/home-market-data';
import { fetchPrice } from '@/lib/exchange-hub-api';

vi.mock('@/lib/home-market-data', () => ({ fetchHomeCandles: vi.fn().mockResolvedValue([]) }));
vi.mock('@/lib/exchange-hub-api', () => ({ fetchPrice: vi.fn().mockResolvedValue(null) }));

describe("ManualAnalysisModal", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("waits for real data instead of completing from animation timers", async () => {
    const onComplete = vi.fn();

    const { rerender } = render(
      <ManualAnalysisModal
        isOpen
        symbol="BTC"
        isDataLoaded={false}
        speed="fast"
        onComplete={onComplete}
      />
    );

    expect(screen.getByText("Aguardando resultado")).toBeInTheDocument();
    expect(screen.getByText(/Progresso detalhado indisponível/)).toBeInTheDocument();
    expect(screen.queryByText(/confian/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/op\/s/i)).not.toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });

    expect(onComplete).not.toHaveBeenCalled();
    rerender(<ManualAnalysisModal isOpen symbol="BTC" isDataLoaded onComplete={onComplete} />);
    expect(screen.getByText("Leitura pronta")).toBeInTheDocument();
    expect(onComplete).toHaveBeenCalledTimes(1);
    rerender(<ManualAnalysisModal isOpen symbol="BTC" isDataLoaded onComplete={onComplete} />);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('shows the selected asset and unknown data without fabricating analysis stages', async () => {
    const cancel = vi.fn();
    render(<ManualAnalysisModal isOpen symbol="ETH/USDT" market="spot" timeframe="1h" onComplete={vi.fn()} onCancel={cancel} />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole('heading', { name: /Analisando ETH\/USDT/i })).toBeInTheDocument();
    expect(screen.getByText(/Timeframe: 1H · Spot/)).toBeInTheDocument();
    expect(screen.getByText(/servidor ainda pode concluir/)).toBeInTheDocument();
    expect(screen.queryByText('BTC/USDT')).not.toBeInTheDocument();
    expect(screen.getAllByText('Não informado')).toHaveLength(5);
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('renders a reference chart only for the explicitly selected symbol, market and timeframe', async () => {
    vi.mocked(fetchHomeCandles).mockResolvedValueOnce([
      { time: 1, open: 100, high: 103, low: 99, close: 102, volume: null },
      { time: 2, open: 102, high: 105, low: 101, close: 104, volume: null },
    ]);
    render(<ManualAnalysisModal isOpen symbol="ETH/USDT" market="spot" timeframe="1h" onComplete={vi.fn()} />);
    await act(async () => { await Promise.resolve(); });
    expect(fetchHomeCandles).toHaveBeenCalledWith('ETH/USDT', '1h', 32, 'spot');
    expect(screen.getByRole('img', { name: /Fechamentos de candles de referência/ })).toBeInTheDocument();
    expect(screen.getByText(/fonte não informada/)).toBeInTheDocument();
  });

  it('does not show a previous asset chart after the selected symbol changes', async () => {
    const previous = [
      { time: 1, open: 100, high: 103, low: 99, close: 102, volume: null },
      { time: 2, open: 102, high: 105, low: 101, close: 104, volume: null },
    ];
    vi.mocked(fetchHomeCandles).mockResolvedValueOnce(previous).mockReturnValueOnce(new Promise(() => {}));
    const { rerender } = render(<ManualAnalysisModal isOpen symbol="ETH/USDT" market="spot" timeframe="1h" onComplete={vi.fn()} />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole('img', { name: /Fechamentos de candles/ })).toBeInTheDocument();
    rerender(<ManualAnalysisModal isOpen symbol="BTC/USDT" market="spot" timeframe="1h" onComplete={vi.fn()} />);
    expect(screen.queryByRole('img', { name: /Fechamentos de candles/ })).not.toBeInTheDocument();
  });

  it('shows a recent quote only for the requested asset and market', async () => {
    vi.mocked(fetchPrice).mockResolvedValueOnce({ symbol: 'ETH/USDT', price: 2520.5, timestamp: Date.now() });
    render(<ManualAnalysisModal isOpen symbol="ETH/USDT" market="futures" onComplete={vi.fn()} />);
    await act(async () => { await Promise.resolve(); });
    expect(fetchPrice).toHaveBeenCalledWith('ETH/USDT', 'futures');
    expect(screen.getByText('2.520,5')).toBeInTheDocument();
  });

  it('rejects quotes for a different asset', async () => {
    vi.mocked(fetchPrice).mockResolvedValueOnce({ symbol: 'BTC/USDT', price: 999, timestamp: Date.now() });
    render(<ManualAnalysisModal isOpen symbol="ETH/USDT" market="spot" onComplete={vi.fn()} />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText('999')).not.toBeInTheDocument();
  });

  it('rejects an expired quote and a different futures settlement', async () => {
    vi.mocked(fetchPrice).mockResolvedValueOnce({ symbol: 'ETH/USDT', price: 999, timestamp: Date.now() - 61_000 });
    const { rerender } = render(<ManualAnalysisModal isOpen symbol="ETH/USDT" market="futures" onComplete={vi.fn()} />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText('999')).not.toBeInTheDocument();
    vi.mocked(fetchPrice).mockResolvedValueOnce({ symbol: 'BTC/USDT:BTC', price: 888, timestamp: Date.now() });
    rerender(<ManualAnalysisModal isOpen symbol="BTC/USDT" market="futures" onComplete={vi.fn()} />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText('888')).not.toBeInTheDocument();
  });

  it('ignores a delayed chart response for the previously selected asset', async () => {
    let resolveOld!: (data: Awaited<ReturnType<typeof fetchHomeCandles>>) => void;
    const old = new Promise<Awaited<ReturnType<typeof fetchHomeCandles>>>((resolve) => { resolveOld = resolve; });
    vi.mocked(fetchHomeCandles).mockReturnValueOnce(old).mockResolvedValueOnce([]);
    const { rerender } = render(<ManualAnalysisModal isOpen symbol="ETH/USDT" market="spot" timeframe="1h" onComplete={vi.fn()} />);
    rerender(<ManualAnalysisModal isOpen symbol="BTC/USDT" market="spot" timeframe="1h" onComplete={vi.fn()} />);
    await act(async () => { resolveOld([
      { time: 1, open: 1, high: 2, low: 1, close: 2, volume: null },
      { time: 2, open: 2, high: 3, low: 2, close: 3, volume: null },
    ]); await Promise.resolve(); });
    expect(screen.queryByRole('img', { name: /Fechamentos de candles/ })).not.toBeInTheDocument();
  });

  it('treats symbol text as text rather than markup', () => {
    vi.mocked(fetchHomeCandles).mockClear();
    vi.mocked(fetchPrice).mockClear();
    render(<ManualAnalysisModal isOpen symbol={'<img src=x onerror=alert(1)>'} timeframe="1h" market="spot" onComplete={vi.fn()} />);
    expect(document.querySelector('img[src="x"]')).toBeNull();
    expect(screen.getByRole('heading', { name: /Analisando <IMG SRC=X ONERROR=ALERT\(1\)>/ })).toBeInTheDocument();
    expect(fetchHomeCandles).not.toHaveBeenCalled();
    expect(fetchPrice).not.toHaveBeenCalled();
  });
});
