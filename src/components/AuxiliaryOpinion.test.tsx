import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { OfficialChartAnalysis } from '@/lib/chart-types';
import { AuxiliaryOpinion } from './AuxiliaryOpinion';

const snapshotId = 'b'.repeat(64);
const validOpinion: OfficialChartAnalysis['auxiliaryOpinion'] = {
  status: 'AVAILABLE',
  verdict: 'Aguardar confirmação',
  marketSnapshotId: snapshotId,
  validUntil: Date.now() + 60_000,
  favorable: ['Suporte observado'],
  contrary: ['Sem candle fechado'],
  risks: ['Volatilidade alta'],
};

describe('AuxiliaryOpinion', () => {
  it('shows details only when the opinion matches a live snapshot', () => {
    render(<AuxiliaryOpinion opinion={validOpinion} snapshotId={snapshotId} />);
    expect(screen.getByText('Aguardar confirmação · não autoriza operações')).toBeInTheDocument();
    const details = screen.getByTestId('auxiliary-opinion');
    fireEvent.click(details.querySelector('summary')!);
    expect(details).toHaveTextContent('Suporte observado');
    expect(details).toHaveTextContent('Sem candle fechado');
    expect(details).toHaveTextContent('Volatilidade alta');
  });

  it('rejects mismatched and expired opinions without showing their analysis', () => {
    const { rerender } = render(<AuxiliaryOpinion opinion={validOpinion} snapshotId="different" />);
    expect(screen.getByText('Indisponível ou vencido · não autoriza operações')).toBeInTheDocument();
    expect(screen.queryByText(/A favor:/)).not.toBeInTheDocument();
    rerender(<AuxiliaryOpinion opinion={{ ...validOpinion, validUntil: Date.now() - 1 }} snapshotId={snapshotId} />);
    expect(screen.getByText('Indisponível ou vencido · não autoriza operações')).toBeInTheDocument();
  });
});
