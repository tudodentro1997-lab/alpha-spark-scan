import React, { StrictMode, createRef } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sparkline } from './Sparkline';
import { BTCCompassChart } from './BTCCompassChart';
import { AIBrain, type AIBrainHandle } from './AIBrain';
import type { Kline } from '@/services/marketData';
import type { BTCCompassProjectionResult } from '@/utils/projection';

vi.mock('@/lib/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));
vi.mock('@/lib/news-api', () => ({ fetchAllNews: vi.fn(async () => []) }));
vi.mock('./PaperTradingPanel', () => ({ PaperTradingPanel: () => null }));

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const candles = (count: number, base = 100): Kline[] => Array.from({ length: count }, (_, i) => ({
  time: 1700000000000 + i * 3600000, open: base + i, high: base + i + 2,
  low: base + i - 2, close: base + i + 1, volume: 100 + i,
}));
const projection: BTCCompassProjectionResult = {
  scenario: 'fixture', direction: 'LONG', target: 120, invalidation: 90, confidence: 0,
  explanation: 'Synthetic fixture, not a trading forecast',
  points: [{ time: 1700000000000, index: 5, price: 105 }, { time: 1700003600000, index: 8, price: 120 }],
};
const pattern = { name: 'fixture', status: 'WAIT', type: 'NONE', explanation: 'fixture' };

describe('chart hook order regressions', () => {
  it.each([true, false])('Sparkline handles empty, one, populated and cleared arrays (candles=%s)', renderAsCandles => {
    const view = (data: number[]) => <StrictMode><Sparkline data={data} renderAsCandles={renderAsCandles} /></StrictMode>;
    const { container, rerender } = render(view([]));
    expect(container.querySelector('svg')).toBeNull();
    rerender(view([100]));
    expect(container.querySelector('svg')).toBeNull();
    rerender(view([100, 105]));
    expect(container.querySelector('svg')).not.toBeNull();
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
    rerender(view(Array.from({ length: 32 }, (_, i) => 100 + i)));
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
    rerender(view([]));
    expect(container.querySelector('svg')).toBeNull();
    rerender(view([110, 90]));
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('BTC Compass keeps hook order across the six-candle boundary', () => {
    const view = (data: Kline[]) => <StrictMode><BTCCompassChart candles={data} status="NEUTRAL" pattern={pattern} projection={projection} /></StrictMode>;
    const { container, rerender } = render(view([]));
    expect(container.querySelector('svg')).toBeNull();
    rerender(view(candles(5)));
    expect(container.querySelector('svg')).toBeNull();
    rerender(view(candles(6)));
    expect(container.querySelector('svg')).not.toBeNull();
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
    rerender(view([]));
    expect(container.querySelector('svg')).toBeNull();
    rerender(view(candles(54)));
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('BTC Compass recomputes projection coordinates when candles change but projection identity does not', () => {
    const view = (data: Kline[]) => <BTCCompassChart candles={data} status="NEUTRAL" pattern={pattern} projection={projection} />;
    const { container, rerender } = render(view(candles(6)));
    const before = [...container.querySelectorAll('polyline')].map(node => node.getAttribute('points'));
    expect(before.length).toBeGreaterThan(0);
    rerender(view(candles(12, 200)));
    const after = [...container.querySelectorAll('polyline')].map(node => node.getAttribute('points'));
    expect(after).not.toEqual(before);
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  });

  it('AIBrain retains an imperative handle instead of replacing it with a DOM node', () => {
    HTMLElement.prototype.scrollIntoView = vi.fn();
    const ref = createRef<AIBrainHandle>();
    render(<StrictMode><AIBrain ref={ref} /></StrictMode>);
    expect(ref.current?.open).toBeTypeOf('function');
    act(() => ref.current?.open());
    expect(screen.getByText(/Posso explicar conceitos de mercado/)).toBeInTheDocument();
    expect(ref.current?.setTab).toBeTypeOf('function');
    expect(ref.current).not.toBeInstanceOf(HTMLElement);
    act(() => ref.current?.setTab('analise'));
    expect(ref.current?.open).toBeTypeOf('function');
  });
});
