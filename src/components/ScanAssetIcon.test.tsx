import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ScanAssetIcon } from './ScanAssetIcon';

afterEach(cleanup);

describe('ScanAssetIcon', () => {
  it('uses the local icon for a known market symbol', () => {
    const { container } = render(<ScanAssetIcon symbol="BTC/USDT" className="icon" />);
    expect(container.querySelector('img')).toHaveAttribute('src', '/brand/crypto-icons/btc.svg');
  });
  it('uses an initial when the asset is unknown', () => {
    const { container } = render(<ScanAssetIcon symbol="HANA" className="icon" />);
    expect(screen.getByText('H')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });
  it('falls back when a known icon cannot load', () => {
    const { container } = render(<ScanAssetIcon symbol="BTC/USDT" className="icon" />);
    fireEvent.error(container.querySelector('img')!);
    expect(screen.getByText('B')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });
});
