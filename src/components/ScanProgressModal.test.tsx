import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_ASSET, type Signal } from '@/lib/crypto-data';
import { ScanProgressModal } from './ScanProgressModal';

vi.mock('./ScanGlobe', () => ({
  ScanGlobe: (props: Record<string, unknown>) => <div data-testid="scan-globe" data-prop-keys={Object.keys(props).join(',')} />,
}));

afterEach(cleanup);

describe('ScanProgressModal direction and completion', () => {
  it.each<[Signal, string]>([
    ['Long', 'Direção provável LONG · entrada não liberada'],
    ['Short', 'Direção provável SHORT · entrada não liberada'],
    ['Aguardar', 'Sem direção definida · em observação'],
  ])(
    'presents %s using the official UI signal contract', async (signal, label) => {
      render(<ScanProgressModal isOpen isScanning={false} progress={100} currentSymbol={null}
        foundCount={1} results={[{ ...DEFAULT_ASSET, symbol: 'BTCUSDT', signal }]}
        onClose={vi.fn()} onCancel={vi.fn()} />);
      await screen.findByTestId('scan-globe');
      expect(screen.getByText(label)).toBeInTheDocument();
      expect(screen.getByText(/para revisar/)).toBeInTheDocument();
    },
  );

  it('keeps a Radar thesis visible when the operational signal remains waiting', async () => {
    render(<ScanProgressModal isOpen isScanning={false} progress={100} currentSymbol={null}
      foundCount={1} results={[{ ...DEFAULT_ASSET, symbol: 'BTCUSDT', signal: 'Aguardar', rawSignal: 'SHORT' }]}
      onClose={vi.fn()} onCancel={vi.fn()} />);
    await screen.findByTestId('scan-globe');
    expect(screen.getByText('Direção provável SHORT · entrada não liberada')).toBeInTheDocument();
    expect(screen.queryByText('Venda')).not.toBeInTheDocument();
  });

  it('does not release an old manual verdict when the official decision is blocked', async () => {
    const asset = { ...DEFAULT_ASSET, symbol: 'BTCUSDT', signal: 'Long' as Signal, rawSignal: 'LONG', isExecutable: false,
      manualEntryVerdict: { direction: 'LONG', entryNow: true, status: 'ENTRY_RELEASED', reason: '', nextAction: '', invalidationPrice: null, triggerPrice: null, riskWarning: null },
      finalExecutionDecision: { authority: 'final_execution_decision', status: 'BLOCKED', isExecutable: false, fullAuthorized: false } } as typeof DEFAULT_ASSET;
    render(<ScanProgressModal isOpen isScanning={false} progress={100} currentSymbol={null}
      foundCount={1} results={[asset]} onClose={vi.fn()} onCancel={vi.fn()} />);
    await screen.findByTestId('scan-globe');
    expect(screen.getByText('Direção provável LONG · entrada não liberada')).toBeInTheDocument();
    expect(screen.queryByText(/plano liberado para revisão/)).not.toBeInTheDocument();
  });

  it('keeps a consistent central plan reviewable without describing it as an order permission', async () => {
    const asset = { ...DEFAULT_ASSET, symbol: 'BTCUSDT', signal: 'Long' as Signal, rawSignal: 'LONG', isExecutable: true,
      tradePlan: { planExecutionApproved: true },
      dataQualityGate: { executionAllowed: true }, inputDataQuality: { requiredTimeframes: ['5m'], timeframes: { '5m': { lastClosedAt: Date.now() - 60000 } } },
      finalExecutionDecision: { authority: 'final_execution_decision', status: 'ENTRY_RELEASED', direction: 'LONG', isExecutable: true, fullAuthorized: true } };
    render(<ScanProgressModal isOpen isScanning={false} progress={100} currentSymbol={null}
      foundCount={1} results={[asset]} onClose={vi.fn()} onCancel={vi.fn()} />);
    await screen.findByTestId('scan-globe');
    expect(screen.getByText('LONG · plano técnico para revisão')).toBeInTheDocument();
    expect(screen.queryByText(/plano liberado para revisão/)).not.toBeInTheDocument();
  });

  it('does not resurrect a direction from an outdated manual verdict when rawSignal is NO_TRADE', async () => {
    const asset = { ...DEFAULT_ASSET, symbol: 'BTCUSDT', signal: 'Long' as Signal, rawSignal: 'NO_TRADE', isExecutable: false,
      manualEntryVerdict: { direction: 'LONG', entryNow: true, status: 'ENTRY_RELEASED', reason: '', nextAction: '', invalidationPrice: null, triggerPrice: null, riskWarning: null } } as typeof DEFAULT_ASSET;
    render(<ScanProgressModal isOpen isScanning={false} progress={100} currentSymbol={null}
      foundCount={1} results={[asset]} onClose={vi.fn()} onCancel={vi.fn()} />);
    await screen.findByTestId('scan-globe');
    expect(screen.getByText('Sem direção definida · em observação')).toBeInTheDocument();
  });

  it('does not show a completed opportunity while scanning', async () => {
    render(<ScanProgressModal isOpen isScanning progress={100} currentSymbol='BTCUSDT'
      foundCount={1} results={[{ ...DEFAULT_ASSET, signal: 'Long' }]}
      onClose={vi.fn()} onCancel={vi.fn()} />);
    await screen.findByTestId('scan-globe');
    expect(screen.queryByText('Compra')).not.toBeInTheDocument();
    expect(screen.queryByText(/para revisar/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
  });

  it('distinguishes interruption from a validated empty round', async () => {
    render(<ScanProgressModal isOpen isScanning={false} progress={35} currentSymbol={null}
      foundCount={0} results={[]} onClose={vi.fn()} onCancel={vi.fn()} />);
    await screen.findByTestId('scan-globe');
    expect(screen.getByText(/interrompida antes da conclusão/)).toBeInTheDocument();
    expect(screen.queryByText(/Nenhuma oportunidade passou/)).not.toBeInTheDocument();
  });

  it('shows indeterminate activity and only symbols received from the scan', async () => {
    render(<ScanProgressModal isOpen isScanning isIndeterminate progress={65} currentSymbol="ETH/USDT"
      foundCount={0} results={[]} onClose={vi.fn()} onCancel={vi.fn()} />);
    await screen.findByTestId('scan-globe');
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow');
    expect(screen.getByText(/Progresso detalhado indisponível/)).toBeInTheDocument();
    expect(screen.getAllByText('ETH/USDT').length).toBeGreaterThan(0);
    expect(screen.queryByText('BTC')).not.toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(2);
  });

  it('keeps real asset names in the results list, not on the decorative globe', async () => {
    render(<ScanProgressModal isOpen isScanning isIndeterminate progress={0} currentSymbol="ETH/USDT"
      foundCount={1} results={[{ ...DEFAULT_ASSET, symbol: 'SOL/USDT' }]}
      onClose={vi.fn()} onCancel={vi.fn()} />);
    const globe = await screen.findByTestId('scan-globe');
    expect(globe).toHaveAttribute('data-prop-keys', '');
    expect(screen.getByLabelText('Ativos informados pela varredura')).toHaveTextContent('ETH/USDT');
    expect(screen.getByLabelText('Ativos informados pela varredura')).toHaveTextContent('SOL/USDT');
  });

  it('requests cancellation through the existing callback', async () => {
    const cancel = vi.fn();
    render(<ScanProgressModal isOpen isScanning progress={0} currentSymbol={null}
      foundCount={0} results={[]} onClose={vi.fn()} onCancel={cancel} />);
    await screen.findByTestId('scan-globe');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('does not claim completion when the server reports an ongoing scan', async () => {
    render(<ScanProgressModal isOpen isScanning={false} progress={0} currentSymbol={null}
      notice="A varredura continua em andamento." foundCount={0} results={[]}
      onClose={vi.fn()} onCancel={vi.fn()} />);
    await screen.findByTestId('scan-globe');
    expect(screen.getByText('A varredura continua em andamento.')).toBeInTheDocument();
    expect(screen.queryByText(/Nenhuma oportunidade passou/)).not.toBeInTheDocument();
  });

  it('does not present a shared completion as a correlated individual scan', async () => {
    render(<ScanProgressModal isOpen isScanning={false} sharedScan progress={100} currentSymbol={null}
      foundCount={0} results={[]} onClose={vi.fn()} onCancel={vi.fn()} />);
    await screen.findByTestId('scan-globe');
    expect(screen.getByText('Atualização recebida')).toBeInTheDocument();
    expect(screen.getByText(/não identificam esta solicitação/)).toBeInTheDocument();
    expect(screen.queryByText('Análise concluída')).not.toBeInTheDocument();
    expect(screen.queryByText(/Órbitas ilustrativas|Textura da Terra|NASA Earth Observatory/)).not.toBeInTheDocument();
  });
});
