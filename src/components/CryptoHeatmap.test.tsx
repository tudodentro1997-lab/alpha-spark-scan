import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CryptoHeatmap } from './CryptoHeatmap';
import type { MarketOverview } from '@/lib/exchange-hub-api';

vi.mock('@/lib/home-market-data', () => ({ fetchHomeCandles: vi.fn(async () => []) }));

it('passes the same verified Spot identity to analysis, chart and news', () => {
  const onAnalyze = vi.fn();
  const onLive = vi.fn();
  const onNews = vi.fn();
  const overview = { topGainers: [{ symbol: 'BTC', change: 2, volume: 100 }], topLosers: [], moversReceivedAt: '2026-10-29T12:00:00Z' } as MarketOverview;
  render(<CryptoHeatmap overview={overview} pairs={['BTC/USDT']} onAnalyze={onAnalyze} onLive={onLive} onNews={onNews} />);
  fireEvent.click(screen.getByRole('button', { name: /BTC/ }));
  fireEvent.click(screen.getByRole('button', { name: /Analisar/ }));
  fireEvent.click(screen.getByRole('button', { name: /Live Pro/ }));
  fireEvent.click(screen.getByRole('button', { name: /Notícias/ }));
  const identity = { base: 'BTC', pair: 'BTC/USDT', exchange: 'binance', market: 'spot', newsTerm: 'BTC' };
  expect(onAnalyze).toHaveBeenCalledWith(identity);
  expect(onLive).toHaveBeenCalledWith(identity);
  expect(onNews).toHaveBeenCalledWith(identity);
});

describe('CryptoHeatmap home presentation', () => {
  const pairs = ['BTC/USDT', 'ETH/USDT', 'BNB/USDT', 'XRP/USDT', 'USDC/USDT', 'TRX/USDT', 'ZEC/USDT', 'LINK/USDT', 'ADA/USDT', 'LTC/USDT'];
  const overview = {
    topGainers: ['USDC', 'TRX', 'ZEC'].map((symbol, index) => ({ symbol, change: index + 0.1, volume: 100 - index })),
    topLosers: ['BTC', 'ETH', 'BNB', 'XRP', 'LINK', 'ADA', 'LTC'].map((symbol, index) => ({ symbol, change: -(index + 1), volume: 90 - index })),
    moversReceivedAt: '2026-10-30T12:00:00Z',
  } as MarketOverview;
  const actions = { onAnalyze: vi.fn(), onLive: vi.fn(), onNews: vi.fn() };

  it('keeps the ten reference assets in their curated order using API movers', () => {
    render(<CryptoHeatmap overview={overview} pairs={pairs} variant="home" {...actions} />);
    const tiles = screen.getAllByRole('button').filter(button => button.classList.contains('andros-heatmap-tile'));
    expect(tiles.map(tile => within(tile).getByText(/^(BTC|ETH|BNB|XRP|USDC|TRX|ZEC|LINK|ADA|LTC)$/).textContent))
      .toEqual(['BTC', 'ETH', 'BNB', 'XRP', 'USDC', 'TRX', 'ZEC', 'LINK', 'ADA', 'LTC']);
  });

  it('filters the displayed real movers by selected category', () => {
    render(<CryptoHeatmap overview={overview} pairs={pairs} variant="home" {...actions} />);
    fireEvent.click(screen.getByRole('button', { name: 'Layer 1' }));
    expect(screen.getByRole('button', { name: 'Layer 1' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('BTC')).toBeInTheDocument();
    expect(screen.getByText('TRX')).toBeInTheDocument();
    expect(screen.queryByText('USDC')).not.toBeInTheDocument();
  });
});
