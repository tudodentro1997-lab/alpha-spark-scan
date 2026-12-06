import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_ASSET } from '@/lib/crypto-data';
import { CryptoCard } from './CryptoCard';

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { plano: 'pro' } }) }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));

afterEach(cleanup);

describe('CryptoCard scanner results', () => {
  it('shows directional thesis separately from a waiting entry', () => {
    render(<CryptoCard asset={{ ...DEFAULT_ASSET,
      symbol: 'BTC/USDT', name: 'Bitcoin', signal: 'Aguardar', rawSignal: 'SHORT',
      preMovimento: { ...DEFAULT_ASSET.preMovimento, ativo: false, direcaoProvavel: 'LONG' },
    }} />);

    expect(screen.getByText('Aguardar')).toBeInTheDocument();
    expect(screen.getByText('Direção provável: SHORT · entrada não liberada')).toBeInTheDocument();
  });

  it('opens by click and keyboard through the same callback', () => {
    const onClick = vi.fn();
    render(<CryptoCard asset={{ ...DEFAULT_ASSET, symbol: 'ETH/USDT' }} onClick={onClick} />);
    const card = screen.getByRole('button', { name: 'Abrir análise individual de ETH/USDT' });

    fireEvent.click(card);
    fireEvent.keyDown(card, { key: 'Enter' });

    expect(onClick).toHaveBeenCalledTimes(2);
  });
});
