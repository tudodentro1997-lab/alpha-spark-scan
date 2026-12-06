import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { OfficialIndicatorSnapshot } from '@/lib/official-indicator-snapshot';
import { IndicatorProvenance } from './IndicatorProvenance';

function makeSnapshot(lastClosedAt = Date.now(), timeframe = '5m'): OfficialIndicatorSnapshot {
  return {
    version: 1,
    snapshotId: 'a'.repeat(64),
    symbol: 'BTC/USDT',
    market: 'futures',
    exchange: 'binance',
    source: 'binance:ohlcv',
    timeframe,
    asOf: lastClosedAt,
    lastClosedAt,
    provider: 'Andros',
    engineVersion: 'fixture',
    confirmed: true,
    parameters: { profile: 'andros-classic-v1' },
    candles: [{ time: 1, open: 10, high: 11, low: 9, close: 10, volume: 3 }],
    series: { ema9: [10] },
  };
}

describe('IndicatorProvenance', () => {
  it('shows a current snapshot as confirmed and keeps traceability expandable', () => {
    render(<IndicatorProvenance snapshot={makeSnapshot()} />);
    expect(screen.getByText('Indicadores confirmados')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Confirmados');
    expect(screen.getByTestId('indicator-provenance')).toHaveTextContent(/Snapshot: a{12}/i);
    expect(screen.getByRole('link', { name: /TradingView Lightweight Charts/ })).toHaveAttribute('href', 'https://www.tradingview.com/');
  });

  it('never uses the green confirmed state for stale or absent snapshots', () => {
    const { rerender } = render(<IndicatorProvenance snapshot={makeSnapshot(Date.now() - (10 * 60_000 + 1))} />);
    expect(screen.getByText('Indicadores a conferir')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Atualização necessária');
    rerender(<IndicatorProvenance snapshot={null} />);
    expect(screen.getByText('Indicadores indisponíveis')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Indisponíveis');
  });

  it('keeps a recent 5m closed candle confirmed during the following candle', () => {
    render(<IndicatorProvenance snapshot={makeSnapshot(Date.now() - 4 * 60_000)} />);
    expect(screen.getByRole('status')).toHaveTextContent('Confirmados');
  });

  it('does not confirm a snapshot with future timestamps beyond the clock-skew grace', () => {
    const future = Date.now() + 2 * 60_000;
    render(<IndicatorProvenance snapshot={makeSnapshot(future)} />);
    expect(screen.getByRole('status')).toHaveTextContent('Atualização necessária');
  });
});
