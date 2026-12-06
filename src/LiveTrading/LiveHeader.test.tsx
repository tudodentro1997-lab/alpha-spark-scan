import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { LiveHeader } from './LiveHeader';

function renderHeader(overrides: Partial<ComponentProps<typeof LiveHeader>> = {}) {
  const props: ComponentProps<typeof LiveHeader> = {
    symbol: 'BTCUSDT',
    price: 77_499.81,
    change24h: -0.64,
    absoluteChange24h: -498.32,
    high24h: 80_125.6,
    low24h: 76_842.1,
    volume24h: 24_500,
    volumeAsset: 'BTC',
    volatility: 'Alta',
    referenceTime: Date.now(),
    priceUpdatedAt: Date.now(),
    freshness: 'live',
    market: 'futures',
    timeframe: '5m',
    favorite: false,
    hasNews: true,
    onBack: vi.fn(),
    onSymbolChange: vi.fn(),
    onTimeframeChange: vi.fn(),
    onMarketChange: vi.fn(),
    onFavoriteToggle: vi.fn(),
    onOpenInfo: vi.fn(),
    onOpenNews: vi.fn(),
    ...overrides,
  };
  return { ...render(<LiveHeader {...props} />), props };
}

describe('LiveHeader', () => {
  it('renders dynamic quote, real-data state, and market metrics', () => {
    renderHeader();
    expect(screen.getByLabelText('Ativo')).toHaveValue('BTCUSDT');
    expect(screen.getByText('Bitcoin / Tether USDT')).toBeInTheDocument();
    expect(screen.getByText('Tempo real')).toBeInTheDocument();
    expect(screen.getByText('Máxima 24h')).toBeInTheDocument();
    expect(screen.getByText('Mínima 24h')).toBeInTheDocument();
    expect(screen.getByText('Volume 24h')).toBeInTheDocument();
    expect(screen.getByText('24.5K BTC')).toBeInTheDocument();
    expect(screen.getByTestId('live-price')).toHaveTextContent('$77,499.81');
  });

  it('keeps unavailable values explicit and reports a delayed feed distinctly', () => {
    renderHeader({ price: null, high24h: null, low24h: null, volume24h: null, freshness: 'delayed' });
    expect(screen.getByTestId('live-price')).toHaveTextContent('—');
    expect(screen.getByText('Atualização atrasada')).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThan(1);
  });

  it('wires the favorite, timeframe, market, information, news, and back controls', () => {
    const { props } = renderHeader();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar aos favoritos' }));
    fireEvent.change(screen.getAllByLabelText('Timeframe de análise')[0], { target: { value: '15m' } });
    fireEvent.change(screen.getAllByLabelText('Mercado')[0], { target: { value: 'spot' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Informações do ativo' })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Notícias do ativo' })[0]);
    expect(props.onBack).toHaveBeenCalledOnce();
    expect(props.onFavoriteToggle).toHaveBeenCalledOnce();
    expect(props.onTimeframeChange).toHaveBeenCalledWith('15m');
    expect(props.onMarketChange).toHaveBeenCalledWith('spot');
    expect(props.onOpenInfo).toHaveBeenCalledOnce();
    expect(props.onOpenNews).toHaveBeenCalledOnce();
  });
});
