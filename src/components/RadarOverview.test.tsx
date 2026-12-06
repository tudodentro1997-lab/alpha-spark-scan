import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { RadarHero, RadarOverview } from './RadarOverview';

afterEach(cleanup);

describe('RadarOverview', () => {
  it('describes the preference without claiming service health', () => {
    const { rerender } = render(<RadarHero enabled />);
    expect(screen.getByText('Radar habilitado')).toBeTruthy();
    expect(screen.queryByText('ONLINE')).toBeNull();
    rerender(<RadarHero enabled={false} />);
    expect(screen.getByText('Radar desativado')).toBeTruthy();
  });
  it('shows unavailable values without inventing counts', () => {
    render(<RadarOverview diagnostics={null} />);
    expect(screen.getByText('Diagnóstico indisponível.')).toBeTruthy();
    expect(screen.getAllByText('—')).toHaveLength(4);
  });

  it('renders the same real window and proportional blockers', () => {
    render(<RadarOverview diagnostics={{ windowHours: 3, recentWindow: { total: 10, published: 2, executable: 0, scorePercentiles: { max: 59 }, topExecutionBlockers: [{ reason: 'Sem confirmação', count: 4 }, { reason: 'Risco elevado', count: 2 }] }, lastPublished: { symbol: 'BTC/USDT', score: 59 } }} />);
    expect(screen.getByText('10')).toBeTruthy();
    expect(screen.getByText('0')).toBeTruthy();
    expect(screen.getByText('BTC/USDT')).toBeTruthy();
    expect(screen.getByText('Sem confirmação').closest('li')?.querySelector('[style]')?.getAttribute('style')).toContain('100%');
    expect(screen.getByText('Risco elevado').closest('li')?.querySelector('[style]')?.getAttribute('style')).toContain('50%');
  });

  it('does not present an empty window as a score of zero', () => {
    render(<RadarOverview diagnostics={{ recentWindow: { total: 0, scorePercentiles: { max: 0 } } }} />);
    expect(screen.getByText('Score máx.').closest('div')?.parentElement?.textContent).toContain('—');
  });

  it('shows the reported regime and does not render an invalid publication date', () => {
    render(<RadarOverview diagnostics={{ lastPublished: { symbol: 'HUMA/USDT', score: 45, regimeLabel: 'Neutro', timestamp: Number.NaN } }} />);
    expect(screen.getByText('Neutro')).toBeTruthy();
    expect(screen.getByText('Índice técnico 45')).toBeTruthy();
    expect(screen.queryByText(/Invalid Date/)).toBeNull();
  });
});
