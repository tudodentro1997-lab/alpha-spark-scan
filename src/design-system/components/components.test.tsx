import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Database } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AndrosButton, MarketStatus, MetricCard, TechnicalScore, TradeLevels } from './index';

afterEach(cleanup);
describe('Andros components', () => {
  it('does not submit a surrounding form unless requested', () => {
    const submit = vi.fn(event => event.preventDefault());
    render(<form onSubmit={submit}><AndrosButton>Detalhes</AndrosButton></form>);
    fireEvent.click(screen.getByRole('button', { name: 'Detalhes' }));
    expect(submit).not.toHaveBeenCalled();
  });
  it('renders the supplied unavailable value without substituting zero', () => {
    render(<MetricCard label="Resultado" value="—" icon={Database} />);
    expect(screen.getByText('Resultado')).toBeTruthy();
    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.queryByText('0')).toBeNull();
  });
  it('does not turn a planned entry into a validated entry', () => {
    render(<TradeLevels validated={false} entry="$100" stop="$90" />);
    expect(screen.queryByText('$100')).toBeNull();
    expect(screen.getAllByText('Não definido').length).toBeGreaterThan(0);
    expect(screen.getByText('$90')).toBeTruthy();
  });
  it('does not present an invalid score or unknown connection as confirmed', () => {
    render(<><TechnicalScore value={150} /><MarketStatus status="unknown" /></>);
    expect(screen.getByLabelText('Índice técnico indisponível')).toBeTruthy();
    expect(screen.getByText('Não confirmado')).toBeTruthy();
  });
  it('shows supplied levels only when the entry is validated', () => {
    render(<TradeLevels validated entry="$100" stop="$90" target1="$110" target2="$120" />);
    expect(screen.getByText('$100')).toBeTruthy();
    expect(screen.getByText('$120')).toBeTruthy();
  });
});
